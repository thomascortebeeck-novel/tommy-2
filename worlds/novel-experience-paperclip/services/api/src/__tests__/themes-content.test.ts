import express from "express";
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { adminRouter } from "../routes/admin.js";
import type { AppDeps } from "../app.js";

vi.mock("@novel/db", () => ({
  query: vi.fn(), withTransaction: vi.fn(), getPool: vi.fn(), closePool: vi.fn(), fixtures: {},
}));
vi.mock("../lib/notifySlack.js", () => ({ notifySlack: vi.fn() }));

import { query } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;
const stubVerify = vi.fn().mockResolvedValue({ uid: "admin-uid" });
const deps = { verifyToken: stubVerify, adminUids: ["admin-uid"] } as unknown as AppDeps;
const app = express();
app.use(express.json());
app.use("/admin", adminRouter(deps));
const auth = { Authorization: "Bearer tok" };

beforeEach(() => { vi.clearAllMocks(); stubVerify.mockResolvedValue({ uid: "admin-uid" }); });

describe("POST /admin/themes persists content fields", () => {
  it("inserts descriptionEn + image + seo", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ theme_id: 5 }] });
    const res = await request(app).post("/admin/themes").set(auth).send({
      name: "Midnight Jazz", slug: "midnight-jazz",
      description: "NL", descriptionEn: "EN",
      imageUrl: "https://cdn.example.com/x.png", seoTitleEn: "Jazz night", noindex: true,
    });
    expect(res.status).toBe(201);
    const sql = String(mockQuery.mock.calls[0]![0]);
    expect(sql).toContain("description_en");
    expect(sql).toContain("seo_title_en");
    expect(sql).toContain("noindex");
  });

  it("inserts nameEn alongside the NL name", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ theme_id: 6 }] });
    const res = await request(app).post("/admin/themes").set(auth).send({
      name: "Middernacht Jazz", nameEn: "Midnight Jazz", slug: "midnight-jazz-2",
    });
    expect(res.status).toBe(201);
    const sql = String(mockQuery.mock.calls[0]![0]);
    const params = mockQuery.mock.calls[0]![1] as unknown[];
    expect(sql).toContain("name_en");
    expect(params).toContain("Middernacht Jazz");
    expect(params).toContain("Midnight Jazz");
  });
});

describe("PATCH /admin/themes/:id is presence-based (FU3)", () => {
  it("clears nameEn when sent as null", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1 });
    const res = await request(app).patch("/admin/themes/1").set(auth).send({ nameEn: null });
    expect(res.status).toBe(200);
    const sql = String(mockQuery.mock.calls[0]![0]);
    const params = mockQuery.mock.calls[0]![1] as unknown[];
    expect(sql).not.toMatch(/COALESCE/i);
    const setMatch = sql.match(/name_en\s*=\s*\$(\d+)/);
    expect(setMatch).not.toBeNull();
    const idx = Number(setMatch![1]) - 1;
    expect(params[idx]).toBeNull();
  });

  it("preserves imageUrl when field is absent from the body", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1 });
    const res = await request(app).patch("/admin/themes/1").set(auth).send({ name: "New Name" });
    expect(res.status).toBe(200);
    const sql = String(mockQuery.mock.calls[0]![0]);
    expect(sql).not.toContain("image_url");
    expect(sql).toContain("name = $");
  });

  it("{active:true} touches only active (archive/restore contract)", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1 });
    const res = await request(app).patch("/admin/themes/1").set(auth).send({ active: true });
    expect(res.status).toBe(200);
    const sql = String(mockQuery.mock.calls[0]![0]);
    expect(sql).toContain("active");
    expect(sql).not.toContain("name_en");
    expect(sql).not.toContain("image_url");
    expect(sql).not.toContain("seo_title_nl");
    expect(sql).not.toContain("updated_at");
  });

  it("404 when row missing", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 0 });
    const res = await request(app).patch("/admin/themes/99").set(auth).send({ name: "X" });
    expect(res.status).toBe(404);
  });

  it("400 no_fields when body has no known fields", async () => {
    const res = await request(app).patch("/admin/themes/1").set(auth).send({});
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ error: "no_fields" });
    expect(mockQuery).not.toHaveBeenCalled();
  });
});
