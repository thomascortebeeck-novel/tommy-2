/**
 * Public taxon endpoints (operator 2026-07-08 — discovery mirrors the BOOKING
 * vocabularies; partner venues are NEVER identified to users, the Novel
 * secret/USP):
 *  - GET /browse/category/:category   — activity-category aggregate
 *  - GET /browse/food_type/:foodType  — restaurant-cuisine aggregate
 *  - GET /browse/theme/:slug          — themed_experiences preset detail
 *
 * Covers:
 *  - Public access: 200 without any Authorization header.
 *  - Aggregate shape: counts + price bands, coerced to numbers/arrays.
 *  - No venue-name / partner leakage in any response body.
 *  - 404 on unknown/empty taxa; malformed slugs never touch the DB.
 *
 * Same DB-mock strategy as me-routes.test.ts: @novel/db fully mocked.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { createApp, type AppDeps } from "../app.js";

// ── Mock @novel/db ────────────────────────────────────────────────────────────
vi.mock("@novel/db", () => {
  const mockQuery = vi.fn();
  const mockWithTransaction = vi.fn();
  return {
    query: mockQuery,
    withTransaction: mockWithTransaction,
    getPool: vi.fn(),
    closePool: vi.fn(),
    fixtures: {},
  };
});

import { query } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;

// ── App factory ───────────────────────────────────────────────────────────────

const stubVerify = vi.fn().mockResolvedValue({ uid: "user-1" });
const stubDispatch = vi.fn();

function makeApp(overrides: Partial<AppDeps> = {}) {
  return createApp({
    verifyToken: stubVerify,
    dispatch: stubDispatch,
    adminUids: ["admin-uid"],
    ...overrides,
  });
}

const app = makeApp();

describe("GET /browse/category/:category (public taxon page)", () => {
  beforeEach(() => {
    mockQuery.mockReset();
  });

  it("returns aggregate stats WITHOUT an Authorization header (public route)", async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ activities: "4", price_bands: ["€€", "€€€"] }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }); // no content row authored yet

    const res = await request(app).get("/browse/category/adventure");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      category: "adventure",
      activities: 4,
      priceBands: ["€€", "€€€"],
      nameNl: null,
      nameEn: null,
      descriptionNl: null,
      descriptionEn: null,
      tags: [],
      imageUrl: null,
      seoTitleNl: null,
      seoTitleEn: null,
      seoDescriptionNl: null,
      seoDescriptionEn: null,
      ogImageUrl: null,
      noindex: true,
    });
  });

  it("404s an unknown/empty category (count 0)", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ activities: "0", price_bands: null }],
      rowCount: 1,
    });
    const res = await request(app).get("/browse/category/nonexistent");
    expect(res.status).toBe(404);
  });

  it("never leaks venue names or partner details", async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ activities: "2", price_bands: ["€€"] }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(app).get("/browse/category/art");
    const body = JSON.stringify(res.body).toLowerCase();
    // Bare "name" is excluded here on purpose: the taxon content block
    // legitimately carries editable nameNl/nameEn fields (the category's own
    // marketing name) — those are not venue identity. Venue-identity leaks
    // are still guarded below, including venue-name-shaped keys
    // (venue_name/venueName/venue_key/restaurant_name/restaurantName/
    // activity_name/activityName — checked lowercase since `body` is
    // lowercased above) so a future venue-identifying field would still trip
    // this test even though it wouldn't match the bare "name" substring.
    for (const forbidden of [
      "address",
      "lat",
      "lng",
      "email",
      "phone",
      "partner",
      "venue_name",
      "venuename",
      "venue_key",
      "restaurant_name",
      "restaurantname",
      "activity_name",
      "activityname",
    ]) {
      expect(body, `response must not contain "${forbidden}"`).not.toContain(forbidden);
    }
  });
});

describe("GET /browse/food_type/:foodType (public taxon page)", () => {
  beforeEach(() => {
    mockQuery.mockReset();
  });

  it("returns aggregate stats and coerces pg bigint counts", async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ restaurants: "3", price_bands: ["€€€"] }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }); // no content row authored yet

    const res = await request(app).get("/browse/food_type/italian");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      foodType: "italian",
      restaurants: 3,
      priceBands: ["€€€"],
      nameNl: null,
      nameEn: null,
      descriptionNl: null,
      descriptionEn: null,
      tags: [],
      imageUrl: null,
      seoTitleNl: null,
      seoTitleEn: null,
      seoDescriptionNl: null,
      seoDescriptionEn: null,
      ogImageUrl: null,
      noindex: true,
    });
  });

  it("404s an unknown/empty food type (count 0)", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ restaurants: "0", price_bands: null }],
      rowCount: 1,
    });
    const res = await request(app).get("/browse/food_type/martian");
    expect(res.status).toBe(404);
  });
});

describe("GET /browse/theme/:slug (public preset page)", () => {
  beforeEach(() => {
    mockQuery.mockReset();
  });

  it("returns the preset's marketing identity — venues stay sealed", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          theme_id: 1,
          name: "Artist's Evening",
          slug: "artists-evening",
          theme_tags: ["artsy", "cozy"],
          has_activity: true,
          has_restaurant: true,
        },
      ],
      rowCount: 1,
    });

    const res = await request(app).get("/browse/theme/artists-evening");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      themeId: 1,
      name: "Artist's Evening",
      slug: "artists-evening",
      themeTags: ["artsy", "cozy"],
      hasActivity: true,
      hasRestaurant: true,
    });
    // The preset's own name is Novel marketing copy — but no venue identity.
    // Venue-identity leaks are still guarded below, including venue-name-shaped
    // keys (checked lowercase since `body` is lowercased above).
    const body = JSON.stringify(res.body).toLowerCase();
    for (const forbidden of [
      "activity_id",
      "restaurant_id",
      "address",
      "lat",
      "lng",
      "partner",
      "venue_name",
      "venuename",
      "venue_key",
      "restaurant_name",
      "restaurantname",
      "activity_name",
      "activityname",
    ]) {
      expect(body, `response must not contain "${forbidden}"`).not.toContain(forbidden);
    }
  });

  it("404s an unknown preset slug", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(app).get("/browse/theme/valentine");
    expect(res.status).toBe(404);
  });

  it("accepts digits in a slug — halloween-2026 regression (was 404'd pre-lookup)", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          theme_id: 3,
          name: "Halloween: het duistere hoofdstuk",
          slug: "halloween-2026",
          theme_tags: ["halloween", "spooky"],
          has_activity: true,
          has_restaurant: true,
        },
      ],
      rowCount: 1,
    });

    const res = await request(app).get("/browse/theme/halloween-2026");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ themeId: 3, slug: "halloween-2026" });
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });

  it("includes the EN name alongside the NL name", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          theme_id: 1,
          name: "Kunstenaarsavond",
          name_en: "Artist's Evening",
          slug: "artists-evening",
          theme_tags: ["artsy", "cozy"],
          has_activity: true,
          has_restaurant: true,
        },
      ],
      rowCount: 1,
    });

    const res = await request(app).get("/browse/theme/artists-evening");

    expect(res.status).toBe(200);
    expect(res.body.name).toBe("Kunstenaarsavond");
    expect(res.body.nameEn).toBe("Artist's Evening");
  });
});

describe("taxon slug guard — malformed slugs never touch the DB", () => {
  beforeEach(() => {
    mockQuery.mockReset();
  });

  it.each([
    ["/browse/category/Not-Lower"],
    ["/browse/food_type/a%3B%20DROP"],
    ["/browse/theme/1-starts-with-digit"],
    ["/browse/theme/" + encodeURIComponent("x".repeat(60))],
  ])("404s %s without a query", async (path) => {
    const res = await request(app).get(path);
    expect(res.status).toBe(404);
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("404s on the removed venue detail routes", async () => {
    const a = await request(app).get("/browse/activity/7");
    const r = await request(app).get("/browse/restaurant/3");
    expect(a.status).toBe(404);
    expect(r.status).toBe(404);
    expect(mockQuery).not.toHaveBeenCalled();
  });
});

// ── GET /browse (public list) — mystery-safe projection ──────────────────────
// The list endpoint is public; the DB rows it caches internally carry the full
// partner-venue identity (name, address, lat/lng, venue_key, photos). The
// response must be an explicit whitelist — this test feeds fully-identifying
// rows through the route and asserts none of it reaches the wire.

const FULL_ACTIVITY_ROW = {
  activity_id: 7,
  venue_key: "a_kayak",
  name: "Sunset Schelde Kayak Tour",
  address: "Kaai 42, 2000 Antwerpen",
  lat: 51.21,
  lng: 4.39,
  price_tier: 2,
  price_band: "€€",
  duration_min: 120,
  indoor_outdoor: "outdoor",
  accessibility_flags: [],
  theme_tags: ["adventurous"],
  description_nl: "geheim",
  description_en: "secret",
  image_blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
  image_urls: { 400: "https://cdn.example/venue-photo-400.jpg" },
};

const FULL_RESTAURANT_ROW = {
  restaurant_id: 3,
  venue_key: "r_bistro",
  name: "Bistro Verborgen",
  address: "Hemelstraat 9, 2018 Antwerpen",
  lat: 51.2,
  lng: 4.4,
  price_tier: 3,
  price_band: "€€€",
  theme_tags: ["foodie"],
  description_nl: "geheim",
  description_en: "secret",
  image_blurhash: null,
  image_urls: null,
};

describe("GET /browse (public list) — mystery-safe projection", () => {
  beforeEach(() => {
    mockQuery.mockReset();
  });

  it("whitelists fields only — venue identity and photos never leave the server", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [FULL_ACTIVITY_ROW], rowCount: 1 }) // activities
      .mockResolvedValueOnce({
        rows: [{ activity_id: 7, category: "adventure" }],
        rowCount: 1,
      }) // activity categories batch
      .mockResolvedValueOnce({ rows: [FULL_RESTAURANT_ROW], rowCount: 1 }) // restaurants
      .mockResolvedValueOnce({
        rows: [{ restaurant_id: 3, food_type: "belgian" }],
        rowCount: 1,
      }) // food types batch
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // category card images
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }); // food-type card images

    const res = await request(app).get("/browse?type=single");

    expect(res.status).toBe(200);
    expect(res.body.results).toEqual([
      {
        entityType: "activity",
        activity_id: 7,
        price_tier: 2,
        price_band: "€€",
        duration_min: 120,
        indoor_outdoor: "outdoor",
        accessibility_flags: [],
        theme_tags: ["adventurous"],
        categories: ["adventure"],
        image_blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj",
        distance_km: null,
      },
      {
        entityType: "restaurant",
        restaurant_id: 3,
        price_tier: 3,
        price_band: "€€€",
        theme_tags: ["foodie"],
        food_types: ["belgian"],
        image_blurhash: null,
        distance_km: null,
      },
    ]);

    const body = JSON.stringify(res.body).toLowerCase();
    const forbidden = [
      "sunset schelde",
      "bistro verborgen",
      "kaai 42",
      "hemelstraat",
      "venue_key",
      '"name"',
      '"address"',
      '"lat"',
      '"lng"',
      "description",
      "image_urls",
      "cdn.example",
    ];
    for (const needle of forbidden) {
      expect(body, `response must not contain ${needle}`).not.toContain(needle);
    }
  });
});
