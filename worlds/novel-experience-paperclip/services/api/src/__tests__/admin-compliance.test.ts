/**
 * Admin compliance-flag routes (restriction revalidation Wave 2, §5):
 *  - GET   /admin/compliance-flags?status=open|all — open conflicts joined to
 *          a lightweight booking + venue summary.
 *  - PATCH /admin/compliance-flags/:id/resolve      — ops marks a conflict
 *          handled (resolved_at/now, resolved_by/admin uid); idempotent-ish.
 *
 * Same DB-mock strategy as admin-test-tools.test.ts: @novel/db fully mocked;
 * notifySlack mocked so nothing leaves the machine; admin auth via the
 * verifyToken stub returning an ADMIN_UIDS uid.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { createApp, type AppDeps } from "../app.js";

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

vi.mock("../lib/notifySlack.js", () => ({
  notifySlack: vi.fn().mockResolvedValue(undefined),
}));

import { query } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;

const stubVerify = vi.fn().mockResolvedValue({ uid: "admin-uid" });
const stubDispatch = vi.fn();

function makeApp(overrides: Partial<AppDeps> = {}) {
  return createApp({
    verifyToken: stubVerify,
    dispatch: stubDispatch,
    adminUids: ["admin-uid"],
    ...overrides,
  });
}

const AUTH = { Authorization: "Bearer fake-admin-token" };

describe("GET /admin/compliance-flags", () => {
  beforeEach(() => {
    mockQuery.mockReset();
    stubVerify.mockResolvedValue({ uid: "admin-uid" });
  });

  it("returns open flags mapped to the summary shape (pg bigint ids coerced)", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          id: "3",
          booking_id: "7",
          slot_id: "12",
          entity_type: "restaurant",
          entity_id: "88",
          venue_name: "Bistro Lumen",
          reasons: ["missing dietary option: vegetarian"],
          trigger: "venue",
          detected_at: "2026-07-24 10:00:00+00",
          resolved_at: null,
          resolved_by: null,
          user_id: "42",
          user_email: "couple@example.com",
          booking_date: "2026-08-01",
          booking_status: "confirmed",
        },
      ],
      rowCount: 1,
    });

    const res = await request(makeApp()).get("/admin/compliance-flags").set(AUTH);

    expect(res.status).toBe(200);
    // Defaults to the open filter.
    const call = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(call[0]).toContain("booking_compliance_flags");
    expect(call[0]).toContain("resolved_at IS NULL");
    expect(call[1]).toEqual(["open"]);
    expect(res.body.flags).toEqual([
      {
        id: 3,
        booking_id: 7,
        slot_id: 12,
        entity_type: "restaurant",
        entity_id: 88,
        venue_name: "Bistro Lumen",
        reasons: ["missing dietary option: vegetarian"],
        trigger: "venue",
        detected_at: "2026-07-24 10:00:00+00",
        resolved_at: null,
        resolved_by: null,
        user_id: 42,
        user_email: "couple@example.com",
        booking_date: "2026-08-01",
        booking_status: "confirmed",
      },
    ]);
  });

  it("passes status=all through to the query (includes resolved rows)", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const res = await request(makeApp())
      .get("/admin/compliance-flags?status=all")
      .set(AUTH);

    expect(res.status).toBe(200);
    expect(res.body.flags).toEqual([]);
    const call = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(call[1]).toEqual(["all"]);
  });

  it("422s on an unknown status without touching the DB", async () => {
    const res = await request(makeApp())
      .get("/admin/compliance-flags?status=bogus")
      .set(AUTH);

    expect(res.status).toBe(422);
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("403s a non-admin caller", async () => {
    stubVerify.mockResolvedValueOnce({ uid: "plain-uid" });
    const res = await request(makeApp())
      .get("/admin/compliance-flags")
      .set(AUTH);
    expect(res.status).toBe(403);
    expect(mockQuery).not.toHaveBeenCalled();
  });
});

describe("PATCH /admin/compliance-flags/:id/resolve", () => {
  beforeEach(() => {
    mockQuery.mockReset();
    stubVerify.mockResolvedValue({ uid: "admin-uid" });
  });

  const resolvedRow = {
    id: "3",
    booking_id: "7",
    slot_id: "12",
    entity_type: "restaurant",
    entity_id: "88",
    reasons: ["missing dietary option: vegetarian"],
    trigger: "venue",
    detected_at: "2026-07-24 10:00:00+00",
    resolved_at: "2026-07-24 12:00:00+00",
    resolved_by: "admin-uid",
  };

  it("resolves an open flag → resolved_at set, resolved_by = admin uid", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [resolvedRow], rowCount: 1 });

    const res = await request(makeApp())
      .patch("/admin/compliance-flags/3/resolve")
      .set(AUTH);

    expect(res.status).toBe(200);
    expect(res.body.flag).toMatchObject({
      id: 3,
      resolved_at: "2026-07-24 12:00:00+00",
      resolved_by: "admin-uid",
    });
    // Atomic open-only update, actor captured from the admin uid.
    const call = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(call[0]).toContain("UPDATE booking_compliance_flags");
    expect(call[0]).toContain("resolved_at IS NULL");
    expect(call[1]).toEqual([3, "admin-uid"]);
  });

  it("is a 200 no-op when the flag is already resolved", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // UPDATE matched nothing
      .mockResolvedValueOnce({ rows: [resolvedRow], rowCount: 1 }); // SELECT finds it resolved

    const res = await request(makeApp())
      .patch("/admin/compliance-flags/3/resolve")
      .set(AUTH);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ alreadyResolved: true });
    expect(res.body.flag.id).toBe(3);
  });

  it("404s an unknown flag id", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // UPDATE
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }); // SELECT

    const res = await request(makeApp())
      .patch("/admin/compliance-flags/999/resolve")
      .set(AUTH);

    expect(res.status).toBe(404);
    expect(res.body.error).toBe("not_found");
  });

  it("400s a non-numeric id without touching the DB", async () => {
    const res = await request(makeApp())
      .patch("/admin/compliance-flags/abc/resolve")
      .set(AUTH);

    expect(res.status).toBe(400);
    expect(mockQuery).not.toHaveBeenCalled();
  });
});
