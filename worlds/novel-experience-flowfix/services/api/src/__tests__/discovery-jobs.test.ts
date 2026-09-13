/** Admin discovery-jobs endpoint tests. @novel/db fully mocked. */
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

import { query } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;

const stubVerify = vi.fn().mockResolvedValue({ uid: "admin-uid" });
const app = createApp({ verifyToken: stubVerify, dispatch: vi.fn(), adminUids: ["admin-uid"] });
const adminAuth = { Authorization: "Bearer tok" };

beforeEach(() => {
  vi.clearAllMocks();
  stubVerify.mockResolvedValue({ uid: "admin-uid" });
});

describe("Auth guard", () => {
  it("401 without token", async () => {
    expect((await request(app).get("/admin/discovery-jobs")).status).toBe(401);
  });
  it("403 when not admin", async () => {
    stubVerify.mockResolvedValue({ uid: "nope" });
    expect((await request(app).get("/admin/discovery-jobs").set(adminAuth)).status).toBe(403);
  });
});

describe("POST /admin/discovery-jobs", () => {
  it("enqueues a job when none in flight", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // in-flight check → none
      .mockResolvedValueOnce({
        rows: [{ job_id: 1, kind: "restaurant", count: 10, city: "Antwerp", status: "pending", trigger: "manual" }],
        rowCount: 1,
      });
    const res = await request(app).post("/admin/discovery-jobs").set(adminAuth).send({ kind: "restaurant" });
    expect(res.status).toBe(201);
    expect(res.body.job.status).toBe("pending");
    expect(res.body.job.count).toBe(10); // default
    // requested_by = admin uid for manual trigger
    const insertParams = mockQuery.mock.calls[1]![1] as unknown[];
    expect(insertParams[4]).toBe("admin-uid");
  });

  it("409 when a same-kind job is already pending/running", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ job_id: 7 }], rowCount: 1 });
    const res = await request(app).post("/admin/discovery-jobs").set(adminAuth).send({ kind: "activity" });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("job_in_flight");
  });

  it("422 on invalid kind", async () => {
    const res = await request(app).post("/admin/discovery-jobs").set(adminAuth).send({ kind: "hotel" });
    expect(res.status).toBe(422);
  });

  it("422 when count exceeds the cap", async () => {
    const res = await request(app).post("/admin/discovery-jobs").set(adminAuth).send({ kind: "restaurant", count: 99 });
    expect(res.status).toBe(422);
  });

  it("cron trigger records no requested_by", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [{ job_id: 2, kind: "activity", count: 10, status: "pending", trigger: "cron" }], rowCount: 1 });
    const res = await request(app).post("/admin/discovery-jobs").set(adminAuth)
      .send({ kind: "activity", trigger: "cron" });
    expect(res.status).toBe(201);
    const insertParams = mockQuery.mock.calls[1]![1] as unknown[];
    expect(insertParams[4]).toBeNull();
  });
});

describe("GET /admin/discovery-jobs", () => {
  it("lists jobs with total", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ total: "2" }], rowCount: 1 })
      .mockResolvedValueOnce({
        rows: [
          { job_id: 2, kind: "activity", status: "pending" },
          { job_id: 1, kind: "restaurant", status: "done" },
        ],
        rowCount: 2,
      });
    const res = await request(app).get("/admin/discovery-jobs").set(adminAuth);
    expect(res.status).toBe(200);
    expect(res.body.jobs).toHaveLength(2);
    expect(res.body.total).toBe(2);
  });
});

describe("PATCH /admin/discovery-jobs/:id", () => {
  it("advances pending → running", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ status: "pending" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ job_id: 1, status: "running" }], rowCount: 1 });
    const res = await request(app).patch("/admin/discovery-jobs/1").set(adminAuth).send({ status: "running" });
    expect(res.status).toBe(200);
    expect(res.body.job.status).toBe("running");
  });

  it("rejects a transition out of a terminal state", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ status: "done" }], rowCount: 1 });
    const res = await request(app).patch("/admin/discovery-jobs/1").set(adminAuth).send({ status: "running" });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("illegal_transition");
  });

  it("accepts a result payload on done", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ status: "running" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ job_id: 1, status: "done" }], rowCount: 1 });
    const res = await request(app).patch("/admin/discovery-jobs/1").set(adminAuth)
      .send({ status: "done", result: { created: 8, deduped: 2 } });
    expect(res.status).toBe(200);
    const params = mockQuery.mock.calls[1]![1] as unknown[];
    expect(params[2]).toContain("created"); // result serialized as jsonb string
  });

  it("404 when job missing", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(app).patch("/admin/discovery-jobs/999").set(adminAuth).send({ status: "running" });
    expect(res.status).toBe(404);
  });

  it("422 on invalid status", async () => {
    const res = await request(app).patch("/admin/discovery-jobs/1").set(adminAuth).send({ status: "banana" });
    expect(res.status).toBe(422);
  });
});

describe("scoped service-token auth", () => {
  const svcApp = createApp({
    verifyToken: stubVerify, dispatch: vi.fn(), adminUids: ["admin-uid"],
    discoveryServiceSecret: "svc-secret-123",
  });
  const svcAuth = { Authorization: "Bearer service:svc-secret-123" };
  // Faithful to prod: Firebase rejects a `service:` token. This ensures the service token
  // is honored by serviceOrAdmin (mounted before the blanket-auth admin routers), not by a
  // lenient stub — so a mount-order regression would fail these tests.
  beforeEach(() => stubVerify.mockImplementation((t: string) =>
    String(t).startsWith("service:") ? Promise.reject(new Error("bad")) : Promise.resolve({ uid: "admin-uid" })));

  it("valid service token can enqueue a job", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [{ job_id: 1, kind: "restaurant", count: 10, status: "pending", trigger: "cron" }], rowCount: 1 });
    const res = await request(svcApp).post("/admin/discovery-jobs").set(svcAuth).send({ kind: "restaurant", trigger: "cron" });
    expect(res.status).toBe(201);
  });

  it("valid service token can poll + patch jobs", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ total: "0" }], rowCount: 1 }).mockResolvedValueOnce({ rows: [], rowCount: 0 });
    expect((await request(svcApp).get("/admin/discovery-jobs?status=pending").set(svcAuth)).status).toBe(200);
    mockQuery.mockResolvedValueOnce({ rows: [{ status: "pending" }], rowCount: 1 }).mockResolvedValueOnce({ rows: [{ job_id: 1, status: "running" }], rowCount: 1 });
    expect((await request(svcApp).patch("/admin/discovery-jobs/1").set(svcAuth).send({ status: "running" })).status).toBe(200);
  });

  it("invalid service token → 401", async () => {
    const res = await request(svcApp).post("/admin/discovery-jobs").set({ Authorization: "Bearer service:wrong" }).send({ kind: "restaurant" });
    expect(res.status).toBe(401);
    expect(res.body.error).toBe("invalid_service_token");
  });

  it("service token is rejected when the API has no secret configured", async () => {
    // `app` has no discoveryServiceSecret → falls through to Firebase (beforeEach verifier
    // rejects a service: token), so it's a normal 401.
    const res = await request(app).post("/admin/discovery-jobs").set({ Authorization: "Bearer service:svc-secret-123" }).send({ kind: "restaurant" });
    expect(res.status).toBe(401);
  });
});
