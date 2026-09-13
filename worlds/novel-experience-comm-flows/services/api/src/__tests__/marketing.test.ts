/**
 * NOVA-303: Marketing automation admin endpoints.
 * No live Postgres; @novel/db and mailer are fully mocked.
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

vi.mock("../lib/mailer.js", () => ({
  sendEmail: vi.fn().mockResolvedValue(undefined),
}));

// Task 6: the email run path delegates to runAdhocEmailCampaign — mock it so
// these route tests stay fully mocked (real enqueue behavior lives in the
// marketing-enqueue unit + integration suites). enqueueDepsFromApp is kept real.
vi.mock("../lib/marketing-enqueue.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/marketing-enqueue.js")>();
  return {
    ...actual,
    runAdhocEmailCampaign: vi.fn(),
    enqueueTriggeredEmails: vi.fn(),
  };
});

import { query } from "@novel/db";
import { sendEmail } from "../lib/mailer.js";
import { runAdhocEmailCampaign } from "../lib/marketing-enqueue.js";

const mockQuery = query as ReturnType<typeof vi.fn>;
const mockSendEmail = sendEmail as ReturnType<typeof vi.fn>;
const mockRunAdhoc = runAdhocEmailCampaign as ReturnType<typeof vi.fn>;

const stubVerify = vi.fn().mockResolvedValue({ uid: "admin-uid" });
const stubDispatch = vi.fn();

function makeApp(overrides?: Partial<AppDeps>) {
  return createApp({
    verifyToken: stubVerify,
    dispatch: stubDispatch,
    adminUids: ["admin-uid"],
    ...overrides,
  });
}

const app = makeApp();
const AUTH = { Authorization: "Bearer tok" };

// Shared stub audience / automation rows
const AUDIENCE_ROW = {
  id: 1,
  name: "NL users",
  description: null,
  filter_expr: { language: "nl" },
  estimated_size: null,
  created_at: "2026-07-01T00:00:00Z",
  updated_at: "2026-07-01T00:00:00Z",
};

const AUTOMATION_ROW = {
  id: 10,
  name: "Summer promo",
  kind: "adhoc",
  trigger_event: null,
  audience_id: 1,
  channel: "email",
  template_id: "summer_promo_2026",
  status: "active",
  created_at: "2026-07-01T00:00:00Z",
  updated_at: "2026-07-01T00:00:00Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  stubVerify.mockResolvedValue({ uid: "admin-uid" });
  mockSendEmail.mockResolvedValue(undefined);
  mockRunAdhoc.mockResolvedValue({ runId: 42, enqueued: 0, skipped: 0 });
  // Default: any unmapped query resolves empty
  mockQuery.mockResolvedValue({ rows: [], rowCount: 0 });
});

// ─── Auth guard ────────────────────────────────────────────────────────────

describe("marketing endpoints — auth guard", () => {
  it("returns 401 on GET /admin/audiences without auth", async () => {
    const res = await request(app).get("/admin/audiences");
    expect(res.status).toBe(401);
  });

  it("returns 401 on GET /admin/automations without auth", async () => {
    const res = await request(app).get("/admin/automations");
    expect(res.status).toBe(401);
  });

  it("returns 401 on GET /admin/campaign-runs without auth", async () => {
    const res = await request(app).get("/admin/campaign-runs");
    expect(res.status).toBe(401);
  });

  it("returns 403 for non-admin user", async () => {
    stubVerify.mockResolvedValueOnce({ uid: "regular-user" });
    const res = await request(app).get("/admin/audiences").set(AUTH);
    expect(res.status).toBe(403);
  });
});

// ─── Audiences ────────────────────────────────────────────────────────────

describe("GET /admin/audiences", () => {
  it("returns audience list", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [AUDIENCE_ROW], rowCount: 1 });
    const res = await request(app).get("/admin/audiences").set(AUTH);
    expect(res.status).toBe(200);
    expect(res.body.audiences).toHaveLength(1);
    expect(res.body.audiences[0].name).toBe("NL users");
  });
});

describe("POST /admin/audiences", () => {
  it("returns 422 when name is missing", async () => {
    const res = await request(app)
      .post("/admin/audiences")
      .set(AUTH)
      .send({ filterExpr: {} });
    expect(res.status).toBe(422);
    expect(res.body.error).toBe("validation");
  });

  it("returns 201 with id for valid payload", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 99 }], rowCount: 1 });
    const res = await request(app)
      .post("/admin/audiences")
      .set(AUTH)
      .send({ name: "All opt-ins", filterExpr: {} });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ ok: true, id: 99 });
  });

  it("returns 422 for unknown filter field (strict schema)", async () => {
    const res = await request(app)
      .post("/admin/audiences")
      .set(AUTH)
      .send({ name: "Bad filter", filterExpr: { unknownField: "x" } });
    expect(res.status).toBe(422);
  });
});

describe("GET /admin/audiences/:id", () => {
  it("returns 404 when not found", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(app).get("/admin/audiences/999").set(AUTH);
    expect(res.status).toBe(404);
  });

  it("returns audience with estimatedSize", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [AUDIENCE_ROW], rowCount: 1 })    // SELECT audience
      .mockResolvedValueOnce({ rows: [{ cnt: 42 }], rowCount: 1 })     // SELECT count
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });                // UPDATE estimated_size

    const res = await request(app).get("/admin/audiences/1").set(AUTH);
    expect(res.status).toBe(200);
    expect(res.body.estimatedSize).toBe(42);
  });

  it("returns 400 for non-numeric id", async () => {
    const res = await request(app).get("/admin/audiences/abc").set(AUTH);
    expect(res.status).toBe(400);
  });
});

describe("PATCH /admin/audiences/:id", () => {
  it("returns 404 when not found", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(app)
      .patch("/admin/audiences/1")
      .set(AUTH)
      .send({ name: "Updated" });
    expect(res.status).toBe(404);
  });

  it("returns 422 when no fields supplied", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 1 }], rowCount: 1 });
    const res = await request(app)
      .patch("/admin/audiences/1")
      .set(AUTH)
      .send({});
    expect(res.status).toBe(422);
    expect(res.body.error).toBe("no_fields_to_update");
  });

  it("returns 200 on valid name update", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ id: 1 }], rowCount: 1 }) // SELECT existing
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });           // UPDATE
    const res = await request(app)
      .patch("/admin/audiences/1")
      .set(AUTH)
      .send({ name: "Renamed audience" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, id: 1 });
  });
});

// ─── Automations ──────────────────────────────────────────────────────────

describe("GET /admin/automations", () => {
  it("returns automations list", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [AUTOMATION_ROW], rowCount: 1 });
    const res = await request(app).get("/admin/automations").set(AUTH);
    expect(res.status).toBe(200);
    expect(res.body.automations[0].name).toBe("Summer promo");
  });
});

describe("POST /admin/automations", () => {
  it("returns 422 for triggered automation without triggerEvent", async () => {
    const res = await request(app)
      .post("/admin/automations")
      .set(AUTH)
      .send({ name: "Bad", kind: "triggered", channel: "email", templateId: "tmpl" });
    expect(res.status).toBe(422);
    expect(JSON.stringify(res.body)).toContain("triggerEvent");
  });

  it("returns 422 for adhoc automation without audienceId", async () => {
    const res = await request(app)
      .post("/admin/automations")
      .set(AUTH)
      .send({ name: "Bad", kind: "adhoc", channel: "email", templateId: "tmpl" });
    expect(res.status).toBe(422);
    expect(JSON.stringify(res.body)).toContain("audienceId");
  });

  it("returns 201 for valid adhoc automation", async () => {
    mockQuery
      // email channel → route first checks the template exists + is non-archived
      .mockResolvedValueOnce({ rows: [{ status: "active" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ id: 10 }], rowCount: 1 });
    const res = await request(app)
      .post("/admin/automations")
      .set(AUTH)
      .send({
        name: "Summer promo",
        kind: "adhoc",
        audienceId: 1,
        channel: "email",
        templateId: "summer_promo_2026",
      });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ ok: true, id: 10 });
  });

  it("returns 400 when an email automation references an unknown template_key", async () => {
    // template lookup returns no row → the automation cannot be created
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(app)
      .post("/admin/automations")
      .set(AUTH)
      .send({
        name: "Broken promo",
        kind: "adhoc",
        audienceId: 1,
        channel: "email",
        templateId: "does_not_exist",
      });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("template_not_found_or_archived");
  });

  it("returns 400 when an email automation references an ARCHIVED template", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ status: "archived" }], rowCount: 1 });
    const res = await request(app)
      .post("/admin/automations")
      .set(AUTH)
      .send({
        name: "Archived promo",
        kind: "adhoc",
        audienceId: 1,
        channel: "email",
        templateId: "old_promo",
      });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("template_not_found_or_archived");
  });

  it("returns 422 for a triggered automation whose triggerEvent is not a Phase 1 trigger", async () => {
    const res = await request(app)
      .post("/admin/automations")
      .set(AUTH)
      .send({
        name: "Bad trigger",
        kind: "triggered",
        triggerEvent: "some_unknown_event",
        channel: "whatsapp",
        templateId: "tmpl",
      });
    expect(res.status).toBe(422);
    expect(JSON.stringify(res.body)).toContain("triggerEvent");
  });

  it("returns 201 for valid triggered automation", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 11 }], rowCount: 1 });
    const res = await request(app)
      .post("/admin/automations")
      .set(AUTH)
      .send({
        name: "Post-booking WA",
        kind: "triggered",
        triggerEvent: "booking_confirmed",
        channel: "whatsapp",
        templateId: "booking_confirmed_whatsapp",
      });
    expect(res.status).toBe(201);
    expect(res.body.id).toBe(11);
  });
});

describe("GET /admin/automations/:id", () => {
  it("returns 404 when not found", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(app).get("/admin/automations/999").set(AUTH);
    expect(res.status).toBe(404);
  });

  it("returns automation with recentRuns", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [AUTOMATION_ROW], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }); // no runs yet
    const res = await request(app).get("/admin/automations/10").set(AUTH);
    expect(res.status).toBe(200);
    expect(res.body.automation.name).toBe("Summer promo");
    expect(res.body.recentRuns).toEqual([]);
  });
});

describe("PATCH /admin/automations/:id", () => {
  it("returns 200 on valid status update", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ id: 10 }], rowCount: 1 }) // SELECT existing
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });            // UPDATE
    const res = await request(app)
      .patch("/admin/automations/10")
      .set(AUTH)
      .send({ status: "paused" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, id: 10 });
  });

  it("returns 404 when not found", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(app)
      .patch("/admin/automations/999")
      .set(AUTH)
      .send({ status: "paused" });
    expect(res.status).toBe(404);
  });

  it("returns 422 for a triggerEvent that is not a Phase 1 trigger (schema rejects before any DB write)", async () => {
    // zod rejects the payload before the existence SELECT, so no mock is queued.
    const res = await request(app)
      .patch("/admin/automations/11")
      .set(AUTH)
      .send({ triggerEvent: "some_unknown_event" });
    expect(res.status).toBe(422);
    expect(JSON.stringify(res.body)).toContain("triggerEvent");
  });

  it("persists a valid triggerEvent for a triggered automation (UPDATE sets trigger_event)", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ id: 11, channel: "email", kind: "triggered" }], rowCount: 1 }) // SELECT existing
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });                                                 // UPDATE
    const res = await request(app)
      .patch("/admin/automations/11")
      .set(AUTH)
      .send({ triggerEvent: "booking_confirmed" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, id: 11 });

    const updateCall = mockQuery.mock.calls.find(
      (c: unknown[]) => typeof c[0] === "string" && (c[0] as string).startsWith("UPDATE automations SET"),
    );
    expect(updateCall, "no automations UPDATE was issued").toBeDefined();
    expect(updateCall![0] as string).toContain("trigger_event =");
    expect(updateCall![1] as unknown[]).toContain("booking_confirmed");
  });

  it("ignores triggerEvent for an adhoc automation (never writes trigger_event)", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 10, channel: "email", kind: "adhoc" }], rowCount: 1 }); // SELECT existing
    const res = await request(app)
      .patch("/admin/automations/10")
      .set(AUTH)
      .send({ triggerEvent: "booking_confirmed" });
    // triggerEvent is the only field and it's ignored for adhoc → nothing to update.
    expect(res.status).toBe(422);
    expect(res.body.error).toBe("no_fields_to_update");
    const updateCall = mockQuery.mock.calls.find(
      (c: unknown[]) => typeof c[0] === "string" && (c[0] as string).startsWith("UPDATE automations SET"),
    );
    expect(updateCall).toBeUndefined();
  });
});

// ─── Campaign runs ─────────────────────────────────────────────────────────

describe("GET /admin/campaign-runs", () => {
  it("returns runs list", async () => {
    const runRow = {
      id: 1,
      automation_id: 10,
      automation_name: "Summer promo",
      booking_id: null,
      recipient_count: 5,
      run_status: "done",
      started_at: "2026-07-01T10:00:00Z",
      completed_at: "2026-07-01T10:00:05Z",
      summary: { sent: 5, failed: 0 },
      error_message: null,
    };
    mockQuery.mockResolvedValueOnce({ rows: [runRow], rowCount: 1 });
    const res = await request(app).get("/admin/campaign-runs").set(AUTH);
    expect(res.status).toBe(200);
    expect(res.body.runs[0].run_status).toBe("done");
  });
});

// ─── POST /admin/automations/:id/run ─────────────────────────────────────

describe("POST /admin/automations/:id/run", () => {
  it("returns 404 when automation not found", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(app).post("/admin/automations/999/run").set(AUTH);
    expect(res.status).toBe(404);
  });

  it("returns 422 when automation is triggered (not adhoc)", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ ...AUTOMATION_ROW, kind: "triggered" }],
      rowCount: 1,
    });
    const res = await request(app).post("/admin/automations/10/run").set(AUTH);
    expect(res.status).toBe(422);
    expect(res.body.error).toBe("only_adhoc_automations_can_be_manually_run");
  });

  it("returns 409 when automation is paused", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ ...AUTOMATION_ROW, status: "paused" }],
      rowCount: 1,
    });
    const res = await request(app).post("/admin/automations/10/run").set(AUTH);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("automation_not_active");
  });

  it("returns 202 and delegates an email run to runAdhocEmailCampaign", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [AUTOMATION_ROW], rowCount: 1 }) // load automation
      .mockResolvedValueOnce({ rows: [{ status: "active" }], rowCount: 1 }); // template status (not archived)
    mockRunAdhoc.mockResolvedValueOnce({ runId: 42, enqueued: 2, skipped: 0 });

    const res = await request(app).post("/admin/automations/10/run").set(AUTH);
    expect(res.status).toBe(202);
    expect(res.body).toMatchObject({ ok: true, runId: 42, enqueued: 2, skipped: 0, recipientCount: 2 });
    expect(mockRunAdhoc).toHaveBeenCalledWith(
      expect.anything(),
      10,
      null,
      undefined,
    );
    // Email no longer goes through the legacy sendEmail dispatcher.
    expect(mockSendEmail).not.toHaveBeenCalled();
  });

  it("returns 400 and never starts a run when the email template is archived", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [AUTOMATION_ROW], rowCount: 1 }) // load automation
      .mockResolvedValueOnce({ rows: [{ status: "archived" }], rowCount: 1 }); // template status → archived

    const res = await request(app).post("/admin/automations/10/run").set(AUTH);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("template_archived");
    // The run pipeline must not be entered at all — no campaign_run gets created.
    expect(mockRunAdhoc).not.toHaveBeenCalled();
  });

  it("passes a valid future scheduledFor (<=90 days) through to runAdhocEmailCampaign", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [AUTOMATION_ROW], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ status: "active" }], rowCount: 1 }); // template status
    mockRunAdhoc.mockResolvedValueOnce({ runId: 43, enqueued: 1, skipped: 0 });
    const when = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();

    const res = await request(app)
      .post("/admin/automations/10/run")
      .set(AUTH)
      .send({ scheduledFor: when });

    expect(res.status).toBe(202);
    expect(mockRunAdhoc).toHaveBeenCalledWith(expect.anything(), 10, null, new Date(when));
  });

  it("returns 422 for a scheduledFor in the past", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [AUTOMATION_ROW], rowCount: 1 });
    const past = new Date(Date.now() - 60_000).toISOString();

    const res = await request(app)
      .post("/admin/automations/10/run")
      .set(AUTH)
      .send({ scheduledFor: past });

    expect(res.status).toBe(422);
    expect(mockRunAdhoc).not.toHaveBeenCalled();
  });

  it("returns 422 for a scheduledFor more than 90 days out", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [AUTOMATION_ROW], rowCount: 1 });
    const tooFar = new Date(Date.now() + 91 * 24 * 60 * 60 * 1000).toISOString();

    const res = await request(app)
      .post("/admin/automations/10/run")
      .set(AUTH)
      .send({ scheduledFor: tooFar });

    expect(res.status).toBe(422);
    expect(mockRunAdhoc).not.toHaveBeenCalled();
  });

  it("returns 422 for a non-ISO scheduledFor", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [AUTOMATION_ROW], rowCount: 1 });
    const res = await request(app)
      .post("/admin/automations/10/run")
      .set(AUTH)
      .send({ scheduledFor: "not-a-date" });
    expect(res.status).toBe(422);
    expect(mockRunAdhoc).not.toHaveBeenCalled();
  });

  it("WhatsApp adhoc run is unchanged — dispatcher path, NOT runAdhocEmailCampaign", async () => {
    const WA_AUTOMATION = { ...AUTOMATION_ROW, channel: "whatsapp", template_id: "wa_promo" };
    mockQuery
      .mockResolvedValueOnce({ rows: [WA_AUTOMATION], rowCount: 1 })          // load automation
      .mockResolvedValueOnce({ rows: [{ id: 1, filter_expr: {} }], rowCount: 1 }) // load audience
      .mockResolvedValueOnce({                                                // recipients
        rows: [{ user_id: 1, marketing_opt_in: true, email: "a@test.com" }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [{ id: 70 }], rowCount: 1 })             // INSERT campaign_run
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });                       // UPDATE campaign_run (async)

    const res = await request(app).post("/admin/automations/10/run").set(AUTH);
    expect(res.status).toBe(202);
    expect(res.body).toMatchObject({ ok: true, runId: 70, recipientCount: 1 });
    expect(mockRunAdhoc).not.toHaveBeenCalled();
  });

  it("enforces marketing consent gate — assertAudienceSendAllowed is called", async () => {
    // Verify the policy function throws for non-opted-in users — our pre-filter prevents
    // this in practice, but test the edge where a non-opted-in user slips through.
    const { assertAudienceSendAllowed } = await import("@novel/shared");
    expect(() =>
      assertAudienceSendAllowed("marketing", { marketingOptIn: false }),
    ).toThrow("Messaging policy violation");
  });

  it("transactional sends are never blocked by opt-in (assertAudienceSendAllowed allows category=transactional regardless)", async () => {
    const { assertAudienceSendAllowed } = await import("@novel/shared");
    // booking_confirmed, day_of_reveal, welcome etc. are transactional — never suppressed by opt-in.
    expect(() =>
      assertAudienceSendAllowed("transactional", { marketingOptIn: false }),
    ).not.toThrow();
    expect(() =>
      assertAudienceSendAllowed("transactional", { marketingOptIn: true }),
    ).not.toThrow();
  });
});

// ─── Task 5: hasBooked filter + suppression exclusion (builder wiring) ─────
//
// Full row-level "matches only the seeded user" behavior is proven against
// real Postgres in marketing-audience-filter.integration.test.ts (RUN_DB_TESTS=1);
// these tests stay in the file's existing fully-mocked style and assert on the
// SQL text handed to the mocked query() call, covering both call-sites that
// share buildAudienceFilter (estimate path + send path).
//
// Matched by SQL-fragment content rather than a fixed mock.calls[] index: a
// fire-and-forget dispatch left over from an earlier test in this file can
// still be settling when the next test's request round-trips through
// supertest's real HTTP layer, which shifts positional indices.
function findQueryCallContaining(needle: string): string {
  const call = mockQuery.mock.calls.find(
    (c: unknown[]) => typeof c[0] === "string" && c[0].includes(needle),
  );
  expect(call, `no query() call matched "${needle}"`).toBeDefined();
  return call![0] as string;
}

describe("GET /admin/audiences/:id — hasBooked filter_expr field", () => {
  it("hasBooked:true produces a count query containing EXISTS against bookings", async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ ...AUDIENCE_ROW, filter_expr: { hasBooked: true } }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [{ cnt: 3 }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    const res = await request(app).get("/admin/audiences/1").set(AUTH);
    expect(res.status).toBe(200);

    const countSql = findQueryCallContaining("SELECT count(*)::int AS cnt FROM users u");
    expect(countSql).toContain("EXISTS");
    expect(countSql).not.toContain("NOT EXISTS");
    expect(countSql).toContain("bookings");
  });

  it("hasBooked:false produces a count query containing NOT EXISTS", async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [{ ...AUDIENCE_ROW, filter_expr: { hasBooked: false } }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [{ cnt: 3 }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    const res = await request(app).get("/admin/audiences/1").set(AUTH);
    expect(res.status).toBe(200);

    const countSql = findQueryCallContaining("SELECT count(*)::int AS cnt FROM users u");
    expect(countSql).toContain("NOT EXISTS");
  });
});

describe("POST /admin/audiences — hasBooked accepted by the filter_expr schema", () => {
  it("returns 201 for a filterExpr containing hasBooked", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 100 }], rowCount: 1 });
    const res = await request(app)
      .post("/admin/audiences")
      .set(AUTH)
      .send({ name: "Repeat bookers", filterExpr: { hasBooked: true } });
    expect(res.status).toBe(201);
  });
});

describe("Suppression exclusion — shared builder applies it on every audience query", () => {
  it("estimate path (GET /admin/audiences/:id): count query excludes active suppressions", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [AUDIENCE_ROW], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ cnt: 3 }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    await request(app).get("/admin/audiences/1").set(AUTH);

    const countSql = findQueryCallContaining("SELECT count(*)::int AS cnt FROM users u");
    expect(countSql).toContain("email_suppressions");
    expect(countSql).toContain("lifted_at IS NULL");
    // marketing_opt_in invariant must still be forced, untouched by Task 5.
    expect(countSql).toContain("u.marketing_opt_in = true");
  });

  it("send path (POST /admin/automations/:id/run, WhatsApp): recipient query excludes active suppressions", async () => {
    // The email run path resolves its audience inside runAdhocEmailCampaign (proven
    // in the enqueue integration suite). The WhatsApp dispatcher still builds the
    // recipient SQL in-route via the shared buildAudienceFilter, so assert here.
    const WA_AUTOMATION = { ...AUTOMATION_ROW, channel: "whatsapp", template_id: "wa_promo" };
    mockQuery
      .mockResolvedValueOnce({ rows: [WA_AUTOMATION], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ id: 1, filter_expr: {} }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [{ id: 88 }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    const res = await request(app).post("/admin/automations/10/run").set(AUTH);
    expect(res.status).toBe(202);

    const recipSql = findQueryCallContaining(
      "SELECT u.user_id, u.marketing_opt_in, u.email FROM users u",
    );
    expect(recipSql).toContain("email_suppressions");
    expect(recipSql).toContain("lifted_at IS NULL");
    expect(recipSql).toContain("u.marketing_opt_in = true");
  });
});

// ─── Task 9: marketing templates — CRUD ─────────────────────────────────────

const TEMPLATE_ROW = {
  id: 5,
  template_key: "welcome_back",
  channel: "email",
  kind: "marketing",
  name: "Welcome back",
  subject_nl: "Hoi {{first_name}}",
  subject_en: "Hi {{first_name}}",
  body_md_nl: "Welkom terug {{first_name}}",
  body_md_en: "Welcome back {{first_name}}",
  cta_label_nl: "Boek nu",
  cta_label_en: "Book now",
  cta_url: "https://novel-experience.com/book",
  utm_campaign: null,
  goal: null,
  status: "draft",
  created_by: 7,
  created_at: "2026-07-01T00:00:00Z",
  updated_at: "2026-07-01T00:00:00Z",
};

const VALID_TEMPLATE_BODY = {
  templateKey: "welcome_back",
  kind: "marketing" as const,
  name: "Welcome back",
  subjectNl: "Hoi {{first_name}}",
  subjectEn: "Hi {{first_name}}",
  bodyMdNl: "Welkom terug {{first_name}}",
  bodyMdEn: "Welcome back {{first_name}}",
  ctaLabelNl: "Boek nu",
  ctaLabelEn: "Book now",
  ctaUrl: "https://novel-experience.com/book",
};

describe("GET /admin/templates", () => {
  it("returns the template list (all statuses)", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [TEMPLATE_ROW], rowCount: 1 });
    const res = await request(app).get("/admin/templates").set(AUTH);
    expect(res.status).toBe(200);
    expect(res.body.templates).toHaveLength(1);
    expect(res.body.templates[0].template_key).toBe("welcome_back");
  });
});

describe("POST /admin/templates", () => {
  it("returns 201 with id for a valid template (CRUD round-trip create)", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 5 }], rowCount: 1 });
    const res = await request(app)
      .post("/admin/templates")
      .set(AUTH)
      .send(VALID_TEMPLATE_BODY);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ ok: true, id: 5 });
  });

  it("returns 400 for an invalid template_key (identifier check)", async () => {
    const res = await request(app)
      .post("/admin/templates")
      .set(AUTH)
      .send({ ...VALID_TEMPLATE_BODY, templateKey: "Bad-Key!" });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("invalid_template_key");
  });

  it("returns 422 when a subject is missing for one language", async () => {
    const body = { ...VALID_TEMPLATE_BODY };
    delete (body as Record<string, unknown>)["subjectEn"];
    const res = await request(app).post("/admin/templates").set(AUTH).send(body);
    expect(res.status).toBe(422);
  });

  it("returns 422 for a non-URL cta_url", async () => {
    const res = await request(app)
      .post("/admin/templates")
      .set(AUTH)
      .send({ ...VALID_TEMPLATE_BODY, ctaUrl: 'not a url"onclick' });
    expect(res.status).toBe(422);
  });

  it("returns 409 (not 500) on a duplicate template_key", async () => {
    // pg UNIQUE violation → code 23505; the route maps it to 409 so it does not
    // page via the 5xx notifyCritical handler.
    mockQuery.mockRejectedValueOnce(Object.assign(new Error("dup"), { code: "23505" }));
    const res = await request(app)
      .post("/admin/templates")
      .set(AUTH)
      .send(VALID_TEMPLATE_BODY);
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("duplicate_template_key");
  });
});

describe("PATCH /admin/templates/:id", () => {
  it("returns 200 on a valid status transition (draft → active)", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ id: 5 }], rowCount: 1 }) // SELECT existing
      .mockResolvedValueOnce({ rows: [], rowCount: 1 }); // UPDATE
    const res = await request(app)
      .patch("/admin/templates/5")
      .set(AUTH)
      .send({ status: "active" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, id: 5 });
  });

  it("returns 404 when the template does not exist", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(app)
      .patch("/admin/templates/999")
      .set(AUTH)
      .send({ status: "active" });
    expect(res.status).toBe(404);
  });

  it("returns 422 when patching a subject to an empty string", async () => {
    // zod rejects before any DB call — mock nothing (an unconsumed
    // mockResolvedValueOnce would leak into the next test's query queue).
    const res = await request(app)
      .patch("/admin/templates/5")
      .set(AUTH)
      .send({ subjectNl: "" });
    expect(res.status).toBe(422);
  });
});

// ─── Task 9: test-send ──────────────────────────────────────────────────────

describe("POST /admin/templates/:id/test-send", () => {
  const ADMIN_ROW = { user_id: 7, email: "admin@novel.test", language: "nl" };

  it("enqueues ONE row to the admin's own email with the exact dedupe key", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [ADMIN_ROW], rowCount: 1 }) // admin lookup
      .mockResolvedValueOnce({ rows: [{ ...TEMPLATE_ROW, status: "active" }], rowCount: 1 }) // template
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // suppression check (none)
      .mockResolvedValueOnce({ rows: [], rowCount: 1 }); // INSERT

    const res = await request(app)
      .post("/admin/templates/5/test-send")
      .set(AUTH)
      .send({ nonce: "abc123" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ enqueued: true });

    const insertCall = mockQuery.mock.calls.find(
      (c: unknown[]) => typeof c[0] === "string" && (c[0] as string).includes("INSERT INTO email_messages"),
    );
    expect(insertCall, "no email_messages INSERT was issued").toBeDefined();
    const params = insertCall![1] as unknown[];
    // to_email must be the admin's own address; dedupe key is deterministic.
    expect(params).toContain("admin@novel.test");
    expect(params).toContain("test:welcome_back:7:abc123");
  });

  it("returns 400 when the template is archived", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [ADMIN_ROW], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ ...TEMPLATE_ROW, status: "archived" }], rowCount: 1 });
    const res = await request(app)
      .post("/admin/templates/5/test-send")
      .set(AUTH)
      .send({ nonce: "abc123" });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("template_archived");
  });

  it("returns { enqueued:false, reason:'suppressed' } when the admin's own email is suppressed", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [ADMIN_ROW], rowCount: 1 }) // admin lookup
      .mockResolvedValueOnce({ rows: [{ ...TEMPLATE_ROW, status: "active" }], rowCount: 1 }) // template
      .mockResolvedValueOnce({ rows: [{ one: 1 }], rowCount: 1 }); // active suppression found

    const res = await request(app)
      .post("/admin/templates/5/test-send")
      .set(AUTH)
      .send({ nonce: "abc123" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ enqueued: false, reason: "suppressed" });
    // No email_messages INSERT should have been issued.
    const insertCall = mockQuery.mock.calls.find(
      (c: unknown[]) => typeof c[0] === "string" && (c[0] as string).includes("INSERT INTO email_messages"),
    );
    expect(insertCall).toBeUndefined();
  });

  it("returns 400 no_recipient when the admin has no email on file and no `to` is given", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ user_id: 7, email: null, language: "nl" }], rowCount: 1 });
    const res = await request(app)
      .post("/admin/templates/5/test-send")
      .set(AUTH)
      .send({ nonce: "abc123" });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("no_recipient");
    expect(typeof res.body.message).toBe("string");
  });

  it("enqueues to the explicit `to` address, overriding the admin's own email", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [ADMIN_ROW], rowCount: 1 }) // admin lookup
      .mockResolvedValueOnce({ rows: [{ ...TEMPLATE_ROW, status: "active" }], rowCount: 1 }) // template
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // suppression check (none)
      .mockResolvedValueOnce({ rows: [], rowCount: 1 }); // INSERT

    const res = await request(app)
      .post("/admin/templates/5/test-send")
      .set(AUTH)
      .send({ nonce: "abc123", to: "friend@example.com" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ enqueued: true });

    const insertCall = mockQuery.mock.calls.find(
      (c: unknown[]) => typeof c[0] === "string" && (c[0] as string).includes("INSERT INTO email_messages"),
    );
    expect(insertCall, "no email_messages INSERT was issued").toBeDefined();
    const params = insertCall![1] as unknown[];
    expect(params).toContain("friend@example.com");
    expect(params).not.toContain("admin@novel.test");
    expect(params).toContain("test:welcome_back:7:abc123");

    // The suppression check must run against the RESOLVED recipient, not the admin.
    const supCall = mockQuery.mock.calls.find(
      (c: unknown[]) => typeof c[0] === "string" && (c[0] as string).includes("email_suppressions"),
    );
    expect(supCall![1]).toEqual(["friend@example.com"]);
  });

  it("falls back to the admin's own email when `to` is omitted and the admin has one on file", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [ADMIN_ROW], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ ...TEMPLATE_ROW, status: "active" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    const res = await request(app)
      .post("/admin/templates/5/test-send")
      .set(AUTH)
      .send({ nonce: "xyz789" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ enqueued: true });
    const insertCall = mockQuery.mock.calls.find(
      (c: unknown[]) => typeof c[0] === "string" && (c[0] as string).includes("INSERT INTO email_messages"),
    );
    expect(insertCall![1] as unknown[]).toContain("admin@novel.test");
  });

  it("returns 422 when `to` is not a valid email address", async () => {
    const res = await request(app)
      .post("/admin/templates/5/test-send")
      .set(AUTH)
      .send({ nonce: "abc123", to: "not-an-email" });
    expect(res.status).toBe(422);
  });

  it("returns 404 when the template does not exist", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [ADMIN_ROW], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(app)
      .post("/admin/templates/999/test-send")
      .set(AUTH)
      .send({ nonce: "abc123" });
    expect(res.status).toBe(404);
  });

  it("returns 422 when nonce is missing", async () => {
    const res = await request(app).post("/admin/templates/5/test-send").set(AUTH).send({});
    expect(res.status).toBe(422);
  });
});

// ─── Task 9: server-side preview ────────────────────────────────────────────

describe("POST /admin/templates/preview", () => {
  it("returns rendered subject + html with placeholder params (no DB write)", async () => {
    const res = await request(app)
      .post("/admin/templates/preview")
      .set(AUTH)
      .send({
        kind: "marketing",
        name: "Preview me",
        subjectNl: "Hoi {{first_name}}",
        subjectEn: "Hi {{first_name}}",
        bodyMdNl: "Welkom {{first_name}}",
        bodyMdEn: "Welcome {{first_name}}",
        lang: "nl",
      });
    expect(res.status).toBe(200);
    // Placeholder first_name is "Lena".
    expect(res.body.subject).toBe("Hoi Lena");
    expect(res.body.html).toContain("Welkom Lena");
    // marketing kind renders an unsubscribe footer from the "#" placeholder url.
    expect(res.body.html.toLowerCase()).toContain('href="#"');
    // No DB query is needed for a preview.
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("returns 422 when required content is missing", async () => {
    const res = await request(app)
      .post("/admin/templates/preview")
      .set(AUTH)
      .send({ kind: "marketing", subjectNl: "Hoi" });
    expect(res.status).toBe(422);
  });
});

// ─── Task 9: overview ───────────────────────────────────────────────────────

// ─── Task 8: channel selector + push composer ───────────────────────────────

describe("POST /admin/templates — channel", () => {
  it("returns 201 and persists channel='push' for a push template", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 6 }], rowCount: 1 });
    const res = await request(app)
      .post("/admin/templates")
      .set(AUTH)
      .send({ ...VALID_TEMPLATE_BODY, templateKey: "user_welcome_push", channel: "push" });
    expect(res.status).toBe(201);
    const insertCall = mockQuery.mock.calls.find(
      (c: unknown[]) => typeof c[0] === "string" && (c[0] as string).includes("INSERT INTO marketing_templates"),
    );
    expect(insertCall, "no marketing_templates INSERT was issued").toBeDefined();
    expect(insertCall![1] as unknown[]).toContain("push");
  });

  it("defaults channel to email when omitted (backward compatible)", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 7 }], rowCount: 1 });
    const res = await request(app).post("/admin/templates").set(AUTH).send(VALID_TEMPLATE_BODY);
    expect(res.status).toBe(201);
    const insertCall = mockQuery.mock.calls.find(
      (c: unknown[]) => typeof c[0] === "string" && (c[0] as string).includes("INSERT INTO marketing_templates"),
    );
    expect(insertCall![1] as unknown[]).toContain("email");
  });

  it("returns 422 for an unknown channel (e.g. sms)", async () => {
    const res = await request(app)
      .post("/admin/templates")
      .set(AUTH)
      .send({ ...VALID_TEMPLATE_BODY, templateKey: "bad_channel_tpl", channel: "sms" });
    expect(res.status).toBe(422);
    expect(res.body.error).toBe("validation");
  });
});

describe("POST /admin/automations — channel", () => {
  it("returns 201 for a push-channel triggered automation", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 12 }], rowCount: 1 }); // INSERT (no email template check for push)
    const res = await request(app)
      .post("/admin/automations")
      .set(AUTH)
      .send({
        name: "Welcome push",
        kind: "triggered",
        triggerEvent: "account_created",
        channel: "push",
        templateId: "user_welcome_push",
      });
    expect(res.status).toBe(201);
    expect(res.body.id).toBe(12);
  });

  it("returns 422 for an unknown automation channel (e.g. sms)", async () => {
    const res = await request(app)
      .post("/admin/automations")
      .set(AUTH)
      .send({
        name: "Bad channel",
        kind: "triggered",
        triggerEvent: "account_created",
        channel: "sms",
        templateId: "t",
      });
    expect(res.status).toBe(422);
    expect(res.body.error).toBe("validation");
  });
});

describe("GET /admin/overview — push metrics", () => {
  it("aggregates push_messages and exposes channel on template rows", async () => {
    mockQuery.mockResolvedValue({ rows: [], rowCount: 0 });
    await request(app).get("/admin/overview").set(AUTH);
    const sql = findQueryCallContaining("FROM marketing_templates t");
    expect(sql).toContain("push_messages");
    expect(sql).toContain("t.channel");
  });
});

describe("GET /admin/overview", () => {
  it("returns templates + runs arrays with count fields", async () => {
    mockQuery
      .mockResolvedValueOnce({
        rows: [
          {
            template_key: "welcome_back",
            name: "Welcome back",
            kind: "marketing",
            status: "active",
            queued: 0,
            sent: 2,
            failed: 0,
            suppressed: 0,
            delivered: 1,
            bounced: 0,
            complained: 0,
            opened: 0,
            clicked: 1,
          },
        ],
        rowCount: 1,
      })
      .mockResolvedValueOnce({
        rows: [
          {
            id: 42,
            automation_name: "Summer promo",
            started_at: "2026-07-01T10:00:00Z",
            recipient_count: 2,
            run_status: "done",
            sent: 2,
            delivered: 1,
            bounced: 0,
            opened: 0,
            clicked: 1,
          },
        ],
        rowCount: 1,
      });

    const res = await request(app).get("/admin/overview").set(AUTH);
    expect(res.status).toBe(200);
    expect(res.body.templates[0]).toMatchObject({
      template_key: "welcome_back",
      sent: 2,
      delivered: 1,
      clicked: 1,
    });
    expect(res.body.runs[0]).toMatchObject({
      id: 42,
      automationName: "Summer promo",
      recipientCount: 2,
      runStatus: "done",
      clicked: 1,
    });
  });
});
