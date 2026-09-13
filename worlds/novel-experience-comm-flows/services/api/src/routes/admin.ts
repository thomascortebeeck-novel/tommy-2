/**
 * GET  /admin/bookings        — list awaiting_approval bookings
 * POST /admin/bookings/:id/approve — approve a booking
 * POST /admin/bookings/:id/reject  — reject (cancel) or re-match a booking (NOVA-4)
 */
import { Router, type IRouter } from "express";
import { query, withTransaction } from "@novel/db";
import { assertTransition, canTransition, isBookingStatus, AdminBookingReject, AdminDayofPlanUpdate, assertAudienceSendAllowed, assertOutboundAllowed, assertAdminActionAllowed, ThemeCreate, ThemeUpdate } from "@novel/shared";
import type { AppDeps } from "../app.js";
import { requireAuth, requireAdmin, type AuthRequest } from "./middleware.js";
import { notifySlack } from "../lib/notifySlack.js";
import { sendEmail } from "../lib/mailer.js";
import { renderPartnerOutreach } from "../lib/email-templates.js";
import { deliverUserConfirmedEmail } from "../lib/user-confirmation.js";
import { startConfirmedFlows } from "./flows.js";
import { isDateRulesBypassed, setDateRulesBypass } from "../lib/app-settings.js";

// Sentinel errors thrown inside withTransaction for the confirm path (NOVA-659).
class ConfirmNotFoundError extends Error {
  constructor() { super("not_found"); this.name = "ConfirmNotFoundError"; }
}
class ConfirmWrongStateError extends Error {
  constructor(public readonly currentStatus: string) {
    super("wrong_state"); this.name = "ConfirmWrongStateError";
  }
}

export function adminRouter(deps: AppDeps): IRouter {
  const router = Router();

  // All admin routes require auth + admin
  router.use(requireAuth(deps));
  router.use(requireAdmin(deps));

  // GET /admin/check — lightweight server-side admin verification for the UI
  router.get("/check", (_req, res) => {
    res.json({ isAdmin: true });
  });

  // ── Themed experiences CRUD (2026-07-11) ───────────────────────────────────
  // Admin authors themes (title, description, paired venues, tags). Each theme
  // gets a public page at /browse/theme/:slug. "Delete" ARCHIVES (active=false)
  // — the no-DELETE rail (§24.2) plus the bookings.theme_id FK forbid removal.

  // GET /admin/themes — all themes incl. archived (admin sees everything).
  router.get("/themes", async (_req, res, next) => {
    try {
      const { rows } = await query<{
        theme_id: number; name: string; name_en: string | null; slug: string;
        description: string | null; description_en: string | null;
        activity_id: number | null; restaurant_id: number | null;
        theme_tags: string[]; active: boolean;
        image_asset_id: string | null; image_url: string | null;
        seo_title_nl: string | null; seo_title_en: string | null;
        seo_description_nl: string | null; seo_description_en: string | null;
        og_image_url: string | null; noindex: boolean;
      }>(
        `SELECT theme_id, name, name_en, slug, description, description_en, activity_id, restaurant_id,
                theme_tags, active, image_asset_id, image_url, seo_title_nl, seo_title_en,
                seo_description_nl, seo_description_en, og_image_url, noindex
           FROM themed_experiences ORDER BY active DESC, name ASC`,
        [],
      );
      res.json({
        themes: rows.map((r) => ({
          themeId: Number(r.theme_id),
          name: r.name,
          nameEn: r.name_en,
          slug: r.slug,
          description: r.description,
          activityId: r.activity_id === null ? null : Number(r.activity_id),
          restaurantId: r.restaurant_id === null ? null : Number(r.restaurant_id),
          themeTags: r.theme_tags,
          active: r.active,
          descriptionEn: r.description_en,
          imageAssetId: r.image_asset_id,
          imageUrl: r.image_url,
          seoTitleNl: r.seo_title_nl,
          seoTitleEn: r.seo_title_en,
          seoDescriptionNl: r.seo_description_nl,
          seoDescriptionEn: r.seo_description_en,
          ogImageUrl: r.og_image_url,
          noindex: r.noindex,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /admin/themes — create a theme (+ its public /browse/theme/:slug page).
  router.post("/themes", async (req, res, next) => {
    const parsed = ThemeCreate.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const d = parsed.data;
    try {
      const { rows } = await query<{ theme_id: number }>(
        `INSERT INTO themed_experiences
           (name, name_en, slug, description, description_en, activity_id, restaurant_id, theme_tags,
            image_asset_id, image_url, seo_title_nl, seo_title_en,
            seo_description_nl, seo_description_en, og_image_url, noindex)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
         RETURNING theme_id`,
        [
          d.name, d.nameEn ?? null, d.slug, d.description ?? null, d.descriptionEn ?? null,
          d.activityId ?? null, d.restaurantId ?? null, d.themeTags,
          d.imageAssetId ?? null, d.imageUrl ?? null,
          d.seoTitleNl ?? null, d.seoTitleEn ?? null,
          d.seoDescriptionNl ?? null, d.seoDescriptionEn ?? null,
          d.ogImageUrl ?? null, d.noindex ?? false,
        ],
      );
      void notifySlack("admin/themes", "theme created", { slug: d.slug, name: d.name });
      res.status(201).json({ themeId: Number(rows[0]!.theme_id), slug: d.slug });
    } catch (err) {
      // Unique slug collision → 409, not 500.
      if ((err as { constraint?: string }).constraint === "themed_experiences_slug_key") {
        res.status(409).json({ error: "slug_taken" });
        return;
      }
      next(err);
    }
  });

  // PATCH /admin/themes/:id — edit fields (slug is immutable to keep URLs stable).
  router.patch("/themes/:id", async (req, res, next) => {
    const themeId = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(themeId)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }
    const parsed = ThemeUpdate.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const d = parsed.data as Record<string, unknown>;
    // Presence-based partial update (FU3): a field ABSENT from the body leaves
    // its column untouched; present as `null` clears it; present with a value
    // sets it. COALESCE could only ever replace, never clear, since it can't
    // tell "not sent" from "sent null". Fixed camelKey -> snake_case column
    // map: identifiers are compile-time constants (never request input), so
    // interpolating them below is injection-safe; only values are parameterized.
    const COLUMN_MAP: Record<string, string> = {
      name: "name", nameEn: "name_en",
      description: "description", descriptionEn: "description_en",
      activityId: "activity_id", restaurantId: "restaurant_id",
      themeTags: "theme_tags",
      imageAssetId: "image_asset_id", imageUrl: "image_url",
      seoTitleNl: "seo_title_nl", seoTitleEn: "seo_title_en",
      seoDescriptionNl: "seo_description_nl", seoDescriptionEn: "seo_description_en",
      ogImageUrl: "og_image_url", noindex: "noindex", active: "active",
    };
    const setClauses: string[] = [];
    const params: unknown[] = [];
    for (const [camelKey, column] of Object.entries(COLUMN_MAP)) {
      if (d[camelKey] !== undefined) {
        params.push(d[camelKey]);
        setClauses.push(`${column} = $${params.length}`);
      }
    }
    // themed_experiences has no updated_at column, so unlike taxa.ts the SET
    // can legitimately be empty — guard rather than issue a no-op UPDATE.
    if (setClauses.length === 0) {
      res.status(400).json({ error: "no_fields" });
      return;
    }
    params.push(themeId);
    try {
      const { rowCount } = await query(
        // eslint-disable-next-line no-restricted-syntax -- safe: setClauses are built only from the fixed COLUMN_MAP above (never user input); SQL identifiers can't be parameterized
        `UPDATE themed_experiences SET ${setClauses.join(", ")} WHERE theme_id = $${params.length}`,
        params,
      );
      if (rowCount === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      res.json({ ok: true, themeId });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /admin/themes/:id — ARCHIVE (active=false). Never removes the row
  // (no-DELETE rail; bookings reference theme_id). Reversible via PATCH active.
  router.delete("/themes/:id", async (req, res, next) => {
    const themeId = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(themeId)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }
    try {
      const { rowCount } = await query(
        `UPDATE themed_experiences SET active = false WHERE theme_id = $1`,
        [themeId],
      );
      if (rowCount === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      void notifySlack("admin/themes", "theme archived", { themeId });
      res.json({ ok: true, themeId, archived: true });
    } catch (err) {
      next(err);
    }
  });

  // GET /admin/settings — runtime ops flags shown in the Ops console.
  router.get("/settings", async (_req, res, next) => {
    try {
      res.json({ dateRulesBypassed: await isDateRulesBypassed() });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /admin/settings — flip runtime ops flags. Body: { dateRulesBypassed: boolean }.
  router.patch("/settings", async (req, res, next) => {
    const enabled = (req.body as { dateRulesBypassed?: unknown } | undefined)?.dateRulesBypassed;
    if (typeof enabled !== "boolean") {
      res.status(422).json({ error: "validation", detail: "dateRulesBypassed must be a boolean" });
      return;
    }
    try {
      await setDateRulesBypass(enabled);
      res.json({ dateRulesBypassed: enabled });
    } catch (err) {
      next(err);
    }
  });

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

  // GET /admin/reviews — NOVA-10 read view. Recent post-experience reviews plus
  // the per-venue aggregate that also feeds the matching layer (FR-REVIEW).
  router.get("/reviews", async (_req, res, next) => {
    try {
      const reviews = await query<{
        review_id: number;
        booking_id: number;
        user_id: number;
        rating: number;
        comment: string | null;
        language: string;
        created_at: string;
      }>(
        `SELECT review_id, booking_id, user_id, rating, comment, language, created_at
         FROM experience_review
         ORDER BY created_at DESC
         LIMIT 200`,
        []
      );

      const aggregates = await query<{
        slot_type: string;
        entity_id: number;
        review_count: number;
        avg_rating: number;
      }>(
        `SELECT slot_type, entity_id, review_count, avg_rating
         FROM entity_rating_aggregate
         ORDER BY avg_rating DESC, review_count DESC`,
        []
      );

      res.json({ reviews: reviews.rows, aggregates: aggregates.rows });
    } catch (err) {
      next(err);
    }
  });

  // GET /admin/contingencies — NOVA-17 read view. Open weather-contingency flags
  // raised by the worker day-of sweep, newest first, with the booking date + the
  // recommended indoor alternative (when one was ranked) for the admin to action.
  router.get("/contingencies", async (_req, res, next) => {
    try {
      const result = await query<{
        id: number;
        booking_id: number;
        slot_id: number | null;
        matched_entity_id: number | null;
        recommended_entity_id: number | null;
        rain_probability: number | null;
        windspeed: number | null;
        status: string;
        note: string | null;
        booking_date: string;
        created_at: string;
      }>(
        `SELECT c.id, c.booking_id, c.slot_id, c.matched_entity_id,
                c.recommended_entity_id, c.rain_probability, c.windspeed,
                c.status, c.note, b.date AS booking_date, c.created_at
           FROM booking_contingency c
           JOIN bookings b ON b.booking_id = c.booking_id
          WHERE c.status = 'needs_review'
          ORDER BY c.created_at DESC
          LIMIT 200`,
        []
      );

      res.json({ contingencies: result.rows });
    } catch (err) {
      next(err);
    }
  });

  // GET /admin/waitlist — NOVA-63 read view. Captured "coming soon" city demand,
  // newest first, plus per-city signup counts to gauge where to launch next.
  // Admin-only (router gated above); this view never sends anything — outreach is
  // admin-triggered (hard rail §15).
  router.get("/waitlist", async (_req, res, next) => {
    try {
      const entries = await query<{
        id: number;
        email: string;
        city: string;
        locale: string;
        created_at: string;
      }>(
        `SELECT id, email, city, locale, created_at
         FROM waitlist
         ORDER BY created_at DESC
         LIMIT 500`,
        []
      );

      const byCity = await query<{ city: string; signups: number }>(
        `SELECT city, count(*)::int AS signups
         FROM waitlist
         GROUP BY city
         ORDER BY signups DESC, city ASC`,
        []
      );

      res.json({ entries: entries.rows, byCity: byCity.rows });
    } catch (err) {
      next(err);
    }
  });

  // GET /admin/conversations — one thread per couple: automatic outbound
  // (whatsapp_messages — confirmations, day-of sequence, game flows) MERGED
  // with inbound replies. The confirmed message is the moment the conversation
  // starts, so outbound-only threads appear here too.
  router.get("/conversations", async (_req, res, next) => {
    try {
      const [outbound, inbound] = await Promise.all([
        query<{
          user_id: number;
          first_name: string | null;
          last_name: string | null;
          phone: string | null;
          outbound_count: number;
          last_out_at: string | null;
          last_out_body: string | null;
        }>(
          `SELECT wm.user_id, u.first_name, u.last_name, u.phone,
                  count(*)::int AS outbound_count,
                  max(COALESCE(wm.sent_at, wm.scheduled_for)) AS last_out_at,
                  (array_agg(COALESCE(wm.body, wm.template_id)
                     ORDER BY COALESCE(wm.sent_at, wm.scheduled_for) DESC))[1] AS last_out_body
             FROM whatsapp_messages wm
             JOIN users u ON u.user_id = wm.user_id
            GROUP BY wm.user_id, u.first_name, u.last_name, u.phone
            ORDER BY last_out_at DESC
            LIMIT 200`,
          []
        ),
        query<{
          id: number;
          from_phone: string;
          window_expires_at: string;
          updated_at: string;
          last_body: string | null;
          last_received_at: string | null;
          message_count: number;
        }>(
          `SELECT
             wc.id,
             wc.from_phone,
             wc.window_expires_at,
             wc.updated_at,
             wim.body           AS last_body,
             wim.received_at    AS last_received_at,
             (SELECT count(*)::int FROM whatsapp_inbound_messages w2
              WHERE w2.from_phone = wc.from_phone) AS message_count
           FROM whatsapp_conversations wc
           LEFT JOIN whatsapp_inbound_messages wim ON wim.id = wc.last_inbound_id
           ORDER BY wc.updated_at DESC
           LIMIT 200`,
          []
        ),
      ]);

      type Thread = {
        key: string;
        user_id: number | null;
        conversation_id: number | null;
        name: string | null;
        phone: string | null;
        last_body: string | null;
        last_at: string | null;
        last_direction: "inbound" | "outbound" | null;
        outbound_count: number;
        inbound_count: number;
        window_expires_at: string | null;
      };

      const byKey = new Map<string, Thread>();
      for (const o of outbound.rows) {
        const key = o.phone ? `p:${o.phone}` : `u:${o.user_id}`;
        const name = [o.first_name, o.last_name].filter(Boolean).join(" ") || null;
        byKey.set(key, {
          key,
          user_id: Number(o.user_id),
          conversation_id: null,
          name,
          phone: o.phone,
          last_body: o.last_out_body,
          last_at: o.last_out_at,
          last_direction: "outbound",
          outbound_count: o.outbound_count,
          inbound_count: 0,
          window_expires_at: null,
        });
      }
      for (const c of inbound.rows) {
        const key = `p:${c.from_phone}`;
        const existing = byKey.get(key);
        if (existing) {
          existing.conversation_id = Number(c.id);
          existing.window_expires_at = c.window_expires_at;
          existing.inbound_count = c.message_count;
          if (
            c.last_received_at &&
            (!existing.last_at || new Date(c.last_received_at) > new Date(existing.last_at))
          ) {
            existing.last_body = c.last_body;
            existing.last_at = c.last_received_at;
            existing.last_direction = "inbound";
          }
        } else {
          byKey.set(key, {
            key,
            user_id: null,
            conversation_id: Number(c.id),
            name: null,
            phone: c.from_phone,
            last_body: c.last_body,
            last_at: c.last_received_at ?? c.updated_at,
            last_direction: "inbound",
            outbound_count: 0,
            inbound_count: c.message_count,
            window_expires_at: c.window_expires_at,
          });
        }
      }

      const conversations = [...byKey.values()].sort((a, b) => {
        const ta = a.last_at ? new Date(a.last_at).getTime() : 0;
        const tb = b.last_at ? new Date(b.last_at).getTime() : 0;
        return tb - ta;
      });

      res.json({ conversations });
    } catch (err) {
      next(err);
    }
  });

  // GET /admin/conversations/thread?userId=&phone= — full merged two-way
  // thread: automatic outbound (with step/booking meta) + inbound replies,
  // oldest first. Registered before any '/conversations/:id' route so the
  // literal path wins.
  router.get("/conversations/thread", async (req, res, next) => {
    const userIdRaw = req.query["userId"];
    const phone = typeof req.query["phone"] === "string" ? req.query["phone"].trim() : "";
    const userId = userIdRaw ? parseInt(String(userIdRaw), 10) : NaN;
    if (!Number.isInteger(userId) && !phone) {
      res.status(400).json({ error: "userId_or_phone_required" });
      return;
    }

    try {
      type ThreadMessage = {
        id: string;
        direction: "inbound" | "outbound";
        body: string | null;
        ts: string | null;
        stepKey?: string | null;
        bookingId?: number;
        deliveryStatus?: string;
        buttonId?: string | null;
        messageType?: string;
      };
      const messages: ThreadMessage[] = [];

      if (Number.isInteger(userId)) {
        const out = await query<{
          id: number;
          booking_id: number;
          step_key: string | null;
          body: string | null;
          template_id: string | null;
          ts: string | null;
          delivery_status: string;
        }>(
          `SELECT id, booking_id, step_key, body, template_id,
                  COALESCE(sent_at, scheduled_for)::text AS ts, delivery_status
             FROM whatsapp_messages
            WHERE user_id = $1
            ORDER BY COALESCE(sent_at, scheduled_for) ASC
            LIMIT 500`,
          [userId]
        );
        for (const m of out.rows) {
          messages.push({
            id: `out-${m.id}`,
            direction: "outbound",
            body: m.body ?? m.template_id,
            ts: m.ts,
            stepKey: m.step_key,
            bookingId: Number(m.booking_id),
            deliveryStatus: m.delivery_status,
          });
        }
      }

      let conversation: { id: number; window_expires_at: string } | null = null;
      if (phone) {
        const inb = await query<{
          id: number;
          message_type: string;
          body: string | null;
          button_id: string | null;
          ts: string;
        }>(
          `SELECT id, message_type, body, button_id, received_at::text AS ts
             FROM whatsapp_inbound_messages
            WHERE from_phone = $1
            ORDER BY received_at ASC
            LIMIT 500`,
          [phone]
        );
        for (const m of inb.rows) {
          messages.push({
            id: `in-${m.id}`,
            direction: "inbound",
            body: m.body,
            ts: m.ts,
            buttonId: m.button_id,
            messageType: m.message_type,
          });
        }

        const conv = await query<{ id: number; window_expires_at: string }>(
          `SELECT id, window_expires_at FROM whatsapp_conversations WHERE from_phone = $1`,
          [phone]
        );
        conversation = conv.rows[0] ? { id: Number(conv.rows[0].id), window_expires_at: conv.rows[0].window_expires_at } : null;
      }

      messages.sort((a, b) => {
        const ta = a.ts ? new Date(a.ts).getTime() : 0;
        const tb = b.ts ? new Date(b.ts).getTime() : 0;
        return ta - tb;
      });

      res.json({ messages, conversation });
    } catch (err) {
      next(err);
    }
  });

  // POST /admin/conversations/:id/send — admin-triggered ad-hoc message (hard rail §15)
  // Within the 24-hour customer-service window: free-form text. Outside: templates only.
  router.post("/conversations/:id/send", async (req, res, next) => {
    const id = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(id)) { res.status(400).json({ error: "invalid_id" }); return; }

    const { message, template_id } = (req.body ?? {}) as {
      message?: string;
      template_id?: string;
    };
    if (!message?.trim() && !template_id?.trim()) {
      res.status(422).json({ error: "message or template_id required" });
      return;
    }

    try {
      const conv = await query<{ from_phone: string; window_expires_at: string }>(
        `SELECT from_phone, window_expires_at FROM whatsapp_conversations WHERE id = $1`,
        [id]
      );
      if (conv.rowCount === 0) { res.status(404).json({ error: "not_found" }); return; }

      const { from_phone, window_expires_at } = conv.rows[0]!;

      const waToken = process.env["WHATSAPP_API_TOKEN"];
      const waPhoneId = process.env["WHATSAPP_PHONE_ID"];

      if (!waToken || !waPhoneId) {
        res.status(503).json({ error: "whatsapp_not_configured" });
        return;
      }

      const windowOpen = new Date(window_expires_at) > new Date();

      let waPayload: object;
      if (template_id?.trim()) {
        waPayload = {
          messaging_product: "whatsapp",
          to: from_phone,
          type: "template",
          template: { name: template_id.trim(), language: { code: "nl" } },
        };
      } else if (windowOpen) {
        waPayload = {
          messaging_product: "whatsapp",
          to: from_phone,
          type: "text",
          text: { body: message!.trim() },
        };
      } else {
        res.status(422).json({
          error: "window_expired",
          detail: "24-hour reply window closed — supply a template_id.",
        });
        return;
      }

      // Governance rail: this is the human-admin `cs_reply` action. Free-form text is
      // permitted ONLY inside the 24h service window (enforced above); template sends are
      // always fine. Assert it here so the rule lives in the policy, not just this handler.
      assertAdminActionAllowed("cs_reply", {
        freeform: !template_id?.trim(),
        withinServiceWindow: windowOpen,
      });

      const waRes = await fetch(
        `https://graph.facebook.com/v19.0/${waPhoneId}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${waToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(waPayload),
        }
      );

      if (!waRes.ok) {
        const errBody = await waRes.text().catch(() => "");
        console.error("[admin/conversations/send] WhatsApp API error:", errBody);
        res.status(502).json({ error: "whatsapp_api_error" });
        return;
      }

      const waData = (await waRes.json()) as { messages?: Array<{ id: string }> };
      res.json({ ok: true, waMessageId: waData.messages?.[0]?.id ?? null });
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

  // POST /admin/broadcast — admin-triggered marketing broadcast (governance: audience_broadcast).
  // Filters the audience to marketing_opt_in=true users. assertAudienceSendAllowed enforces
  // the consent gate per-recipient so any data inconsistency throws before a row is written.
  // Transactional sends (booking confirmed, day-of) never route through this path.
  router.post("/broadcast", async (req, res, next) => {
    const { templateId } = (req.body ?? {}) as { templateId?: string };
    if (!templateId?.trim()) {
      res.status(422).json({ error: "templateId required" });
      return;
    }

    try {
      const { rows } = await query<{ user_id: number; marketing_opt_in: boolean }>(
        `SELECT user_id, marketing_opt_in FROM users WHERE marketing_opt_in = true`
      );

      const eligible: number[] = [];
      for (const recipient of rows) {
        assertAudienceSendAllowed("marketing", { marketingOptIn: recipient.marketing_opt_in });
        eligible.push(recipient.user_id);
      }

      res.json({ ok: true, templateId: templateId.trim(), recipientCount: eligible.length });
    } catch (err) {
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

  // ── GET /admin/users ─────────────────────────────────────────────────────
  // Searchable, paginated user list. Excludes GDPR-anonymized rows.
  router.get("/users", async (req, res, next) => {
    const q = typeof req.query["q"] === "string" ? req.query["q"].trim() : "";
    const page = Math.max(1, parseInt(String(req.query["page"] ?? "1"), 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(String(req.query["limit"] ?? "20"), 10) || 20));
    const offset = (page - 1) * limit;

    try {
      const countResult = await query<{ total: string }>(
        `SELECT COUNT(*) AS total
         FROM users u
         WHERE u.anonymized_at IS NULL
           AND ($1 = '' OR u.first_name ILIKE '%' || $1 || '%'
                        OR u.last_name  ILIKE '%' || $1 || '%'
                        OR u.email      ILIKE '%' || $1 || '%'
                        OR u.phone      ILIKE '%' || $1 || '%')`,
        [q]
      );
      const total = parseInt(countResult.rows[0]?.total ?? "0", 10);

      const listResult = await query<{
        user_id: number;
        first_name: string | null;
        last_name: string | null;
        email: string | null;
        language: string;
        created_at: string;
        booking_count: string;
        taste_done: boolean;
      }>(
        `SELECT
           u.user_id, u.first_name, u.last_name, u.email, u.language, u.created_at,
           COUNT(DISTINCT b.booking_id) AS booking_count,
           (tp.user_id IS NOT NULL) AS taste_done
         FROM users u
         LEFT JOIN user_taste_profile tp ON tp.user_id = u.user_id
         LEFT JOIN bookings b ON b.user_id = u.user_id AND b.anonymized_at IS NULL
         WHERE u.anonymized_at IS NULL
           AND ($1 = '' OR u.first_name ILIKE '%' || $1 || '%'
                        OR u.last_name  ILIKE '%' || $1 || '%'
                        OR u.email      ILIKE '%' || $1 || '%'
                        OR u.phone      ILIKE '%' || $1 || '%')
         GROUP BY u.user_id, tp.user_id
         ORDER BY u.created_at DESC
         LIMIT $2 OFFSET $3`,
        [q, limit, offset]
      );

      res.json({
        users: listResult.rows.map((u) => ({
          ...u,
          booking_count: parseInt(String(u.booking_count), 10),
        })),
        total,
        page,
        limit,
      });
    } catch (err) {
      next(err);
    }
  });

  // ── GET /admin/users/:id ──────────────────────────────────────────────────
  // Full user detail: profile, taste axes, restrictions, bookings, billing.
  router.get("/users/:id", async (req, res, next) => {
    const rawId = req.params["id"] ?? "";
    const userId = parseInt(rawId, 10);
    if (isNaN(userId)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }

    try {
      const userResult = await query<{
        user_id: number;
        first_name: string | null;
        last_name: string | null;
        email: string | null;
        language: string;
        created_at: string;
        anonymized_at: string | null;
      }>(
        `SELECT user_id, first_name, last_name, email, language, created_at, anonymized_at
         FROM users WHERE user_id = $1`,
        [userId]
      );

      if (userResult.rowCount === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }

      const user = userResult.rows[0]!;

      const [tasteResult, restrictionsResult, cuisineResult, historyResult, bookingsResult, billingResult] =
        await Promise.all([
          query<{
            axis_active_calm: number;
            axis_handson_spectator: number;
            axis_novelty_comfort: number;
            axis_heady_sensory: number;
            axis_lively_intimate: number;
            category_vector: Record<string, number>;
            preferred_occasion: string | null;
            preferred_theme_tags: string[];
            updated_at: string;
          }>(
            `SELECT axis_active_calm, axis_handson_spectator, axis_novelty_comfort,
                    axis_heady_sensory, axis_lively_intimate, category_vector,
                    preferred_occasion, preferred_theme_tags, updated_at
             FROM user_taste_profile WHERE user_id = $1`,
            [userId]
          ),
          query<{ restriction: string }>(
            `SELECT restriction FROM user_restrictions WHERE user_id = $1`,
            [userId]
          ),
          query<{ food_type: string }>(
            `SELECT food_type FROM user_cuisine_blocklist WHERE user_id = $1`,
            [userId]
          ),
          query<{
            id: number;
            entity_type: string;
            entity_id: number;
            category: string | null;
            done_at: string;
          }>(
            `SELECT id, entity_type, entity_id, category, done_at
             FROM user_experience_history
             WHERE user_id = $1
             ORDER BY done_at DESC
             LIMIT 20`,
            [userId]
          ),
          query<{
            booking_id: number;
            type: string;
            status: string;
            date: string;
            group_size: number;
            budget_tier: number;
            created_at: string;
          }>(
            `SELECT booking_id, type, status, date, group_size, budget_tier, created_at
             FROM bookings
             WHERE user_id = $1 AND anonymized_at IS NULL
             ORDER BY created_at DESC
             LIMIT 10`,
            [userId]
          ),
          query<{
            id: number;
            booking_id: number;
            type: string;
            amount_eur: string;
            provider_ref: string | null;
            created_at: string;
          }>(
            `SELECT id, booking_id, type, amount_eur, provider_ref, created_at
             FROM billing_ledger
             WHERE user_id = $1
             ORDER BY created_at DESC
             LIMIT 10`,
            [userId]
          ),
        ]);

      res.json({
        user: {
          ...user,
          taste: tasteResult.rows[0] ?? null,
          restrictions: restrictionsResult.rows.map((r) => r.restriction),
          cuisine_blocklist: cuisineResult.rows.map((r) => r.food_type),
          experience_history: historyResult.rows,
          bookings: bookingsResult.rows,
          billing: billingResult.rows,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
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

