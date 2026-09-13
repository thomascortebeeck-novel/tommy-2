/**
 * Admin booking operations: the approval queue + full lifecycle actions
 * (approve / reject / attach venues / set leg times / request availability /
 * send confirmation), the messages + candidates + detail read views, and the
 * day-of-plan editor. All state changes go through the locked booking state
 * machine (assertTransition) and append-only audit trail (§24.2).
 */
import type { IRouter } from "express";
import { query, withTransaction } from "@novel/db";
import {
  assertTransition,
  canTransition,
  isBookingStatus,
  AdminBookingReject,
  AdminDayofPlanUpdate,
  assertOutboundAllowed,
} from "@novel/shared";
import type { AppDeps } from "../../app.js";
import type { AuthRequest } from "../middleware.js";
import { notifySlack } from "../../lib/notifySlack.js";
import { sendEmail } from "../../lib/mailer.js";
import { renderPartnerOutreach } from "../../lib/marketing/email-templates.js";
import { deliverUserConfirmedEmail } from "../../lib/user-confirmation.js";
import { startConfirmedFlows } from "../flows.js";
import { isDateRulesBypassed } from "../../lib/app-settings.js";

// Sentinel errors thrown inside withTransaction for the confirm path (NOVA-659).
class ConfirmNotFoundError extends Error {
  constructor() { super("not_found"); this.name = "ConfirmNotFoundError"; }
}
class ConfirmWrongStateError extends Error {
  constructor(public readonly currentStatus: string) {
    super("wrong_state"); this.name = "ConfirmWrongStateError";
  }
}

export function registerBookingRoutes(router: IRouter, deps: AppDeps): void {
  // GET /admin/bookings/:id/messages — the booking's outbound WhatsApp thread
  // (capture/stub transports record here too), newest last. Powers the Ops
  // console "Berichten" preview so flows are testable without a WhatsApp account.
  router.get("/bookings/:id/messages", async (req, res, next) => {
    const bid = Number(req.params["id"]);
    if (!Number.isInteger(bid) || bid <= 0) {
      res.status(404).json({ error: "not_found" });
      return;
    }
    try {
      const { rows } = await query<{
        id: number;
        step_key: string | null;
        body: string | null;
        template_id: string | null;
        scheduled_for: string | null;
        sent_at: string | null;
        delivery_status: string;
      }>(
        `SELECT id, step_key, body, template_id,
                scheduled_for::text AS scheduled_for, sent_at::text AS sent_at,
                delivery_status
           FROM whatsapp_messages
          WHERE booking_id = $1
          ORDER BY scheduled_for ASC NULLS LAST, id ASC`,
        [bid]
      );
      res.json({
        messages: rows.map((r) => ({
          id: Number(r.id),
          stepKey: r.step_key,
          body: r.body,
          templateId: r.template_id,
          scheduledFor: r.scheduled_for,
          sentAt: r.sent_at,
          deliveryStatus: r.delivery_status,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /admin/bookings/:id/simulate-dayof — test-mode affordance: runs the
  // worker's day-of sweep pinned to the booking's own evening, then the send
  // sweep, so the full WhatsApp sequence lands in whatsapp_messages for the
  // Berichten preview. Gated on the Ops-console date-rules bypass so it can
  // never fire in normal operation; capture/stub transports mean nothing
  // leaves the machine unless real credentials are deliberately configured.
  router.post("/bookings/:id/simulate-dayof", async (req, res, next) => {
    const bid = Number(req.params["id"]);
    if (!Number.isInteger(bid) || bid <= 0) {
      res.status(404).json({ error: "not_found" });
      return;
    }
    try {
      if (!(await isDateRulesBypassed())) {
        res.status(409).json({ error: "test_mode_off" });
        return;
      }
      if (!deps.callWorkerTask) {
        res.status(503).json({ error: "worker_unavailable" });
        return;
      }
      const b = await query<{ status: string; date: string }>(
        `SELECT status, date::text AS date FROM bookings WHERE booking_id = $1`,
        [bid]
      );
      const row = b.rows[0];
      if (!row) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      if (!["confirmed", "day_of"].includes(row.status)) {
        res.status(409).json({ error: "wrong_state", currentStatus: row.status });
        return;
      }
      // Late evening of the booking's own date: every leg offset is due, so
      // one dayof pass enqueues the sequence and one dispatch pass sends it.
      const asOf = `${row.date.slice(0, 10)}T21:30:00Z`;
      const dayof = await deps.callWorkerTask("dayof", { asOf });
      const dispatchRes = await deps.callWorkerTask("dispatch", { asOf });
      res.json({ ok: dayof.ok && dispatchRes.ok, asOf, dayof: dayof.body, dispatch: dispatchRes.body });
    } catch (err) {
      next(err);
    }
  });

  // GET /admin/bookings — the approval queue. Each row carries its COMPOSITION
  // (theme name for themed bookings; per-slot type + chosen category otherwise)
  // so the ops table can show WHAT the evening is, not just "single".
  router.get("/bookings", async (_req, res, next) => {
    try {
      const result = await query<{
        booking_id: number;
        user_id: number;
        type: string;
        group_size: number;
        date: string;
        status: string;
        language: string;
        theme_name: string | null;
        slots: Array<{ slot_type: string; chosen_category: string | null }> | null;
      }>(
        `SELECT
           b.booking_id, b.user_id, b.type, b.group_size, b.date, b.status, b.language,
           te.name AS theme_name,
           sl.slots
         FROM bookings b
         LEFT JOIN themed_experiences te ON te.theme_id = b.theme_id
         LEFT JOIN LATERAL (
           SELECT json_agg(
                    json_build_object('slot_type', bs.slot_type,
                                      'chosen_category', bs.chosen_category)
                    ORDER BY bs.slot_id) AS slots
           FROM booking_slots bs
           WHERE bs.booking_id = b.booking_id
         ) sl ON true
         WHERE b.status = 'awaiting_approval'
         ORDER BY b.created_at ASC`,
        []
      );

      res.json({
        bookings: result.rows.map((b) => ({
          ...b,
          booking_id: Number(b.booking_id),
          user_id: Number(b.user_id),
          slots: b.slots ?? [],
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /admin/bookings/:id/approve
  router.post("/bookings/:id/approve", async (req, res, next) => {
    const rawId = req.params["id"] ?? "";
    const bookingId = parseInt(rawId, 10);
    if (isNaN(bookingId)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }

    try {
      const result = await query<{ booking_id: number; status: string }>(
        `SELECT booking_id, status FROM bookings WHERE booking_id = $1`,
        [bookingId]
      );

      if (result.rowCount === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }

      const current = result.rows[0]?.status ?? "";
      if (!isBookingStatus(current) || current !== "awaiting_approval") {
        res.status(409).json({ error: "wrong_state", currentStatus: current });
        return;
      }

      // Assert transition via state machine
      assertTransition(current, "approved");

      await query(
        `UPDATE bookings SET status = 'approved' WHERE booking_id = $1`,
        [bookingId]
      );

      // Fire-and-forget orchestrate task
      deps.dispatch("orchestrate", bookingId);

      res.json({ ok: true, bookingId, status: "approved" });
    } catch (err) {
      next(err);
    }
  });

  // POST /admin/bookings/:id/reject
  // action="cancel"  → awaiting_approval → cancelled (legal today, PRD §5.2)
  // action="rematch" → awaiting_approval → matching  (PENDING §5.2 sign-off; gated)
  router.post("/bookings/:id/reject", async (req, res, next) => {
    const rawId = req.params["id"] ?? "";
    const bookingId = parseInt(rawId, 10);
    if (isNaN(bookingId)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }

    const parsed = AdminBookingReject.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const { action } = parsed.data;

    try {
      const result = await query<{ booking_id: number; status: string }>(
        `SELECT booking_id, status FROM bookings WHERE booking_id = $1`,
        [bookingId]
      );

      if (result.rowCount === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }

      const current = result.rows[0]?.status ?? "";
      if (!isBookingStatus(current) || current !== "awaiting_approval") {
        res.status(409).json({ error: "wrong_state", currentStatus: current });
        return;
      }

      if (action === "rematch") {
        // Re-match needs awaiting_approval → matching, which is NOT in the locked
        // machine (§15.2). Gate here until that edge is signed off; the body below
        // activates automatically once canTransition returns true.
        if (!canTransition("awaiting_approval", "matching")) {
          res.status(501).json({
            error: "rematch_not_enabled",
            detail:
              "awaiting_approval → matching is not yet a legal transition (PRD §5.2, locked §15.2). Pending sign-off."
          });
          return;
        }
        assertTransition(current, "matching");
        await query(
          `UPDATE bookings SET status = 'matching' WHERE booking_id = $1`,
          [bookingId]
        );
        deps.dispatch("match", bookingId);
        res.json({ ok: true, bookingId, status: "matching", action: "rematch" });
        return;
      }

      // Default: cancel (reject outright).
      assertTransition(current, "cancelled");
      await query(
        `UPDATE bookings SET status = 'cancelled' WHERE booking_id = $1`,
        [bookingId]
      );

      res.json({ ok: true, bookingId, status: "cancelled", action: "cancel" });
    } catch (err) {
      next(err);
    }
  });

  // PUT /admin/bookings/:id/dayof-plan — J6 (spec D7): set/clear the booking's
  // variable day-of message plan. Body { dayofPlan: DayofPlan | null } is
  // validated against the shared Zod schema (positional legs, beforeFacts
  // capped at 3 per position); null clears the plan so the worker falls back to
  // the default (1 fact before leg 1, game offer after leg 1). The plan only
  // shapes which template-only messages the day-of sweep schedules — it can
  // never introduce free-form content (messaging governance, hard rail §15).
  router.put("/bookings/:id/dayof-plan", async (req, res, next) => {
    const rawId = req.params["id"] ?? "";
    const bookingId = parseInt(rawId, 10);
    if (isNaN(bookingId)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }

    const parsed = AdminDayofPlanUpdate.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const { dayofPlan } = parsed.data;

    try {
      const result = await query<{ booking_id: number }>(
        `UPDATE bookings SET dayof_plan = $1 WHERE booking_id = $2 RETURNING booking_id`,
        [dayofPlan === null ? null : JSON.stringify(dayofPlan), bookingId]
      );

      if (result.rowCount === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }

      res.json({ ok: true, bookingId, dayofPlan });
    } catch (err) {
      next(err);
    }
  });

  // GET /admin/bookings/:id/candidates — NOVA-291 ranked candidates with score breakdown.
  // Returns the full ranked list for BOTH slot types (activity + restaurant), joined to
  // entity details (name, partner, price_tier, distance_km) plus the per-component
  // score breakdown so the admin can see WHY each candidate ranks where it does.
  router.get("/bookings/:id/candidates", async (req, res, next) => {
    const rawId = req.params["id"] ?? "";
    const bookingId = parseInt(rawId, 10);
    if (isNaN(bookingId)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }

    try {
      const bookingRow = await query<{
        booking_id: number;
        home_lat: number | null;
        home_lng: number | null;
      }>(
        `SELECT booking_id, home_lat, home_lng FROM bookings WHERE booking_id = $1`,
        [bookingId]
      );

      if (bookingRow.rowCount === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }

      const { home_lat, home_lng } = bookingRow.rows[0]!;
      const homeLat = home_lat ?? 51.2194;
      const homeLng = home_lng ?? 4.4025;

      const result = await query<{
        id: number;
        slot_type: string;
        entity_id: number;
        score: number;
        rank: number;
        breakdown: Record<string, number> | null;
        excluded_reason: string | null;
        name: string | null;
        partner_id: number | null;
        partner_name: string | null;
        price_tier: number | null;
        distance_km: number | null;
      }>(
        `SELECT
           mc.id,
           mc.slot_type,
           mc.entity_id,
           mc.score,
           mc.rank,
           mc.breakdown,
           mc.excluded_reason,
           COALESCE(a.name, r.name)             AS name,
           COALESCE(a.partner_id, r.partner_id) AS partner_id,
           p.company_name                        AS partner_name,
           COALESCE(a.price_tier, r.price_tier) AS price_tier,
           CASE
             WHEN mc.slot_type = 'activity' AND a.lat IS NOT NULL THEN
               round((2 * 6371 * asin(sqrt(
                 power(sin((radians(a.lat) - radians($2)) / 2), 2) +
                 cos(radians($2)) * cos(radians(a.lat)) *
                 power(sin((radians(a.lng) - radians($3)) / 2), 2)
               )))::numeric, 2)
             WHEN mc.slot_type = 'restaurant' AND r.lat IS NOT NULL THEN
               round((2 * 6371 * asin(sqrt(
                 power(sin((radians(r.lat) - radians($2)) / 2), 2) +
                 cos(radians($2)) * cos(radians(r.lat)) *
                 power(sin((radians(r.lng) - radians($3)) / 2), 2)
               )))::numeric, 2)
             ELSE NULL
           END AS distance_km
         FROM match_candidates mc
         LEFT JOIN activities   a ON mc.slot_type = 'activity'   AND a.activity_id   = mc.entity_id
         LEFT JOIN restaurants  r ON mc.slot_type = 'restaurant' AND r.restaurant_id = mc.entity_id
         LEFT JOIN partners     p ON p.partner_id = COALESCE(a.partner_id, r.partner_id)
         WHERE mc.booking_id = $1
         ORDER BY mc.slot_type, mc.rank ASC`,
        [bookingId, homeLat, homeLng]
      );

      // BIGINT columns (id, entity_id, partner_id) arrive as strings from pg —
      // coerce at the boundary so the web client can compare/POST them as numbers
      // (the attach endpoint validates entityId as a number).
      res.json({
        bookingId,
        candidates: result.rows.map((c) => ({
          ...c,
          id: Number(c.id),
          entity_id: Number(c.entity_id),
          partner_id: c.partner_id === null ? null : Number(c.partner_id),
          distance_km: c.distance_km === null ? null : Number(c.distance_km),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /admin/bookings/:id/detail — NOVA-293: full couple context for the ops detail panel.
  // Returns booking + user PII + taste axes + dietary restrictions + slots.
  router.get("/bookings/:id/detail", async (req, res, next) => {
    const rawId = req.params["id"] ?? "";
    const bookingId = parseInt(rawId, 10);
    if (isNaN(bookingId)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }

    try {
      const bookingRow = await query<{
        booking_id: number;
        user_id: number;
        status: string;
        type: string;
        group_size: number;
        budget_tier: number;
        date: string;
        start_time_pref: string | null;
        occasion: string | null;
        notes: string | null;
        max_distance_km: number | null;
        language: string;
        theme_id: number | null;
        theme_name: string | null;
        first_name: string | null;
        last_name: string | null;
        email: string | null;
        axis_active_calm: number | null;
        axis_handson_spectator: number | null;
        axis_novelty_comfort: number | null;
        axis_heady_sensory: number | null;
        axis_lively_intimate: number | null;
        preferred_occasion: string | null;
        preferred_theme_tags: string[] | null;
      }>(
        `SELECT
           b.booking_id, b.user_id, b.status, b.type, b.group_size, b.budget_tier,
           b.date, b.start_time_pref, b.occasion, b.notes, b.max_distance_km,
           b.language, b.theme_id, te.name AS theme_name,
           u.first_name, u.last_name, u.email,
           utp.axis_active_calm, utp.axis_handson_spectator, utp.axis_novelty_comfort,
           utp.axis_heady_sensory, utp.axis_lively_intimate,
           utp.preferred_occasion, utp.preferred_theme_tags
         FROM bookings b
         JOIN users u ON u.user_id = b.user_id
         LEFT JOIN user_taste_profile utp ON utp.user_id = b.user_id
         LEFT JOIN themed_experiences te ON te.theme_id = b.theme_id
         WHERE b.booking_id = $1`,
        [bookingId]
      );

      if (bookingRow.rowCount === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }

      const bk = bookingRow.rows[0]!;

      const [restrictionsResult, blocklistResult, slotsResult] = await Promise.all([
        query<{ restriction: string }>(
          `SELECT restriction FROM user_restrictions WHERE user_id = $1`,
          [bk.user_id]
        ),
        query<{ food_type: string }>(
          `SELECT food_type FROM user_cuisine_blocklist WHERE user_id = $1`,
          [bk.user_id]
        ),
        query<{
          slot_id: number;
          slot_type: string;
          chosen_category: string | null;
          matched_entity_id: number | null;
          slot_status: string;
          confirmed_time: string | null;
        }>(
          `SELECT slot_id, slot_type, chosen_category, matched_entity_id, slot_status, confirmed_time
           FROM booking_slots WHERE booking_id = $1 ORDER BY slot_id ASC`,
          [bookingId]
        ),
      ]);

      res.json({
        booking: {
          ...bk,
          restrictions: restrictionsResult.rows.map((r) => r.restriction),
          cuisineBlocklist: blocklistResult.rows.map((r) => r.food_type),
          // BIGINT ids arrive as strings from pg — coerce so the client can
          // match them against candidate entity ids numerically.
          slots: slotsResult.rows.map((s) => ({
            ...s,
            slot_id: Number(s.slot_id),
            matched_entity_id:
              s.matched_entity_id === null ? null : Number(s.matched_entity_id),
          })),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /admin/bookings/:id/slots/:slotId/attach — pick a candidate entity for a slot (NOVA-293).
  // Updates booking_slots.matched_entity_id; the slot remains in its current status
  // until request-availability advances the booking to contacting.
  // POST /admin/bookings/:id/slots/:slotId/attach — manual entity pick (NOVA-292).
  // Guards: booking must be awaiting_approval or approved. Appends a booking_slot_audit row.
  router.post("/bookings/:id/slots/:slotId/attach", async (req, res, next) => {
    const bookingId = parseInt(req.params["id"] ?? "", 10);
    const slotId = parseInt(req.params["slotId"] ?? "", 10);
    if (isNaN(bookingId) || isNaN(slotId)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }

    // Accept numeric strings too: BIGINT entity ids round-trip through pg (and
    // some clients) as strings — a strict typeof check here silently broke the
    // Ops-console Attach button (422 on every click).
    const body = (req.body ?? {}) as { entityId?: unknown };
    const entityId =
      typeof body.entityId === "number" || typeof body.entityId === "string"
        ? Number(body.entityId)
        : NaN;
    if (!Number.isInteger(entityId) || entityId <= 0) {
      res.status(422).json({ error: "entityId required (number)" });
      return;
    }

    try {
      // 1. Validate booking exists and is in an attach-allowed state.
      const bookingRow = await query<{ status: string }>(
        `SELECT status FROM bookings WHERE booking_id = $1`,
        [bookingId]
      );
      if (bookingRow.rowCount === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      const current = bookingRow.rows[0]?.status ?? "";
      if (!isBookingStatus(current) || (current !== "awaiting_approval" && current !== "approved")) {
        res.status(409).json({ error: "wrong_state", currentStatus: current });
        return;
      }

      // 2. Validate slot belongs to this booking.
      const slotRow = await query<{ slot_id: number }>(
        `SELECT slot_id FROM booking_slots WHERE slot_id = $1 AND booking_id = $2`,
        [slotId, bookingId]
      );
      if (slotRow.rowCount === 0) {
        res.status(404).json({ error: "slot_not_found" });
        return;
      }

      // 3. Set the admin's manual entity pick.
      await query(
        `UPDATE booking_slots SET matched_entity_id = $1 WHERE slot_id = $2`,
        [entityId, slotId]
      );

      // 4. Append audit trail — never updated or deleted (hard rail §24.2).
      const adminUid = (req as unknown as AuthRequest).uid;
      await query(
        `INSERT INTO booking_slot_audit (booking_id, slot_id, entity_id, admin_uid, action)
         VALUES ($1, $2, $3, $4, 'attach')`,
        [bookingId, slotId, entityId, adminUid]
      );

      // 5. Observability.
      void notifySlack("admin/attach", "entity attached to slot", { bookingId, slotId, entityId });

      res.json({ ok: true, bookingId, slotId, entityId });
    } catch (err) {
      void notifySlack("admin/attach", "attach failed", {
        bookingId,
        slotId,
        error: err instanceof Error ? err.message : String(err),
      });
      next(err);
    }
  });

  // PATCH /admin/bookings/:id/slots/:slotId/time — set the per-leg arrival
  // time (comm-flow Phase 4). booking_slots.confirmed_time is the arrival
  // authority every day-of anchor reads ("10 min before arrival at location
  // 1" is a guess until this is written); partner-confirm never writes it,
  // so the ops console is the first real write path. null clears it.
  router.patch("/bookings/:id/slots/:slotId/time", async (req, res, next) => {
    const bookingId = parseInt(req.params["id"] ?? "", 10);
    const slotId = parseInt(req.params["slotId"] ?? "", 10);
    if (isNaN(bookingId) || isNaN(slotId)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }
    const body = (req.body ?? {}) as { confirmedTime?: unknown };
    let confirmedTime: string | null;
    if (body.confirmedTime === null) {
      confirmedTime = null;
    } else if (
      typeof body.confirmedTime === "string" &&
      !Number.isNaN(Date.parse(body.confirmedTime))
    ) {
      confirmedTime = new Date(body.confirmedTime).toISOString();
    } else {
      res.status(422).json({ error: "confirmedTime must be an ISO datetime or null" });
      return;
    }

    try {
      const slotRow = await query<{ matched_entity_id: string | number | null }>(
        `SELECT matched_entity_id FROM booking_slots WHERE slot_id = $1 AND booking_id = $2`,
        [slotId, bookingId]
      );
      if (slotRow.rowCount === 0) {
        res.status(404).json({ error: "slot_not_found" });
        return;
      }
      await query(`UPDATE booking_slots SET confirmed_time = $1 WHERE slot_id = $2`, [
        confirmedTime,
        slotId,
      ]);
      const adminUid = (req as unknown as AuthRequest).uid;
      await query(
        `INSERT INTO booking_slot_audit (booking_id, slot_id, entity_id, admin_uid, action)
         VALUES ($1, $2, $3, $4, 'set_time')`,
        [bookingId, slotId, Number(slotRow.rows[0]?.matched_entity_id ?? 0), adminUid]
      );
      res.json({ ok: true, bookingId, slotId, confirmedTime });
    } catch (err) {
      next(err);
    }
  });

  // POST /admin/bookings/:id/request-availability — approved → contacting (NOVA-293).
  // Fires after admin has attached venues; triggers outbound partner contact flow.
  router.post("/bookings/:id/request-availability", async (req, res, next) => {
    const rawId = req.params["id"] ?? "";
    const bookingId = parseInt(rawId, 10);
    if (isNaN(bookingId)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }

    try {
      const result = await query<{ status: string }>(
        `SELECT status FROM bookings WHERE booking_id = $1`,
        [bookingId]
      );
      if (result.rowCount === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }

      const current = result.rows[0]?.status ?? "";
      if (!isBookingStatus(current) || current !== "approved") {
        res.status(409).json({ error: "wrong_state", currentStatus: current });
        return;
      }

      assertTransition(current, "contacting");
      await query(`UPDATE bookings SET status = 'contacting' WHERE booking_id = $1`, [bookingId]);
      deps.dispatch("orchestrate", bookingId);

      // Fire-and-forget partner outreach emails (one per slot with a partner email).
      // Errors surface to Slack but never block the HTTP response.
      void sendPartnerOutreachEmails(bookingId).catch((err) => {
        void notifySlack("admin/request-availability", "partner outreach email failed", {
          bookingId,
          error: err instanceof Error ? err.message : String(err),
        });
      });

      res.json({ ok: true, bookingId, status: "contacting" });
    } catch (err) {
      await notifySlack("admin/request-availability", "transition to contacting failed", {
        bookingId,
        error: err instanceof Error ? err.message : String(err),
      });
      next(err);
    }
  });

  // POST /admin/bookings/:id/send-confirmation — contacting → confirmed (NOVA-293).
  // NOVA-659: uses an atomic UPDATE WHERE status='contacting' RETURNING inside a
  // transaction so two concurrent confirm calls serialize at the DB level — the
  // second caller finds no matching row and receives 409 rather than double-dispatching.
  // Slots are marked confirmed to activate the partial unique index on matched_entity_id
  // (booking_slots_active_entity_uniq), the hard DB backstop beneath this application guard.
  router.post("/bookings/:id/send-confirmation", async (req, res, next) => {
    const rawId = req.params["id"] ?? "";
    const bookingId = parseInt(rawId, 10);
    if (isNaN(bookingId)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }

    try {
      await withTransaction(async (client) => {
        // Atomic compare-and-swap: only transitions contacting → confirmed.
        // Second concurrent caller finds rowCount=0 and receives 409.
        const updated = await client.query<{ booking_id: number }>(
          `UPDATE bookings SET status = 'confirmed'
           WHERE booking_id = $1 AND status = 'contacting'
           RETURNING booking_id`,
          [bookingId]
        );
        if ((updated.rowCount ?? 0) === 0) {
          const check = await client.query<{ status: string }>(
            `SELECT status FROM bookings WHERE booking_id = $1`,
            [bookingId]
          );
          if ((check.rowCount ?? 0) === 0) throw new ConfirmNotFoundError();
          throw new ConfirmWrongStateError(check.rows[0]?.status ?? "");
        }
        // Mark slots confirmed to activate the DB-level uniqueness guard (NOVA-659):
        // subsequent bookings claiming the same matched entity are rejected by the
        // partial unique index booking_slots_active_entity_uniq.
        await client.query(
          `UPDATE booking_slots SET slot_status = 'confirmed'
           WHERE booking_id = $1 AND matched_entity_id IS NOT NULL`,
          [bookingId]
        );
      });

      deps.dispatch("orchestrate", bookingId);

      // Fire-and-forget user confirmation email (J5: shared with the
      // partner-accept auto path; idempotent via email_outbox so the manual
      // button never double-delivers after an automatic send).
      void deliverUserConfirmedEmail(bookingId).catch((err) => {
        void notifySlack("admin/send-confirmation", "user confirmation email failed", {
          bookingId,
          error: err instanceof Error ? err.message : String(err),
        });
      });

      // Confirmation starts the WhatsApp conversation — same flow kick-off as
      // the partner-accept path (idempotent via whatsapp_flow_state UNIQUE).
      void startConfirmedFlows(bookingId, deps.callWorkerTask).catch((err) => {
        void notifySlack("admin/send-confirmation", "booking_confirmed flow start failed", {
          bookingId,
          error: err instanceof Error ? err.message : String(err),
        });
      });

      res.json({ ok: true, bookingId, status: "confirmed" });
    } catch (err) {
      if (err instanceof ConfirmNotFoundError) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      if (err instanceof ConfirmWrongStateError) {
        res.status(409).json({ error: "wrong_state", currentStatus: err.currentStatus });
        return;
      }
      await notifySlack("admin/send-confirmation", "transition to confirmed failed", {
        bookingId,
        error: err instanceof Error ? err.message : String(err),
      });
      next(err);
    }
  });
}

/* -------------------------------------------------------------------------- */
/* Email helpers — called fire-and-forget; errors bubble to caller for Slack  */
/* -------------------------------------------------------------------------- */

async function sendPartnerOutreachEmails(bookingId: number): Promise<void> {
  // Fetch booking language + slots + partner contact details in one query.
  const { rows: slots } = await query<{
    slot_id: number;
    booking_date: string;
    group_size: number;
    booking_language: string;
    partner_id: number | null;
    partner_name: string | null;
    partner_email: string | null;
    venue_name: string | null;
  }>(
    `SELECT
       bs.slot_id,
       b.date          AS booking_date,
       b.group_size,
       b.language      AS booking_language,
       p.partner_id,
       p.company_name  AS partner_name,
       p.email         AS partner_email,
       COALESCE(a.name, r.name) AS venue_name
     FROM booking_slots bs
     JOIN bookings b ON b.booking_id = bs.booking_id
     LEFT JOIN activities  a ON bs.slot_type = 'activity'   AND a.activity_id   = bs.matched_entity_id
     LEFT JOIN restaurants r ON bs.slot_type = 'restaurant' AND r.restaurant_id = bs.matched_entity_id
     LEFT JOIN partners    p ON p.partner_id = COALESCE(a.partner_id, r.partner_id)
     WHERE bs.booking_id = $1 AND bs.matched_entity_id IS NOT NULL`,
    [bookingId],
  );

  for (const slot of slots) {
    if (!slot.partner_email || !slot.partner_name || !slot.venue_name) continue;

    assertOutboundAllowed({
      trigger: "partner_outreach",
      channel: "email",
      templateId: "partner_outreach_email",
    });

    const lang = (slot.booking_language === "en" ? "en" : "nl") as "nl" | "en";
    const content = renderPartnerOutreach({
      lang,
      partnerName: slot.partner_name,
      venueName: slot.venue_name,
      bookingDate: slot.booking_date,
      groupSize: slot.group_size,
    });

    await sendEmail({
      to: slot.partner_email,
      ...content,
      bookingId,
      templateId: "partner_outreach_email",
    });

    await query(
      `INSERT INTO partner_messages
         (booking_id, slot_id, partner_id, direction, channel, body, template_id)
       VALUES ($1, $2, $3, 'outbound', 'email', $4, 'partner_outreach_email')`,
      [bookingId, slot.slot_id, slot.partner_id, content.text],
    );
  }
}
