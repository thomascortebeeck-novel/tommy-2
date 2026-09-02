/**
 * Onboarding user-provisioning regression tests (prod incident 2026-07-18).
 *
 * The users row used to be created ONLY by GET /me (fired once by
 * OnboardingGuard, retry: false, fail-open). When that single call failed,
 * the funnel dead-ended: PATCH /me/phone blind-updated zero rows (number
 * silently lost) and POST /quiz returned 404 user_not_found with no recovery.
 *
 * These tests pin the fix: both endpoints provision the row themselves via
 * the shared ensureUserRow upsert, and the first-signup mails follow
 * whichever endpoint actually created the row.
 *
 * Same DB-mock strategy as me-routes.test.ts: @novel/db fully mocked,
 * enqueue side effects spied, verifyToken injected.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { createApp } from "../app.js";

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

vi.mock("../lib/marketing/enqueue.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/marketing/enqueue.js")>();
  return {
    ...actual,
    enqueueTriggeredEmails: vi.fn().mockResolvedValue(undefined),
  };
});

vi.mock("../lib/email-verification.js", () => ({
  enqueueVerificationEmail: vi.fn().mockResolvedValue(undefined),
  syncVerificationStatus: vi.fn().mockResolvedValue(true),
}));
vi.mock("../auth/firebase.js", () => ({ getAdminAuth: () => ({}) }));

import { query, withTransaction } from "@novel/db";
import { enqueueTriggeredEmails } from "../lib/marketing/enqueue.js";
import { enqueueVerificationEmail } from "../lib/email-verification.js";
const mockQuery = query as ReturnType<typeof vi.fn>;
const mockWithTransaction = withTransaction as ReturnType<typeof vi.fn>;
const mockEnqueueTriggered = enqueueTriggeredEmails as ReturnType<typeof vi.fn>;
const mockEnqueueVerification = enqueueVerificationEmail as ReturnType<typeof vi.fn>;

const stubVerify = vi.fn();
const app = createApp({
  verifyToken: stubVerify,
  dispatch: vi.fn(),
  adminUids: ["admin-uid"],
});

/** Row shape the ensureUserRow upsert RETURNING produces. */
function upsertRow(isNew: boolean) {
  return {
    user_id: 88,
    language: "nl",
    terms_accepted_at: null,
    email_verified_at: null,
    is_new: isNew,
  };
}

const QUIZ_BODY = {
  axes: {
    active_calm: 0.5,
    handson_spectator: -0.5,
    novelty_comfort: 0,
    heady_sensory: 0.5,
    lively_intimate: -1,
  },
  categoryVector: { food: 0.5 },
  restrictions: [],
  cuisineBlocklist: [],
};

beforeEach(() => {
  vi.clearAllMocks();
  stubVerify.mockResolvedValue({ uid: "user-1", email: "a@b.com", name: "Ada" });
});

describe("POST /quiz — provisions a missing users row (regression 2026-07-18)", () => {
  function mockTransaction(isNew: boolean) {
    const clientQuery = vi
      .fn()
      .mockResolvedValueOnce({ rows: [upsertRow(isNew)], rowCount: 1 })
      .mockResolvedValue({ rows: [], rowCount: 1 });
    mockWithTransaction.mockImplementation(async (fn: (c: unknown) => Promise<unknown>) =>
      fn({ query: clientQuery })
    );
    return clientQuery;
  }

  it("upserts the user instead of 404ing when no row exists yet", async () => {
    const clientQuery = mockTransaction(true);

    const res = await request(app)
      .post("/quiz")
      .set("Authorization", "Bearer tok")
      .send(QUIZ_BODY);

    expect(res.status).toBe(201);
    expect(res.body.ok).toBe(true);

    // First statement is the provisioning UPSERT, not a bare SELECT.
    const firstSql = String(clientQuery.mock.calls[0]?.[0]);
    expect(firstSql).toMatch(/INSERT INTO users/);
    expect(firstSql).toMatch(/ON CONFLICT \(firebase_uid\)/);
    expect(clientQuery.mock.calls[0]?.[1]).toEqual(["user-1", "a@b.com", "Ada"]);

    // Taste profile written against the provisioned user_id.
    const tasteCall = clientQuery.mock.calls.find((c) =>
      String(c[0]).includes("user_taste_profile")
    );
    expect(tasteCall?.[1]?.[0]).toBe(88);
  });

  it("sends the first-signup mails when the quiz created the row", async () => {
    mockTransaction(true);

    await request(app).post("/quiz").set("Authorization", "Bearer tok").send(QUIZ_BODY);

    expect(mockEnqueueTriggered).toHaveBeenCalledWith(
      expect.anything(),
      "account_created",
      { userId: 88 }
    );
    expect(mockEnqueueVerification).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ userId: 88, uid: "user-1", email: "a@b.com" })
    );
  });

  it("sends no signup mails when the row already existed", async () => {
    mockTransaction(false);

    const res = await request(app)
      .post("/quiz")
      .set("Authorization", "Bearer tok")
      .send(QUIZ_BODY);

    expect(res.status).toBe(201);
    expect(mockEnqueueTriggered).not.toHaveBeenCalled();
    expect(mockEnqueueVerification).not.toHaveBeenCalled();
  });
});

describe("PATCH /me/phone — provisions a missing users row (regression 2026-07-18)", () => {
  it("upserts the user and saves the phone instead of blind-updating zero rows", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [upsertRow(true)], rowCount: 1 }) // ensureUserRow
      .mockResolvedValueOnce({ rows: [], rowCount: 1 }); // UPDATE phone

    const res = await request(app)
      .patch("/me/phone")
      .set("Authorization", "Bearer tok")
      .send({ phone: "+32 470 12 34 56" });

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);

    const firstSql = String(mockQuery.mock.calls[0]?.[0]);
    expect(firstSql).toMatch(/INSERT INTO users/);
    expect(firstSql).toMatch(/ON CONFLICT \(firebase_uid\)/);

    // Phone lands on the provisioned row, keyed by user_id.
    const updateSql = String(mockQuery.mock.calls[1]?.[0]);
    expect(updateSql).toMatch(/UPDATE users SET phone/);
    expect(mockQuery.mock.calls[1]?.[1]).toEqual([88, "+32470123456"]);

    // Signup mails follow the endpoint that actually created the row.
    expect(mockEnqueueTriggered).toHaveBeenCalledWith(
      expect.anything(),
      "account_created",
      { userId: 88 }
    );
    expect(mockEnqueueVerification).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ userId: 88 })
    );
  });

  it("saves the phone with no signup mails when the row already existed", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [upsertRow(false)], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    const res = await request(app)
      .patch("/me/phone")
      .set("Authorization", "Bearer tok")
      .send({ phone: "0470123456" });

    expect(res.status).toBe(200);
    expect(mockQuery.mock.calls[1]?.[1]).toEqual([88, "0470123456"]);
    expect(mockEnqueueTriggered).not.toHaveBeenCalled();
    expect(mockEnqueueVerification).not.toHaveBeenCalled();
  });

  it("still rejects an invalid phone with 422 before touching the DB", async () => {
    const res = await request(app)
      .patch("/me/phone")
      .set("Authorization", "Bearer tok")
      .send({ phone: "not-a-number" });

    expect(res.status).toBe(422);
    expect(res.body.error).toBe("invalid_phone");
    expect(mockQuery).not.toHaveBeenCalled();
  });
});
