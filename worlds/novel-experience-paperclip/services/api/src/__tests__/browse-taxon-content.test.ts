import express from "express";
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { browseRouter } from "../routes/browse.js";
import type { AppDeps } from "../app.js";

vi.mock("@novel/db", () => ({
  query: vi.fn(), withTransaction: vi.fn(), getPool: vi.fn(), closePool: vi.fn(), fixtures: {},
}));
import { query } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;
const deps = { verifyToken: vi.fn(), adminUids: [] } as unknown as AppDeps;
const app = express();
app.use("/browse", browseRouter(deps));

beforeEach(() => vi.clearAllMocks());

describe("GET /browse/category/:slug", () => {
  it("returns aggregate + editable content, no venue fields", async () => {
    // 1st query: aggregate counts; 2nd query: content row.
    mockQuery
      .mockResolvedValueOnce({ rows: [{ activities: "14", price_bands: ["€€", "€€€€"] }] })
      .mockResolvedValueOnce({ rows: [{
        name_nl: "Avontuurlijk", name_en: "Adventurous",
        description_nl: "NL", description_en: "EN", tags: ["hands-on"],
        image_url: "https://cdn.example.com/a.png",
        seo_title_nl: null, seo_title_en: "Adventurous date night",
        seo_description_nl: null, seo_description_en: "Book it",
        og_image_url: null, noindex: false,
      }] });
    const res = await request(app).get("/browse/category/adventurous");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      category: "adventurous", activities: 14,
      nameEn: "Adventurous", descriptionEn: "EN", imageUrl: "https://cdn.example.com/a.png",
      seoTitleEn: "Adventurous date night", noindex: false,
    });
    // Guard venue-identity leakage, including venue-name-shaped keys — but not
    // the taxon's own legitimate nameNl/nameEn fields (checked above via
    // toMatchObject). Body is not lowercased here, so tokens are checked in
    // both snake_case (raw DB row shape) and camelCase (mapped response shape).
    const body = JSON.stringify(res.body);
    for (const forbidden of [
      "address",
      "venue_name",
      "venueName",
      "venue_key",
      "restaurant_name",
      "restaurantName",
      "activity_name",
      "activityName",
    ]) {
      expect(body, `response must not contain "${forbidden}"`).not.toContain(forbidden);
    }
  });

  it("404 when no activities", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ activities: "0", price_bands: null }] });
    const res = await request(app).get("/browse/category/ghost");
    expect(res.status).toBe(404);
  });
});
