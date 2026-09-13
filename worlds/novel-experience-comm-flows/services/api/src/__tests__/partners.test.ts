/**
 * Admin Partners CRM endpoint tests (NOVA-289).
 * No live Postgres — @novel/db is fully mocked.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";

// ─── Mock @novel/db ────────────────────────────────────────────────────────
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

vi.mock("../lib/notifySlack.js", () => ({ notifySlack: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../lib/mailer.js", () => ({ sendEmail: vi.fn().mockResolvedValue(undefined) }));

import { query, withTransaction } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;
const mockWithTransaction = withTransaction as ReturnType<typeof vi.fn>;

// ─── Shared mock client for transactions ──────────────────────────────────
const mockClient = { query: vi.fn() };

// ─── App ──────────────────────────────────────────────────────────────────
const stubVerify = vi.fn().mockResolvedValue({ uid: "admin-uid" });

const app = createApp({
  verifyToken: stubVerify,
  dispatch: vi.fn(),
  adminUids: ["admin-uid"],
});

const adminAuth = { Authorization: "Bearer tok" };
const userAuth  = { Authorization: "Bearer user-tok" };

beforeEach(() => {
  vi.clearAllMocks();
  stubVerify.mockResolvedValue({ uid: "admin-uid" });
  mockWithTransaction.mockImplementation((fn: (c: typeof mockClient) => Promise<unknown>) => fn(mockClient));
});

// ─── Auth guard (shared) ──────────────────────────────────────────────────

describe("Auth guard on partners CRM", () => {
  it("401 when no token", async () => {
    const res = await request(app).get("/admin/partners");
    expect(res.status).toBe(401);
  });

  it("403 when not admin", async () => {
    stubVerify.mockResolvedValue({ uid: "other-uid" });
    const res = await request(app).get("/admin/partners").set(userAuth);
    expect(res.status).toBe(403);
  });
});

// ─── GET /admin/partners ──────────────────────────────────────────────────

describe("GET /admin/partners", () => {
  it("returns paginated list", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ total: "1" }], rowCount: 1 })
      .mockResolvedValueOnce({
        rows: [{ partner_id: 1, company_name: "Acme", email: null, phone: null,
                 active: true, created_at: "2026-01-01T00:00:00Z",
                 activity_count: "2", restaurant_count: "1" }],
        rowCount: 1,
      });

    const res = await request(app).get("/admin/partners").set(adminAuth);
    expect(res.status).toBe(200);
    expect(res.body.partners).toHaveLength(1);
    expect(res.body.partners[0].activity_count).toBe(2);
    expect(res.body.total).toBe(1);
    expect(res.body.page).toBe(1);
  });

  it("includes archived when includeArchived=true", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ total: "3" }], rowCount: 1 })
      .mockResolvedValueOnce({
        rows: [
          { partner_id: 1, company_name: "Acme", email: null, phone: null,
            active: false, created_at: "2026-01-01T00:00:00Z",
            activity_count: "0", restaurant_count: "0" },
        ],
        rowCount: 1,
      });

    const res = await request(app)
      .get("/admin/partners?includeArchived=true")
      .set(adminAuth);
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(3);
  });

  it("searches by q param", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ total: "0" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const res = await request(app)
      .get("/admin/partners?q=nonexistent")
      .set(adminAuth);
    expect(res.status).toBe(200);
    expect(res.body.partners).toHaveLength(0);
  });
});

// ─── GET /admin/partners/:id ──────────────────────────────────────────────

describe("GET /admin/partners/:id", () => {
  it("returns partner with activities and restaurants", async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ partner_id: 1, company_name: "Acme", contact_first: null,
                 contact_last: null, phone: null, whatsapp: null, email: null,
                 website: null, description: null, webhook_url: null,
                 active: true, created_at: "2026-01-01T00:00:00Z" }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({
        rows: [{ activity_id: 10, name: "Painting", price_tier: 2,
                 indoor_outdoor: "indoor", weather_sensitive: false,
                 theme_tags: ["artsy"], active: true }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const res = await request(app).get("/admin/partners/1").set(adminAuth);
    expect(res.status).toBe(200);
    expect(res.body.partner.partner_id).toBe(1);
    expect(res.body.partner.activities).toHaveLength(1);
    expect(res.body.partner.restaurants).toHaveLength(0);
  });

  it("returns 400 for non-numeric id", async () => {
    const res = await request(app).get("/admin/partners/abc").set(adminAuth);
    expect(res.status).toBe(400);
  });

  it("returns 404 when not found", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(app).get("/admin/partners/999").set(adminAuth);
    expect(res.status).toBe(404);
  });
});

// ─── POST /admin/partners ─────────────────────────────────────────────────

describe("POST /admin/partners", () => {
  it("creates a partner", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ partner_id: 1, company_name: "Acme", active: true, created_at: "2026-01-01T00:00:00Z" }],
      rowCount: 1,
    });

    const res = await request(app)
      .post("/admin/partners")
      .set(adminAuth)
      .send({ companyName: "Acme" });

    expect(res.status).toBe(201);
    expect(res.body.partner.partner_id).toBe(1);
  });

  it("422 on missing companyName", async () => {
    const res = await request(app)
      .post("/admin/partners")
      .set(adminAuth)
      .send({ contactFirst: "John" });

    expect(res.status).toBe(422);
  });
});

// ─── PATCH /admin/partners/:id ────────────────────────────────────────────

describe("PATCH /admin/partners/:id", () => {
  it("returns 400 for non-numeric id", async () => {
    const res = await request(app).patch("/admin/partners/abc").set(adminAuth).send({ companyName: "x" });
    expect(res.status).toBe(400);
  });

  it("updates company name", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ partner_id: 1, company_name: "NewName", active: true }],
      rowCount: 1,
    });

    const res = await request(app)
      .patch("/admin/partners/1")
      .set(adminAuth)
      .send({ companyName: "NewName" });

    expect(res.status).toBe(200);
    expect(res.body.partner.company_name).toBe("NewName");
  });

  it("archives via active=false", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ partner_id: 1, company_name: "Acme", active: false }],
      rowCount: 1,
    });

    const res = await request(app)
      .patch("/admin/partners/1")
      .set(adminAuth)
      .send({ active: false });

    expect(res.status).toBe(200);
    expect(res.body.partner.active).toBe(false);
  });

  it("422 when no fields provided", async () => {
    const res = await request(app)
      .patch("/admin/partners/1")
      .set(adminAuth)
      .send({});

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("no_fields_to_update");
  });

  it("404 when partner missing", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const res = await request(app)
      .patch("/admin/partners/999")
      .set(adminAuth)
      .send({ companyName: "X" });

    expect(res.status).toBe(404);
  });
});

// ─── GET /admin/activities ────────────────────────────────────────────────

describe("GET /admin/activities", () => {
  it("returns paginated list", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ total: "2" }], rowCount: 1 })
      .mockResolvedValueOnce({
        rows: [
          { activity_id: 1, partner_id: 1, name: "Painting", price_tier: 2,
            indoor_outdoor: "indoor", weather_sensitive: false,
            theme_tags: ["artsy"], active: true, partner_name: "Acme" },
        ],
        rowCount: 1,
      });

    const res = await request(app).get("/admin/activities").set(adminAuth);
    expect(res.status).toBe(200);
    expect(res.body.activities).toHaveLength(1);
    expect(res.body.total).toBe(2);
  });

  it("filters by partnerId", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ total: "1" }], rowCount: 1 })
      .mockResolvedValueOnce({
        rows: [{ activity_id: 2, partner_id: 5, name: "Cooking", price_tier: 3,
                 indoor_outdoor: "indoor", weather_sensitive: false,
                 theme_tags: [], active: true, partner_name: "Chef Co" }],
        rowCount: 1,
      });

    const res = await request(app)
      .get("/admin/activities?partnerId=5")
      .set(adminAuth);
    expect(res.status).toBe(200);
    expect(res.body.activities[0].partner_id).toBe(5);
  });

  it("returns archived when includeArchived=true", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ total: "5" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const res = await request(app)
      .get("/admin/activities?includeArchived=true")
      .set(adminAuth);
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(5);
  });
});

// ─── GET /admin/activities/:id ────────────────────────────────────────────

describe("GET /admin/activities/:id", () => {
  it("returns 400 for non-numeric id", async () => {
    const res = await request(app).get("/admin/activities/abc").set(adminAuth);
    expect(res.status).toBe(400);
  });

  it("returns activity with categories", async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{
          activity_id: 1, partner_id: 1, name: "Painting",
          lat: 51.22, lng: 4.40, price_tier: 2, duration_min: 90,
          capacity_min: 2, capacity_max: 20,
          indoor_outdoor: "indoor", weather_sensitive: false,
          language: "nl", accessibility_flags: [],
          axis_scores: { active_calm: 0.3 }, category_vector: { art: 0.9 },
          theme_tags: ["artsy"], address: null, description_nl: null,
          description_en: null, fun_fact: null, active: true,
        }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({
        rows: [{ category: "art", weight: 0.9 }],
        rowCount: 1,
      });

    const res = await request(app).get("/admin/activities/1").set(adminAuth);
    expect(res.status).toBe(200);
    expect(res.body.activity.activity_id).toBe(1);
    expect(res.body.activity.categories).toEqual([{ category: "art", weight: 0.9 }]);
  });

  it("404 when not found", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(app).get("/admin/activities/999").set(adminAuth);
    expect(res.status).toBe(404);
  });
});

// ─── POST /admin/activities ───────────────────────────────────────────────

describe("POST /admin/activities", () => {
  it("creates activity with categories", async () => {
    mockClient.query
      .mockResolvedValueOnce({
        rows: [{ activity_id: 10, name: "Pottery", active: true }],
        rowCount: 1,
      })
      .mockResolvedValue({ rows: [], rowCount: 1 });

    const res = await request(app)
      .post("/admin/activities")
      .set(adminAuth)
      .send({
        partnerId: 1,
        name: "Pottery",
        lat: 51.22,
        lng: 4.40,
        priceTier: 2,
        categories: [{ category: "art", weight: 0.8 }],
      });

    expect(res.status).toBe(201);
    expect(res.body.activity.activity_id).toBe(10);
  });

  it("422 on missing required fields", async () => {
    const res = await request(app)
      .post("/admin/activities")
      .set(adminAuth)
      .send({ name: "Pottery" });

    expect(res.status).toBe(422);
  });
});

// ─── PATCH /admin/activities/:id ──────────────────────────────────────────

describe("PATCH /admin/activities/:id", () => {
  it("returns 400 for non-numeric id", async () => {
    const res = await request(app).patch("/admin/activities/abc").set(adminAuth).send({ name: "x" });
    expect(res.status).toBe(400);
  });

  it("updates name and archives", async () => {
    mockClient.query.mockResolvedValueOnce({ rows: [{ activity_id: 1 }], rowCount: 1 });

    const res = await request(app)
      .patch("/admin/activities/1")
      .set(adminAuth)
      .send({ name: "Pottery 2.0", active: false });

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it("upserts categories alongside field updates", async () => {
    mockClient.query
      .mockResolvedValueOnce({ rows: [{ activity_id: 1 }], rowCount: 1 })
      .mockResolvedValue({ rows: [], rowCount: 1 });

    const res = await request(app)
      .patch("/admin/activities/1")
      .set(adminAuth)
      .send({ name: "X", categories: [{ category: "craft", weight: 0.7 }] });

    expect(res.status).toBe(200);
  });

  it("updates categories only (no field changes) — checks existence first", async () => {
    // When no scalar fields provided, checks existence before category upsert
    mockClient.query
      .mockResolvedValueOnce({ rows: [{ "1": 1 }], rowCount: 1 }) // existence check
      .mockResolvedValue({ rows: [], rowCount: 1 });               // category upsert

    const res = await request(app)
      .patch("/admin/activities/1")
      .set(adminAuth)
      .send({ categories: [{ category: "art", weight: 0.9 }] });

    expect(res.status).toBe(200);
  });

  it("404 when categories-only update finds no activity", async () => {
    mockClient.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const res = await request(app)
      .patch("/admin/activities/999")
      .set(adminAuth)
      .send({ categories: [{ category: "x", weight: 0.5 }] });

    expect(res.status).toBe(404);
  });

  it("422 when no fields provided", async () => {
    const res = await request(app)
      .patch("/admin/activities/1")
      .set(adminAuth)
      .send({});

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("no_fields_to_update");
  });

  it("404 when activity not found", async () => {
    mockClient.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const res = await request(app)
      .patch("/admin/activities/999")
      .set(adminAuth)
      .send({ name: "X" });

    expect(res.status).toBe(404);
  });
});

// ─── GET /admin/restaurants ───────────────────────────────────────────────

describe("GET /admin/restaurants", () => {
  it("returns paginated list", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ total: "1" }], rowCount: 1 })
      .mockResolvedValueOnce({
        rows: [{
          restaurant_id: 5, partner_id: 1, name: "Bistro",
          price_tier: 3, capacity_max: 50,
          theme_tags: ["foodie"], active: true, partner_name: "Acme",
        }],
        rowCount: 1,
      });

    const res = await request(app).get("/admin/restaurants").set(adminAuth);
    expect(res.status).toBe(200);
    expect(res.body.restaurants).toHaveLength(1);
    expect(res.body.total).toBe(1);
  });
});

// ─── GET /admin/restaurants/:id ───────────────────────────────────────────

describe("GET /admin/restaurants/:id", () => {
  it("returns 400 for non-numeric id", async () => {
    const res = await request(app).get("/admin/restaurants/abc").set(adminAuth);
    expect(res.status).toBe(400);
  });

  it("returns restaurant with food types", async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{
          restaurant_id: 5, partner_id: 1, name: "Bistro",
          lat: 51.22, lng: 4.40, price_tier: 3, capacity_max: 50,
          axis_lively_intimate: 0.2, axis_novelty_comfort: -0.1,
          accessibility_flags: [], theme_tags: ["foodie"],
          address: null, description_nl: null, description_en: null, active: true,
        }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({
        rows: [{ food_type: "italian" }, { food_type: "pizza" }],
        rowCount: 2,
      });

    const res = await request(app).get("/admin/restaurants/5").set(adminAuth);
    expect(res.status).toBe(200);
    expect(res.body.restaurant.restaurant_id).toBe(5);
    expect(res.body.restaurant.foodTypes).toEqual(["italian", "pizza"]);
  });

  it("404 when not found", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(app).get("/admin/restaurants/999").set(adminAuth);
    expect(res.status).toBe(404);
  });
});

// ─── POST /admin/restaurants ──────────────────────────────────────────────

describe("POST /admin/restaurants", () => {
  it("creates restaurant with food types", async () => {
    mockClient.query
      .mockResolvedValueOnce({
        rows: [{ restaurant_id: 5, name: "Bistro", active: true }],
        rowCount: 1,
      })
      .mockResolvedValue({ rows: [], rowCount: 1 });

    const res = await request(app)
      .post("/admin/restaurants")
      .set(adminAuth)
      .send({
        partnerId: 1,
        name: "Bistro",
        lat: 51.22,
        lng: 4.40,
        priceTier: 3,
        foodTypes: ["italian", "pizza"],
      });

    expect(res.status).toBe(201);
    expect(res.body.restaurant.restaurant_id).toBe(5);
  });

  it("422 on missing required fields", async () => {
    const res = await request(app)
      .post("/admin/restaurants")
      .set(adminAuth)
      .send({ name: "Bistro" });

    expect(res.status).toBe(422);
  });
});

// ─── PATCH /admin/restaurants/:id ─────────────────────────────────────────

describe("PATCH /admin/restaurants/:id", () => {
  it("returns 400 for non-numeric id", async () => {
    const res = await request(app).patch("/admin/restaurants/abc").set(adminAuth).send({ name: "x" });
    expect(res.status).toBe(400);
  });

  it("updates price tier and archives", async () => {
    mockClient.query.mockResolvedValueOnce({ rows: [{ restaurant_id: 5 }], rowCount: 1 });

    const res = await request(app)
      .patch("/admin/restaurants/5")
      .set(adminAuth)
      .send({ priceTier: 4, active: false });

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });

  it("appends food types alongside field updates", async () => {
    mockClient.query
      .mockResolvedValueOnce({ rows: [{ restaurant_id: 5 }], rowCount: 1 })
      .mockResolvedValue({ rows: [], rowCount: 1 });

    const res = await request(app)
      .patch("/admin/restaurants/5")
      .set(adminAuth)
      .send({ priceTier: 3, foodTypes: ["sushi"] });

    expect(res.status).toBe(200);
  });

  it("updates foodTypes only (no field changes) — checks existence first", async () => {
    mockClient.query
      .mockResolvedValueOnce({ rows: [{ "1": 1 }], rowCount: 1 }) // existence check
      .mockResolvedValue({ rows: [], rowCount: 1 });               // foodType upsert

    const res = await request(app)
      .patch("/admin/restaurants/5")
      .set(adminAuth)
      .send({ foodTypes: ["italian"] });

    expect(res.status).toBe(200);
  });

  it("404 when foodTypes-only update finds no restaurant", async () => {
    mockClient.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const res = await request(app)
      .patch("/admin/restaurants/999")
      .set(adminAuth)
      .send({ foodTypes: ["sushi"] });

    expect(res.status).toBe(404);
  });

  it("422 when no fields provided", async () => {
    const res = await request(app)
      .patch("/admin/restaurants/5")
      .set(adminAuth)
      .send({});

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("no_fields_to_update");
  });

  it("404 when restaurant not found on field update", async () => {
    mockClient.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const res = await request(app)
      .patch("/admin/restaurants/999")
      .set(adminAuth)
      .send({ name: "X" });

    expect(res.status).toBe(404);
  });
});
