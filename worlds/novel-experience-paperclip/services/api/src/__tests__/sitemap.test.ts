import express from "express";
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { sitemapRouter } from "../routes/sitemap.js";
import type { AppDeps } from "../app.js";

vi.mock("@novel/db", () => ({
  query: vi.fn(), withTransaction: vi.fn(), getPool: vi.fn(), closePool: vi.fn(), fixtures: {},
}));
import { query } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;
const app = express();
app.use(sitemapRouter({} as AppDeps));

beforeEach(() => vi.clearAllMocks());

describe("GET /sitemap.xml", () => {
  it("emits urls for eligible category/food-type/theme rows", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ slug: "adventurous" }] })  // categories
      .mockResolvedValueOnce({ rows: [{ slug: "italian" }] })      // food types
      .mockResolvedValueOnce({ rows: [{ slug: "midnight-jazz" }] }); // themes
    const res = await request(app).get("/sitemap.xml");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("xml");
    expect(res.text).toContain("/browse/category/adventurous");
    expect(res.text).toContain("/browse/food_type/italian");
    expect(res.text).toContain("/browse/theme/midnight-jazz");
  });

  it("uses each table's real NL column (regression: themed_experiences has `description`, not `description_nl`)", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [] });
    await request(app).get("/sitemap.xml");
    const [catSql, foodSql, themeSql] = mockQuery.mock.calls.map((c) => c[0] as string);
    // taxonomy tables carry description_nl/description_en
    expect(catSql).toMatch(/FROM activity_categories/);
    expect(catSql).toMatch(/description_nl/);
    expect(foodSql).toMatch(/description_nl/);
    // themed_experiences stores NL in `description`; referencing description_nl 500s in prod
    expect(themeSql).toMatch(/FROM themed_experiences/);
    expect(themeSql).not.toMatch(/description_nl/);
    expect(themeSql).toMatch(/\bdescription\b/);
  });
});
