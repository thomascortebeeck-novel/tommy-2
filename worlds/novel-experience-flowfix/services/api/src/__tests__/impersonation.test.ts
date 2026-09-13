/**
 * NOVA-314: admin read-only impersonation at the auth middleware.
 * X-Impersonate-User-Id is honored ONLY for an admin caller, ONLY on safe
 * methods, and only for a non-admin, non-anonymized target.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import type { Request, Response } from "express";
import { createApp, type AppDeps } from "../app.js";
import { applyImpersonation, type AuthRequest } from "../routes/middleware.js";

vi.mock("@novel/db", () => ({
  query: vi.fn(),
  withTransaction: vi.fn(),
  getPool: vi.fn(),
  closePool: vi.fn(),
  fixtures: {},
}));
import { query } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;

const ADMIN_TOKEN = "admin-tok";
const USER_TOKEN = "user-tok";

// verifyToken maps our two test bearers to two uids; admin-uid is allowlisted.
const verify = vi.fn(async (t: string) =>
  t === ADMIN_TOKEN ? { uid: "admin-uid", email: "admin@x.com", name: "Admin" }
  : { uid: "plain-user", email: "u@x.com", name: "User" });

function makeApp(overrides?: Partial<AppDeps>) {
  return createApp({
    verifyToken: verify,
    dispatch: vi.fn(),
    adminUids: ["admin-uid"],
    ...overrides,
  });
}

beforeEach(() => vi.clearAllMocks());

describe("requireAuth — X-Impersonate-User-Id (NOVA-314)", () => {
  it("no header → admin sees /admin/check as themselves (200)", async () => {
    const res = await request(makeApp()).get("/admin/check")
      .set("Authorization", `Bearer ${ADMIN_TOKEN}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ isAdmin: true });
    expect(mockQuery).not.toHaveBeenCalled(); // no impersonation lookup
  });

  it("admin + GET + valid target → identity swaps to a non-admin (admin route now 403)", async () => {
    // middleware target lookup returns a non-admin user row
    mockQuery.mockResolvedValueOnce({
      rows: [{ firebase_uid: "target-uid", email: "t@x.com", first_name: "Tara", last_name: "Test" }],
      rowCount: 1,
    });
    const res = await request(makeApp()).get("/admin/check")
      .set("Authorization", `Bearer ${ADMIN_TOKEN}`)
      .set("X-Impersonate-User-Id", "5");
    expect(res.status).toBe(403);        // effective uid is now target-uid, not admin
    expect(res.body.error).toBe("forbidden");
    // it looked the target up by user_id
    const call = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(call[0]).toContain("FROM users");
    expect(call[1]).toEqual([5]);
  });

  it("non-admin + header → 403 forbidden (header inert for non-admins)", async () => {
    const res = await request(makeApp()).get("/admin/check")
      .set("Authorization", `Bearer ${USER_TOKEN}`)
      .set("X-Impersonate-User-Id", "5");
    expect(res.status).toBe(403);
    expect(res.body.error).toBe("forbidden");
    expect(mockQuery).not.toHaveBeenCalled(); // rejected before any DB lookup
  });

  it("admin + non-GET + header → 403 impersonation_read_only (before DB lookup)", async () => {
    const res = await request(makeApp()).patch("/me/consent")
      .set("Authorization", `Bearer ${ADMIN_TOKEN}`)
      .set("X-Impersonate-User-Id", "5")
      .send({ marketingOptIn: true });
    expect(res.status).toBe(403);
    expect(res.body.error).toBe("impersonation_read_only");
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("target not found → 404 impersonation_target_not_found", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(makeApp()).get("/admin/check")
      .set("Authorization", `Bearer ${ADMIN_TOKEN}`)
      .set("X-Impersonate-User-Id", "999");
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("impersonation_target_not_found");
  });

  it("target is itself an admin → 403 impersonation_target_forbidden", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ firebase_uid: "admin-uid", email: "admin@x.com", first_name: "A", last_name: "D" }],
      rowCount: 1,
    });
    const res = await request(makeApp()).get("/admin/check")
      .set("Authorization", `Bearer ${ADMIN_TOKEN}`)
      .set("X-Impersonate-User-Id", "2");
    expect(res.status).toBe(403);
    expect(res.body.error).toBe("impersonation_target_forbidden");
  });

  it("bad target id → 400 impersonation_target_invalid", async () => {
    const res = await request(makeApp()).get("/admin/check")
      .set("Authorization", `Bearer ${ADMIN_TOKEN}`)
      .set("X-Impersonate-User-Id", "abc");
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("impersonation_target_invalid");
    expect(mockQuery).not.toHaveBeenCalled();
  });
});

describe("applyImpersonation — emailVerified hydration (NOVA-316)", () => {
  // Unit-level (not supertest): no route in this app echoes req.emailVerified
  // back in a response body, so the only way to observe the swap is to call
  // the exported middleware function directly and inspect the mutated request
  // — same DB-mock (mockQuery) as the requireAuth tests above.
  it("hydrates emailVerified from the target, not the admin", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{
        firebase_uid: "target-uid",
        email: "t@x.com",
        first_name: "T",
        last_name: null,
        email_verified_at: null,
      }],
      rowCount: 1,
    });
    // Admin's own token claim is verified=true; the target row is not.
    const req = {
      headers: { "x-impersonate-user-id": "5" },
      method: "GET",
      uid: "admin-uid",
      emailVerified: true,
    } as unknown as AuthRequest;
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() } as unknown as Response;
    const deps: AppDeps = { verifyToken: verify, dispatch: vi.fn(), adminUids: ["admin-uid"] };

    const handled = await applyImpersonation(req as unknown as Request, res, deps);

    expect(handled).toBe(false);
    expect(req.uid).toBe("target-uid");
    expect(req.emailVerified).toBe(false);
  });
});
