/**
 * POST /bookings — create booking with validation.
 * GET  /bookings/:id — user-scoped booking detail.
 * POST /bookings/:id/cancel — user self-service cancellation (NOVA-656).
 * POST /bookings/:id/reschedule — cancel-and-rebook self-service (NOVA-656).
 */
import { Router, type IRouter } from "express";
import { query, withTransaction } from "@novel/db";
import { BookingCreate, ExperienceReviewSubmission, telemetry, hasAcceptedTerms } from "@novel/shared";
import { notifySlack } from "../lib/notifySlack.js";
import { MIN_LEAD_DAYS, ALLOWED_WEEKDAYS, isE2ETestMode } from "@novel/shared";
import type { AppDeps } from "../app.js";
import { requireAuth, type AuthRequest } from "./middleware.js";
import { isDateRulesBypassed } from "../lib/app-settings.js";
import { createRateLimiter, capRequestSize, DEFAULT_BOOKING_LIMITS } from "./rate-limit.js";

/** NOVA-75: thrown inside the booking-create transaction when the requested
 *  Fri/Sat evening window has no remaining capacity. Caught in the route and
 *  surfaced as a 409 the web funnel can render ("fully booked"). */
class SlotFullError extends Error {
  constructor() {
    super("slot_full");
    this.name = "SlotFullError";
  }
}

export function bookingsRouter(deps: AppDeps): IRouter {
  const router = Router();

  // NOVA-14: throttle abuse + cap body size on booking creation only
  // (reads/reviews are separately user-scoped and far less abusable).
  const cfg = deps.rateLimits?.booking ?? DEFAULT_BOOKING_LIMITS;
  const limiter = createRateLimiter({
    scope: "booking",
    config: cfg,
    now: deps.rateLimitClock,
    onThrottle: deps.onThrottle
  });

  // GET /bookings/config — public date-rule parameters for the funnel UI.
  // Exposes whether the operator's Ops-console bypass (or E2E test mode) has
  // relaxed the lead-time/weekday guards so the client-side mirrors match the
  // server. No auth: values are non-sensitive UI constants.
  router.get("/config", async (_req, res) => {
    const relaxed = isE2ETestMode() || (await isDateRulesBypassed());
    res.json({
      minLeadDays: relaxed ? 0 : MIN_LEAD_DAYS,
      allowedWeekdays: relaxed ? [0, 1, 2, 3, 4, 5, 6] : [...ALLOWED_WEEKDAYS],
      dateRulesBypassed: relaxed,
    });
  });

  // POST /bookings
  router.post("/", requireAuth(deps), limiter, capRequestSize(cfg.maxBodyBytes), async (req, res, next) => {
    const parsed = BookingCreate.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }

    const booking = parsed.data;
    const { uid } = req as AuthRequest;

    // Lead-time check. J7 (spec D8): in E2E test mode MIN_LEAD_DAYS is
    // effectively 0 and same-day bookings pass — Math.ceil rounds today's
    // negative fraction (midnight-UTC booking date minus a later `now`) up to
    // 0 while any past date stays ≤ -1 and is still rejected. Prod semantics
    // (fractional leadDays vs MIN_LEAD_DAYS) are untouched when the flag is off.
    const bookingDate = new Date(booking.date + "T00:00:00Z");
    const now = new Date();
    const msPerDay = 1000 * 60 * 60 * 24;
    const leadDays = (bookingDate.getTime() - now.getTime()) / msPerDay;
    // The Ops-console bypass (admin runtime flag) relaxes the same two guards
    // as test mode — same-day OK, any weekday OK — but past dates stay
    // rejected and everything else (payment, matching, day-of) runs for real.
    // The flag is only consulted when the date would fail the prod rules, so
    // regular bookings never pay the extra lookup.
    const dayOfWeek = bookingDate.getUTCDay();
    const validWeekday = (ALLOWED_WEEKDAYS as readonly number[]).includes(dayOfWeek);
    const testMode = isE2ETestMode();
    const relaxDates =
      testMode ||
      ((leadDays < MIN_LEAD_DAYS || !validWeekday) && (await isDateRulesBypassed()));
    const effectiveLeadDays = relaxDates ? Math.ceil(leadDays) : leadDays;
    if (effectiveLeadDays < (relaxDates ? 0 : MIN_LEAD_DAYS)) {
      res.status(422).json({ error: "lead_time" });
      return;
    }

    // Weekday check (Fri=5, Sat=6). Relaxed in test mode (J8, spec D8/D9) and
    // under the Ops-console bypass; prod semantics untouched when both are off.
    if (!relaxDates && !validWeekday) {
      res.status(422).json({ error: "weekday" });
      return;
    }

    try {
      // Fetch user_id and consent state in one query; gate on T&C acceptance (NOVA-3867).
      const userRow = await query<{ user_id: number; terms_accepted_at: string | null }>(
        `SELECT user_id, terms_accepted_at FROM users WHERE firebase_uid = $1`,
        [uid]
      );
      if (!userRow.rows[0]) {
        res.status(404).json({ error: "user_not_found" });
        return;
      }
      const userId = userRow.rows[0].user_id;
      if (!hasAcceptedTerms({ termsAcceptedAt: userRow.rows[0].terms_accepted_at ?? null })) {
        res.status(403).json({ error: "terms_not_accepted" });
        return;
      }

      // Theme evenings: resolve the themed_experiences preset up front — its
      // activity + restaurant become the two slots' preferred entities (the
      // match task pins an eligible preferred entity at rank 1). Custom
      // bookings send their own slots instead.
      type SlotSeed = { slotType: "activity" | "restaurant"; chosenCategory: string | null; preferredId: number | null };
      let slotSeeds: SlotSeed[];
      if (booking.type === "themed") {
        const preset = await query<{ activity_id: number | null; restaurant_id: number | null }>(
          `SELECT activity_id, restaurant_id FROM themed_experiences WHERE theme_id = $1`,
          [booking.themeId]
        );
        if (!preset.rows[0]) {
          res.status(422).json({ error: "theme_not_found" });
          return;
        }
        slotSeeds = [
          { slotType: "activity", chosenCategory: null, preferredId: preset.rows[0].activity_id },
          { slotType: "restaurant", chosenCategory: null, preferredId: preset.rows[0].restaurant_id },
        ];
      } else {
        // J2 (spec D2): persist the detail-page pick on the FIRST slot of the
        // matching type. The worker match task pins it at rank 1 only when it
        // passes eligibility.
        let preferredAssigned = false;
        slotSeeds = booking.slots.map((slot) => {
          const preferredId =
            !preferredAssigned &&
            booking.preferredEntity &&
            booking.preferredEntity.slotType === slot.slotType
              ? booking.preferredEntity.entityId
              : null;
          if (preferredId !== null) preferredAssigned = true;
          return { slotType: slot.slotType, chosenCategory: slot.chosenCategory ?? null, preferredId };
        });
      }

      const bookingId = await withTransaction(async (client) => {
        // NOVA-75: reserve one unit of (date, start_time) capacity BEFORE creating
        // the booking. Ensure the window row exists, then a single conditional
        // UPDATE takes the row lock — two couples racing the last unit serialize,
        // and the loser matches no row (booked_count == capacity) and bails. The
        // whole reserve+insert is one transaction, so a later failure rolls the
        // increment back. SQL is parameterized; the window is keyed by the user's
        // own validated booking date + start time.
        await client.query(
          `INSERT INTO slot_inventory (date, start_time)
           VALUES ($1,$2)
           ON CONFLICT (date, start_time) DO NOTHING`,
          [booking.date, booking.startTimePref]
        );
        const reserve = await client.query<{ slot_inventory_id: number }>(
          `UPDATE slot_inventory
              SET booked_count = booked_count + 1
            WHERE date = $1 AND start_time = $2 AND booked_count < capacity
            RETURNING slot_inventory_id`,
          [booking.date, booking.startTimePref]
        );
        if ((reserve.rowCount ?? 0) === 0) throw new SlotFullError();
        const slotInventoryId = reserve.rows[0]?.slot_inventory_id ?? null;

        // Comm-flow Phase 4 fix: the funnel's travel/distance/notes/accessibility
        // answers were validated but silently dropped here, so the matcher fell
        // back to Antwerp-center-by-car for everyone. Home coords are copied
        // from the user's profile at booking time (the funnel sends none).
        const bResult = await client.query<{ booking_id: number }>(
          `INSERT INTO bookings
             (user_id, type, group_size, budget_tier, date, start_time_pref,
              audience_type,
              occasion_id, occasion, theme_id, language, slot_inventory_id,
              max_distance_km, travel_mode, notes, accessibility_needs, city,
              home_lat, home_lng, status)
           SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,
                  u.home_lat, u.home_lng, 'queued'
             FROM users u WHERE u.user_id = $1
           RETURNING booking_id`,
          [
            userId,
            booking.type,
            booking.groupSize,
            booking.budgetTier,
            booking.date,
            booking.startTimePref,
            // Zod default("couple") guarantees presence; couple = fallback set.
            booking.audienceType,
            booking.occasionId ?? null,
            booking.occasion ?? null,
            booking.type === "themed" ? booking.themeId : null,
            booking.language,
            slotInventoryId,
            booking.maxDistanceKm ?? null,
            booking.travelMode ?? null,
            booking.notes ?? null,
            booking.accessibilityNeeds ?? [],
            // Zod default("antwerp") guarantees presence (spec H2).
            booking.city,
          ]
        );
        // pg returns BIGSERIAL as a string — coerce once so everything
        // downstream (dispatch payloads, JSON responses) carries a number.
        const rawBid = bResult.rows[0]?.booking_id;
        if (rawBid === undefined) throw new Error("insert returned no row");
        const bid = Number(rawBid);

        for (const seed of slotSeeds) {
          await client.query(
            `INSERT INTO booking_slots (booking_id, slot_type, chosen_category, preferred_entity_id)
             VALUES ($1,$2,$3,$4)`,
            [bid, seed.slotType, seed.chosenCategory, seed.preferredId]
          );
        }

        return bid;
      });

      // Fire-and-forget match task
      deps.dispatch("match", bookingId);

      // NOVA-301: upsert whatsapp opt-in to user_channel_prefs. Non-fatal — a pref
      // save failure must not roll back or block the already-created booking.
      try {
        await query(
          `INSERT INTO user_channel_prefs (user_id, whatsapp_enabled, updated_at)
           VALUES ($1, $2, now())
           ON CONFLICT (user_id) DO UPDATE
             SET whatsapp_enabled = EXCLUDED.whatsapp_enabled, updated_at = now()`,
          [userId, booking.whatsappOptIn]
        );
      } catch (prefErr) {
        await notifySlack("bookings/channel-prefs", "whatsapp pref upsert failed", {
          bookingId,
          userId,
          error: prefErr instanceof Error ? prefErr.message : String(prefErr),
        });
      }

      // Best-effort server-side funnel event — fire-and-forget, never blocks the response.
      void telemetry.emit({
        eventType: "booking_created",
        locale: (booking.language as "nl" | "en") ?? "nl",
        bookingId,
        props: { type: booking.type },
      });

      res.status(201).json({ bookingId });
    } catch (err) {
      // NOVA-75: the requested Fri/Sat evening window is full — a clear,
      // funnel-renderable response rather than a generic 500.
      if (err instanceof SlotFullError) {
        res.status(409).json({
          error: "fully_booked",
          date: booking.date,
          startTime: booking.startTimePref
        });
        return;
      }
      next(err);
    }
  });

  // GET /bookings — the authenticated user's own bookings (newest first).
  // Powers the Home/dashboard "upcoming / past Novels" lists. User-scoped:
  // only ever the caller's own rows. Returns a bare array of summaries.
  router.get("/", requireAuth(deps), async (req, res, next) => {
    const { uid } = req as AuthRequest;
    try {
      const userId = await getUserId(uid);
      if (userId === null) {
        res.status(404).json({ error: "user_not_found" });
        return;
      }
      const result = await query<{
        id: number;
        type: string;
        status: string;
        date: string;
        groupSize: number;
        startTimePref: string | null;
        rating: number | null;
        themeSlug: string | null;
        slots: Array<{ slotType: string; category: string | null }>;
      }>(
        // Dashboard fields (operator 2026-07-22/23): rating → stars on memory
        // cards; startTimePref → honest hero countdown target; themeSlug +
        // slot categories → "Verras me opnieuw" rebook deep links. All still
        // mystery-safe: taxa and Novel's own theme slugs, never venues.
        `SELECT b.booking_id AS id, b.type, b.status, b.date,
                b.group_size AS "groupSize", b.start_time_pref AS "startTimePref",
                r.rating, t.slug AS "themeSlug",
                (SELECT COALESCE(json_agg(json_build_object(
                          'slotType', s.slot_type, 'category', s.chosen_category)
                        ORDER BY s.slot_id), '[]'::json)
                   FROM booking_slots s WHERE s.booking_id = b.booking_id) AS slots
         FROM bookings b
         LEFT JOIN experience_review r ON r.booking_id = b.booking_id
         LEFT JOIN themed_experiences t ON t.theme_id = b.theme_id
         WHERE b.user_id = $1
         ORDER BY b.date DESC, b.booking_id DESC`,
        [userId]
      );
      res.json(result.rows);
    } catch (err) {
      next(err);
    }
  });

  // GET /bookings/:id
  router.get("/:id", requireAuth(deps), async (req, res, next) => {
    const rawId = req.params["id"] ?? "";
    const bookingId = parseInt(rawId, 10);
    if (isNaN(bookingId)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }

    const { uid } = req as AuthRequest;

    try {
      const userId = await getUserId(uid);
      if (userId === null) {
        res.status(404).json({ error: "user_not_found" });
        return;
      }

      const bResult = await query<{
        booking_id: number;
        status: string;
        type: string;
        group_size: number;
        date: string;
      }>(
        `SELECT booking_id, status, type, group_size, date
         FROM bookings
         WHERE booking_id = $1 AND user_id = $2`,
        [bookingId, userId]
      );

      if (bResult.rowCount === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }

      const slots = await query<{
        slot_id: number;
        slot_type: string;
        chosen_category: string | null;
        slot_status: string;
      }>(
        `SELECT slot_id, slot_type, chosen_category, slot_status
         FROM booking_slots WHERE booking_id = $1`,
        [bookingId]
      );

      const candidates = await query<{ count: string }>(
        `SELECT count(*) FROM match_candidates WHERE booking_id = $1`,
        [bookingId]
      );

      res.json({
        ...bResult.rows[0],
        slots: slots.rows,
        candidateCount: parseInt(candidates.rows[0]?.count ?? "0", 10)
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /bookings/:id/story — the completed evening's MEMORY view (operator
  // 2026-07-22): venue names + addresses (product decision: the mystery ends
  // when the evening does — reveal is allowed ONLY at status 'completed'),
  // the WhatsApp thread of the evening, and the guest's own review.
  // Owner-scoped like every /bookings route.
  router.get("/:id/story", requireAuth(deps), async (req, res, next) => {
    const bookingId = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(bookingId)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }
    const { uid } = req as AuthRequest;
    try {
      const userId = await getUserId(uid);
      if (userId === null) {
        res.status(404).json({ error: "user_not_found" });
        return;
      }
      const bResult = await query<{
        booking_id: number;
        status: string;
        type: string;
        group_size: number;
        date: string;
        phone: string | null;
      }>(
        `SELECT b.booking_id, b.status, b.type, b.group_size, b.date, u.phone
           FROM bookings b JOIN users u ON u.user_id = b.user_id
          WHERE b.booking_id = $1 AND b.user_id = $2`,
        [bookingId, userId]
      );
      const booking = bResult.rows[0];
      if (!booking) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      // The reveal gate: pre-completion the mystery rules stay absolute.
      if (booking.status !== "completed") {
        res.status(409).json({ error: "not_completed" });
        return;
      }

      const venues = await query<{
        slot_type: string;
        confirmed_time: string | null;
        name: string | null;
        address: string | null;
      }>(
        `SELECT s.slot_type, s.confirmed_time,
                COALESCE(a.name, r.name) AS name,
                COALESCE(a.address, r.address) AS address
           FROM booking_slots s
           LEFT JOIN activities a
             ON s.slot_type = 'activity' AND a.activity_id = s.matched_entity_id
           LEFT JOIN restaurants r
             ON s.slot_type = 'restaurant' AND r.restaurant_id = s.matched_entity_id
          WHERE s.booking_id = $1
          ORDER BY s.confirmed_time NULLS LAST, s.slot_id`,
        [bookingId]
      );

      const outbound = await query<{ body: string; sent_at: string; media_url: string | null }>(
        `SELECT body, sent_at, media_url FROM whatsapp_messages
          WHERE booking_id = $1 AND sent_at IS NOT NULL AND body IS NOT NULL
          ORDER BY sent_at`,
        [bookingId]
      );
      // Inbound webhook rows are phone-keyed (they carry no booking id):
      // stitch by the guest's phone across the booking's day. Digits-only
      // comparison absorbs the +/no-+ E.164 split between our column and
      // Meta's payloads; the 30h window catches after-midnight replies.
      const inbound = booking.phone
        ? await query<{ body: string; received_at: string }>(
            `SELECT body, received_at FROM whatsapp_inbound_messages
              WHERE regexp_replace(from_phone, '\\D', '', 'g')
                    = regexp_replace($1, '\\D', '', 'g')
                AND body IS NOT NULL
                AND received_at >= $2::date
                AND received_at < ($2::date + interval '30 hours')
              ORDER BY received_at`,
            [booking.phone, booking.date]
          )
        : { rows: [] as Array<{ body: string; received_at: string }> };

      const thread = [
        ...outbound.rows.map((m) => ({
          direction: "out" as const,
          body: m.body,
          at: m.sent_at,
          mediaUrl: m.media_url,
        })),
        ...inbound.rows.map((m) => ({
          direction: "in" as const,
          body: m.body,
          at: m.received_at,
          mediaUrl: null as string | null,
        })),
      ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

      const review = await query<{ rating: number; comment: string | null; created_at: string }>(
        `SELECT rating, comment, created_at FROM experience_review WHERE booking_id = $1`,
        [bookingId]
      );

      res.json({
        bookingId: booking.booking_id,
        type: booking.type,
        date: booking.date,
        groupSize: booking.group_size,
        venues: venues.rows,
        thread,
        review: review.rows[0] ?? null,
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /bookings/:id/review — NOVA-10 post-experience feedback (FR-REVIEW).
  // User-scoped: only the booking's owner may review, and only once the booking
  // has reached the terminal `completed` state. Append-only — one row per
  // booking (DB UNIQUE); a second attempt is rejected, never an overwrite.
  router.post("/:id/review", requireAuth(deps), async (req, res, next) => {
    const rawId = req.params["id"] ?? "";
    const bookingId = parseInt(rawId, 10);
    if (isNaN(bookingId)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }

    const parsed = ExperienceReviewSubmission.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const review = parsed.data;
    const { uid } = req as AuthRequest;

    try {
      const userId = await getUserId(uid);
      if (userId === null) {
        res.status(404).json({ error: "user_not_found" });
        return;
      }

      // User-scoped lookup: 404 unless the caller owns this booking.
      const bResult = await query<{ status: string }>(
        `SELECT status FROM bookings WHERE booking_id = $1 AND user_id = $2`,
        [bookingId, userId]
      );
      if (bResult.rowCount === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }

      const status = bResult.rows[0]?.status ?? "";
      if (status !== "completed") {
        res.status(409).json({ error: "not_completed", currentStatus: status });
        return;
      }

      // Append-only insert; UNIQUE(booking_id) blocks a second review.
      const ins = await query<{ review_id: number }>(
        `INSERT INTO experience_review (booking_id, user_id, rating, comment, language)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (booking_id) DO NOTHING
         RETURNING review_id`,
        [bookingId, userId, review.rating, review.comment ?? null, review.language]
      );
      if (ins.rowCount === 0) {
        res.status(409).json({ error: "already_reviewed" });
        return;
      }

      res.status(201).json({ reviewId: ins.rows[0]?.review_id, bookingId });
    } catch (err) {
      next(err);
    }
  });

  // POST /bookings/:id/cancel — NOVA-656 self-service cancellation.
  // Only `confirmed` bookings may be cancelled by the user. Admin cancellation
  // (earlier states) stays on the admin router. Hard deadline: 48 h before the
  // experience start — inside that window the admin must step in.
  router.post("/:id/cancel", requireAuth(deps), async (req, res, next) => {
    const rawId = req.params["id"] ?? "";
    const bookingId = parseInt(rawId, 10);
    if (isNaN(bookingId)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }

    const { uid } = req as AuthRequest;
    try {
      const userId = await getUserId(uid);
      if (userId === null) {
        res.status(404).json({ error: "user_not_found" });
        return;
      }

      const bResult = await query<{ status: string; date: string; start_time_pref: string }>(
        `SELECT status, date, start_time_pref FROM bookings
         WHERE booking_id = $1 AND user_id = $2`,
        [bookingId, userId]
      );
      if ((bResult.rowCount ?? 0) === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }

      const row = bResult.rows[0]!;
      if (row.status !== "confirmed") {
        res.status(409).json({ error: "wrong_state", currentStatus: row.status });
        return;
      }

      // 48-hour self-service window. Experience datetime = date (YYYY-MM-DD) + start_time_pref UTC.
      const experienceAt = new Date(`${row.date}T${row.start_time_pref}:00Z`);
      const hoursUntil = (experienceAt.getTime() - Date.now()) / (1000 * 60 * 60);
      if (hoursUntil <= 48) {
        res.status(409).json({ error: "cancellation_deadline_passed" });
        return;
      }

      await query(
        `UPDATE bookings SET status = 'cancelled' WHERE booking_id = $1 AND user_id = $2`,
        [bookingId, userId]
      );

      void notifySlack("bookings/cancel", `User self-cancelled booking ${bookingId}`, {
        bookingId,
        userId,
      });

      res.json({ ok: true, bookingId, status: "cancelled" });
    } catch (err) {
      next(err);
    }
  });

  // POST /bookings/:id/reschedule — NOVA-656 cancel-and-rebook.
  // Same guards as /cancel. Transitions confirmed → cancelled and returns a
  // rebookUrl the UI uses to send the user straight back to the booking form.
  router.post("/:id/reschedule", requireAuth(deps), async (req, res, next) => {
    const rawId = req.params["id"] ?? "";
    const bookingId = parseInt(rawId, 10);
    if (isNaN(bookingId)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }

    const { uid } = req as AuthRequest;
    try {
      const userId = await getUserId(uid);
      if (userId === null) {
        res.status(404).json({ error: "user_not_found" });
        return;
      }

      const bResult = await query<{ status: string; date: string; start_time_pref: string }>(
        `SELECT status, date, start_time_pref FROM bookings
         WHERE booking_id = $1 AND user_id = $2`,
        [bookingId, userId]
      );
      if ((bResult.rowCount ?? 0) === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }

      const row = bResult.rows[0]!;
      if (row.status !== "confirmed") {
        res.status(409).json({ error: "wrong_state", currentStatus: row.status });
        return;
      }

      const experienceAt = new Date(`${row.date}T${row.start_time_pref}:00Z`);
      const hoursUntil = (experienceAt.getTime() - Date.now()) / (1000 * 60 * 60);
      if (hoursUntil <= 48) {
        res.status(409).json({ error: "cancellation_deadline_passed" });
        return;
      }

      await query(
        `UPDATE bookings SET status = 'cancelled' WHERE booking_id = $1 AND user_id = $2`,
        [bookingId, userId]
      );

      void notifySlack("bookings/reschedule", `User rescheduled (cancelled) booking ${bookingId}`, {
        bookingId,
        userId,
      });

      res.json({ ok: true, bookingId, status: "cancelled", rebookUrl: "/book" });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

async function getUserId(uid: string): Promise<number | null> {
  const result = await query<{ user_id: number }>(
    `SELECT user_id FROM users WHERE firebase_uid = $1`,
    [uid]
  );
  return (result.rowCount ?? 0) > 0 ? (result.rows[0]?.user_id ?? null) : null;
}
