/**
 * POST /waitlist — capture demand for "coming soon" cities (NOVA-63).
 *
 * Public (no auth): the landing Cities section is reachable by anonymous
 * visitors, so the per-IP rate limit + body-size cap are the abuse gate. Input is
 * validated with the shared `WaitlistSignup` schema and the insert is fully
 * parameterized. Storage is append-only with a UNIQUE(email, city) constraint and
 * ON CONFLICT DO NOTHING, so a repeat submission is idempotent and never deletes a
 * row (hard rail §24.2). NO email is sent here — the response is just a success
 * state the frontend renders as an in-page confirmation; outreach stays
 * admin-triggered (hard rail §15). Reads are admin-only (see GET /admin/waitlist).
 */
import { Router, type IRouter } from "express";
import { query } from "@novel/db";
import { WaitlistSignup } from "@novel/shared";
import type { AppDeps } from "../app.js";
import { createRateLimiter, capRequestSize, DEFAULT_WAITLIST_LIMITS } from "./rate-limit.js";

export function waitlistRouter(deps: AppDeps): IRouter {
  const router = Router();

  // NOVA-14/63: throttle spam + cap body size before the handler runs. No
  // requireAuth → the per-user limit never fires; the per-IP limit is the gate.
  const cfg = deps.rateLimits?.waitlist ?? DEFAULT_WAITLIST_LIMITS;
  const limiter = createRateLimiter({
    scope: "waitlist",
    config: cfg,
    now: deps.rateLimitClock,
    onThrottle: deps.onThrottle
  });

  router.post("/", limiter, capRequestSize(cfg.maxBodyBytes), async (req, res, next) => {
    const parsed = WaitlistSignup.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }

    const { email, city, locale } = parsed.data;

    try {
      await query(
        `INSERT INTO waitlist (email, city, locale)
         VALUES ($1, $2, $3)
         ON CONFLICT (email, city) DO NOTHING`,
        [email, city, locale]
      );

      // Always a success state regardless of whether the row was new — we don't
      // reveal prior signups, and the frontend just shows a confirmation.
      res.status(201).json({ ok: true, city });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
