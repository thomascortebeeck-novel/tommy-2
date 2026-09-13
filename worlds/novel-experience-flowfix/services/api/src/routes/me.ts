/**
 * GET /me              — upsert user by firebase_uid, return identity + taste profile status.
 * GET /me/taste-profile — current taste axes for the profile scale editor.
 * PATCH /me/taste-profile — update the 5 axes (profile editor); tasteProfileDone stays true.
 * GET /me/export       — NOVA-22 GDPR Art. 15/20 data export.
 */
import express, { Router, type IRouter } from "express";
import { query, withTransaction, pushSubscriptions } from "@novel/db";
import { z } from "zod";
import { TasteAxes, hasAcceptedTerms } from "@novel/shared";
import type { AppDeps } from "../app.js";
import { requireAuth, type AuthRequest } from "./middleware.js";
import {
  enqueueVerificationEmail,
  syncVerificationStatus,
} from "../lib/email-verification.js";
import {
  ensureUserRow,
  sendNewUserSignupEmails,
  verificationDeps,
  poolQuery,
} from "../lib/ensure-user.js";
import { createMediaStorage, type MediaStorage } from "../lib/mediaStorage.js";
import {
  OTP_TTL_MIN,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_S,
  OTP_DAILY_CAP,
  generateOtpCode,
  hashOtpCode,
  otpMessageBody,
} from "../lib/phone-otp.js";

export function meRouter(deps: AppDeps, storage: MediaStorage = createMediaStorage()): IRouter {
  const router = Router();

  router.get("/", requireAuth(deps), async (req, res, next) => {
    const { uid, userEmail, userName } = req as AuthRequest;
    try {
      // Upsert user (shared with POST /quiz and PATCH /me/phone since the
      // 2026-07-18 onboarding regression — see lib/ensure-user.ts).
      const user = await ensureUserRow(poolQuery, { uid, email: userEmail, name: userName });

      // First-signup mails (account_created lifecycle + branded verification,
      // NOVA-316) fire only when THIS call created the row. Never throws.
      if (user.isNew) {
        await sendNewUserSignupEmails(deps, {
          userId: user.userId,
          uid,
          email: userEmail,
          firstName: userName ?? null,
          language: user.language,
          emailVerified: (req as AuthRequest).emailVerified,
        });
      }

      // NOVA-316 (final review Finding 1): reconcile the DB mirror when the
      // token claim has already flipped true but our column hasn't caught up.
      // This is the dominant mobile path: the verify link is opened signed-out
      // (phone mail app / different browser) so applyActionCode flips Firebase
      // but there is no session for POST /me/email-verified to ride along on,
      // and the column would otherwise stay NULL forever.
      //
      // The claim is only a HINT that it's worth looking — never the authority.
      // syncVerificationStatus is still the one place that writes the column,
      // gated on its own getUser() re-read, so a forged claim writes nothing.
      // Only fires in the stale window (claim true, column null), so there is
      // no added Identity Toolkit call on the common path. Wrapped so a sync
      // failure can never block or fail GET /me.
      let emailVerified = user.emailVerifiedAt !== null;
      const { emailVerified: claimVerified } = req as AuthRequest;
      if (claimVerified === true && !emailVerified) {
        try {
          emailVerified = await syncVerificationStatus(verificationDeps(), uid);
        } catch (syncErr) {
          console.error("[me] verification reconcile failed", syncErr);
        }
      }

      // Check if taste profile done
      const profileResult = await query<{ user_id: number }>(
        `SELECT user_id FROM user_taste_profile WHERE user_id = $1`,
        [user.userId]
      );

      res.json({
        uid,
        userId: user.userId,
        email: userEmail,
        name: userName,
        language: user.language,
        tasteProfileDone: (profileResult.rowCount ?? 0) > 0,
        termsAccepted: hasAcceptedTerms({ termsAcceptedAt: user.termsAcceptedAt ?? null }),
        // WhatsApp OTP (2026-07-20): OnboardingGuard gates on this when
        // VITE_REQUIRE_PHONE_VERIFY is on (web build flag).
        phoneVerified: user.phoneVerified,
        // Avatar (spec G3): navbar/profile render it, initials fallback on null.
        avatarUrl: user.avatarUrl,
        // NOVA-316: authoritative from the DB column (reconciled above when the
        // claim outran it), NEVER the raw token claim — the ID token's
        // emailVerified stays cached for up to an hour after the user actually
        // verifies, so trusting it directly here would under-report.
        emailVerified,
        // Piggybacked on the /me every logged-in user already fetches, so the
        // ImpersonationBar (mounted globally) never needs its own probe: a
        // dedicated /admin/check call for every non-admin visitor returned 403,
        // which React Query treats as an error state it keeps retrying on every
        // window focus — pure console noise for ~all production traffic.
        isAdmin: deps.adminUids.includes(uid),
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /me/email-verified — called by the web /verify-email page right after
   * applyActionCode succeeds. Carries NO body: it is a signal to go look, not a
   * claim to trust. The API re-reads Firebase itself (NOVA-316).
   */
  router.post("/email-verified", requireAuth(deps), async (req, res, next) => {
    const { uid } = req as AuthRequest;
    try {
      const verified = await syncVerificationStatus(verificationDeps(), uid);
      res.json({ emailVerified: verified });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /me/resend-verification — the banner's Resend button.
   *
   * Rate limited by COUNTING ROWS, not in-process state: the API runs multiple
   * Cloud Run instances, so memory-based counters would not hold. 1 per 60s and
   * 5 per day per user, which is enough to recover from a spam-foldered mail and
   * not enough to weaponise the endpoint against an address.
   *
   * The count-then-insert is a classic TOCTOU race: without a lock, concurrent
   * requests (double-click, retry storm, scripted burst) all read the same
   * stale counts before any of them commit, so multiple sends slip through
   * inside the same 60s window and past the 5/day cap. `SELECT ... FOR UPDATE`
   * on the user row inside a transaction serializes concurrent resends for
   * this one user, so the count below can never be stale.
   */
  router.post("/resend-verification", requireAuth(deps), async (req, res, next) => {
    const { uid, userEmail, userName } = req as AuthRequest;
    try {
      const outcome = await withTransaction(async (client) => {
        const userResult = await client.query<{
          user_id: number;
          language: string;
          email_verified_at: string | null;
        }>(
          `SELECT user_id, language, email_verified_at FROM users WHERE firebase_uid = $1 FOR UPDATE`,
          [uid]
        );
        const user = userResult.rows[0];
        if (!user) return { kind: "not_found" as const };

        // Already done, or no address to send to: succeed quietly rather than error.
        if (user.email_verified_at !== null || !userEmail) return { kind: "noop" as const };

        const limitResult = await client.query<{ recent: string; today: string }>(
          `SELECT
             count(*) FILTER (WHERE created_at > now() - interval '60 seconds') AS recent,
             count(*) FILTER (WHERE created_at > now() - interval '1 day')      AS today
           FROM email_messages
          WHERE user_id = $1 AND template_key = 'email_verification'`,
          [user.user_id]
        );
        const limits = limitResult.rows[0];
        if (limits && (Number(limits.recent) > 0 || Number(limits.today) >= 5)) {
          return { kind: "rate_limited" as const };
        }

        // Bind VerificationDeps.query to THIS transaction's client (same adapter
        // shape as dbQuery above), not the pool — the enqueue's INSERT must run
        // on the connection holding the FOR UPDATE lock so it's covered by the
        // same commit/rollback and the lock actually serializes it.
        const txQuery = <T>(sql: string, params?: unknown[]): Promise<{ rows: T[]; rowCount: number | null }> =>
          client.query(sql, params) as unknown as Promise<{ rows: T[]; rowCount: number | null }>;

        await enqueueVerificationEmail(
          { ...verificationDeps(), query: txQuery },
          {
            userId: user.user_id,
            uid,
            email: userEmail,
            firstName: userName ?? null,
            lang: user.language === "nl" ? "nl" : "en",
          }
        );
        return { kind: "sent" as const };
      });

      if (outcome.kind === "not_found") {
        res.status(404).json({ error: "user_not_found" });
        return;
      }
      if (outcome.kind === "rate_limited") {
        res.status(429).json({ error: "rate_limited" });
        return;
      }
      res.status(202).json({});
    } catch (err) {
      next(err);
    }
  });

  // PATCH /me — update editable profile fields (NOVA-3859).
  // Always sets all 5 columns; null = clear the field. Frontend sends the full
  // form so every field is always present. Static SQL — no interpolation.
  router.patch("/", requireAuth(deps), async (req, res, next) => {
    const { uid } = req as AuthRequest;
    // F9: validate the body. Previously these 5 columns were written raw, so a
    // malformed `dob` 500'd (the NULLIF(...)::date cast threw) and `phone`
    // bypassed the E.164 check enforced on PATCH /me/phone.
    const parsed = z
      .object({
        firstName: z.string().max(120).nullish(),
        lastName: z.string().max(120).nullish(),
        phone: z.string().max(40).nullish(),
        dob: z.string().max(20).nullish(),
        city: z.string().max(120).nullish(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: "invalid_profile" });
      return;
    }
    const { firstName, lastName, phone, dob, city } = parsed.data;

    // phone: normalise + E.164 check, mirroring PATCH /me/phone (empty = clear).
    let phoneNorm: string | null = null;
    if (phone != null && phone !== "") {
      phoneNorm = phone.replace(/[\s()\-.]/g, "");
      if (!/^\+?[0-9]{8,15}$/.test(phoneNorm)) {
        res.status(422).json({ error: "invalid_phone" });
        return;
      }
    }
    // dob: must be a real YYYY-MM-DD date, else the ::date cast used to 500.
    if (dob != null && dob !== "" && (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || Number.isNaN(Date.parse(dob)))) {
      res.status(422).json({ error: "invalid_dob" });
      return;
    }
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
          phoneNorm,
          dob ?? null,
          city ?? null,
        ]
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /me/address — set ONLY the home-address trio (booking funnel,
  // operator 2026-07-22). Separate from PATCH / for the same reason as /phone:
  // that route rewrites all five profile columns, and saving an address must
  // never null someone's name. Coords are optional as a PAIR — the no-Places
  // fallback submits address text only, and distance matching then keeps its
  // Antwerp-center default. Parameterized; user-scoped.
  router.patch("/address", requireAuth(deps), async (req, res, next) => {
    const { uid } = req as AuthRequest;
    const body = req.body as { homeAddress?: unknown; homeLat?: unknown; homeLng?: unknown };
    const address = typeof body.homeAddress === "string" ? body.homeAddress.trim() : "";
    const lat = body.homeLat ?? null;
    const lng = body.homeLng ?? null;
    const latOk = lat === null || (typeof lat === "number" && Number.isFinite(lat) && Math.abs(lat) <= 90);
    const lngOk = lng === null || (typeof lng === "number" && Number.isFinite(lng) && Math.abs(lng) <= 180);
    const pairOk = (lat === null) === (lng === null);
    if (address.length === 0 || address.length > 300 || !latOk || !lngOk || !pairOk) {
      res.status(422).json({ error: "validation" });
      return;
    }
    try {
      await query(
        `UPDATE users SET home_address = $2, home_lat = $3, home_lng = $4
          WHERE firebase_uid = $1`,
        [uid, address, lat, lng]
      );
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // GET /me/notifications — the navbar bell's feed (operator 2026-07-22).
  // The push outbox is already per-user, so its SENT rows ARE the notification
  // history — no separate feed table. Unread state lives client-side (a
  // localStorage last-seen marker), so this stays read-only and migration-free.
  router.get("/notifications", requireAuth(deps), async (req, res, next) => {
    const { uid } = req as AuthRequest;
    try {
      const result = await query<{
        id: number;
        title: string;
        body: string;
        deep_link: string | null;
        kind: string;
        sent_at: string;
      }>(
        `SELECT p.id, p.title, p.body, p.deep_link, p.kind, p.sent_at
           FROM push_messages p
           JOIN users u ON u.user_id = p.user_id
          WHERE u.firebase_uid = $1 AND p.delivery_status = 'sent'
          ORDER BY p.sent_at DESC
          LIMIT 20`,
        [uid]
      );
      res.json({
        notifications: result.rows.map((r) => ({
          id: Number(r.id),
          title: r.title,
          body: r.body,
          deepLink: r.deep_link,
          kind: r.kind,
          sentAt: r.sent_at,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /me/phone — set ONLY the phone number. Mandatory at onboarding; kept
  // separate from PATCH / (which rewrites all 5 profile columns) so capturing the
  // phone never nulls the name/dob/city set elsewhere. Parameterized; user-scoped.
  router.patch("/phone", requireAuth(deps), async (req, res, next) => {
    const { uid, userEmail, userName, emailVerified } = req as AuthRequest;
    const raw = (req.body as { phone?: unknown }).phone;
    const digits = (typeof raw === "string" ? raw : "").replace(/[\s()\-.]/g, "");
    // E.164-ish: optional leading +, 8–15 digits. WhatsApp delivery needs a real number.
    if (!/^\+?[0-9]{8,15}$/.test(digits)) {
      res.status(422).json({ error: "invalid_phone" });
      return;
    }
    try {
      // Provision-or-fetch the row first. This used to be a blind UPDATE by
      // firebase_uid: with no users row yet (GET /me never succeeded) it
      // matched zero rows, returned ok, and the number was silently lost
      // (2026-07-18 prod onboarding regression).
      const user = await ensureUserRow(poolQuery, { uid, email: userEmail, name: userName });
      await query(`UPDATE users SET phone = $2 WHERE user_id = $1`, [user.userId, digits]);
      if (user.isNew) {
        await sendNewUserSignupEmails(deps, {
          userId: user.userId,
          uid,
          email: userEmail,
          firstName: userName ?? null,
          language: user.language,
          emailVerified,
        });
      }
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  // ── WhatsApp phone verification (OTP, 2026-07-20) ──────────────────────────
  // POST /me/phone/verify-start — send a 6-digit code over WhatsApp to the
  // phone saved by PATCH /me/phone. One phone_otp_codes row per user, upserted
  // per send; SHA-256 hash only. Row-count rate limiting (multi-instance safe,
  // mirrors /me/resend-verification): 1 send per 60s, 8 per day.
  router.post("/phone/verify-start", requireAuth(deps), async (req, res, next) => {
    const { uid, userEmail, userName } = req as AuthRequest;
    try {
      const ensured = await ensureUserRow(poolQuery, { uid, email: userEmail, name: userName });
      if (ensured.phoneVerified) {
        res.json({ ok: true, alreadyVerified: true });
        return;
      }
      const userRow = await query<{ phone: string | null; language: string }>(
        `SELECT phone, language FROM users WHERE user_id = $1`,
        [ensured.userId]
      );
      const phone = userRow.rows[0]?.phone;
      if (!phone) {
        res.status(422).json({ error: "no_phone" });
        return;
      }

      const code = generateOtpCode();
      const outcome = await withTransaction(async (client) => {
        const existing = await client.query<{
          last_sent_at: string;
          sends_today: number;
          sends_day: string;
        }>(
          `SELECT last_sent_at, sends_today, sends_day::text FROM phone_otp_codes
            WHERE user_id = $1 FOR UPDATE`,
          [ensured.userId]
        );
        const row = existing.rows[0];
        if (row) {
          const sinceMs = Date.now() - new Date(row.last_sent_at).getTime();
          if (sinceMs < OTP_RESEND_COOLDOWN_S * 1000) {
            return {
              kind: "cooldown" as const,
              retryAfterSec: Math.ceil((OTP_RESEND_COOLDOWN_S * 1000 - sinceMs) / 1000),
            };
          }
          const today = new Date().toISOString().slice(0, 10);
          if (row.sends_day.slice(0, 10) === today && row.sends_today >= OTP_DAILY_CAP) {
            return { kind: "daily_cap" as const };
          }
        }
        await client.query(
          `INSERT INTO phone_otp_codes
             (user_id, code_hash, phone, expires_at, attempts, last_sent_at, sends_today, sends_day)
           VALUES ($1, $2, $3, now() + make_interval(mins => $4), 0, now(), 1, CURRENT_DATE)
           ON CONFLICT (user_id) DO UPDATE SET
             code_hash    = EXCLUDED.code_hash,
             phone        = EXCLUDED.phone,
             expires_at   = EXCLUDED.expires_at,
             attempts     = 0,
             last_sent_at = now(),
             sends_today  = CASE WHEN phone_otp_codes.sends_day = CURRENT_DATE
                                 THEN phone_otp_codes.sends_today + 1 ELSE 1 END,
             sends_day    = CURRENT_DATE`,
          [ensured.userId, hashOtpCode(code), phone, OTP_TTL_MIN]
        );
        return { kind: "created" as const };
      });

      if (outcome.kind === "cooldown") {
        res.status(429).json({ error: "rate_limited", retryAfterSec: outcome.retryAfterSec });
        return;
      }
      if (outcome.kind === "daily_cap") {
        res.status(429).json({ error: "daily_cap" });
        return;
      }

      // Send AFTER the row is committed. Without a configured sender (local
      // capture/dev) the code still exists in the DB for manual testing.
      if (!deps.sendWhatsApp && !deps.sendWhatsAppTemplate) {
        res.status(202).json({ ok: true, sent: false });
        return;
      }
      const lang = userRow.rows[0]?.language === "nl" ? "nl" as const : "en" as const;
      // Template first: it's the ONLY path Meta allows for a first-contact
      // recipient (outside the 24h session window — where every brand-new
      // onboarding OTP starts). Plain text is the fallback for whatever
      // window it does work in (e.g. re-verification after messaging Cas).
      const messageId =
        deps.sendWhatsAppTemplate && deps.whatsappOtpTemplate
          ? await deps.sendWhatsAppTemplate(
              phone,
              deps.whatsappOtpTemplate.name,
              lang === "nl" ? deps.whatsappOtpTemplate.langNl : deps.whatsappOtpTemplate.langEn,
              code,
            )
          : await deps.sendWhatsApp!(phone, otpMessageBody(code, lang));
      if (messageId === null) {
        // Meta refused (typically: no Authentication template approved yet and
        // the user is outside the 24h service window). Surface it honestly so
        // the UI can tell the user to message Cas first / try again.
        res.status(502).json({ error: "send_failed" });
        return;
      }
      res.status(202).json({ ok: true, sent: true });
    } catch (err) {
      next(err);
    }
  });

  // POST /me/phone/verify-check — compare the submitted code, flip
  // users.phone_verified on match. FOR UPDATE serializes concurrent guesses so
  // the attempts counter can never be raced past OTP_MAX_ATTEMPTS.
  router.post("/phone/verify-check", requireAuth(deps), async (req, res, next) => {
    const { uid, userEmail, userName } = req as AuthRequest;
    const raw = (req.body as { code?: unknown }).code;
    const code = typeof raw === "string" ? raw.trim() : "";
    if (!/^[0-9]{6}$/.test(code)) {
      res.status(422).json({ error: "invalid_code_format" });
      return;
    }
    try {
      const ensured = await ensureUserRow(poolQuery, { uid, email: userEmail, name: userName });
      if (ensured.phoneVerified) {
        res.json({ ok: true, phoneVerified: true });
        return;
      }
      const outcome = await withTransaction(async (client) => {
        const rowResult = await client.query<{
          code_hash: string;
          expires_at: string;
          attempts: number;
        }>(
          `SELECT code_hash, expires_at, attempts FROM phone_otp_codes
            WHERE user_id = $1 FOR UPDATE`,
          [ensured.userId]
        );
        const row = rowResult.rows[0];
        if (!row) return { kind: "no_code" as const };
        if (row.attempts >= OTP_MAX_ATTEMPTS) return { kind: "too_many" as const };
        if (new Date(row.expires_at).getTime() < Date.now()) return { kind: "expired" as const };

        await client.query(
          `UPDATE phone_otp_codes SET attempts = attempts + 1 WHERE user_id = $1`,
          [ensured.userId]
        );
        if (row.code_hash !== hashOtpCode(code)) {
          return {
            kind: "wrong" as const,
            attemptsLeft: Math.max(0, OTP_MAX_ATTEMPTS - row.attempts - 1),
          };
        }
        await client.query(
          `UPDATE users SET phone_verified = TRUE WHERE user_id = $1`,
          [ensured.userId]
        );
        return { kind: "verified" as const };
      });

      if (outcome.kind === "no_code") {
        res.status(422).json({ error: "no_code" });
      } else if (outcome.kind === "expired") {
        res.status(422).json({ error: "expired" });
      } else if (outcome.kind === "too_many") {
        res.status(429).json({ error: "too_many_attempts" });
      } else if (outcome.kind === "wrong") {
        res.status(422).json({ error: "wrong_code", attemptsLeft: outcome.attemptsLeft });
      } else {
        res.json({ ok: true, phoneVerified: true });
      }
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
        home_address: string | null;
        home_lat: number | null;
        home_lng: number | null;
        created_at: string;
        marketing_opt_in: boolean;
        advertising_opt_in: boolean;
        terms_accepted_at: string | null;
        terms_version: string | null;
        avatar_url: string | null;
        whatsapp_enabled: boolean;
        push_enabled: boolean;
      }>(
        `SELECT u.user_id, u.first_name, u.last_name, u.email, u.phone, u.dob, u.city,
                u.interests, u.home_address, u.home_lat, u.home_lng, u.created_at,
                u.marketing_opt_in, u.advertising_opt_in,
                u.terms_accepted_at, u.terms_version, u.avatar_url,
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

      const [statsResult, tasteResult, restrictionsResult, cuisineResult, venuesResult] = await Promise.all([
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
        // Dashboard stat (operator 2026-07-22): distinct hidden venues actually
        // visited — completed bookings only, so a cancelled match never counts.
        query<{ venues: string }>(
          `SELECT count(DISTINCT s.slot_type || ':' || s.matched_entity_id) AS venues
             FROM booking_slots s
             JOIN bookings b ON b.booking_id = s.booking_id
            WHERE b.user_id = $1 AND b.status = 'completed'
              AND s.matched_entity_id IS NOT NULL`,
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
        // Avatar (spec G3) — null = initials fallback.
        avatarUrl: user.avatar_url,
        interests: user.interests ?? [],
        // Booking-form prefill (operator 2026-07-22): the saved home address.
        homeAddress: user.home_address,
        homeLat: user.home_lat,
        homeLng: user.home_lng,
        tasteProfileDone: (tasteResult.rowCount ?? 0) > 0,
        // Dashboard (operator 2026-07-22): member-since + venues-visited.
        memberSince: user.created_at,
        stats: {
          planned: parseInt(stats.planned, 10),
          saved: 0,
          past: parseInt(stats.past, 10),
          venuesVisited: parseInt(venuesResult.rows[0]?.venues ?? "0", 10),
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

  /**
   * POST /me/avatar — raw-body avatar upload (spec G3, operator 2026-07-23).
   * image/jpeg|png, ≤5 MB. Stored under <env>/avatars/<uuid>.<ext> (public,
   * unguessable name — the URL is the only handle; old avatars are simply
   * abandoned, never deleted from the bucket). Size/type checks only — no
   * image re-encoding (sharp is not a dependency; spec allows).
   */
  router.post(
    "/avatar",
    requireAuth(deps),
    express.raw({ type: ["image/jpeg", "image/png"], limit: "5mb" }),
    async (req, res, next) => {
      const { uid } = req as AuthRequest;
      try {
        const mime = (req.headers["content-type"] ?? "").split(";")[0]!.trim();
        if (mime !== "image/jpeg" && mime !== "image/png") {
          res.status(415).json({ error: "unsupported_media_type", allowed: ["image/jpeg", "image/png"] });
          return;
        }
        const buf = req.body as Buffer;
        if (!Buffer.isBuffer(buf) || buf.length === 0) {
          res.status(422).json({ error: "empty_body" });
          return;
        }
        if (buf.length > 5 * 1024 * 1024) {
          res.status(413).json({ error: "too_large", limitBytes: 5 * 1024 * 1024 });
          return;
        }

        const stored = await storage.save(buf, mime, "avatars");
        const upd = await query<{ user_id: number }>(
          `UPDATE users SET avatar_url = $2 WHERE firebase_uid = $1 RETURNING user_id`,
          [uid, stored.url],
        );
        if ((upd.rowCount ?? 0) === 0) {
          res.status(404).json({ error: "user_not_found" });
          return;
        }
        res.status(201).json({ avatarUrl: stored.url });
      } catch (err) {
        next(err);
      }
    },
  );

  /**
   * GET /me/purchases — purchase history (spec G3): gift vouchers the user
   * BOUGHT (paid or still pending) + booking service-fee ledger rows, newest
   * first. Read-only union; amounts come back as strings from NUMERIC.
   */
  router.get("/purchases", requireAuth(deps), async (req, res, next) => {
    const { uid } = req as AuthRequest;
    try {
      const result = await query<{
        kind: string;
        label: string;
        amount_eur: string;
        status: string;
        booking_id: number | null;
        created_at: string;
      }>(
        `SELECT * FROM (
           SELECT 'voucher' AS kind,
                  v.code AS label,
                  v.amount_eur::text AS amount_eur,
                  CASE
                    WHEN v.redeemed_at IS NOT NULL THEN 'redeemed'
                    WHEN v.paid_at IS NOT NULL THEN 'paid'
                    ELSE 'pending'
                  END AS status,
                  NULL::bigint AS booking_id,
                  v.created_at
             FROM vouchers v
             JOIN users u ON u.user_id = v.buyer_user_id
            WHERE u.firebase_uid = $1
           UNION ALL
           SELECT 'booking_fee' AS kind,
                  l.type AS label,
                  l.amount_eur::text AS amount_eur,
                  l.type AS status,
                  l.booking_id,
                  l.created_at
             FROM billing_ledger l
             JOIN users u ON u.user_id = l.user_id
            WHERE u.firebase_uid = $1
         ) p
         ORDER BY p.created_at DESC
         LIMIT 50`,
        [uid],
      );
      res.json({
        purchases: result.rows.map((r) => ({
          kind: r.kind,
          label: r.label,
          amountEur: r.amount_eur,
          status: r.status,
          bookingId: r.booking_id,
          createdAt: r.created_at,
        })),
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
      // Wave 2 (review A5/A6): a profile-restriction change may have broken an
      // already-matched booking — enqueue a post-booking revalidation for this
      // user. Fire-and-forget: an enqueue failure is logged and NEVER fails the
      // write.
      if (Array.isArray(restrictions) || Array.isArray(cuisineBlocklist)) {
        try {
          deps.dispatchRevalidate?.({ trigger: "user", userId });
        } catch (e) {
          console.error(`[me] revalidate enqueue failed for user ${userId}:`, e);
        }
      }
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
        await pushSubscriptions.upsert(client, {
          userId,
          fcmToken: token,
          userAgent: userAgent ?? null,
        });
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
          await pushSubscriptions.revokeByToken(client, userId, token);
        } else {
          await pushSubscriptions.revokeAllForUser(client, userId);
        }
        if (!(await pushSubscriptions.hasActive(client, userId))) {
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
