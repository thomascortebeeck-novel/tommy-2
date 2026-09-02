/**
 * Admin test tooling (operator 2026-07-07):
 *  - GET  /admin/bookings/:id/messages     — outbound WhatsApp thread preview
 *  - POST /admin/bookings/:id/simulate-dayof — worker day-of + send sweeps,
 *    gated on the Ops-console date-rules bypass flag (app_settings).
 *
 * Same DB-mock strategy as me-routes.test.ts: @novel/db fully mocked; admin
 * auth via the e2e-style verifyToken stub returning an ADMIN_UIDS uid.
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

import { query } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;

const stubVerify = vi.fn().mockResolvedValue({ uid: "admin-uid" });
const stubDispatch = vi.fn();
const callWorkerTask = vi.fn();

function makeApp(overrides: Partial<AppDeps> = {}) {
  return createApp({
    verifyToken: stubVerify,
    dispatch: stubDispatch,
    adminUids: ["admin-uid"],
    callWorkerTask,
    ...overrides,
  });
}

const AUTH = { Authorization: "Bearer fake-admin-token" };

describe("GET /admin/bookings/:id/messages", () => {
  beforeEach(() => {
    mockQuery.mockReset();
    callWorkerTask.mockReset();
  });

  it("maps whatsapp_messages rows to the preview shape (pg bigint id coerced)", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          id: "41",
          step_key: "day_of_reveal",
          body: "Vandaag is het zover",
          template_id: "dayof_reveal_v1",
          scheduled_for: "2026-07-07 09:00:00+00",
          sent_at: "2026-07-07 09:00:05+00",
          delivery_status: "sent",
        },
      ],
      rowCount: 1,
    });

    const res = await request(makeApp()).get("/admin/bookings/7/messages").set(AUTH);

    expect(res.status).toBe(200);
    expect(res.body.messages).toEqual([
      {
        id: 41,
        stepKey: "day_of_reveal",
        body: "Vandaag is het zover",
        templateId: "dayof_reveal_v1",
        scheduledFor: "2026-07-07 09:00:00+00",
        sentAt: "2026-07-07 09:00:05+00",
        deliveryStatus: "sent",
      },
    ]);
  });

  it("404s on a non-numeric id without touching the DB", async () => {
    const res = await request(makeApp()).get("/admin/bookings/abc/messages").set(AUTH);
    expect(res.status).toBe(404);
    expect(mockQuery).not.toHaveBeenCalled();
  });
});

describe("POST /admin/bookings/:id/simulate-dayof", () => {
  beforeEach(() => {
    mockQuery.mockReset();
    callWorkerTask.mockReset();
  });

  const bypassOn = { rows: [{ value: { enabled: true } }], rowCount: 1 };
  const bypassOff = { rows: [{ value: { enabled: false } }], rowCount: 1 };

  it("409s with test_mode_off while the bypass flag is off", async () => {
    mockQuery.mockResolvedValueOnce(bypassOff);

    const res = await request(makeApp()).post("/admin/bookings/7/simulate-dayof").set(AUTH);

    expect(res.status).toBe(409);
    expect(res.body.error).toBe("test_mode_off");
    expect(callWorkerTask).not.toHaveBeenCalled();
  });

  it("409s with wrong_state for a booking that is not confirmed/day_of", async () => {
    mockQuery
      .mockResolvedValueOnce(bypassOn)
      .mockResolvedValueOnce({ rows: [{ status: "matching", date: "2026-07-10" }], rowCount: 1 });

    const res = await request(makeApp()).post("/admin/bookings/7/simulate-dayof").set(AUTH);

    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: "wrong_state", currentStatus: "matching" });
    expect(callWorkerTask).not.toHaveBeenCalled();
  });

  it("runs dayof then dispatch pinned to the booking's own evening", async () => {
    mockQuery
      .mockResolvedValueOnce(bypassOn)
      .mockResolvedValueOnce({ rows: [{ status: "confirmed", date: "2026-07-10" }], rowCount: 1 });
    callWorkerTask
      .mockResolvedValueOnce({ ok: true, status: 200, body: { ok: true, transitioned: 1 } })
      .mockResolvedValueOnce({ ok: true, status: 200, body: { ok: true, sent: 6 } });

    const res = await request(makeApp()).post("/admin/bookings/7/simulate-dayof").set(AUTH);

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
    expect(res.body.asOf).toBe("2026-07-10T21:30:00Z");
    expect(callWorkerTask).toHaveBeenNthCalledWith(1, "dayof", { asOf: "2026-07-10T21:30:00Z" });
    expect(callWorkerTask).toHaveBeenNthCalledWith(2, "dispatch", { asOf: "2026-07-10T21:30:00Z" });
  });

  it("503s when no worker caller is wired (unit-test/minimal deployments)", async () => {
    mockQuery.mockResolvedValueOnce(bypassOn);

    const res = await request(makeApp({ callWorkerTask: undefined }))
      .post("/admin/bookings/7/simulate-dayof")
      .set(AUTH);

    expect(res.status).toBe(503);
    expect(res.body.error).toBe("worker_unavailable");
  });
});
