/**
 * Venue images as a comm-flow variable — API layer (NOVA-315, Task 2).
 * POST/PATCH /admin/activities, /admin/restaurants, /admin/partners accept
 * optional imageAssetId (UUID | null) + imageUrl (string | null) and persist
 * them. No live Postgres — @novel/db is fully mocked (same idiom as
 * partners.test.ts).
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

const IMAGE_ASSET_ID = "11111111-1111-4111-8111-111111111111";
const IMAGE_URL = "https://cdn.example.com/img/venue.jpg";

beforeEach(() => {
  vi.clearAllMocks();
  stubVerify.mockResolvedValue({ uid: "admin-uid" });
  mockWithTransaction.mockImplementation((fn: (c: typeof mockClient) => Promise<unknown>) => fn(mockClient));
});

// ─── POST /admin/activities ───────────────────────────────────────────────

describe("POST /admin/activities — image fields", () => {
  it("persists imageAssetId + imageUrl on create", async () => {
    mockClient.query
      .mockResolvedValueOnce({ rows: [{ activity_id: 10, name: "Pottery", active: true }], rowCount: 1 })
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
        imageAssetId: IMAGE_ASSET_ID,
        imageUrl: IMAGE_URL,
      });

    expect(res.status).toBe(201);
    const [insertSql, insertParams] = mockClient.query.mock.calls[0] as [string, unknown[]];
    expect(insertSql).toMatch(/image_asset_id/);
    expect(insertSql).toMatch(/image_url/);
    expect(insertParams).toContain(IMAGE_ASSET_ID);
    expect(insertParams).toContain(IMAGE_URL);
  });

  it("binds null when image fields are omitted", async () => {
    mockClient.query
      .mockResolvedValueOnce({ rows: [{ activity_id: 11, name: "Pottery", active: true }], rowCount: 1 })
      .mockResolvedValue({ rows: [], rowCount: 1 });

    const res = await request(app)
      .post("/admin/activities")
      .set(adminAuth)
      .send({ partnerId: 1, name: "Pottery", lat: 51.22, lng: 4.40, priceTier: 2 });

    expect(res.status).toBe(201);
    const [, insertParams] = mockClient.query.mock.calls[0] as [string, unknown[]];
    expect(insertParams.slice(-2)).toEqual([null, null]);
  });
});

// ─── POST /admin/restaurants ──────────────────────────────────────────────

describe("POST /admin/restaurants — image fields", () => {
  it("persists imageAssetId + imageUrl on create", async () => {
    mockClient.query
      .mockResolvedValueOnce({ rows: [{ restaurant_id: 5, name: "Bistro", active: true }], rowCount: 1 })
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
        imageAssetId: IMAGE_ASSET_ID,
        imageUrl: IMAGE_URL,
      });

    expect(res.status).toBe(201);
    const [insertSql, insertParams] = mockClient.query.mock.calls[0] as [string, unknown[]];
    expect(insertSql).toMatch(/image_asset_id/);
    expect(insertSql).toMatch(/image_url/);
    expect(insertParams).toContain(IMAGE_ASSET_ID);
    expect(insertParams).toContain(IMAGE_URL);
  });

  it("binds null when image fields are omitted", async () => {
    mockClient.query
      .mockResolvedValueOnce({ rows: [{ restaurant_id: 6, name: "Bistro", active: true }], rowCount: 1 })
      .mockResolvedValue({ rows: [], rowCount: 1 });

    const res = await request(app)
      .post("/admin/restaurants")
      .set(adminAuth)
      .send({ partnerId: 1, name: "Bistro", lat: 51.22, lng: 4.40, priceTier: 3 });

    expect(res.status).toBe(201);
    const [, insertParams] = mockClient.query.mock.calls[0] as [string, unknown[]];
    expect(insertParams.slice(-2)).toEqual([null, null]);
  });
});

// ─── POST /admin/partners ─────────────────────────────────────────────────

describe("POST /admin/partners — image fields", () => {
  it("persists imageAssetId + imageUrl on create", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ partner_id: 1, company_name: "Acme", active: true, created_at: "2026-01-01T00:00:00Z" }],
      rowCount: 1,
    });

    const res = await request(app)
      .post("/admin/partners")
      .set(adminAuth)
      .send({ companyName: "Acme", imageAssetId: IMAGE_ASSET_ID, imageUrl: IMAGE_URL });

    expect(res.status).toBe(201);
    const [insertSql, insertParams] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(insertSql).toMatch(/image_asset_id/);
    expect(insertSql).toMatch(/image_url/);
    expect(insertParams).toContain(IMAGE_ASSET_ID);
    expect(insertParams).toContain(IMAGE_URL);
  });

  it("binds null when image fields are omitted", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ partner_id: 2, company_name: "Acme", active: true, created_at: "2026-01-01T00:00:00Z" }],
      rowCount: 1,
    });

    const res = await request(app)
      .post("/admin/partners")
      .set(adminAuth)
      .send({ companyName: "Acme" });

    expect(res.status).toBe(201);
    const [, insertParams] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(insertParams.slice(-2)).toEqual([null, null]);
  });
});
