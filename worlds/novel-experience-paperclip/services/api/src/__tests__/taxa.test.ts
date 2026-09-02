import express from "express";
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { taxaRouter } from "../routes/taxa.js";
import type { AppDeps } from "../app.js";

vi.mock("@novel/db", () => ({
  query: vi.fn(),
  withTransaction: vi.fn(),
  getPool: vi.fn(),
  closePool: vi.fn(),
  fixtures: {},
}));
vi.mock("../lib/notifySlack.js", () => ({ notifySlack: vi.fn() }));

import { query } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;

const stubVerify = vi.fn().mockResolvedValue({ uid: "admin-uid" });
const deps = { verifyToken: stubVerify, adminUids: ["admin-uid"] } as unknown as AppDeps;

const app = express();
app.use(express.json());
app.use("/admin", taxaRouter(deps));
const auth = { Authorization: "Bearer tok" };

beforeEach(() => {
  vi.clearAllMocks();
  stubVerify.mockResolvedValue({ uid: "admin-uid" });
});

describe("GET /admin/activity-categories", () => {
  it("returns camel rows with associatedCount", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          category_id: 1, key: "adventurous", slug: "adventurous",
          name_nl: "Avontuurlijk", name_en: "Adventurous",
          description_nl: null, description_en: null, tags: ["hands-on"],
          image_asset_id: null, image_url: null,
          seo_title_nl: null, seo_title_en: null,
          seo_description_nl: null, seo_description_en: null,
          og_image_url: null, noindex: false, active: true,
          sort_order: 0, associated_count: "14",
        },
      ],
    });
    const res = await request(app).get("/admin/activity-categories").set(auth);
    expect(res.status).toBe(200);
    expect(res.body.items[0]).toMatchObject({
      categoryId: 1, key: "adventurous", nameEn: "Adventurous", associatedCount: 14,
    });
  });
});

describe("POST /admin/activity-categories", () => {
  it("422 on invalid body", async () => {
    const res = await request(app).post("/admin/activity-categories").set(auth).send({ slug: "bad slug" });
    expect(res.status).toBe(422);
  });

  it("201 on valid create", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ category_id: 7 }] });
    const res = await request(app).post("/admin/activity-categories").set(auth)
      .send({ key: "cozy", slug: "cozy", nameNl: "Knus", nameEn: "Cozy" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ id: 7, slug: "cozy" });
  });

  it("409 on slug collision", async () => {
    mockQuery.mockRejectedValueOnce({ constraint: "activity_categories_slug_key" });
    const res = await request(app).post("/admin/activity-categories").set(auth)
      .send({ key: "cozy", slug: "cozy", nameNl: "Knus", nameEn: "Cozy" });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: "slug_taken" });
  });
});

describe("PATCH /admin/activity-categories/:id", () => {
  it("404 when row missing", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 0 });
    const res = await request(app).patch("/admin/activity-categories/99").set(auth).send({ nameEn: "X" });
    expect(res.status).toBe(404);
  });

  it("clears imageUrl when sent as null (presence-based, not COALESCE)", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1 });
    const res = await request(app).patch("/admin/activity-categories/1").set(auth).send({ imageUrl: null });
    expect(res.status).toBe(200);
    const sql = String(mockQuery.mock.calls[0]![0]);
    const params = mockQuery.mock.calls[0]![1] as unknown[];
    expect(sql).not.toMatch(/COALESCE/i);
    const setMatch = sql.match(/image_url\s*=\s*\$(\d+)/);
    expect(setMatch).not.toBeNull();
    const idx = Number(setMatch![1]) - 1;
    expect(params[idx]).toBeNull();
  });

  it("preserves imageUrl when field is absent from the body", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1 });
    const res = await request(app).patch("/admin/activity-categories/1").set(auth).send({ nameEn: "X" });
    expect(res.status).toBe(200);
    const sql = String(mockQuery.mock.calls[0]![0]);
    expect(sql).not.toContain("image_url");
    expect(sql).toContain("name_en");
  });

  it("{active:true} touches only active (archive/restore contract)", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1 });
    const res = await request(app).patch("/admin/activity-categories/1").set(auth).send({ active: true });
    expect(res.status).toBe(200);
    const sql = String(mockQuery.mock.calls[0]![0]);
    expect(sql).toContain("active");
    expect(sql).not.toContain("name_nl");
    expect(sql).not.toContain("name_en");
    expect(sql).not.toContain("image_url");
    expect(sql).not.toContain("seo_title_nl");
  });
});

describe("DELETE /admin/activity-categories/:id (archive)", () => {
  it("archives via active=false", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1 });
    const res = await request(app).delete("/admin/activity-categories/1").set(auth);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ archived: true });
    expect(String(mockQuery.mock.calls[0]![0])).toContain("active = false");
  });
});

describe("auth", () => {
  it("403 for non-admin", async () => {
    stubVerify.mockResolvedValue({ uid: "nope" });
    const res = await request(app).get("/admin/activity-categories").set(auth);
    expect(res.status).toBe(403);
  });
});

describe("GET /admin/food-types", () => {
  it("lists food-types with associatedCount and restaurant count SQL", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          food_type_id: 3, key: "italian", slug: "italian",
          name_nl: "Italiaans", name_en: "Italian",
          description_nl: null, description_en: null, tags: [],
          image_asset_id: null, image_url: null,
          seo_title_nl: null, seo_title_en: null,
          seo_description_nl: null, seo_description_en: null,
          og_image_url: null, noindex: false, active: true,
          sort_order: 0, associated_count: "5",
        },
      ],
    });
    const res = await request(app).get("/admin/food-types").set(auth);
    expect(res.status).toBe(200);
    expect(res.body.items[0]).toMatchObject({ foodTypeId: 3, key: "italian", associatedCount: 5 });
    expect(String(mockQuery.mock.calls[0]![0])).toContain("restaurant_has_food_type");
  });
});

describe("POST /admin/food-types", () => {
  it("201 on valid create", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ food_type_id: 9 }] });
    const res = await request(app).post("/admin/food-types").set(auth)
      .send({ key: "sushi", slug: "sushi", nameNl: "Sushi", nameEn: "Sushi" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ id: 9, slug: "sushi" });
  });
});
