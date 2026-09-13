/**
 * GET /me              — upsert user by firebase_uid, return identity + taste profile status.
 * GET /me/taste-profile — current taste axes for the profile scale editor.
 * PATCH /me/taste-profile — update the 5 axes (profile editor); tasteProfileDone stays true.
 * GET /me/export       — NOVA-22 GDPR Art. 15/20 data export.
 */
import { Router, type IRouter } from "express";
import { query, withTransaction } from "@novel/db";
import { z } from "zod";
import { TasteAxes, hasAcceptedTerms } from "@novel/shared";
import type { AppDeps } from "../app.js";
import { requireAuth, type AuthRequest } from "./middleware.js";
import { enqueueTriggeredEmails, enqueueDepsFromApp } from "../lib/marketing-enqueue.js";

export function meRouter(deps: AppDeps): IRouter {
  const router = Router();

  router.get("/", requireAuth(deps), async (req, res, next) => {
    const { uid, userEmail, userName } = req as AuthRequest;
    try {
      // Upsert user. (xmax = 0) is Postgres's insert-vs-update tell for an
      // ON CONFLICT upsert: true only when this call actually created the row
      // (a fresh signup), false when it was an email-refresh update on re-login.
      const upsertResult = await query<{
        user_id: number;
        language: string;
        terms_accepted_at: string | null;
        is_new: boolean;
      }>(
        `INSERT INTO users (firebase_uid, email, first_name)
         VALUES ($1, $2, $3)
         ON CONFLICT (firebase_uid) DO UPDATE
           SET email = EXCLUDED.email
         RETURNING user_id, language, terms_accepted_at, (xmax = 0) AS is_new`,
        [uid, userEmail ?? null, userName ?? null]
      );

      const user = upsertResult.rows[0];
      if (!user) throw new Error("upsert returned no row");

      // Lifecycle trigger (Task 6): enqueue account_created emails ONLY on a real
      // first-time signup. Wrapped so it can never block or fail GET /me.
      if (user.is_new) {
        try {
          void enqueueTriggeredEmails(enqueueDepsFromApp(deps), "account_created", {
            userId: user.user_id,
          });
        } catch (triggerErr) {
          console.error("[me] account_created enqueue failed", triggerErr);
        }
      }

      // Check if taste profile done
      const profileResult = await query<{ user_id: number }>(
        `SELECT user_id FROM user_taste_profile WHERE user_id = $1`,
        [user.user_id]
      );

      res.json({
        uid,
        userId: user.user_id,
        email: userEmail,
        name: userName,
        language: user.language,
        tasteProfileDone: (profileResult.rowCount ?? 0) > 0,
        termsAccepted: hasAcceptedTerms({ termsAcceptedAt: user.terms_accepted_at ?? null }),
      });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /me — update editable profile fields (NOVA-3859).
  // Always sets all 5 columns; null = clear the field. Frontend sends the full
  // form so every field is always present. Static SQL — no interpolation.
  router.patch("/", requireAuth(deps), async (req, res, next) => {
    const { uid } = req as AuthRequest;
    const { firstName, lastName, phone, dob, city } = req.body as {
      firstName?: string | null;
      lastName?: string | null;
      phone?: string | null;
      dob?: string | null;
      city?: string | null;
    };
    try {
      await query(
        `UPDATE users SET
           first_name = $2,
           last_name  = $3,
           phone      = $4,
           dob        = NULLIF($5, '')::date,
           city       = $6
         WHERE firebase_uid = $1`,
        [
          uid,
          firstName ?? null,
          lastName ?? null,
          phone ?? null,
          dob ?? null,
          city ?? null,
        ]
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /me/phone — set ONLY the phone number. Mandatory at onboarding; kept
  // separate from PATCH / (which rewrites all 5 profile columns) so capturing the
  // phone never nulls the name/dob/city set elsewhere. Parameterized; user-scoped.
  router.patch("/phone", requireAuth(deps), async (req, res, next) => {
    const { uid } = req as AuthRequest;
    const raw = (req.body as { phone?: unknown }).phone;
    const digits = (typeof raw === "string" ? raw : "").replace(/[\s()\-.]/g, "");
    // E.164-ish: optional leading +, 8–15 digits. WhatsApp delivery needs a real number.
    if (!/^\+?[0-9]{8,15}$/.test(digits)) {
      res.status(422).json({ error: "invalid_phone" });
      return;
    }
    try {
      await query(`UPDATE users SET phone = $2 WHERE firebase_uid = $1`, [uid, digits]);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // GET /me/profile — full profile data for the ProfilePage (NOVA-3859).
  // Returns user identity, booking stats, interests, restrictions + blocklist.
  router.get("/profile", requireAuth(deps), async (req, res, next) => {
    const { uid } = req as AuthRequest;
    try {
      const userResult = await query<{
        user_id: number;
        first_name: string | null;
        last_name: string | null;
        email: string | null;
        phone: string | null;
        dob: string | null;
        city: string | null;
        interests: string[];
        marketing_opt_in: boolean;
        advertising_opt_in: boolean;
        terms_accepted_at: string | null;
        terms_version: string | null;
        whatsapp_enabled: boolean;
        push_enabled: boolean;
      }>(
        `SELECT u.user_id, u.first_name, u.last_name, u.email, u.phone, u.dob, u.city,
                u.interests, u.marketing_opt_in, u.advertising_opt_in,
                u.terms_accepted_at, u.terms_version,
                COALESCE(cp.whatsapp_enabled, FALSE) AS whatsapp_enabled,
                COALESCE(cp.push_enabled, FALSE) AS push_enabled
         FROM users u
         LEFT JOIN user_channel_prefs cp ON cp.user_id = u.user_id
         WHERE u.firebase_uid = $1`,
        [uid]
      );
      const user = userResult.rows[0];
      if (!user) {
        res.status(404).json({ error: "user_not_found" });
        return;
      }
      const userId = user.user_id;

      const [statsResult, tasteResult, restrictionsResult, cuisineResult] = await Promise.all([
        query<{ planned: string; past: string }>(
          `SELECT
             COUNT(*) FILTER (WHERE status IN (
               'queued','matching','awaiting_approval','approved','contacting','confirmed','day_of'
             )) AS planned,
             COUNT(*) FILTER (WHERE status = 'completed') AS past
           FROM bookings WHERE user_id = $1`,
          [userId]
        ),
        query<{ user_id: number }>(
          `SELECT user_id FROM user_taste_profile WHERE user_id = $1`,
          [userId]
        ),
        query<{ restriction: string }>(
          `SELECT restriction FROM user_restrictions WHERE user_id = $1 ORDER BY restriction`,
          [userId]
        ),
        query<{ food_type: string }>(
          `SELECT food_type FROM user_cuisine_blocklist WHERE user_id = $1 ORDER BY food_type`,
          [userId]
        ),
      ]);

      const stats = statsResult.rows[0] ?? { planned: "0", past: "0" };
      res.json({
        userId,
        firstName: user.first_name,
        lastName: user.last_name,
        email: user.email,
        phone: user.phone,
        dob: user.dob,
        city: user.city,
        interests: user.interests ?? [],
        tasteProfileDone: (tasteResult.rowCount ?? 0) > 0,
        stats: {
          planned: parseInt(stats.planned, 10),
          saved: 0,
          past: parseInt(stats.past, 10),
        },
        restrictions: restrictionsResult.rows.map((r) => r.restriction),
        cuisineBlocklist: cuisineResult.rows.map((r) => r.food_type),
        marketingOptIn: user.marketing_opt_in,
        advertisingOptIn: user.advertising_opt_in,
        whatsappEnabled: user.whatsapp_enabled,
        pushEnabled: user.push_enabled,
        termsAccepted: hasAcceptedTerms({ termsAcceptedAt: user.terms_accepted_at ?? null }),
        termsAcceptedAt: user.terms_accepted_at ?? null,
        termsVersion: user.terms_version ?? null,
      });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /me/restrictions — replace user_restrictions + user_cuisine_blocklist (NOVA-3859).
  // Each call replaces the full set for the authenticated user (parameterized + user-scoped).
  router.patch("/restrictions", requireAuth(deps), async (req, res, next) => {
    const { uid } = req as AuthRequest;
    const { restrictions, cuisineBlocklist } = req.body as {
      restrictions?: unknown;
      cuisineBlocklist?: unknown;
    };
    if (restrictions !== undefined && !Array.isArray(restrictions)) {
      res.status(422).json({ error: "restrictions must be an array" });
      return;
    }
    if (cuisineBlocklist !== undefined && !Array.isArray(cuisineBlocklist)) {
      res.status(422).json({ error: "cuisineBlocklist must be an array" });
      return;
    }
    try {
      const userResult = await query<{ user_id: number }>(
        `SELECT user_id FROM users WHERE firebase_uid = $1`,
        [uid]
      );
      if (!userResult.rows[0]) {
        res.status(404).json({ error: "user_not_found" });
        return;
      }
      const userId = userResult.rows[0].user_id;

      // unnest($2::text[]) inserts an array as multiple rows — static SQL, no interpolation.
      await withTransaction(async (client) => {
        if (Array.isArray(restrictions)) {
          await client.query(
            `DELETE FROM user_restrictions WHERE user_id = $1`,
            [userId]
          );
          if (restrictions.length > 0) {
            await client.query(
              `INSERT INTO user_restrictions (user_id, restriction)
               SELECT $1, unnest($2::text[])
               ON CONFLICT DO NOTHING`,
              [userId, restrictions as string[]]
            );
          }
        }
        if (Array.isArray(cuisineBlocklist)) {
          await client.query(
            `DELETE FROM user_cuisine_blocklist WHERE user_id = $1`,
            [userId]
          );
          if (cuisineBlocklist.length > 0) {
            await client.query(
              `INSERT INTO user_cuisine_blocklist (user_id, food_type)
               SELECT $1, unnest($2::text[])
               ON CONFLICT DO NOTHING`,
              [userId, cuisineBlocklist as string[]]
            );
          }
        }
      });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /me/interests — replace user interests tags (NOVA-3859).
  // Stores in users.interests column (typed array, not a separate table).
  router.patch("/interests", requireAuth(deps), async (req, res, next) => {
    const { uid } = req as AuthRequest;
    const { interests } = req.body as { interests?: unknown };
    if (!Array.isArray(interests)) {
      res.status(422).json({ error: "interests must be an array" });
      return;
    }
    try {
      await query(
        `UPDATE users SET interests = $2 WHERE firebase_uid = $1`,
        [uid, interests as string[]]
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // POST /me/consent — capture T&C acceptance (required) + marketing opt-in at account
  // creation (NOVA-3867). termsAccepted must be true; sending false is rejected 422.
  // Writes an append-only row to user_consent_log and stamps users.terms_accepted_at.
  // Uses hasAcceptedTerms from @novel/shared to verify the saved state.
  router.post("/consent", requireAuth(deps), async (req, res, next) => {
    const { uid } = req as AuthRequest;
    const { termsAccepted, marketingOptIn, advertisingOptIn, termsVersion } = req.body as {
      termsAccepted?: unknown;
      marketingOptIn?: unknown;
      advertisingOptIn?: unknown;
      termsVersion?: unknown;
    };

    if (termsAccepted !== true) {
      res.status(422).json({ error: "terms_required" });
      return;
    }
    if (typeof marketingOptIn !== "boolean") {
      res.status(422).json({ error: "marketingOptIn must be boolean" });
      return;
    }
    // Advertising opt-in (NOVA-311) is optional at signup; reject only a non-boolean.
    if (advertisingOptIn !== undefined && typeof advertisingOptIn !== "boolean") {
      res.status(422).json({ error: "advertisingOptIn must be boolean" });
      return;
    }
    if (termsVersion !== undefined && typeof termsVersion !== "string") {
      res.status(422).json({ error: "termsVersion must be a string" });
      return;
    }

    try {
      const userResult = await query<{ user_id: number }>(
        `SELECT user_id FROM users WHERE firebase_uid = $1`,
        [uid]
      );
      if (!userResult.rows[0]) {
        res.status(404).json({ error: "user_not_found" });
        return;
      }
      const userId = userResult.rows[0].user_id;
      const acceptedAt = new Date().toISOString();

      await withTransaction(async (client) => {
        await client.query(
          `UPDATE users
           SET terms_accepted_at = $2, terms_version = $3, marketing_opt_in = $4
           WHERE user_id = $1`,
          [userId, acceptedAt, termsVersion ?? null, marketingOptIn]
        );
        await client.query(
          `INSERT INTO user_consent_log
             (user_id, terms_accepted_at, terms_version, marketing_opt_in, change_source)
           VALUES ($1, $2, $3, $4, 'signup')`,
          [userId, acceptedAt, termsVersion ?? null, marketingOptIn]
        );
        // Advertising consent (NOVA-311): mirror the marketing write with a
        // separate append-only kind='advertising' row. marketing_opt_in is
        // NOT NULL in user_consent_log, so carry the marketing value onto the
        // advertising row too (unsubscribe.ts sets it the same way).
        if (typeof advertisingOptIn === "boolean") {
          await client.query(
            `UPDATE users SET advertising_opt_in = $2, advertising_opt_in_at = now()
             WHERE user_id = $1`,
            [userId, advertisingOptIn]
          );
          await client.query(
            `INSERT INTO user_consent_log
               (user_id, kind, marketing_opt_in, advertising_opt_in, change_source)
             VALUES ($1, 'advertising', $2, $3, 'signup')`,
            [userId, marketingOptIn, advertisingOptIn]
          );
        }
      });

      res.status(201).json({
        ok: true,
        termsAccepted: hasAcceptedTerms({ termsAcceptedAt: acceptedAt }),
        termsAcceptedAt: acceptedAt,
        marketingOptIn,
        ...(typeof advertisingOptIn === "boolean" ? { advertisingOptIn } : {}),
      });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /me/consent — update marketingOptIn and/or whatsappEnabled (NOVA-3870).
  // Extended (NOVA-3867): also writes to user_consent_log when marketingOptIn changes
  // and the user has already accepted T&C (change_source='profile').
  // Callers may send either or both fields; omitted fields are left unchanged.
  router.patch("/consent", requireAuth(deps), async (req, res, next) => {
    const { uid } = req as AuthRequest;
    const { marketingOptIn, advertisingOptIn, whatsappEnabled, pushEnabled } = req.body as {
      marketingOptIn?: unknown;
      advertisingOptIn?: unknown;
      whatsappEnabled?: unknown;
      pushEnabled?: unknown;
    };
    if (marketingOptIn !== undefined && typeof marketingOptIn !== "boolean") {
      res.status(422).json({ error: "marketingOptIn must be boolean" });
      return;
    }
    if (advertisingOptIn !== undefined && typeof advertisingOptIn !== "boolean") {
      res.status(422).json({ error: "advertisingOptIn must be boolean" });
      return;
    }
    if (whatsappEnabled !== undefined && typeof whatsappEnabled !== "boolean") {
      res.status(422).json({ error: "whatsappEnabled must be boolean" });
      return;
    }
    if (pushEnabled !== undefined && typeof pushEnabled !== "boolean") {
      res.status(422).json({ error: "pushEnabled must be boolean" });
      return;
    }
    try {
      const userResult = await query<{
        user_id: number;
        terms_accepted_at: string | null;
        terms_version: string | null;
        marketing_opt_in: boolean;
        advertising_opt_in: boolean;
      }>(
        `SELECT user_id, terms_accepted_at, terms_version, marketing_opt_in, advertising_opt_in
         FROM users WHERE firebase_uid = $1`,
        [uid]
      );
      if (!userResult.rows[0]) {
        res.status(404).json({ error: "user_not_found" });
        return;
      }
      const userId = userResult.rows[0].user_id;
      const termsAt = userResult.rows[0].terms_accepted_at ?? null;
      const termsVer = userResult.rows[0].terms_version ?? null;
      const currentMarketing = userResult.rows[0].marketing_opt_in ?? false;
      const currentAdvertising = userResult.rows[0].advertising_opt_in ?? false;

      await withTransaction(async (client) => {
        if (typeof marketingOptIn === "boolean") {
          await client.query(
            `UPDATE users SET marketing_opt_in = $2 WHERE user_id = $1`,
            [userId, marketingOptIn]
          );
          // Append to consent log only when terms have been accepted (profile edit path).
          if (termsAt) {
            await client.query(
              `INSERT INTO user_consent_log
                 (user_id, terms_accepted_at, terms_version, marketing_opt_in, change_source)
               VALUES ($1, $2, $3, $4, 'profile')`,
              [userId, termsAt, termsVer, marketingOptIn]
            );
          }
        }
        // Advertising consent (NOVA-311): mirror the marketing write. The column is
        // always refreshed (with its timestamp), but the append-only consent-log row
        // is written ONLY on an actual change (append-once-per-change). marketing_opt_in
        // is NOT NULL in user_consent_log, so carry the marketing value onto the row.
        if (typeof advertisingOptIn === "boolean") {
          await client.query(
            `UPDATE users SET advertising_opt_in = $2, advertising_opt_in_at = now()
             WHERE user_id = $1`,
            [userId, advertisingOptIn]
          );
          if (advertisingOptIn !== currentAdvertising) {
            await client.query(
              `INSERT INTO user_consent_log
                 (user_id, kind, marketing_opt_in, advertising_opt_in, change_source)
               VALUES ($1, 'advertising', $2, $3, 'profile')`,
              [userId, currentMarketing, advertisingOptIn]
            );
          }
        }
        if (typeof whatsappEnabled === "boolean") {
          await client.query(
            `INSERT INTO user_channel_prefs (user_id, whatsapp_enabled, updated_at)
             VALUES ($1, $2, now())
             ON CONFLICT (user_id) DO UPDATE
               SET whatsapp_enabled = EXCLUDED.whatsapp_enabled, updated_at = now()`,
            [userId, whatsappEnabled]
          );
        }
        // NOVA-313: push opt-in flag. Mirrors the whatsapp upsert so the toggle
        // works even before any push_subscriptions row exists. Does NOT register
        // a device token — that path is POST /me/push-subscriptions.
        if (typeof pushEnabled === "boolean") {
          await client.query(
            `INSERT INTO user_channel_prefs (user_id, push_enabled, updated_at)
             VALUES ($1, $2, now())
             ON CONFLICT (user_id) DO UPDATE
               SET push_enabled = EXCLUDED.push_enabled, updated_at = now()`,
            [userId, pushEnabled]
          );
        }
      });
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // POST /me/push-subscriptions — register (or refresh) a device FCM token and
  // flip push_enabled on (NOVA-313). Upsert on the unique fcm_token: a re-register
  // refreshes last_seen_at, clears revoked_at and re-points the row to the caller.
  // Then upsert the push_enabled pref (mirrors the whatsapp_enabled write). The
  // whole thing is transactional so the token + pref land atomically.
  const PushSubscribeBody = z.object({
    token: z.string().min(1).max(4096),
    userAgent: z.string().max(2048).optional(),
  });
  router.post("/push-subscriptions", requireAuth(deps), async (req, res, next) => {
    const parsed = PushSubscribeBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const { uid } = req as AuthRequest;
    const { token, userAgent } = parsed.data;
    try {
      const userResult = await query<{ user_id: number }>(
        `SELECT user_id FROM users WHERE firebase_uid = $1`,
        [uid]
      );
      if (!userResult.rows[0]) {
        res.status(404).json({ error: "user_not_found" });
        return;
      }
      const userId = userResult.rows[0].user_id;

      await withTransaction(async (client) => {
        await client.query(
          `INSERT INTO push_subscriptions (user_id, fcm_token, user_agent)
           VALUES ($1, $2, $3)
           ON CONFLICT (fcm_token) DO UPDATE
             SET last_seen_at = now(),
                 revoked_at   = NULL,
                 user_id      = EXCLUDED.user_id,
                 user_agent   = EXCLUDED.user_agent`,
          [userId, token, userAgent ?? null]
        );
        await client.query(
          `INSERT INTO user_channel_prefs (user_id, push_enabled, updated_at)
           VALUES ($1, TRUE, now())
           ON CONFLICT (user_id) DO UPDATE
             SET push_enabled = TRUE, updated_at = now()`,
          [userId]
        );
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /me/push-subscriptions — revoke a device token (or every active token
  // when none is given), then flip push_enabled off if no active token remains
  // (NOVA-313). No hard delete (§24.2): revoke = stamp revoked_at.
  const PushUnsubscribeBody = z.object({
    token: z.string().min(1).max(4096).optional(),
  });
  router.delete("/push-subscriptions", requireAuth(deps), async (req, res, next) => {
    const parsed = PushUnsubscribeBody.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const { uid } = req as AuthRequest;
    const { token } = parsed.data;
    try {
      const userResult = await query<{ user_id: number }>(
        `SELECT user_id FROM users WHERE firebase_uid = $1`,
        [uid]
      );
      if (!userResult.rows[0]) {
        res.status(404).json({ error: "user_not_found" });
        return;
      }
      const userId = userResult.rows[0].user_id;

      await withTransaction(async (client) => {
        if (token) {
          await client.query(
            `UPDATE push_subscriptions SET revoked_at = now()
             WHERE user_id = $1 AND fcm_token = $2 AND revoked_at IS NULL`,
            [userId, token]
          );
        } else {
          await client.query(
            `UPDATE push_subscriptions SET revoked_at = now()
             WHERE user_id = $1 AND revoked_at IS NULL`,
            [userId]
          );
        }
        const remaining = await client.query(
          `SELECT 1 FROM push_subscriptions
           WHERE user_id = $1 AND revoked_at IS NULL LIMIT 1`,
          [userId]
        );
        if ((remaining.rowCount ?? 0) === 0) {
          // No active devices left → the user can receive no push, so clear the
          // pref. Plain UPDATE (the prefs row exists once a token was ever set).
          await client.query(
            `UPDATE user_channel_prefs SET push_enabled = FALSE, updated_at = now()
             WHERE user_id = $1`,
            [userId]
          );
        }
      });

      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // GET /me/taste-profile — current taste axes for the profile scale editor (NOVA-3864).
  router.get("/taste-profile", requireAuth(deps), async (req, res, next) => {
    const { uid } = req as AuthRequest;
    try {
      const userResult = await query<{ user_id: number }>(
        `SELECT user_id FROM users WHERE firebase_uid = $1`,
        [uid]
      );
      if (!userResult.rows[0]) {
        res.status(404).json({ error: "user_not_found" });
        return;
      }
      const profile = await query<{
        axis_active_calm: number;
        axis_handson_spectator: number;
        axis_novelty_comfort: number;
        axis_heady_sensory: number;
        axis_lively_intimate: number;
        category_vector: Record<string, number> | null;
        preferred_occasion: string | null;
        preferred_theme_tags: string[] | null;
      }>(
        `SELECT axis_active_calm, axis_handson_spectator, axis_novelty_comfort,
                axis_heady_sensory, axis_lively_intimate, category_vector,
                preferred_occasion, preferred_theme_tags
         FROM user_taste_profile WHERE user_id = $1`,
        [userResult.rows[0].user_id]
      );
      if (!profile.rows[0]) {
        res.status(404).json({ error: "taste_profile_not_found" });
        return;
      }
      res.json(profile.rows[0]);
    } catch (err) {
      next(err);
    }
  });

  // PATCH /me/taste-profile — the profile scale editor adjusts ONLY the 5 axes.
  // The row was created by the mandatory onboarding POST /quiz and is never
  // deleted (hard rail §24.2), so this is a plain UPDATE; category vector,
  // occasion and theme preferences are left untouched.
  const TasteProfilePatch = z.object({ axes: TasteAxes });
  router.patch("/taste-profile", requireAuth(deps), async (req, res, next) => {
    const parsed = TasteProfilePatch.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const { uid } = req as AuthRequest;
    const { axes } = parsed.data;
    try {
      const userResult = await query<{ user_id: number }>(
        `SELECT user_id FROM users WHERE firebase_uid = $1`,
        [uid]
      );
      if (!userResult.rows[0]) {
        res.status(404).json({ error: "user_not_found" });
        return;
      }
      const updated = await query(
        `UPDATE user_taste_profile SET
           axis_active_calm       = $2,
           axis_handson_spectator = $3,
           axis_novelty_comfort   = $4,
           axis_heady_sensory     = $5,
           axis_lively_intimate   = $6,
           updated_at             = now()
         WHERE user_id = $1`,
        [
          userResult.rows[0].user_id,
          axes.active_calm,
          axes.handson_spectator,
          axes.novelty_comfort,
          axes.heady_sensory,
          axes.lively_intimate
        ]
      );
      if (updated.rowCount === 0) {
        res.status(404).json({ error: "taste_profile_not_found" });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // GET /me/export — GDPR data export (NOVA-22). Returns a single JSON document
  // with everything we hold about the caller. Every query below is parameterized
  // and scoped to the caller's own user_id; there is no path to another user's
  // data. Read-only — no row is created, mutated, or deleted.
  router.get("/export", requireAuth(deps), async (req, res, next) => {
    const { uid } = req as AuthRequest;
    try {
      const userResult = await query<{
        user_id: number;
        firebase_uid: string;
        first_name: string | null;
        last_name: string | null;
        email: string | null;
        phone_verified: boolean;
        home_address: string | null;
        home_lat: number | null;
        home_lng: number | null;
        language: string;
        created_at: string;
        anonymized_at: string | null;
      }>(
        `SELECT user_id, firebase_uid, first_name, last_name, email, phone_verified,
                home_address, home_lat, home_lng, language, created_at, anonymized_at
         FROM users WHERE firebase_uid = $1`,
        [uid]
      );
      const user = userResult.rows[0];
      if (!user) {
        res.status(404).json({ error: "user_not_found" });
        return;
      }
      const userId = user.user_id;

      // Quiz / taste data (preferences + dietary + cuisine blocklist).
      const taste = await query(
        `SELECT axis_active_calm, axis_handson_spectator, axis_novelty_comfort,
                axis_heady_sensory, axis_lively_intimate, category_vector,
                preferred_occasion, preferred_theme_tags, updated_at
         FROM user_taste_profile WHERE user_id = $1`,
        [userId]
      );
      const restrictions = await query<{ restriction: string }>(
        `SELECT restriction FROM user_restrictions WHERE user_id = $1 ORDER BY restriction`,
        [userId]
      );
      const cuisineBlocklist = await query<{ food_type: string }>(
        `SELECT food_type FROM user_cuisine_blocklist WHERE user_id = $1 ORDER BY food_type`,
        [userId]
      );
      const history = await query(
        `SELECT entity_type, entity_id, category, done_at, booking_seq
         FROM user_experience_history WHERE user_id = $1 ORDER BY done_at`,
        [userId]
      );

      // Bookings + their slots (slots joined via user-owned bookings only).
      const bookings = await query(
        `SELECT booking_id, booking_seq, type, group_size, budget_tier, date,
                start_time_pref, occasion, theme_id, language,
                accessibility_needs, notes, status, created_at, anonymized_at
         FROM bookings WHERE user_id = $1 ORDER BY created_at`,
        [userId]
      );
      const slots = await query(
        `SELECT s.booking_id, s.slot_id, s.slot_type,
                s.chosen_category, s.confirmed_time, s.slot_status
         FROM booking_slots s
         JOIN bookings b ON b.booking_id = s.booking_id
         WHERE b.user_id = $1
         ORDER BY s.booking_id, s.slot_id`,
        [userId]
      );

      // Post-experience reviews the user wrote.
      const reviews = await query(
        `SELECT review_id, booking_id, rating, comment, language, created_at
         FROM experience_review WHERE user_id = $1 ORDER BY created_at`,
        [userId]
      );

      // Billing references (append-only ledger). Financial records are RETAINED
      // (legal-obligation basis) and excluded from anonymization, but the user is
      // entitled to a copy under Art. 15.
      const billing = await query(
        `SELECT id, booking_id, type, amount_eur, provider_ref, created_at
         FROM billing_ledger WHERE user_id = $1 ORDER BY created_at`,
        [userId]
      );

      res.json({
        exportedAt: new Date().toISOString(),
        format: "novel-experience/gdpr-export-v1",
        user: user,
        tasteProfile: taste.rows[0] ?? null,
        restrictions: restrictions.rows.map((r) => r.restriction),
        cuisineBlocklist: cuisineBlocklist.rows.map((r) => r.food_type),
        experienceHistory: history.rows,
        bookings: bookings.rows,
        bookingSlots: slots.rows,
        reviews: reviews.rows,
        billing: billing.rows
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
