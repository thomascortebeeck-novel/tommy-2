/** Admin venue-suggestions endpoint tests. @novel/db fully mocked. */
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
vi.mock("../lib/notifySlack.js", () => ({ notifySlack: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../lib/browseCache.js", () => ({ clearBrowseCache: vi.fn() }));

import { query, withTransaction } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;
const mockWithTransaction = withTransaction as ReturnType<typeof vi.fn>;
const mockClient = { query: vi.fn() };

const stubVerify = vi.fn().mockResolvedValue({ uid: "admin-uid" });
const app = createApp({ verifyToken: stubVerify, dispatch: vi.fn(), adminUids: ["admin-uid"] });
const adminAuth = { Authorization: "Bearer tok" };

beforeEach(() => {
  vi.clearAllMocks();
  stubVerify.mockResolvedValue({ uid: "admin-uid" });
  mockWithTransaction.mockImplementation((fn: (c: typeof mockClient) => Promise<unknown>) => fn(mockClient));
});

describe("Auth guard", () => {
  it("401 without token", async () => {
    expect((await request(app).get("/admin/suggestions")).status).toBe(401);
  });
  it("403 when not admin", async () => {
    stubVerify.mockResolvedValue({ uid: "nope" });
    expect((await request(app).get("/admin/suggestions").set(adminAuth)).status).toBe(403);
  });
});

describe("POST /admin/suggestions", () => {
  it("creates one suggestion with a computed dedupe_key", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ suggestion_id: 1, name: "Camino", kind: "restaurant", status: "suggested" }],
      rowCount: 1,
    });
    const res = await request(app).post("/admin/suggestions").set(adminAuth).send({
      kind: "restaurant", name: "Camino", sourceType: "blog",
      sourceUrl: "https://example.com/best-antwerp",
    });
    expect(res.status).toBe(201);
    expect(res.body.suggestions).toHaveLength(1);
    expect(res.body.created).toBe(1);
    const params = mockQuery.mock.calls[0]![1] as unknown[];
    expect(params).toContain("camino::antwerp"); // dedupe_key
  });

  it("reports deduped when ON CONFLICT returns no row", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 }); // insert deduped
    const res = await request(app).post("/admin/suggestions").set(adminAuth).send({
      kind: "restaurant", name: "Camino", sourceType: "manual",
    });
    expect(res.status).toBe(201);
    expect(res.body.created).toBe(0);
    expect(res.body.deduped).toBe(1);
  });

  it("accepts a batch array", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ suggestion_id: 1, name: "A", kind: "restaurant", status: "suggested" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ suggestion_id: 2, name: "B", kind: "activity", status: "suggested" }], rowCount: 1 });
    const res = await request(app).post("/admin/suggestions").set(adminAuth).send([
      { kind: "restaurant", name: "A", sourceType: "press" },
      { kind: "activity", name: "B", sourceType: "press" },
    ]);
    expect(res.status).toBe(201);
    expect(res.body.created).toBe(2);
  });

  it("422 on invalid body", async () => {
    const res = await request(app).post("/admin/suggestions").set(adminAuth).send({ name: "x" });
    expect(res.status).toBe(422);
  });
});

describe("PATCH /admin/suggestions/:id", () => {
  it("rejects an illegal status transition", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ status: "suggested" }], rowCount: 1 }); // current status load
    const res = await request(app).patch("/admin/suggestions/1").set(adminAuth).send({ status: "published" });
    expect(res.status).toBe(409);
  });

  it("approves a suggested row", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ status: "suggested" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ suggestion_id: 1, status: "approved" }], rowCount: 1 });
    const res = await request(app).patch("/admin/suggestions/1").set(adminAuth).send({ status: "approved" });
    expect(res.status).toBe(200);
    expect(res.body.suggestion.status).toBe("approved");
  });

  it("rejects an illegal partnership transition", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ status: "needs_review", partnership_status: "declined" }], rowCount: 1,
    });
    const res = await request(app).patch("/admin/suggestions/1").set(adminAuth)
      .send({ partnershipStatus: "agreed" });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("illegal_partnership_transition");
  });

  it("stores a booking profile and stamps when it was probed", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ status: "approved", partnership_status: "unknown" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ suggestion_id: 1, status: "approved" }], rowCount: 1 });
    const res = await request(app).patch("/admin/suggestions/1").set(adminAuth)
      .send({ bookingProfile: { provider: "resengo", channel: "web_widget" } });
    expect(res.status).toBe(200);
    const sql = String(mockQuery.mock.calls[1]![0]);
    expect(sql).toContain("booking_profile");
    expect(sql).toContain("booking_profile_at");
  });

  it("404 when row missing", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(app).patch("/admin/suggestions/999").set(adminAuth).send({ reviewerNotes: "x" });
    expect(res.status).toBe(404);
  });
});

describe("POST /admin/suggestions/:id/publish", () => {
  const body = {
    partner: { companyName: "Camino", bookingChannel: "web_widget" },
    restaurant: {
      name: "Camino", lat: 51.21, lng: 4.42, priceTier: 2,
      axisActiveCalm: 0.3, axisHandsonSpectator: 0.1, axisNoveltyComfort: -0.2,
      axisHeadySensory: 0.4, axisLivelyIntimate: 0.5,
      foodTypes: ["spanish", "tapas"],
    },
  };

  it("409 unless status is needs_review", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ status: "approved", partnership_status: "agreed" }], rowCount: 1 });
    const res = await request(app).post("/admin/suggestions/1/publish").set(adminAuth).send(body);
    expect(res.status).toBe(409);
  });

  it("creates partner + restaurant and marks published", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ status: "needs_review", partnership_status: "agreed" }], rowCount: 1 }); // status load
    mockClient.query
      .mockResolvedValueOnce({ rows: [{ partner_id: 10 }], rowCount: 1 })   // insert partner
      .mockResolvedValueOnce({ rows: [{ restaurant_id: 20 }], rowCount: 1 })// insert restaurant
      .mockResolvedValueOnce({ rowCount: 1 })                               // food type spanish
      .mockResolvedValueOnce({ rowCount: 1 })                               // food type tapas
      .mockResolvedValueOnce({ rowCount: 1 });                              // update suggestion
    const res = await request(app).post("/admin/suggestions/1/publish").set(adminAuth).send(body);
    expect(res.status).toBe(201);
    expect(res.body.partnerId).toBe(10);
    expect(res.body.restaurantId).toBe(20);
  });

  // The partnership-first rail (operator 2026-08-06): a venue that has not agreed
  // to pay-on-location must never become bookable, or a guest could be sent
  // somewhere that demands payment at the door.
  it("409 when the partnership is not agreed, even at needs_review", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ status: "needs_review", partnership_status: "pitching" }], rowCount: 1,
    });
    const res = await request(app).post("/admin/suggestions/1/publish").set(adminAuth).send(body);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("partnership_not_agreed");
    // Nothing was written — the gate runs before the transaction opens.
    expect(mockWithTransaction).not.toHaveBeenCalled();
  });

  it("422 when neither restaurant nor activity provided", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ status: "needs_review", partnership_status: "agreed" }], rowCount: 1 });
    const res = await request(app).post("/admin/suggestions/1/publish").set(adminAuth)
      .send({ partner: { companyName: "X" } });
    expect(res.status).toBe(422);
  });
});

describe("scoped service-token — POST only, never publish/read", () => {
  const svcApp = createApp({
    verifyToken: stubVerify, dispatch: vi.fn(), adminUids: ["admin-uid"],
    discoveryServiceSecret: "svc-secret-123",
  });
  const svcAuth = { Authorization: "Bearer service:svc-secret-123" };
  // Faithful to prod: Firebase rejects a `service:` token, so only serviceOrAdmin (mounted
  // before the blanket-auth admin routers) can honor it — guards against a mount-order regression.
  beforeEach(() => stubVerify.mockImplementation((t: string) =>
    String(t).startsWith("service:") ? Promise.reject(new Error("bad")) : Promise.resolve({ uid: "admin-uid" })));

  it("service token CAN create suggestions", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ suggestion_id: 1, name: "X", kind: "restaurant", status: "suggested" }], rowCount: 1 });
    const res = await request(svcApp).post("/admin/suggestions").set(svcAuth)
      .send({ kind: "restaurant", name: "X", sourceType: "blog" });
    expect(res.status).toBe(201);
    expect(res.body.created).toBe(1);
  });

  it("service token CANNOT publish (admin-only route)", async () => {
    const res = await request(svcApp).post("/admin/suggestions/1/publish").set(svcAuth)
      .send({ partner: { companyName: "X" }, restaurant: { name: "X", lat: 1, lng: 1, priceTier: 2, axisActiveCalm: 0, axisHandsonSpectator: 0, axisNoveltyComfort: 0, axisHeadySensory: 0, axisLivelyIntimate: 0, foodTypes: [] } });
    expect(res.status).toBe(401);
  });

  it("service token CANNOT list suggestions (admin-only route)", async () => {
    expect((await request(svcApp).get("/admin/suggestions").set(svcAuth)).status).toBe(401);
  });
});
