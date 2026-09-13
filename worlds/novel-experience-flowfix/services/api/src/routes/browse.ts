/**
 * GET /browse — filtered activities/restaurants/themed experiences.
 * Venue data is served from an in-process LRU cache (60 s TTL, 200 entries).
 * User-specific data (auth, home coords, blocklist, history) is fetched per-request
 * and applied in-memory against the cached venue rows, eliminating repeated Postgres
 * round-trips for the heavy venue tables while keeping results personalised (NOVA-3863).
 * Cache is keyed by {locale, cursor, limit, budgetTier, type}; call clearBrowseCache() on any venue mutation.
 */
import { Router, type IRouter } from "express";
import { query } from "@novel/db";
import { BrowseQuery } from "@novel/shared";
import { HISTORY_WINDOW_DAYS, EXPERIENCE_THEMES } from "@novel/shared";
import type { AppDeps } from "../app.js";
import { optionalAuth, type AuthRequest } from "./middleware.js";
import { haversineKm } from "../lib/geo.js";
import {
  browseCache,
  cacheStats,
  makeBrowseCacheKey,
  type CachedActivity,
  type CachedRestaurant,
  type CachedThemed,
} from "../lib/browseCache.js";
import { notifySlack } from "../lib/notifySlack.js";


export function browseRouter(deps: AppDeps): IRouter {
  const router = Router();

  // GET /browse/taxonomy — occasion + themed-experience taxonomy (NOVA-16).
  // Occasions come from the DB (admin-editable); theme tags are the fixed set.
  // Public (IA spec: browse is the guest discovery hub) — static taxonomy only.
  //
  // 2026-07-08 (custom-vs-theme booking): also exposes the booking form's
  // vocabularies — activity categories, restaurant food types, and the
  // themed_experiences presets. All mystery-safe: category slugs and Novel's
  // own theme products (name/slug are marketing copy), never partner venues.
  // Response is identical for every caller and near-static, so it is cached
  // in-process (60 s TTL) — the booking form hits this on every mount, and
  // uncached it costs 4 queries per request.
  let taxonomyCache: { body: unknown; expiresAt: number } | null = null;
  // Cache is bypassed under vitest — several suites hit this route on one app
  // instance with different DB mocks, and a shared 60 s entry would leak
  // between tests (and desync their mockResolvedValueOnce queues).
  const taxonomyCacheEnabled = process.env["NODE_ENV"] !== "test";
  router.get("/taxonomy", optionalAuth(deps), async (_req, res, next) => {
    try {
      if (taxonomyCacheEnabled && taxonomyCache && taxonomyCache.expiresAt > Date.now()) {
        res.json(taxonomyCache.body);
        return;
      }
      const [occ, cats, foods, presets, catImgs, foodImgs] = await Promise.all([
        query<{ occasion_id: number; name: string; slug: string | null }>(
          `SELECT occasion_id, name, slug FROM occasions ORDER BY occasion_id`,
          []
        ),
        query<{ category: string }>(
          `SELECT DISTINCT category FROM activity_has_category ORDER BY category`,
          []
        ),
        query<{ food_type: string }>(
          `SELECT DISTINCT food_type FROM restaurant_has_food_type ORDER BY food_type`,
          []
        ),
        query<{ theme_id: number; name: string; slug: string; theme_tags: string[]; image_url: string | null }>(
          `SELECT theme_id, name, slug, theme_tags, image_url FROM themed_experiences WHERE active ORDER BY theme_id`,
          []
        ),
        // Card art for the booking pickers (generic stock, never venue photos).
        query<{ key: string; image_url: string }>(
          `SELECT key, image_url FROM activity_categories WHERE active AND image_url IS NOT NULL`,
          []
        ),
        query<{ key: string; image_url: string }>(
          `SELECT key, image_url FROM food_types WHERE active AND image_url IS NOT NULL`,
          []
        ),
      ]);
      const categoryImages: Record<string, string> = {};
      for (const r of catImgs.rows) categoryImages[r.key] = r.image_url;
      const foodTypeImages: Record<string, string> = {};
      for (const r of foodImgs.rows) foodTypeImages[r.key] = r.image_url;
      const body = {
        occasions: occ.rows,
        themes: EXPERIENCE_THEMES,
        activityCategories: cats.rows.map((r) => r.category),
        foodTypes: foods.rows.map((r) => r.food_type),
        // key → card image (mystery-safe stock), joined onto the slug lists above.
        categoryImages,
        foodTypeImages,
        // pg returns BIGSERIAL as a string — coerce so BookingCreate.themeId
        // (z.number) accepts the client's pick untouched.
        themedExperiences: presets.rows.map((r) => ({
          theme_id: Number(r.theme_id),
          name: r.name,
          slug: r.slug,
          theme_tags: r.theme_tags,
          image_url: r.image_url ?? null,
        })),
      };
      taxonomyCache = { body, expiresAt: Date.now() + 60_000 };
      res.json(body);
    } catch (err) {
      next(err);
    }
  });

  // Public discovery hub (IA spec): guests browse without personalisation;
  // an authenticated user gets blocklist/history/home-distance applied.
  router.get("/", optionalAuth(deps), async (req, res, next) => {
    const parsed = BrowseQuery.safeParse(req.query);
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }

    const { budgetTier, maxDistanceKm, type, locale, cursor, limit } = parsed.data;
    const { uid } = req as AuthRequest;

    try {
      // --- User-specific data (always per-request — not cached) ---
      // Guests (no uid, or an authed uid with no user row yet) browse with
      // neutral defaults: no home coords, no blocklist, no history.
      let homeLat: number | null = null;
      let homeLng: number | null = null;
      let blocklist: string[] = [];
      let histActivity = new Set<number>();
      let histRestaurant = new Set<number>();

      if (uid) {
        const userResult = await query<{
          user_id: number;
          home_lat: number | null;
          home_lng: number | null;
        }>(
          `SELECT user_id, home_lat, home_lng FROM users WHERE firebase_uid = $1`,
          [uid]
        );
        const userRow = userResult.rows[0];
        if (userRow) {
          const userId = userRow.user_id;
          homeLat = userRow.home_lat;
          homeLng = userRow.home_lng;

          // Get cuisine blocklist
          const blocklistResult = await query<{ food_type: string }>(
            `SELECT food_type FROM user_cuisine_blocklist WHERE user_id = $1`,
            [userId]
          );
          blocklist = blocklistResult.rows.map((r) => r.food_type);

          // Get history (last HISTORY_WINDOW_DAYS)
          // Parameterized interval arithmetic — no string interpolation in SQL (§15.4).
          const historyResult = await query<{ entity_type: string; entity_id: number }>(
            `SELECT entity_type, entity_id FROM user_experience_history
             WHERE user_id = $1 AND done_at > now() - ($2 * interval '1 day')`,
            [userId, HISTORY_WINDOW_DAYS]
          );
          histActivity = new Set(
            historyResult.rows.filter((r) => r.entity_type === "activity").map((r) => r.entity_id)
          );
          histRestaurant = new Set(
            historyResult.rows.filter((r) => r.entity_type === "restaurant").map((r) => r.entity_id)
          );
        }
      }

      // --- Venue data (LRU-cached, keyed by {locale, budgetTier, type}; the
      // full venue set is cached once and sliced per page below) ---
      const cacheKey = makeBrowseCacheKey(budgetTier, type, locale);
      let cacheEntry = browseCache.get(cacheKey);

      if (cacheEntry) {
        cacheStats.hits++;
      } else {
        cacheStats.misses++;

        const activities: CachedActivity[] = [];
        const restaurants: CachedRestaurant[] = [];
        const themed: CachedThemed[] = [];

        if (!type || type === "single" || type === "multi") {
          // Activities
          const actParams: unknown[] = [];
          let actWhere = "WHERE 1=1";
          if (budgetTier !== undefined) {
            actParams.push(budgetTier);
            actWhere += ` AND price_tier <= $${actParams.length}`;
          }
          // eslint-disable-next-line no-restricted-syntax -- safe: ${actWhere} is a static clause built above; user values are bound via $N in actParams
          const actResult = await query<Omit<CachedActivity, "categories">>(`SELECT activity_id, venue_key, name, address, lat, lng, price_tier, price_band, duration_min, indoor_outdoor, accessibility_flags, theme_tags, description_nl, description_en, image_blurhash, image_urls FROM activities ${actWhere}`, actParams);

          if (actResult.rows.length > 0) {
            // Single batch query for activity categories (mirrors the
            // restaurant food-type pattern below) — powers category discovery.
            const actIds = actResult.rows.map((a) => a.activity_id);
            const catResult = await query<{ activity_id: number; category: string }>(
              `SELECT activity_id, category FROM activity_has_category WHERE activity_id = ANY($1::int[])`,
              [actIds]
            );
            const catMap = new Map<number, string[]>();
            for (const row of catResult.rows) {
              const arr = catMap.get(row.activity_id) ?? [];
              arr.push(row.category);
              catMap.set(row.activity_id, arr);
            }
            for (const a of actResult.rows) {
              activities.push({ ...a, categories: catMap.get(a.activity_id) ?? [] });
            }
          }

          // Restaurants base columns
          const restParams: unknown[] = [];
          let restWhere = "WHERE 1=1";
          if (budgetTier !== undefined) {
            restParams.push(budgetTier);
            restWhere += ` AND price_tier <= $${restParams.length}`;
          }
          // eslint-disable-next-line no-restricted-syntax -- safe: ${restWhere} is a static clause built above; user values are bound via $N in restParams
          const restBaseResult = await query<Omit<CachedRestaurant, "foodTypes">>(`SELECT restaurant_id, venue_key, name, address, lat, lng, price_tier, price_band, theme_tags, description_nl, description_en, image_blurhash, image_urls FROM restaurants ${restWhere}`, restParams);

          if (restBaseResult.rows.length > 0) {
            // Single batch query replaces the per-restaurant food-type N+1 pattern.
            const restIds = restBaseResult.rows.map((r) => r.restaurant_id);
            const ftResult = await query<{ restaurant_id: number; food_type: string }>(
              `SELECT restaurant_id, food_type FROM restaurant_has_food_type WHERE restaurant_id = ANY($1::int[])`,
              [restIds]
            );
            const ftMap = new Map<number, string[]>();
            for (const row of ftResult.rows) {
              const arr = ftMap.get(row.restaurant_id) ?? [];
              arr.push(row.food_type);
              ftMap.set(row.restaurant_id, arr);
            }
            for (const r of restBaseResult.rows) {
              restaurants.push({ ...r, foodTypes: ftMap.get(r.restaurant_id) ?? [] });
            }
          }
        }

        if (!type || type === "themed") {
          const themedResult = await query<CachedThemed>(
            `SELECT theme_id, name, slug, price_tier, theme_tags, image_url FROM themed_experiences WHERE active`,
            []
          );
          themed.push(...themedResult.rows);
        }

        // Taxon card images (generic stock, never venue photos — mystery-safe).
        // Keyed by the same tag strings the venue rows carry, so the client can
        // join them onto its aggregated category/food-type cards.
        const categoryImages: Record<string, string> = {};
        const foodTypeImages: Record<string, string> = {};
        const catImgResult = await query<{ key: string; image_url: string }>(
          `SELECT key, image_url FROM activity_categories WHERE active AND image_url IS NOT NULL`,
          []
        );
        for (const row of catImgResult.rows) categoryImages[row.key] = row.image_url;
        const ftImgResult = await query<{ key: string; image_url: string }>(
          `SELECT key, image_url FROM food_types WHERE active AND image_url IS NOT NULL`,
          []
        );
        for (const row of ftImgResult.rows) foodTypeImages[row.key] = row.image_url;

        cacheEntry = { activities, restaurants, themed, categoryImages, foodTypeImages };
        browseCache.set(cacheKey, cacheEntry);
      }

      // --- Apply user-specific filters in memory against cached venue rows ---
      // The response is an explicit MYSTERY-SAFE projection (operator 2026-07-07):
      // this endpoint is public, and partner venues are never identified to users
      // (the Novel secret/USP). Venue name, address, lat/lng, venue_key,
      // descriptions and image_urls (venue photos) stay server-side — cards render
      // theme art + the abstract blurhash wash only. Filtering above still uses
      // the full cached rows.
      const results: Record<string, unknown>[] = [];

      for (const a of cacheEntry.activities) {
        if (histActivity.has(a.activity_id)) continue;
        const distKm = homeLat != null && homeLng != null
          ? haversineKm(homeLat, homeLng, a.lat, a.lng)
          : null;
        if (maxDistanceKm !== undefined && distKm !== null && distKm > maxDistanceKm) continue;
        results.push({
          entityType: "activity",
          activity_id: a.activity_id,
          price_tier: a.price_tier,
          price_band: a.price_band,
          duration_min: a.duration_min,
          indoor_outdoor: a.indoor_outdoor,
          accessibility_flags: a.accessibility_flags,
          theme_tags: a.theme_tags,
          categories: a.categories,
          image_blurhash: a.image_blurhash,
          distance_km: distKm,
        });
      }

      for (const r of cacheEntry.restaurants) {
        if (histRestaurant.has(r.restaurant_id)) continue;
        if (blocklist.length > 0 && r.foodTypes.some((ft) => blocklist.includes(ft))) continue;
        const distKm = homeLat != null && homeLng != null
          ? haversineKm(homeLat, homeLng, r.lat, r.lng)
          : null;
        if (maxDistanceKm !== undefined && distKm !== null && distKm > maxDistanceKm) continue;
        results.push({
          entityType: "restaurant",
          restaurant_id: r.restaurant_id,
          price_tier: r.price_tier,
          price_band: r.price_band,
          theme_tags: r.theme_tags,
          food_types: r.foodTypes,
          image_blurhash: r.image_blurhash,
          distance_km: distKm,
        });
      }

      for (const t of cacheEntry.themed) {
        // Themed experiences are Novel's own products (not partner venues) — the
        // name/slug/image are marketing copy, safe to expose. BIGSERIAL → number.
        results.push({
          entityType: "themed",
          theme_id: Number(t.theme_id),
          name: t.name,
          slug: t.slug,
          price_tier: t.price_tier,
          theme_tags: t.theme_tags,
          image_url: t.image_url ?? null,
          distance_km: null,
        });
      }

      const total = results.length;
      const paged = results.slice(cursor, cursor + limit);
      res.json({
        results: paged,
        nextCursor: cursor + limit,
        hasMore: cursor + limit < total,
        // Taxon card art (activity_categories/food_types image_url, keyed by the
        // tag strings on the venue rows). Generic stock — never venue photos.
        taxonomy: {
          categoryImages: cacheEntry.categoryImages ?? {},
          foodTypeImages: cacheEntry.foodTypeImages ?? {},
        },
      });
    } catch (err) {
      const total = cacheStats.hits + cacheStats.misses;
      void notifySlack("browse", "browse error", {
        cacheHitRatio: total > 0 ? Math.round((cacheStats.hits / total) * 100) / 100 : null,
        error: err instanceof Error ? err.message : String(err),
      });
      next(err);
    }
  });

  // ── Public taxon pages (operator 2026-07-08) ─────────────────────────────
  // Discovery mirrors the BOOKING vocabularies exactly: activity categories,
  // restaurant food types, and themed_experiences presets. Partner venues are
  // NEVER identified (the Novel secret/USP) — every page markets a slice of
  // the catalog with counts + price bands only. These replace the old
  // per-vibe GET /browse/theme/:tag stats endpoint.

  /** Guard for user-supplied taxon slugs (lowercase snake, bounded). Digits
   *  are allowed after the leading letter — real theme slugs carry years
   *  (halloween-2026), which the original guard 404'd before the DB lookup. */
  const SLUG_RE = /^[a-z][a-z0-9_-]{0,49}$/;

  // GET /browse/category/:category — activity-category aggregate.
  router.get("/category/:category", async (req, res, next) => {
    const category = req.params["category"] ?? "";
    if (!SLUG_RE.test(category)) {
      res.status(404).json({ error: "not_found" });
      return;
    }
    try {
      const stats = await query<{
        activities: string;
        price_bands: string[] | null;
      }>(
        `SELECT
           count(*) AS activities,
           array_agg(DISTINCT a.price_band ORDER BY a.price_band)
             FILTER (WHERE a.price_band IS NOT NULL) AS price_bands
         FROM activities a
         JOIN activity_has_category ahc ON ahc.activity_id = a.activity_id
         WHERE a.active AND ahc.category = $1`,
        [category]
      );
      const row = stats.rows[0];
      const activities = Number(row?.activities ?? 0);
      if (activities === 0) {
        // Unknown or empty category — nothing to market.
        res.status(404).json({ error: "not_found" });
        return;
      }
      const { rows: content } = await query<{
        name_nl: string; name_en: string;
        description_nl: string | null; description_en: string | null;
        tags: string[]; image_url: string | null;
        seo_title_nl: string | null; seo_title_en: string | null;
        seo_description_nl: string | null; seo_description_en: string | null;
        og_image_url: string | null; noindex: boolean;
      }>(
        `SELECT name_nl, name_en, description_nl, description_en, tags, image_url,
                seo_title_nl, seo_title_en, seo_description_nl, seo_description_en,
                og_image_url, noindex
           FROM activity_categories WHERE key = $1 AND active`,
        [category],
      );
      const c = content[0];
      res.json({
        category,
        activities,
        priceBands: row?.price_bands ?? [],
        nameNl: c?.name_nl ?? null,
        nameEn: c?.name_en ?? null,
        descriptionNl: c?.description_nl ?? null,
        descriptionEn: c?.description_en ?? null,
        tags: c?.tags ?? [],
        imageUrl: c?.image_url ?? null,
        seoTitleNl: c?.seo_title_nl ?? null,
        seoTitleEn: c?.seo_title_en ?? null,
        seoDescriptionNl: c?.seo_description_nl ?? null,
        seoDescriptionEn: c?.seo_description_en ?? null,
        ogImageUrl: c?.og_image_url ?? null,
        noindex: c?.noindex ?? true,
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /browse/food_type/:foodType — restaurant-cuisine aggregate.
  router.get("/food_type/:foodType", async (req, res, next) => {
    const foodType = req.params["foodType"] ?? "";
    if (!SLUG_RE.test(foodType)) {
      res.status(404).json({ error: "not_found" });
      return;
    }
    try {
      const stats = await query<{
        restaurants: string;
        price_bands: string[] | null;
      }>(
        `SELECT
           count(*) AS restaurants,
           array_agg(DISTINCT r.price_band ORDER BY r.price_band)
             FILTER (WHERE r.price_band IS NOT NULL) AS price_bands
         FROM restaurants r
         JOIN restaurant_has_food_type rft ON rft.restaurant_id = r.restaurant_id
         WHERE r.active AND rft.food_type = $1`,
        [foodType]
      );
      const row = stats.rows[0];
      const restaurants = Number(row?.restaurants ?? 0);
      if (restaurants === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      const { rows: content } = await query<{
        name_nl: string; name_en: string;
        description_nl: string | null; description_en: string | null;
        tags: string[]; image_url: string | null;
        seo_title_nl: string | null; seo_title_en: string | null;
        seo_description_nl: string | null; seo_description_en: string | null;
        og_image_url: string | null; noindex: boolean;
      }>(
        `SELECT name_nl, name_en, description_nl, description_en, tags, image_url,
                seo_title_nl, seo_title_en, seo_description_nl, seo_description_en,
                og_image_url, noindex
           FROM food_types WHERE key = $1 AND active`,
        [foodType],
      );
      const c = content[0];
      res.json({
        foodType,
        restaurants,
        priceBands: row?.price_bands ?? [],
        nameNl: c?.name_nl ?? null,
        nameEn: c?.name_en ?? null,
        descriptionNl: c?.description_nl ?? null,
        descriptionEn: c?.description_en ?? null,
        tags: c?.tags ?? [],
        imageUrl: c?.image_url ?? null,
        seoTitleNl: c?.seo_title_nl ?? null,
        seoTitleEn: c?.seo_title_en ?? null,
        seoDescriptionNl: c?.seo_description_nl ?? null,
        seoDescriptionEn: c?.seo_description_en ?? null,
        ogImageUrl: c?.og_image_url ?? null,
        noindex: c?.noindex ?? true,
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /browse/theme/:slug — themed_experiences PRESET page (a curated
  // activity + restaurant pairing). Name/slug/tags are Novel's own marketing
  // copy — safe to expose; the paired venues stay sealed.
  router.get("/theme/:slug", async (req, res, next) => {
    const slug = req.params["slug"] ?? "";
    if (!SLUG_RE.test(slug)) {
      res.status(404).json({ error: "not_found" });
      return;
    }
    try {
      const preset = await query<{
        theme_id: number;
        name: string;
        name_en: string | null;
        slug: string;
        description: string | null;
        description_en: string | null;
        theme_tags: string[];
        image_url: string | null;
        seo_title_nl: string | null;
        seo_title_en: string | null;
        seo_description_nl: string | null;
        seo_description_en: string | null;
        og_image_url: string | null;
        noindex: boolean;
        has_activity: boolean;
        has_restaurant: boolean;
      }>(
        `SELECT theme_id, name, name_en, slug, description, description_en, theme_tags,
                image_url, seo_title_nl, seo_title_en, seo_description_nl,
                seo_description_en, og_image_url, noindex,
                (activity_id IS NOT NULL)   AS has_activity,
                (restaurant_id IS NOT NULL) AS has_restaurant
           FROM themed_experiences WHERE slug = $1 AND active`,
        [slug]
      );
      const row = preset.rows[0];
      if (!row) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      res.json({
        themeId: Number(row.theme_id),
        name: row.name,
        nameEn: row.name_en,
        slug: row.slug,
        description: row.description,
        themeTags: row.theme_tags,
        hasActivity: row.has_activity,
        hasRestaurant: row.has_restaurant,
        descriptionNl: row.description,
        descriptionEn: row.description_en,
        imageUrl: row.image_url,
        seoTitleNl: row.seo_title_nl,
        seoTitleEn: row.seo_title_en,
        seoDescriptionNl: row.seo_description_nl,
        seoDescriptionEn: row.seo_description_en,
        ogImageUrl: row.og_image_url,
        noindex: row.noindex,
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
