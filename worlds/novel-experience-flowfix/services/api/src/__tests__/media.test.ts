/**
 * Admin media upload route tests (flows v2 Phase 3) — the sha256 dedupe
 * guarantee and the WhatsApp size/type caps are load-bearing route logic that
 * only had adapter-level coverage (review 2026-07-10).
 * No live Postgres, no disk writes — @novel/db and the storage adapter are mocked.
 */
import express from "express";
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { mediaRouter } from "../routes/media.js";
import type { AppDeps } from "../app.js";
import type { MediaStorage } from "../lib/mediaStorage.js";

// ─── Mock @novel/db ────────────────────────────────────────────────────────
vi.mock("@novel/db", () => ({
  query: vi.fn(),
  withTransaction: vi.fn(),
  getPool: vi.fn(),
  closePool: vi.fn(),
  fixtures: {},
}));

import { query } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;

const stubVerify = vi.fn().mockResolvedValue({ uid: "admin-uid" });
const deps = {
  verifyToken: stubVerify,
  dispatch: vi.fn(),
  adminUids: ["admin-uid"],
} as unknown as AppDeps;

const fakeStorage: MediaStorage = {
  save: vi.fn().mockResolvedValue({
    url: "http://localhost:8080/media/2026-07/fake.png",
    storagePath: "2026-07/fake.png",
  }),
};

const app = express();
app.use("/admin", mediaRouter(deps, fakeStorage));

const adminAuth = { Authorization: "Bearer tok" };
const PNG = Buffer.from("89504e470d0a1a0a-fake-png-bytes", "utf8");

beforeEach(() => {
  vi.clearAllMocks();
  stubVerify.mockResolvedValue({ uid: "admin-uid" });
});

describe("POST /admin/media", () => {
  it("401 without a token, 403 for non-admins", async () => {
    expect((await request(app).post("/admin/media").send(PNG)).status).toBe(401);
    stubVerify.mockResolvedValue({ uid: "not-admin" });
    const res = await request(app)
      .post("/admin/media")
      .set(adminAuth)
      .set("content-type", "image/png")
      .send(PNG);
    expect(res.status).toBe(403);
  });

  it("stores a new asset and returns deduped:false", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // sha lookup: miss
      .mockResolvedValueOnce({ rows: [{ id: "asset-1" }], rowCount: 1 }); // INSERT

    const res = await request(app)
      .post("/admin/media")
      .set(adminAuth)
      .set("content-type", "image/png")
      .send(PNG);

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      deduped: false,
      asset: { id: "asset-1", mime: "image/png", bytes: PNG.length },
    });
    expect(fakeStorage.save).toHaveBeenCalledTimes(1);

    // The INSERT records the sha256 of the exact bytes (dedupe key).
    const insertCall = mockQuery.mock.calls[1] as [string, unknown[]];
    expect(insertCall[0]).toContain("INSERT INTO media_assets");
    expect(insertCall[1][4]).toMatch(/^[0-9a-f]{64}$/);
  });

  it("identical bytes dedupe: returns the existing asset, never stores twice", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ id: "asset-1", url: "http://x/y.png", mime: "image/png", bytes: PNG.length }],
      rowCount: 1,
    });

    const res = await request(app)
      .post("/admin/media")
      .set(adminAuth)
      .set("content-type", "image/png")
      .send(PNG);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ deduped: true, asset: { id: "asset-1" } });
    expect(fakeStorage.save).not.toHaveBeenCalled();
    expect(mockQuery).toHaveBeenCalledTimes(1); // lookup only, no INSERT
  });

  it("415 for a MIME type outside the WhatsApp whitelist", async () => {
    const res = await request(app)
      .post("/admin/media")
      .set(adminAuth)
      .set("content-type", "application/pdf")
      .send(PNG);
    expect(res.status).toBe(415);
    expect(res.body.allowed).toContain("video/mp4");
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("413 when an image exceeds WhatsApp's 5 MB cap", async () => {
    const big = Buffer.alloc(5 * 1024 * 1024 + 1, 7);
    const res = await request(app)
      .post("/admin/media")
      .set(adminAuth)
      .set("content-type", "image/jpeg")
      .send(big);
    expect(res.status).toBe(413);
    expect(res.body).toMatchObject({ error: "too_large", limitBytes: 5 * 1024 * 1024 });
    expect(fakeStorage.save).not.toHaveBeenCalled();
  });

  it("422 for an empty body", async () => {
    const res = await request(app)
      .post("/admin/media")
      .set(adminAuth)
      .set("content-type", "image/png")
      .send(Buffer.alloc(0));
    expect(res.status).toBe(422);
    expect(res.body).toMatchObject({ error: "empty_body" });
  });
});
