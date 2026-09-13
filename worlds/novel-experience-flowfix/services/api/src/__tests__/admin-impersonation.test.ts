import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { createApp, type AppDeps } from "../app.js";

vi.mock("@novel/db", () => ({
  query: vi.fn(), withTransaction: vi.fn(), getPool: vi.fn(), closePool: vi.fn(), fixtures: {},
}));
import { query } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;

const verify = vi.fn(async (t: string) =>
  t === "admin" ? { uid: "admin-uid", email: "a@x.com" } : { uid: "plain", email: "u@x.com" });
function makeApp(o?: Partial<AppDeps>) {
  return createApp({ verifyToken: verify, dispatch: vi.fn(), adminUids: ["admin-uid"], ...o });
}
beforeEach(() => vi.clearAllMocks());

describe("POST /admin/impersonation/log (NOVA-314)", () => {
  it("admin logs a start event → 201 and inserts a row", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1 }], rowCount: 1 });
    const res = await request(makeApp()).post("/admin/impersonation/log")
      .set("Authorization", "Bearer admin")
      .send({ targetUserId: 42, action: "start" });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ ok: true });
    const call = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(call[0]).toContain("INSERT INTO admin_impersonation_log");
    expect(call[1]).toEqual(["admin-uid", 42, "start"]);
  });

  it("rejects a bad action → 422", async () => {
    const res = await request(makeApp()).post("/admin/impersonation/log")
      .set("Authorization", "Bearer admin").send({ targetUserId: 42, action: "nope" });
    expect(res.status).toBe(422);
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("non-admin → 403", async () => {
    const res = await request(makeApp()).post("/admin/impersonation/log")
      .set("Authorization", "Bearer user").send({ targetUserId: 42, action: "start" });
    expect(res.status).toBe(403);
  });
});
