/**
 * POST /quiz — upsert taste profile, restrictions, cuisine blocklist.
 */
import { Router, type IRouter } from "express";
import { withTransaction } from "@novel/db";
import { QuizSubmission } from "@novel/shared";
import type { AppDeps } from "../app.js";
import { requireAuth, type AuthRequest } from "./middleware.js";
import { createRateLimiter, capRequestSize, DEFAULT_QUIZ_LIMITS } from "./rate-limit.js";
import { ensureUserRow, sendNewUserSignupEmails, type UserQueryFn } from "../lib/ensure-user.js";

export function quizRouter(deps: AppDeps): IRouter {
  const router = Router();

  // NOVA-14: throttle spam/abuse + cap body size before the handler runs.
  const cfg = deps.rateLimits?.quiz ?? DEFAULT_QUIZ_LIMITS;
  const limiter = createRateLimiter({
    scope: "quiz",
    config: cfg,
    now: deps.rateLimitClock,
    onThrottle: deps.onThrottle
  });

  router.post("/", requireAuth(deps), limiter, capRequestSize(cfg.maxBodyBytes), async (req, res, next) => {
    const parsed = QuizSubmission.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }

    const { uid, userEmail, userName, emailVerified } = req as AuthRequest;
    const { axes, categoryVector, restrictions, cuisineBlocklist, accessibilityNeeds, occasion, themePreferences } = parsed.data;

    try {
      const ensured = await withTransaction(async (client) => {
        // Provision-or-fetch the user row. This used to be a bare SELECT that
        // threw 404 user_not_found — which dead-ended the whole onboarding
        // funnel in prod (2026-07-18) whenever OnboardingGuard's single GET /me
        // shot had failed. A verified Firebase token is proof enough that this
        // user exists; the quiz provisions the row itself when it's missing.
        const txQuery: UserQueryFn = <T>(sql: string, params?: unknown[]) =>
          client.query(sql, params) as unknown as Promise<{ rows: T[]; rowCount: number | null }>;
        const user = await ensureUserRow(txQuery, { uid, email: userEmail, name: userName });
        const userId = user.userId;

        // Upsert taste profile
        await client.query(
          `INSERT INTO user_taste_profile
             (user_id, axis_active_calm, axis_handson_spectator, axis_novelty_comfort,
              axis_heady_sensory, axis_lively_intimate, category_vector,
              preferred_occasion, preferred_theme_tags, updated_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9, now())
           ON CONFLICT (user_id) DO UPDATE SET
             axis_active_calm       = EXCLUDED.axis_active_calm,
             axis_handson_spectator = EXCLUDED.axis_handson_spectator,
             axis_novelty_comfort   = EXCLUDED.axis_novelty_comfort,
             axis_heady_sensory     = EXCLUDED.axis_heady_sensory,
             axis_lively_intimate   = EXCLUDED.axis_lively_intimate,
             category_vector        = EXCLUDED.category_vector,
             preferred_occasion     = EXCLUDED.preferred_occasion,
             preferred_theme_tags   = EXCLUDED.preferred_theme_tags,
             updated_at             = now()`,
          [
            userId,
            axes.active_calm,
            axes.handson_spectator,
            axes.novelty_comfort,
            axes.heady_sensory,
            axes.lively_intimate,
            JSON.stringify(categoryVector),
            occasion ?? null,
            themePreferences
          ]
        );

        // Additive upsert — no DELETE (hard rail §24.2: no DB row deletes).
        // Quiz re-submission adds restrictions/blocklist entries; removals are
        // an admin operation, never autonomous.
        for (const r of restrictions) {
          await client.query(
            `INSERT INTO user_restrictions (user_id, restriction) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
            [userId, r]
          );
        }

        for (const ft of cuisineBlocklist) {
          await client.query(
            `INSERT INTO user_cuisine_blocklist (user_id, food_type) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
            [userId, ft]
          );
        }

        // Store accessibility needs alongside dietary/allergen restrictions.
        // Prefixed with "a11y:" so they can be queried separately from dietary restrictions.
        for (const need of accessibilityNeeds) {
          await client.query(
            `INSERT INTO user_restrictions (user_id, restriction) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
            [userId, `a11y:${need}`]
          );
        }

        return user;
      });

      // First-signup mails when the quiz was the provisioner. Post-commit on
      // purpose: the enqueues run on their own pool connections and must see
      // the committed user row. Never throws (wrapped inside the helper).
      if (ensured?.isNew) {
        await sendNewUserSignupEmails(deps, {
          userId: ensured.userId,
          uid,
          email: userEmail,
          firstName: userName ?? null,
          language: ensured.language,
          emailVerified,
        });
      }

      res.status(201).json({ ok: true });
    } catch (err: unknown) {
      next(err);
    }
  });

  return router;
}
