/**
 * Admin Partners CRM endpoints (NOVA-289).
 *
 * GET  /admin/partners          — list/search partners (paginated)
 * GET  /admin/partners/:id      — one partner + its venues
 * POST /admin/partners          — create partner
 * PATCH /admin/partners/:id     — update (archive via active=false — never DELETE §24.2)
 *
 * GET  /admin/activities        — list/search activities (paginated)
 * GET  /admin/activities/:id    — one activity + categories
 * POST /admin/activities        — create (with categories)
 * PATCH /admin/activities/:id   — update (categories are upserted, never deleted)
 *
 * GET  /admin/restaurants       — list/search restaurants (paginated)
 * GET  /admin/restaurants/:id   — one restaurant + food types
 * POST /admin/restaurants       — create (with food types)
 * PATCH /admin/restaurants/:id  — update (food types appended, never deleted)
 *
 * HARD RAIL: zero DELETE SQL — §24.2 append-only / archive-not-delete.
 * All queries parameterized; every body Zod-validated.
 */
import { Router, type IRouter } from "express";
import { query, withTransaction } from "@novel/db";
import type { AppDeps } from "../app.js";
import { requireAuth, requireAdmin } from "./middleware.js";
import { notifySlack } from "../lib/notifySlack.js";
import { clearBrowseCache } from "../lib/browseCache.js";
import {
  PartnerCreate, PartnerUpdate,
  ActivityCreate, ActivityUpdate,
  RestaurantCreate, RestaurantUpdate,
} from "@novel/shared";

// ── sentinel error for missing rows inside transactions ───────────────────────
class NotFoundError extends Error {
  constructor() { super("not_found"); this.name = "NotFoundError"; }
}

// ── helpers ───────────────────────────────────────────────────────────────────

/**
 * Build a parameterized SET clause from a col→value map.
 * Column names MUST be internal constants, never user input.
 * Only entries where value !== undefined are emitted.
 */
function buildSet(
  map: Record<string, unknown>,
  startIdx: number,
): { sql: string; params: unknown[]; nextIdx: number } {
  const clauses: string[] = [];
  const params: unknown[] = [];
  let idx = startIdx;
  for (const [col, val] of Object.entries(map)) {
    if (val !== undefined) {
      clauses.push(`${col} = $${idx++}`);
      params.push(val);
    }
  }
  return { sql: clauses.join(", "), params, nextIdx: idx };
}

function parsePage(raw: unknown): { page: number; limit: number; offset: number } {
  const page = Math.max(1, parseInt(String(raw ?? "1"), 10) || 1);
  const limit = 20;
  return { page, limit, offset: (page - 1) * limit };
}

// ── router factory ────────────────────────────────────────────────────────────

export function partnersRouter(deps: AppDeps): IRouter {
  const router = Router();
  router.use(requireAuth(deps));
  router.use(requireAdmin(deps));

  /* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━  PARTNERS  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

  // GET /admin/partners?q=&page=&includeArchived=
  router.get("/partners", async (req, res, next) => {
    const q = typeof req.query["q"] === "string" ? req.query["q"].trim() : "";
    const { page, limit, offset } = parsePage(req.query["page"]);
    const includeArchived = req.query["includeArchived"] === "true";

    try {
      const countRow = await query<{ total: string }>(
        `SELECT count(*) AS total FROM partners
         WHERE ($1 = '' OR company_name ILIKE '%' || $1 || '%'
                        OR email        ILIKE '%' || $1 || '%')
           AND ($2::boolean OR active = true)`,
        [q, includeArchived],
      );

      const listRow = await query<{
        partner_id: number;
        company_name: string;
        email: string | null;
        phone: string | null;
        active: boolean;
        created_at: string;
        activity_count: string;
        restaurant_count: string;
      }>(
        `SELECT
           p.partner_id, p.company_name, p.email, p.phone, p.active, p.created_at,
           count(DISTINCT a.activity_id)   AS activity_count,
           count(DISTINCT r.restaurant_id) AS restaurant_count
         FROM partners p
         LEFT JOIN activities  a ON a.partner_id = p.partner_id
         LEFT JOIN restaurants r ON r.partner_id = p.partner_id
         WHERE ($1 = '' OR p.company_name ILIKE '%' || $1 || '%'
                        OR p.email        ILIKE '%' || $1 || '%')
           AND ($2::boolean OR p.active = true)
         GROUP BY p.partner_id
         ORDER BY p.company_name ASC
         LIMIT $3 OFFSET $4`,
        [q, includeArchived, limit, offset],
      );

      res.json({
        partners: listRow.rows.map((p) => ({
          ...p,
          activity_count:   parseInt(String(p.activity_count), 10),
          restaurant_count: parseInt(String(p.restaurant_count), 10),
        })),
        total: parseInt(countRow.rows[0]?.total ?? "0", 10),
        page,
        limit,
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /admin/partners/:id
  router.get("/partners/:id", async (req, res, next) => {
    const partnerId = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(partnerId)) { res.status(400).json({ error: "invalid_id" }); return; }

    try {
      const partnerRow = await query<{
        partner_id: number; company_name: string;
        contact_first: string | null; contact_last: string | null;
        phone: string | null; whatsapp: string | null;
        email: string | null; website: string | null;
        description: string | null; webhook_url: string | null;
        active: boolean; created_at: string;
        imageAssetId: string | null; imageUrl: string | null;
        bookingChannel: string | null;
        bookingChannelDetails: Record<string, unknown> | null;
      }>(
        `SELECT partner_id, company_name, contact_first, contact_last,
                phone, whatsapp, email, website, description, webhook_url, active, created_at,
                image_asset_id AS "imageAssetId", image_url AS "imageUrl",
                booking_channel AS "bookingChannel", booking_channel_details AS "bookingChannelDetails"
         FROM partners WHERE partner_id = $1`,
        [partnerId],
      );
      if ((partnerRow.rowCount ?? 0) === 0) { res.status(404).json({ error: "not_found" }); return; }

      const [acts, rests] = await Promise.all([
        query<{
          activity_id: number; name: string; price_tier: number;
          indoor_outdoor: string | null; weather_sensitive: boolean;
          theme_tags: string[]; active: boolean;
        }>(
          `SELECT activity_id, name, price_tier, indoor_outdoor, weather_sensitive, theme_tags, active
           FROM activities WHERE partner_id = $1 ORDER BY name ASC`,
          [partnerId],
        ),
        query<{
          restaurant_id: number; name: string; price_tier: number;
          theme_tags: string[]; active: boolean;
        }>(
          `SELECT restaurant_id, name, price_tier, theme_tags, active
           FROM restaurants WHERE partner_id = $1 ORDER BY name ASC`,
          [partnerId],
        ),
      ]);

      res.json({
        partner: {
          ...partnerRow.rows[0],
          activities:  acts.rows,
          restaurants: rests.rows,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /admin/partners
  router.post("/partners", async (req, res, next) => {
    const parsed = PartnerCreate.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const d = parsed.data;

    try {
      const result = await query<{ partner_id: number; company_name: string; active: boolean; created_at: string }>(
        `INSERT INTO partners
           (company_name, contact_first, contact_last, phone, whatsapp, email, website, description, webhook_url,
            image_asset_id, image_url, booking_channel, booking_channel_details)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         RETURNING partner_id, company_name, active, created_at`,
        [d.companyName, d.contactFirst ?? null, d.contactLast ?? null,
         d.phone ?? null, d.whatsapp ?? null, d.email ?? null,
         d.website ?? null, d.description ?? null, d.webhookUrl ?? null,
         d.imageAssetId ?? null, d.imageUrl ?? null,
         d.bookingChannel ?? null,
         d.bookingChannelDetails ? JSON.stringify(d.bookingChannelDetails) : null],
      );
      void notifySlack("admin/partners", "partner created", { partnerId: result.rows[0]?.partner_id });
      res.status(201).json({ partner: result.rows[0] });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /admin/partners/:id
  router.patch("/partners/:id", async (req, res, next) => {
    const partnerId = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(partnerId)) { res.status(400).json({ error: "invalid_id" }); return; }

    const parsed = PartnerUpdate.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const d = parsed.data;

    const colMap: Record<string, unknown> = {};
    if (d.companyName  !== undefined) colMap["company_name"]  = d.companyName;
    if (d.contactFirst !== undefined) colMap["contact_first"] = d.contactFirst;
    if (d.contactLast  !== undefined) colMap["contact_last"]  = d.contactLast;
    if (d.phone        !== undefined) colMap["phone"]         = d.phone;
    if (d.whatsapp     !== undefined) colMap["whatsapp"]      = d.whatsapp;
    if (d.email        !== undefined) colMap["email"]         = d.email;
    if (d.website      !== undefined) colMap["website"]       = d.website;
    if (d.description  !== undefined) colMap["description"]   = d.description;
    if (d.webhookUrl   !== undefined) colMap["webhook_url"]   = d.webhookUrl;
    if (d.imageAssetId !== undefined) colMap["image_asset_id"] = d.imageAssetId;
    if (d.imageUrl     !== undefined) colMap["image_url"]     = d.imageUrl;
    if (d.bookingChannel        !== undefined) colMap["booking_channel"]         = d.bookingChannel;
    if (d.bookingChannelDetails !== undefined) colMap["booking_channel_details"] =
      d.bookingChannelDetails === null ? null : JSON.stringify(d.bookingChannelDetails);
    if (d.active       !== undefined) colMap["active"]        = d.active;

    if (Object.keys(colMap).length === 0) {
      res.status(422).json({ error: "no_fields_to_update" }); return;
    }

    try {
      const { sql, params, nextIdx } = buildSet(colMap, 1);
      params.push(partnerId);
      // sql contains only $N placeholders (col = $1, col = $2 ...); no user data interpolated (§15.4 safe)
      const updateSql = "UPDATE partners SET " + sql + " WHERE partner_id = $" + String(nextIdx) + " RETURNING partner_id, company_name, active";
      const result = await query(updateSql, params);
      if ((result.rowCount ?? 0) === 0) { res.status(404).json({ error: "not_found" }); return; }
      res.json({ partner: result.rows[0] });
    } catch (err) {
      next(err);
    }
  });

  /* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━  ACTIVITIES  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

  // GET /admin/activities?q=&partnerId=&page=&includeArchived=
  router.get("/activities", async (req, res, next) => {
    const q = typeof req.query["q"] === "string" ? req.query["q"].trim() : "";
    const partnerIdRaw = req.query["partnerId"];
    const partnerId = partnerIdRaw ? parseInt(String(partnerIdRaw), 10) : null;
    const { page, limit, offset } = parsePage(req.query["page"]);
    const includeArchived = req.query["includeArchived"] === "true";

    try {
      const countRow = await query<{ total: string }>(
        `SELECT count(*) AS total FROM activities a
         WHERE ($1 = '' OR a.name ILIKE '%' || $1 || '%')
           AND ($2::bigint IS NULL OR a.partner_id = $2::bigint)
           AND ($3::boolean OR a.active = true)`,
        [q, partnerId, includeArchived],
      );

      const listRow = await query<{
        activity_id: number; partner_id: number; name: string;
        price_tier: number; indoor_outdoor: string | null;
        weather_sensitive: boolean; theme_tags: string[];
        active: boolean; partner_name: string | null;
      }>(
        `SELECT
           a.activity_id, a.partner_id, a.name, a.price_tier,
           a.indoor_outdoor, a.weather_sensitive, a.theme_tags, a.active,
           p.company_name AS partner_name
         FROM activities a
         LEFT JOIN partners p ON p.partner_id = a.partner_id
         WHERE ($1 = '' OR a.name ILIKE '%' || $1 || '%')
           AND ($2::bigint IS NULL OR a.partner_id = $2::bigint)
           AND ($3::boolean OR a.active = true)
         ORDER BY a.name ASC
         LIMIT $4 OFFSET $5`,
        [q, partnerId, includeArchived, limit, offset],
      );

      res.json({
        activities: listRow.rows,
        total: parseInt(countRow.rows[0]?.total ?? "0", 10),
        page,
        limit,
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /admin/activities/:id
  router.get("/activities/:id", async (req, res, next) => {
    const activityId = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(activityId)) { res.status(400).json({ error: "invalid_id" }); return; }

    try {
      const actRow = await query<{
        activity_id: number; partner_id: number; name: string;
        lat: number; lng: number; price_tier: number;
        duration_min: number | null; capacity_min: number; capacity_max: number;
        indoor_outdoor: string | null; weather_sensitive: boolean;
        language: string | null; accessibility_flags: string[]; exposure_tags: string[];
        axis_scores: Record<string, number>; category_vector: Record<string, number>;
        theme_tags: string[]; address: string | null;
        description_nl: string | null; description_en: string | null;
        dress_code: string | null; essentials_nl: string | null;
        essentials_en: string | null; min_age: number | null;
        fun_fact: string | null; active: boolean;
        imageAssetId: string | null; imageUrl: string | null;
      }>(
        `SELECT activity_id, partner_id, name, lat, lng, price_tier, duration_min,
                capacity_min, capacity_max, indoor_outdoor, weather_sensitive, language,
                accessibility_flags, exposure_tags, axis_scores, category_vector, theme_tags,
                address, description_nl, description_en,
                dress_code, essentials_nl, essentials_en, min_age, fun_fact, active,
                image_asset_id AS "imageAssetId", image_url AS "imageUrl"
         FROM activities WHERE activity_id = $1`,
        [activityId],
      );
      if ((actRow.rowCount ?? 0) === 0) { res.status(404).json({ error: "not_found" }); return; }

      const cats = await query<{ category: string; weight: number }>(
        `SELECT category, weight FROM activity_has_category
         WHERE activity_id = $1 ORDER BY weight DESC, category ASC`,
        [activityId],
      );

      res.json({ activity: { ...actRow.rows[0], categories: cats.rows } });
    } catch (err) {
      next(err);
    }
  });

  // POST /admin/activities
  router.post("/activities", async (req, res, next) => {
    const parsed = ActivityCreate.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const d = parsed.data;

    try {
      const result = await withTransaction(async (client) => {
        const row = await client.query<{ activity_id: number; name: string; active: boolean }>(
          `INSERT INTO activities
             (partner_id, name, lat, lng, price_tier, duration_min, capacity_min, capacity_max,
              indoor_outdoor, weather_sensitive, language, accessibility_flags, exposure_tags,
              axis_scores, category_vector, theme_tags, address, description_nl, description_en,
              dress_code, essentials_nl, essentials_en, min_age,
              image_asset_id, image_url)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25)
           RETURNING activity_id, name, active`,
          [d.partnerId, d.name, d.lat, d.lng, d.priceTier,
           d.durationMin ?? null, d.capacityMin, d.capacityMax,
           d.indoorOutdoor ?? null, d.weatherSensitive, d.language ?? null,
           d.accessibilityFlags, d.exposureTags, d.axisScores, d.categoryVector,
           d.themeTags, d.address ?? null, d.descriptionNl ?? null, d.descriptionEn ?? null,
           d.dressCode ?? null, d.essentialsNl ?? null, d.essentialsEn ?? null, d.minAge ?? null,
           d.imageAssetId ?? null, d.imageUrl ?? null],
        );
        const activityId = row.rows[0]!.activity_id;
        for (const { category, weight } of d.categories) {
          await client.query(
            `INSERT INTO activity_has_category (activity_id, category, weight)
             VALUES ($1,$2,$3)
             ON CONFLICT (activity_id, category) DO UPDATE SET weight = EXCLUDED.weight`,
            [activityId, category, weight],
          );
        }
        return row.rows[0]!;
      });

      void notifySlack("admin/activities", "activity created", { activityId: result.activity_id });
      clearBrowseCache();
      res.status(201).json({ activity: result });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /admin/activities/:id
  router.patch("/activities/:id", async (req, res, next) => {
    const activityId = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(activityId)) { res.status(400).json({ error: "invalid_id" }); return; }

    const parsed = ActivityUpdate.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const d = parsed.data;

    const colMap: Record<string, unknown> = {};
    if (d.name               !== undefined) colMap["name"]               = d.name;
    if (d.lat                !== undefined) colMap["lat"]                = d.lat;
    if (d.lng                !== undefined) colMap["lng"]                = d.lng;
    if (d.priceTier          !== undefined) colMap["price_tier"]         = d.priceTier;
    if (d.durationMin        !== undefined) colMap["duration_min"]       = d.durationMin;
    if (d.capacityMin        !== undefined) colMap["capacity_min"]       = d.capacityMin;
    if (d.capacityMax        !== undefined) colMap["capacity_max"]       = d.capacityMax;
    if (d.indoorOutdoor      !== undefined) colMap["indoor_outdoor"]     = d.indoorOutdoor;
    if (d.weatherSensitive   !== undefined) colMap["weather_sensitive"]  = d.weatherSensitive;
    if (d.language           !== undefined) colMap["language"]           = d.language;
    if (d.accessibilityFlags !== undefined) colMap["accessibility_flags"] = d.accessibilityFlags;
    if (d.exposureTags       !== undefined) colMap["exposure_tags"]       = d.exposureTags;
    if (d.axisScores         !== undefined) colMap["axis_scores"]        = d.axisScores;
    if (d.categoryVector     !== undefined) colMap["category_vector"]    = d.categoryVector;
    if (d.themeTags          !== undefined) colMap["theme_tags"]         = d.themeTags;
    if (d.address            !== undefined) colMap["address"]            = d.address;
    if (d.descriptionNl      !== undefined) colMap["description_nl"]     = d.descriptionNl;
    if (d.descriptionEn      !== undefined) colMap["description_en"]     = d.descriptionEn;
    if (d.dressCode          !== undefined) colMap["dress_code"]         = d.dressCode;
    if (d.essentialsNl       !== undefined) colMap["essentials_nl"]      = d.essentialsNl;
    if (d.essentialsEn       !== undefined) colMap["essentials_en"]      = d.essentialsEn;
    if (d.minAge             !== undefined) colMap["min_age"]            = d.minAge;
    if (d.imageAssetId       !== undefined) colMap["image_asset_id"]     = d.imageAssetId;
    if (d.imageUrl           !== undefined) colMap["image_url"]          = d.imageUrl;
    if (d.active             !== undefined) colMap["active"]             = d.active;

    const { categories } = d;
    const hasFields  = Object.keys(colMap).length > 0;
    const hasCats    = categories !== undefined;

    if (!hasFields && !hasCats) {
      res.status(422).json({ error: "no_fields_to_update" }); return;
    }

    try {
      await withTransaction(async (client) => {
        if (hasFields) {
          const { sql, params, nextIdx } = buildSet(colMap, 1);
          params.push(activityId);
          // sql contains only $N placeholders; no user data interpolated (§15.4 safe)
          const updateSql = "UPDATE activities SET " + sql + " WHERE activity_id = $" + String(nextIdx) + " RETURNING activity_id";
          const updated = await client.query(updateSql, params);
          if ((updated.rowCount ?? 0) === 0) throw new NotFoundError();
        } else {
          const exists = await client.query(
            `SELECT 1 FROM activities WHERE activity_id = $1`,
            [activityId],
          );
          if ((exists.rowCount ?? 0) === 0) throw new NotFoundError();
        }
        if (hasCats) {
          for (const { category, weight } of categories!) {
            await client.query(
              `INSERT INTO activity_has_category (activity_id, category, weight)
               VALUES ($1,$2,$3)
               ON CONFLICT (activity_id, category) DO UPDATE SET weight = EXCLUDED.weight`,
              [activityId, category, weight],
            );
          }
        }
      });
      clearBrowseCache();
      // Wave 2 (review A5/A6): a compliance-column edit (accessibility / exposure
      // / min_age for activities) may have broken an already-matched booking —
      // enqueue a post-booking revalidation. Fire-and-forget: an enqueue failure
      // is logged and NEVER fails the PATCH.
      const touchedCompliance =
        d.accessibilityFlags !== undefined ||
        d.exposureTags !== undefined ||
        d.minAge !== undefined;
      if (touchedCompliance) {
        try {
          deps.dispatchRevalidate?.({ trigger: "venue", entityType: "activity", entityId: activityId });
        } catch (e) {
          console.error(`[partners] revalidate enqueue failed for activity ${activityId}:`, e);
        }
      }
      res.json({ ok: true, activityId });
    } catch (err) {
      if (err instanceof NotFoundError) { res.status(404).json({ error: "not_found" }); return; }
      next(err);
    }
  });

  /* ━━━━━━━━━━━━━━━━━━━━━━━━━━━━  RESTAURANTS  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━ */

  // GET /admin/restaurants?q=&partnerId=&page=&includeArchived=
  router.get("/restaurants", async (req, res, next) => {
    const q = typeof req.query["q"] === "string" ? req.query["q"].trim() : "";
    const partnerIdRaw = req.query["partnerId"];
    const partnerId = partnerIdRaw ? parseInt(String(partnerIdRaw), 10) : null;
    const { page, limit, offset } = parsePage(req.query["page"]);
    const includeArchived = req.query["includeArchived"] === "true";

    try {
      const countRow = await query<{ total: string }>(
        `SELECT count(*) AS total FROM restaurants r
         WHERE ($1 = '' OR r.name ILIKE '%' || $1 || '%')
           AND ($2::bigint IS NULL OR r.partner_id = $2::bigint)
           AND ($3::boolean OR r.active = true)`,
        [q, partnerId, includeArchived],
      );

      const listRow = await query<{
        restaurant_id: number; partner_id: number; name: string;
        price_tier: number; capacity_max: number;
        theme_tags: string[]; active: boolean; partner_name: string | null;
      }>(
        `SELECT
           r.restaurant_id, r.partner_id, r.name, r.price_tier,
           r.capacity_max, r.theme_tags, r.active,
           p.company_name AS partner_name
         FROM restaurants r
         LEFT JOIN partners p ON p.partner_id = r.partner_id
         WHERE ($1 = '' OR r.name ILIKE '%' || $1 || '%')
           AND ($2::bigint IS NULL OR r.partner_id = $2::bigint)
           AND ($3::boolean OR r.active = true)
         ORDER BY r.name ASC
         LIMIT $4 OFFSET $5`,
        [q, partnerId, includeArchived, limit, offset],
      );

      res.json({
        restaurants: listRow.rows,
        total: parseInt(countRow.rows[0]?.total ?? "0", 10),
        page,
        limit,
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /admin/restaurants/:id
  router.get("/restaurants/:id", async (req, res, next) => {
    const restaurantId = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(restaurantId)) { res.status(400).json({ error: "invalid_id" }); return; }

    try {
      const restRow = await query<{
        restaurant_id: number; partner_id: number; name: string;
        lat: number; lng: number; price_tier: number; capacity_max: number;
        axis_active_calm: number; axis_handson_spectator: number;
        axis_novelty_comfort: number; axis_heady_sensory: number;
        axis_lively_intimate: number;
        accessibility_flags: string[]; dietary_options: string[];
        allergy_accommodations: string[]; theme_tags: string[];
        address: string | null; description_nl: string | null; description_en: string | null;
        dress_code: string | null; essentials_nl: string | null;
        essentials_en: string | null; min_age: number | null;
        active: boolean;
        imageAssetId: string | null; imageUrl: string | null;
      }>(
        `SELECT restaurant_id, partner_id, name, lat, lng, price_tier, capacity_max,
                axis_active_calm, axis_handson_spectator, axis_novelty_comfort,
                axis_heady_sensory, axis_lively_intimate, accessibility_flags,
                dietary_options, allergy_accommodations, theme_tags,
                address, description_nl, description_en,
                dress_code, essentials_nl, essentials_en, min_age, active,
                image_asset_id AS "imageAssetId", image_url AS "imageUrl"
         FROM restaurants WHERE restaurant_id = $1`,
        [restaurantId],
      );
      if ((restRow.rowCount ?? 0) === 0) { res.status(404).json({ error: "not_found" }); return; }

      const ftRow = await query<{ food_type: string }>(
        `SELECT food_type FROM restaurant_has_food_type
         WHERE restaurant_id = $1 ORDER BY food_type ASC`,
        [restaurantId],
      );

      res.json({
        restaurant: {
          ...restRow.rows[0],
          foodTypes: ftRow.rows.map((r) => r.food_type),
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /admin/restaurants
  router.post("/restaurants", async (req, res, next) => {
    const parsed = RestaurantCreate.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const d = parsed.data;

    try {
      const result = await withTransaction(async (client) => {
        const row = await client.query<{ restaurant_id: number; name: string; active: boolean }>(
          `INSERT INTO restaurants
             (partner_id, name, lat, lng, price_tier, capacity_max,
              axis_active_calm, axis_handson_spectator, axis_novelty_comfort,
              axis_heady_sensory, axis_lively_intimate,
              accessibility_flags, dietary_options, allergy_accommodations,
              theme_tags, address, description_nl, description_en,
              dress_code, essentials_nl, essentials_en, min_age,
              image_asset_id, image_url)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24)
           RETURNING restaurant_id, name, active`,
          [d.partnerId, d.name, d.lat, d.lng, d.priceTier, d.capacityMax,
           d.axisActiveCalm, d.axisHandsonSpectator, d.axisNoveltyComfort,
           d.axisHeadySensory, d.axisLivelyIntimate,
           d.accessibilityFlags, d.dietaryOptions, d.allergyAccommodations,
           d.themeTags, d.address ?? null,
           d.descriptionNl ?? null, d.descriptionEn ?? null,
           d.dressCode ?? null, d.essentialsNl ?? null, d.essentialsEn ?? null, d.minAge ?? null,
           d.imageAssetId ?? null, d.imageUrl ?? null],
        );
        const restaurantId = row.rows[0]!.restaurant_id;
        for (const foodType of d.foodTypes) {
          await client.query(
            `INSERT INTO restaurant_has_food_type (restaurant_id, food_type)
             VALUES ($1,$2)
             ON CONFLICT DO NOTHING`,
            [restaurantId, foodType],
          );
        }
        return row.rows[0]!;
      });

      void notifySlack("admin/restaurants", "restaurant created", { restaurantId: result.restaurant_id });
      clearBrowseCache();
      res.status(201).json({ restaurant: result });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /admin/restaurants/:id
  router.patch("/restaurants/:id", async (req, res, next) => {
    const restaurantId = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(restaurantId)) { res.status(400).json({ error: "invalid_id" }); return; }

    const parsed = RestaurantUpdate.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const d = parsed.data;

    const colMap: Record<string, unknown> = {};
    if (d.name               !== undefined) colMap["name"]                = d.name;
    if (d.lat                !== undefined) colMap["lat"]                 = d.lat;
    if (d.lng                !== undefined) colMap["lng"]                 = d.lng;
    if (d.priceTier          !== undefined) colMap["price_tier"]          = d.priceTier;
    if (d.capacityMax        !== undefined) colMap["capacity_max"]        = d.capacityMax;
    if (d.axisActiveCalm       !== undefined) colMap["axis_active_calm"]       = d.axisActiveCalm;
    if (d.axisHandsonSpectator !== undefined) colMap["axis_handson_spectator"] = d.axisHandsonSpectator;
    if (d.axisNoveltyComfort   !== undefined) colMap["axis_novelty_comfort"]   = d.axisNoveltyComfort;
    if (d.axisHeadySensory     !== undefined) colMap["axis_heady_sensory"]     = d.axisHeadySensory;
    if (d.axisLivelyIntimate   !== undefined) colMap["axis_lively_intimate"]   = d.axisLivelyIntimate;
    if (d.accessibilityFlags !== undefined) colMap["accessibility_flags"] = d.accessibilityFlags;
    if (d.dietaryOptions        !== undefined) colMap["dietary_options"]        = d.dietaryOptions;
    if (d.allergyAccommodations !== undefined) colMap["allergy_accommodations"] = d.allergyAccommodations;
    if (d.themeTags          !== undefined) colMap["theme_tags"]          = d.themeTags;
    if (d.address            !== undefined) colMap["address"]             = d.address;
    if (d.descriptionNl      !== undefined) colMap["description_nl"]      = d.descriptionNl;
    if (d.descriptionEn      !== undefined) colMap["description_en"]      = d.descriptionEn;
    if (d.dressCode          !== undefined) colMap["dress_code"]          = d.dressCode;
    if (d.essentialsNl       !== undefined) colMap["essentials_nl"]       = d.essentialsNl;
    if (d.essentialsEn       !== undefined) colMap["essentials_en"]       = d.essentialsEn;
    if (d.minAge             !== undefined) colMap["min_age"]             = d.minAge;
    if (d.imageAssetId       !== undefined) colMap["image_asset_id"]      = d.imageAssetId;
    if (d.imageUrl           !== undefined) colMap["image_url"]           = d.imageUrl;
    if (d.active             !== undefined) colMap["active"]              = d.active;

    const { foodTypes } = d;
    const hasFields      = Object.keys(colMap).length > 0;
    const hasFoodTypes   = foodTypes !== undefined;

    if (!hasFields && !hasFoodTypes) {
      res.status(422).json({ error: "no_fields_to_update" }); return;
    }

    try {
      await withTransaction(async (client) => {
        if (hasFields) {
          const { sql, params, nextIdx } = buildSet(colMap, 1);
          params.push(restaurantId);
          // sql contains only $N placeholders; no user data interpolated (§15.4 safe)
          const updateSql = "UPDATE restaurants SET " + sql + " WHERE restaurant_id = $" + String(nextIdx) + " RETURNING restaurant_id";
          const updated = await client.query(updateSql, params);
          if ((updated.rowCount ?? 0) === 0) throw new NotFoundError();
        } else {
          const exists = await client.query(
            `SELECT 1 FROM restaurants WHERE restaurant_id = $1`,
            [restaurantId],
          );
          if ((exists.rowCount ?? 0) === 0) throw new NotFoundError();
        }
        if (hasFoodTypes) {
          for (const foodType of foodTypes!) {
            await client.query(
              `INSERT INTO restaurant_has_food_type (restaurant_id, food_type)
               VALUES ($1,$2)
               ON CONFLICT DO NOTHING`,
              [restaurantId, foodType],
            );
          }
        }
      });
      clearBrowseCache();
      // Wave 2 (review A5/A6): a compliance-column edit (accessibility / dietary
      // / min_age for restaurants) may have broken an already-matched booking —
      // enqueue a post-booking revalidation. Fire-and-forget: an enqueue failure
      // is logged and NEVER fails the PATCH.
      const touchedCompliance =
        d.accessibilityFlags !== undefined ||
        d.dietaryOptions !== undefined ||
        d.minAge !== undefined;
      if (touchedCompliance) {
        try {
          deps.dispatchRevalidate?.({ trigger: "venue", entityType: "restaurant", entityId: restaurantId });
        } catch (e) {
          console.error(`[partners] revalidate enqueue failed for restaurant ${restaurantId}:`, e);
        }
      }
      res.json({ ok: true, restaurantId });
    } catch (err) {
      if (err instanceof NotFoundError) { res.status(404).json({ error: "not_found" }); return; }
      next(err);
    }
  });

  return router;
}
