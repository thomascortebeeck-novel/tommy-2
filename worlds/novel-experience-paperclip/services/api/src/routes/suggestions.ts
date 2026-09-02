/**
 * Admin venue-suggestions queue (2026-07-26).
 *
 * POST  /admin/suggestions          — create one or a batch (discovery + manual-add)
 * GET   /admin/suggestions          — list (paginated, ?status=&kind=)
 * GET   /admin/suggestions/:id      — one suggestion (incl. extracted_payload)
 * PATCH /admin/suggestions/:id      — status transitions + edits + extraction writeback
 * POST  /admin/suggestions/:id/publish — create live rows (see publish route)
 *
 * HARD RAIL: zero DELETE SQL — archive via status. All bodies Zod-validated.
 */
import { Router, type IRouter } from "express";
import { query, withTransaction } from "@novel/db";
import type { AppDeps } from "../app.js";
import { requireAuth, requireAdmin, serviceOrAdmin } from "./middleware.js";
import { notifySlack } from "../lib/notifySlack.js";
import { clearBrowseCache } from "../lib/browseCache.js";
import {
  VenueSuggestionCreate, VenueSuggestionUpdate, VenueSuggestionPublish,
  suggestionDedupeKey, assertSuggestionTransition,
  assertPartnershipTransition, isPublishable,
  type SuggestionStatus, type PartnershipStatus,
} from "@novel/shared";

function parsePage(raw: unknown): { page: number; limit: number; offset: number } {
  const page = Math.max(1, parseInt(String(raw ?? "1"), 10) || 1);
  const limit = 20;
  return { page, limit, offset: (page - 1) * limit };
}

export function suggestionsRouter(deps: AppDeps): IRouter {
  const router = Router();
  // Per-route auth: everything is admin-only EXCEPT POST /suggestions, which the
  // scoped discovery service token may also reach (create suggestions → needs_review).
  // Publish/edit/read stay admin-only — the service token can never publish.
  const adminOnly = [requireAuth(deps), requireAdmin(deps)];

  // POST /admin/suggestions  (single object OR array) — admins OR discovery service token
  router.post("/suggestions", serviceOrAdmin(deps), async (req, res, next) => {
    const raw = req.body;
    const items = Array.isArray(raw) ? raw : [raw];
    const parsedAll = items.map((it) => VenueSuggestionCreate.safeParse(it ?? {}));
    const bad = parsedAll.find((p) => !p.success);
    if (bad && !bad.success) {
      res.status(422).json({ error: "validation", issues: bad.error.issues });
      return;
    }

    try {
      const created: unknown[] = [];
      let deduped = 0;
      for (const p of parsedAll) {
        if (!p.success) continue; // unreachable — guarded above
        const d = p.data;
        const dedupeKey = suggestionDedupeKey(d.name, d.city);
        const row = await query<{ suggestion_id: number; name: string; kind: string; status: string }>(
          `INSERT INTO venue_suggestions
             (kind, name, city, source_type, source_url, dedupe_key, status,
              bookable_online, upfront_payment, booking_channel, booking_channel_details, discovery_notes)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
           ON CONFLICT (dedupe_key) DO NOTHING
           RETURNING suggestion_id, name, kind, status`,
          [d.kind, d.name, d.city, d.sourceType, d.sourceUrl ?? null, dedupeKey, d.status,
           d.bookableOnline ?? null, d.upfrontPayment ?? null,
           d.bookingChannel ?? null,
           d.bookingChannelDetails ? JSON.stringify(d.bookingChannelDetails) : null,
           d.discoveryNotes ?? null],
        );
        if ((row.rowCount ?? 0) === 0) { deduped++; continue; }
        created.push(row.rows[0]);
      }
      void notifySlack("admin/suggestions", "venue suggestions ingested", { created: created.length, deduped });
      res.status(201).json({ created: created.length, deduped, suggestions: created });
    } catch (err) {
      next(err);
    }
  });

  // GET /admin/suggestions?status=&kind=&page=
  router.get("/suggestions", ...adminOnly, async (req, res, next) => {
    const status = typeof req.query["status"] === "string" ? req.query["status"] : "";
    const kind = typeof req.query["kind"] === "string" ? req.query["kind"] : "";
    const { page, limit, offset } = parsePage(req.query["page"]);
    try {
      const countRow = await query<{ total: string }>(
        `SELECT count(*) AS total FROM venue_suggestions
         WHERE ($1 = '' OR status = $1) AND ($2 = '' OR kind = $2)`,
        [status, kind],
      );
      const listRow = await query(
        `SELECT suggestion_id, kind, name, city, source_type, source_url, dedupe_key, status,
                bookable_online, upfront_payment, booking_channel,
                partnership_status, reservation_email, booking_profile_at,
                published_partner_id, published_restaurant_id, published_activity_id,
                created_at, updated_at
         FROM venue_suggestions
         WHERE ($1 = '' OR status = $1) AND ($2 = '' OR kind = $2)
         ORDER BY created_at DESC
         LIMIT $3 OFFSET $4`,
        [status, kind, limit, offset],
      );
      res.json({
        suggestions: listRow.rows,
        total: parseInt(countRow.rows[0]?.total ?? "0", 10),
        page, limit,
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /admin/suggestions/:id
  router.get("/suggestions/:id", ...adminOnly, async (req, res, next) => {
    const id = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(id)) { res.status(400).json({ error: "invalid_id" }); return; }
    try {
      const row = await query(
        `SELECT * FROM venue_suggestions WHERE suggestion_id = $1`, [id],
      );
      if ((row.rowCount ?? 0) === 0) { res.status(404).json({ error: "not_found" }); return; }
      res.json({ suggestion: row.rows[0] });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /admin/suggestions/:id
  router.patch("/suggestions/:id", ...adminOnly, async (req, res, next) => {
    const id = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(id)) { res.status(400).json({ error: "invalid_id" }); return; }

    const parsed = VenueSuggestionUpdate.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const d = parsed.data;

    try {
      const cur = await query<{ status: SuggestionStatus; partnership_status: PartnershipStatus }>(
        `SELECT status, partnership_status FROM venue_suggestions WHERE suggestion_id = $1`, [id],
      );
      if ((cur.rowCount ?? 0) === 0) { res.status(404).json({ error: "not_found" }); return; }

      if (d.status !== undefined) {
        try {
          assertSuggestionTransition(cur.rows[0]!.status, d.status);
        } catch {
          res.status(409).json({ error: "illegal_transition", from: cur.rows[0]!.status, to: d.status });
          return;
        }
      }

      // The partnership lifecycle advances INDEPENDENTLY of the extraction
      // pipeline above (a venue can be fully extracted and still awaiting a
      // reply), so it gets its own guard rather than sharing that one.
      if (d.partnershipStatus !== undefined) {
        try {
          assertPartnershipTransition(cur.rows[0]!.partnership_status, d.partnershipStatus);
        } catch {
          res.status(409).json({
            error: "illegal_partnership_transition",
            from: cur.rows[0]!.partnership_status,
            to: d.partnershipStatus,
          });
          return;
        }
      }

      const colMap: Record<string, unknown> = {};
      if (d.status                !== undefined) colMap["status"]                  = d.status;
      if (d.reviewerNotes         !== undefined) colMap["reviewer_notes"]          = d.reviewerNotes;
      if (d.bookableOnline        !== undefined) colMap["bookable_online"]         = d.bookableOnline;
      if (d.upfrontPayment        !== undefined) colMap["upfront_payment"]         = d.upfrontPayment;
      if (d.bookingChannel        !== undefined) colMap["booking_channel"]         = d.bookingChannel;
      if (d.discoveryNotes        !== undefined) colMap["discovery_notes"]         = d.discoveryNotes;
      if (d.bookingChannelDetails !== undefined) colMap["booking_channel_details"] =
        d.bookingChannelDetails === null ? null : JSON.stringify(d.bookingChannelDetails);
      if (d.extractedPayload      !== undefined) colMap["extracted_payload"]       =
        d.extractedPayload === null ? null : JSON.stringify(d.extractedPayload);
      if (d.axisScores            !== undefined) colMap["axis_scores"]             =
        d.axisScores === null ? null : JSON.stringify(d.axisScores);
      if (d.reservationEmail      !== undefined) colMap["reservation_email"]        = d.reservationEmail;
      if (d.partnershipStatus     !== undefined) colMap["partnership_status"]       = d.partnershipStatus;
      if (d.bookingProfile        !== undefined) {
        colMap["booking_profile"] = d.bookingProfile === null ? null : JSON.stringify(d.bookingProfile);
        // Stamped here, not by the prober: providers change, and a reviewer needs
        // to know how old the probe is without trusting a self-reported field.
        colMap["booking_profile_at"] = d.bookingProfile === null ? null : new Date().toISOString();
      }

      if (Object.keys(colMap).length === 0) { res.status(422).json({ error: "no_fields_to_update" }); return; }
      colMap["updated_at"] = new Date().toISOString();
      if (d.status === "needs_review" || d.status === "published" || d.status === "rejected") {
        colMap["reviewed_at"] = new Date().toISOString();
      }

      const clauses: string[] = [];
      const params: unknown[] = [];
      let idx = 1;
      for (const [col, val] of Object.entries(colMap)) {
        clauses.push(col + " = $" + String(idx++));
        params.push(val);
      }
      params.push(id);
      // clauses hold only internal column names + $N placeholders — no user data interpolated (§15.4 safe)
      const updateSql =
        "UPDATE venue_suggestions SET " + clauses.join(", ") +
        " WHERE suggestion_id = $" + String(idx) +
        " RETURNING suggestion_id, status";
      const result = await query(updateSql, params);
      res.json({ suggestion: result.rows[0] });
    } catch (err) {
      next(err);
    }
  });

  // POST /admin/suggestions/:id/publish
  router.post("/suggestions/:id/publish", ...adminOnly, async (req, res, next) => {
    const id = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(id)) { res.status(400).json({ error: "invalid_id" }); return; }

    const parsed = VenueSuggestionPublish.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const { partner, restaurant, activity } = parsed.data;

    try {
      const cur = await query<{ status: string; partnership_status: PartnershipStatus }>(
        `SELECT status, partnership_status FROM venue_suggestions WHERE suggestion_id = $1`, [id],
      );
      if ((cur.rowCount ?? 0) === 0) { res.status(404).json({ error: "not_found" }); return; }
      if (cur.rows[0]!.status !== "needs_review") {
        res.status(409).json({ error: "not_publishable", status: cur.rows[0]!.status });
        return;
      }
      // Partnership-first gate (operator 2026-08-06). A venue only becomes
      // bookable once it has agreed to the pay-on-location arrangement —
      // otherwise a guest could be sent somewhere that demands payment at the
      // door, which is the exact thing this pipeline exists to prevent.
      // Self-service venues (widget + no prepay) are set to `agreed` by the
      // prober, since there is nothing to negotiate; see needsPartnershipPitch.
      if (!isPublishable(cur.rows[0]!.partnership_status)) {
        res.status(409).json({
          error: "partnership_not_agreed",
          partnershipStatus: cur.rows[0]!.partnership_status,
        });
        return;
      }

      const out = await withTransaction(async (client) => {
        const pr = await client.query<{ partner_id: number }>(
          `INSERT INTO partners
             (company_name, contact_first, contact_last, phone, whatsapp, email, website, description, webhook_url,
              image_asset_id, image_url, booking_channel, booking_channel_details)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
           RETURNING partner_id`,
          [partner.companyName, partner.contactFirst ?? null, partner.contactLast ?? null,
           partner.phone ?? null, partner.whatsapp ?? null, partner.email ?? null,
           partner.website ?? null, partner.description ?? null, partner.webhookUrl ?? null,
           partner.imageAssetId ?? null, partner.imageUrl ?? null,
           partner.bookingChannel ?? null,
           partner.bookingChannelDetails ? JSON.stringify(partner.bookingChannelDetails) : null],
        );
        const partnerId = pr.rows[0]!.partner_id;

        let restaurantId: number | null = null;
        let activityId: number | null = null;

        if (restaurant) {
          const rr = await client.query<{ restaurant_id: number }>(
            `INSERT INTO restaurants
               (partner_id, name, lat, lng, price_tier, capacity_max,
                axis_active_calm, axis_handson_spectator, axis_novelty_comfort,
                axis_heady_sensory, axis_lively_intimate,
                accessibility_flags, theme_tags, address, description_nl, description_en,
                image_asset_id, image_url)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
             RETURNING restaurant_id`,
            [partnerId, restaurant.name, restaurant.lat, restaurant.lng, restaurant.priceTier, restaurant.capacityMax,
             restaurant.axisActiveCalm, restaurant.axisHandsonSpectator, restaurant.axisNoveltyComfort,
             restaurant.axisHeadySensory, restaurant.axisLivelyIntimate,
             restaurant.accessibilityFlags, restaurant.themeTags, restaurant.address ?? null,
             restaurant.descriptionNl ?? null, restaurant.descriptionEn ?? null,
             restaurant.imageAssetId ?? null, restaurant.imageUrl ?? null],
          );
          restaurantId = rr.rows[0]!.restaurant_id;
          for (const foodType of restaurant.foodTypes) {
            await client.query(
              `INSERT INTO restaurant_has_food_type (restaurant_id, food_type)
               VALUES ($1,$2) ON CONFLICT DO NOTHING`,
              [restaurantId, foodType],
            );
          }
        } else if (activity) {
          const ar = await client.query<{ activity_id: number }>(
            `INSERT INTO activities
               (partner_id, name, lat, lng, price_tier, duration_min, capacity_min, capacity_max,
                indoor_outdoor, weather_sensitive, language, accessibility_flags,
                axis_scores, category_vector, theme_tags, address, description_nl, description_en,
                image_asset_id, image_url)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20)
             RETURNING activity_id`,
            [partnerId, activity.name, activity.lat, activity.lng, activity.priceTier,
             activity.durationMin ?? null, activity.capacityMin, activity.capacityMax,
             activity.indoorOutdoor ?? null, activity.weatherSensitive, activity.language ?? null,
             activity.accessibilityFlags, activity.axisScores, activity.categoryVector,
             activity.themeTags, activity.address ?? null, activity.descriptionNl ?? null, activity.descriptionEn ?? null,
             activity.imageAssetId ?? null, activity.imageUrl ?? null],
          );
          activityId = ar.rows[0]!.activity_id;
          for (const { category, weight } of activity.categories) {
            await client.query(
              `INSERT INTO activity_has_category (activity_id, category, weight)
               VALUES ($1,$2,$3) ON CONFLICT (activity_id, category) DO UPDATE SET weight = EXCLUDED.weight`,
              [activityId, category, weight],
            );
          }
        }

        await client.query(
          `UPDATE venue_suggestions
             SET status = 'published', published_partner_id = $2,
                 published_restaurant_id = $3, published_activity_id = $4,
                 published_at = now(), updated_at = now()
           WHERE suggestion_id = $1`,
          [id, partnerId, restaurantId, activityId],
        );
        return { partnerId, restaurantId, activityId };
      });

      void notifySlack("admin/suggestions", "venue published", { suggestionId: id, ...out });
      clearBrowseCache();
      res.status(201).json({ ok: true, ...out });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
