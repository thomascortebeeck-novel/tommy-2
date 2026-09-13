/**
 * GET /bookings/:id/story — the completed evening's memory view (operator
 * 2026-07-22). The reveal gate is the highest-stakes rule here: venue names
 * may ONLY leave the API once status = 'completed' (product decision — the
 * mystery ends when the evening does). @novel/db fully mocked.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";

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
const app = createApp({
  verifyToken: stubVerify,
  dispatch: vi.fn(),
  adminUids: ["admin-uid"],
});
const auth = { Authorization: "Bearer tok" };

/** Call order in the route: getUserId → booking row → venues → outbound →
 *  inbound → review (the last four only on the completed path). */
function queueUser(userId = 5) {
  mockQuery.mockResolvedValueOnce({ rows: [{ user_id: userId }], rowCount: 1 });
}

beforeEach(() => {
  vi.clearAllMocks();
  stubVerify.mockResolvedValue({ uid: "user-1" });
});

describe("GET /bookings/:id/story", () => {
  it("401 without a token", async () => {
    const res = await request(app).get("/bookings/7/story");
    expect(res.status).toBe(401);
  });

  it("404 for a booking the caller does not own", async () => {
    queueUser();
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 }); // no booking row
    const res = await request(app).get("/bookings/7/story").set(auth);
    expect(res.status).toBe(404);
  });

  it("409 not_completed BEFORE any venue query runs (the reveal gate)", async () => {
    queueUser();
    mockQuery.mockResolvedValueOnce({
      rows: [{ booking_id: 7, status: "confirmed", type: "multi", group_size: 2, date: "2026-08-01", phone: "+32470000001" }],
      rowCount: 1,
    });
    const res = await request(app).get("/bookings/7/story").set(auth);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("not_completed");
    // Exactly two queries: user lookup + booking row. Venues were never asked.
    expect(mockQuery).toHaveBeenCalledTimes(2);
  });

  it("200 for a completed booking: venues + interleaved thread + review", async () => {
    queueUser();
    mockQuery.mockResolvedValueOnce({
      rows: [{ booking_id: 7, status: "completed", type: "multi", group_size: 2, date: "2026-07-03", phone: "+32470000001" }],
      rowCount: 1,
    });
    mockQuery.mockResolvedValueOnce({
      rows: [
        { slot_type: "activity", confirmed_time: "2026-07-03T16:30:00Z", name: "Keramiekstudio", address: "Nationalestraat 5" },
        { slot_type: "restaurant", confirmed_time: "2026-07-03T19:00:00Z", name: "Brasserie Antwerpen", address: "Groenplaats 1" },
      ],
      rowCount: 2,
    });
    mockQuery.mockResolvedValueOnce({
      rows: [
        { body: "Goeieavond! Jullie eerste stop wacht…", sent_at: "2026-07-03T15:00:00Z", media_url: null },
        { body: "Tijd voor het diner 🍽", sent_at: "2026-07-03T18:30:00Z", media_url: null },
      ],
      rowCount: 2,
    });
    mockQuery.mockResolvedValueOnce({
      rows: [{ body: "Wauw, geweldig!", received_at: "2026-07-03T16:45:00Z" }],
      rowCount: 1,
    });
    mockQuery.mockResolvedValueOnce({
      rows: [{ rating: 5, comment: "Onvergetelijk", created_at: "2026-07-04T09:00:00Z" }],
      rowCount: 1,
    });

    const res = await request(app).get("/bookings/7/story").set(auth);

    expect(res.status).toBe(200);
    expect(res.body.venues.map((v: { name: string }) => v.name)).toEqual([
      "Keramiekstudio",
      "Brasserie Antwerpen",
    ]);
    // Thread merges outbound + inbound sorted by time: out, in, out.
    expect(res.body.thread.map((m: { direction: string }) => m.direction)).toEqual(["out", "in", "out"]);
    expect(res.body.review).toEqual({ rating: 5, comment: "Onvergetelijk", created_at: "2026-07-04T09:00:00Z" });
    // Inbound stitch: digits-only phone match, bounded to the booking's day.
    const inboundSql = (mockQuery.mock.calls[4]![0] as string).replace(/\s+/g, " ");
    expect(inboundSql).toContain("regexp_replace(from_phone");
    expect(inboundSql).toContain("interval '30 hours'");
  });
});
