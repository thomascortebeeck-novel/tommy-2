/**
 * POST /me/avatar + GET /me/purchases (profile overhaul, spec G3 2026-07-23).
 * Avatar: type/size caps and the users.avatar_url write are the load-bearing
 * logic; storage is a fake (no disk/GCS). Purchases: user-scoped union of
 * vouchers + billing_ledger, camelCased. @novel/db fully mocked.
 */
import express from "express";
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { meRouter } from "../routes/me.js";
import type { AppDeps } from "../app.js";
import type { MediaStorage } from "../lib/mediaStorage.js";

vi.mock("@novel/db", () => ({
  query: vi.fn(),
  withTransaction: vi.fn(),
  getPool: vi.fn(),
  closePool: vi.fn(),
  fixtures: {},
}));

import { query } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;

const stubVerify = vi.fn().mockResolvedValue({ uid: "user-1" });
const deps = {
  verifyToken: stubVerify,
  dispatch: vi.fn(),
  adminUids: ["admin-uid"],
} as unknown as AppDeps;

const fakeStorage: MediaStorage = {
  save: vi.fn().mockResolvedValue({
    url: "https://storage.googleapis.com/bucket/prod/avatars/uuid-1.jpg",
    storagePath: "prod/avatars/uuid-1.jpg",
  }),
};

const app = express();
app.use("/me", meRouter(deps, fakeStorage));

const auth = { Authorization: "Bearer tok" };
const JPEG = Buffer.from("ffd8ffe0-fake-jpeg-bytes", "utf8");

beforeEach(() => {
  vi.clearAllMocks();
  stubVerify.mockResolvedValue({ uid: "user-1" });
});

describe("POST /me/avatar", () => {
  it("401 without a token", async () => {
    const res = await request(app).post("/me/avatar").send(JPEG);
    expect(res.status).toBe(401);
  });

  it("415 for a non-image content type; storage never touched", async () => {
    const res = await request(app)
      .post("/me/avatar")
      .set(auth)
      .set("content-type", "application/pdf")
      .send(Buffer.from("%PDF-fake"));
    expect(res.status).toBe(415);
    expect(fakeStorage.save).not.toHaveBeenCalled();
  });

  it("422 for an empty body", async () => {
    const res = await request(app)
      .post("/me/avatar")
      .set(auth)
      .set("content-type", "image/jpeg")
      .send(Buffer.alloc(0));
    expect(res.status).toBe(422);
    expect(fakeStorage.save).not.toHaveBeenCalled();
  });

  it("201: stores under avatars/ and writes users.avatar_url", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ user_id: 5 }], rowCount: 1 });
    const res = await request(app)
      .post("/me/avatar")
      .set(auth)
      .set("content-type", "image/jpeg")
      .send(JPEG);
    expect(res.status).toBe(201);
    expect(res.body.avatarUrl).toContain("/avatars/");
    expect(fakeStorage.save).toHaveBeenCalledWith(expect.any(Buffer), "image/jpeg", "avatars");
    const [sql, params] = mockQuery.mock.calls[0]! as [string, unknown[]];
    expect(sql).toContain("UPDATE users SET avatar_url");
    expect(params[0]).toBe("user-1");
    expect(String(params[1])).toContain("/avatars/");
  });

  it("404 when no users row matches the uid", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(app)
      .post("/me/avatar")
      .set(auth)
      .set("content-type", "image/png")
      .send(JPEG);
    expect(res.status).toBe(404);
  });
});

describe("GET /me/purchases", () => {
  it("401 without a token", async () => {
    const res = await request(app).get("/me/purchases");
    expect(res.status).toBe(401);
  });

  it("returns the camelCased voucher + ledger union, newest first", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        { kind: "voucher", label: "GIFT-AAAA-BBBB", amount_eur: "49.99", status: "paid", booking_id: null, created_at: "2026-07-20T10:00:00Z" },
        { kind: "booking_fee", label: "charge", amount_eur: "4.99", status: "charge", booking_id: 7, created_at: "2026-07-01T10:00:00Z" },
      ],
      rowCount: 2,
    });
    const res = await request(app).get("/me/purchases").set(auth);
    expect(res.status).toBe(200);
    expect(res.body.purchases).toEqual([
      { kind: "voucher", label: "GIFT-AAAA-BBBB", amountEur: "49.99", status: "paid", bookingId: null, createdAt: "2026-07-20T10:00:00Z" },
      { kind: "booking_fee", label: "charge", amountEur: "4.99", status: "charge", bookingId: 7, createdAt: "2026-07-01T10:00:00Z" },
    ]);
    // User-scoped on the firebase uid in BOTH union arms (§15.4).
    const [sql, params] = mockQuery.mock.calls[0]! as [string, unknown[]];
    expect(params).toEqual(["user-1"]);
    expect((String(sql).match(/firebase_uid = \$1/g) ?? []).length).toBe(2);
  });
});
