/**
 * Email dispatch task tests (NOVA-310 Task 7).
 *
 * POST /tasks/dispatch-email drains the email_messages outbox: for each pending
 * due row it re-checks suppression (spec §3.4 — marketing blocked by ANY active
 * suppression; transactional blocked ONLY by reason='bounce'), then sends via
 * the worker mailer and stamps the row (idempotent `WHERE id=$x AND sent_at IS
 * NULL`). No Postgres, no network: an in-memory pg mock drives the SQL, the
 * capture mailer records into email_outbox, and the resend transport is only
 * ever exercised through a mocked fetch (a real key never appears anywhere).
 */
import { describe, it, expect, vi } from "vitest";
import request from "supertest";
import { createApp, type WorkerDeps, type DbQuery, type DbWithTransaction } from "../app.js";
import {
  createMailerFromEnv,
  createResendMailer,
  resolveMailTransport,
} from "../mailer.js";

// Mock @novel/db so the app import chain never touches Postgres.
// Stub only the POOL surface — a real getPool() would try to connect. The C1
// repositories are pure (they act on the executor passed in, never the pool),
// so keep the real ones: handlers then exercise the real SQL against the fake
// db injected via WorkerDeps.
vi.mock("@novel/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@novel/db")>()),
  query: vi.fn(),
  withTransaction: vi.fn(),
  closePool: vi.fn(),
}));

const WORKER_SECRET = "test-secret";

// ── In-memory email_messages / email_suppressions / email_outbox harness ──────

interface EmailRow {
  id: number;
  to_email: string;
  subject: string;
  html: string;
  headers: Record<string, string>;
  kind: "marketing" | "transactional";
  scheduled_for: string; // ISO
  sent_at: string | null;
  delivery_status: string;
  provider_message_id: string | null;
  error_message: string | null;
}

interface SuppressionRow {
  email: string;
  reason: "bounce" | "complaint" | "manual";
  lifted_at: string | null;
}

function makeRow(over: Partial<EmailRow> = {}): EmailRow {
  return {
    id: 1,
    to_email: "user@example.test",
    subject: "Hello",
    html: "<p>Hi</p>",
    headers: { "List-Unsubscribe": "<https://novel.test/u/abc>" },
    kind: "marketing",
    scheduled_for: "2026-07-11T09:00:00.000Z",
    sent_at: null,
    delivery_status: "pending",
    provider_message_id: null,
    error_message: null,
    ...over,
  };
}

function makeDb(opts: { messages: EmailRow[]; suppressions?: SuppressionRow[] }) {
  const messages = opts.messages.map((m) => ({ ...m }));
  const suppressions = opts.suppressions ?? [];
  const outbox: ReadonlyArray<unknown>[] = [];
  const updates: { sql: string; params: ReadonlyArray<unknown> }[] = [];

  const runQuery = async (
    sql: string,
    params: ReadonlyArray<unknown> = [],
  ): Promise<{ rows: Record<string, unknown>[] }> => {
    if (/SELECT/i.test(sql) && /FROM email_messages/i.test(sql)) {
      const asOf = String(params[0]);
      const rows = messages
        .filter(
          (m) =>
            m.sent_at === null &&
            m.delivery_status === "pending" &&
            m.scheduled_for <= asOf,
        )
        .sort((a, b) => a.scheduled_for.localeCompare(b.scheduled_for))
        .slice(0, 50)
        .map((m) => ({
          id: m.id,
          to_email: m.to_email,
          subject: m.subject,
          html: m.html,
          headers: m.headers,
          kind: m.kind,
        }));
      return { rows };
    }
    if (/FROM email_suppressions/i.test(sql)) {
      // Batched (F6): params[0] is the array of lowercased recipient emails;
      // the query now selects (email, reason) so callers can group by email.
      const emails = (params[0] as string[]).map((e) => e.toLowerCase());
      const rows = suppressions
        .filter((s) => emails.includes(s.email.toLowerCase()) && s.lifted_at === null)
        .map((s) => ({ email: s.email.toLowerCase(), reason: s.reason }));
      return { rows };
    }
    if (/INSERT INTO email_outbox/i.test(sql)) {
      outbox.push(params);
      return { rows: [{ id: outbox.length }] };
    }
    if (/UPDATE email_messages/i.test(sql)) {
      updates.push({ sql, params });
      const id = Number(params[params.length - 1]);
      const row = messages.find((m) => m.id === id);
      if (row && row.sent_at === null) {
        if (/delivery_status\s*=\s*'suppressed'/.test(sql)) {
          row.delivery_status = "suppressed";
          row.sent_at = "2026-07-11T10:00:00.000Z";
        } else if (/delivery_status\s*=\s*'sent'/.test(sql)) {
          row.delivery_status = "sent";
          row.sent_at = "2026-07-11T10:00:00.000Z";
          row.provider_message_id = String(params[0]);
        } else if (/delivery_status\s*=\s*'failed'/.test(sql)) {
          row.delivery_status = "failed";
          row.error_message = String(params[0]);
        }
      }
      return { rows: [] };
    }
    return { rows: [] };
  };

  const dbQuery = vi.fn(runQuery) as unknown as DbQuery;
  const dbWithTransaction = vi.fn(async (fn: (c: { query: typeof runQuery }) => unknown) =>
    fn({ query: runQuery }),
  ) as unknown as DbWithTransaction;
  return { dbQuery, dbWithTransaction, messages, outbox, updates };
}

function makeApp(deps: Partial<WorkerDeps>) {
  const app = createApp({
    dbQuery: vi.fn().mockResolvedValue({ rows: [] }),
    dbWithTransaction: vi.fn(async (fn) => fn({ query: vi.fn().mockResolvedValue({ rows: [] }) })),
    workerSecret: WORKER_SECRET,
    ...deps,
  } as WorkerDeps);
  return app;
}

// Far-future asOf so due-row selection is clock-independent (rows scheduled_for
// 2026 are always <= this). The "asOf earlier than scheduled_for" case passes
// its own asOf.
const FUTURE_ASOF = "2099-01-01T00:00:00.000Z";

function post(app: ReturnType<typeof createApp>, body: Record<string, unknown>, token = WORKER_SECRET) {
  const req = request(app).post("/tasks/dispatch-email");
  if (token) req.set("x-worker-token", token);
  return req.send(body);
}

// ── resolveMailTransport / mailer construction ────────────────────────────────

describe("resolveMailTransport", () => {
  it("capture / none explicit; resend needs a key; unset+no key → none", () => {
    expect(resolveMailTransport({ MAIL_TRANSPORT: "capture" })).toBe("capture");
    expect(resolveMailTransport({ MAIL_TRANSPORT: "none" })).toBe("none");
    expect(resolveMailTransport({ MAIL_TRANSPORT: "resend" })).toBe("none"); // no key
    expect(resolveMailTransport({ MAIL_TRANSPORT: "resend", RESEND_API_KEY: "re_x" })).toBe("resend");
    expect(resolveMailTransport({})).toBe("none");
    expect(resolveMailTransport({ RESEND_API_KEY: "re_x" })).toBe("resend");
    expect(resolveMailTransport({ RESEND_API_KEY: "re_x", EMAIL_PROVIDER: "null" })).toBe("none");
  });

  it("E2E test mode forces capture; explicit none still wins; resend forced back with a warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(resolveMailTransport({ E2E_TEST_MODE: "1" })).toBe("capture");
    expect(resolveMailTransport({ E2E_TEST_MODE: "1", MAIL_TRANSPORT: "none" })).toBe("none");
    expect(
      resolveMailTransport({ E2E_TEST_MODE: "1", MAIL_TRANSPORT: "resend", RESEND_API_KEY: "re_x" }),
    ).toBe("capture");
    expect(warn.mock.calls.map((c) => String(c[0])).join("\n")).toContain("forcing capture");
    warn.mockRestore();
  });
});

describe("createMailerFromEnv", () => {
  it("capture mailer INSERTs into email_outbox and returns a captured:* id (isReal=false)", async () => {
    const db = makeDb({ messages: [] });
    const mailer = createMailerFromEnv(db.dbQuery, vi.fn(), { MAIL_TRANSPORT: "capture" });
    expect(mailer.isReal).toBe(false);
    const { id } = await mailer.send({ to: "a@b.test", subject: "S", html: "<p>H</p>" });
    expect(id).toMatch(/^captured:/);
    expect(db.outbox).toHaveLength(1);
    const params = db.outbox[0]!;
    expect(params[0]).toBeNull(); // booking_id
    expect(params[1]).toBe("a@b.test");
    expect(params[2]).toBe("S");
    expect(params[3]).toBe("<p>H</p>");
  });

  it("resend mailer POSTs to Resend, passing stored headers verbatim (isReal=true)", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ id: "resend-123" }),
      text: async () => "",
    });
    const mailer = createMailerFromEnv(vi.fn(), fetchMock as unknown as typeof fetch, {
      MAIL_TRANSPORT: "resend",
      RESEND_API_KEY: "re_test_key",
      RESEND_FROM: "Novel <hi@novel.test>",
    });
    expect(mailer.isReal).toBe(true);

    const headers = { "List-Unsubscribe": "<https://novel.test/u/xyz>", "X-Entity-Ref-ID": "42" };
    const { id } = await mailer.send({
      to: "user@example.test",
      subject: "Weekend plan",
      html: "<h1>Hi</h1>",
      headers,
    });

    expect(id).toBe("resend-123");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    expect((init.headers as Record<string, string>)["Authorization"]).toBe("Bearer re_test_key");
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body["from"]).toBe("Novel <hi@novel.test>");
    expect(body["to"]).toEqual(["user@example.test"]);
    expect(body["subject"]).toBe("Weekend plan");
    expect(body["html"]).toBe("<h1>Hi</h1>");
    expect(body["headers"]).toEqual(headers); // verbatim passthrough
  });
});

describe("createResendMailer — retry + failure marking", () => {
  it("retries a 5xx then succeeds", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 500, text: async () => "boom" })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ id: "resend-ok" }),
        text: async () => "",
      });
    const mailer = createResendMailer({
      apiKey: "re_x",
      from: "f",
      fetchImpl: fetchMock as unknown as typeof fetch,
      sleep: () => Promise.resolve(),
    });
    const { id } = await mailer.send({ to: "a@b.test", subject: "s", html: "<p>h</p>" });
    expect(id).toBe("resend-ok");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("throws on a non-retryable 4xx (no retry)", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 422, text: async () => "bad addr" });
    const mailer = createResendMailer({
      apiKey: "re_x",
      from: "f",
      fetchImpl: fetchMock as unknown as typeof fetch,
      sleep: () => Promise.resolve(),
    });
    await expect(mailer.send({ to: "a@b.test", subject: "s", html: "<p>h</p>" })).rejects.toThrow(/422/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("throws after exhausting retries on persistent 5xx", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 503, text: async () => "" });
    const mailer = createResendMailer({
      apiKey: "re_x",
      from: "f",
      fetchImpl: fetchMock as unknown as typeof fetch,
      sleep: () => Promise.resolve(),
    });
    await expect(mailer.send({ to: "a@b.test", subject: "s", html: "<p>h</p>" })).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

// ── POST /tasks/dispatch-email ────────────────────────────────────────────────

describe("POST /tasks/dispatch-email", () => {
  it("401 without the x-worker-token", async () => {
    const app = makeApp({});
    const res = await post(app, {}, "");
    expect(res.status).toBe(401);
  });

  it("sends 2 pending rows in capture mode → 2 email_outbox rows, provider ids captured:*", async () => {
    const db = makeDb({
      messages: [
        makeRow({ id: 1, to_email: "one@example.test" }),
        makeRow({ id: 2, to_email: "two@example.test" }),
      ],
    });
    const mailer = createMailerFromEnv(db.dbQuery, vi.fn(), { MAIL_TRANSPORT: "capture" });
    const app = makeApp({ dbQuery: db.dbQuery, dbWithTransaction: db.dbWithTransaction, mailer });

    const res = await post(app, { asOf: FUTURE_ASOF });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, sent: 2, failed: 0, suppressed: 0 });

    expect(db.outbox).toHaveLength(2);
    for (const m of db.messages) {
      expect(m.delivery_status).toBe("sent");
      expect(m.sent_at).not.toBeNull();
      expect(m.provider_message_id).toMatch(/^captured:/);
    }
  });

  it("marketing row with an active bounce suppression → suppressed, no send, no outbox row", async () => {
    const db = makeDb({
      messages: [makeRow({ id: 5, to_email: "bounced@example.test", kind: "marketing" })],
      suppressions: [{ email: "bounced@example.test", reason: "bounce", lifted_at: null }],
    });
    const mailer = createMailerFromEnv(db.dbQuery, vi.fn(), { MAIL_TRANSPORT: "capture" });
    const app = makeApp({ dbQuery: db.dbQuery, dbWithTransaction: db.dbWithTransaction, mailer });

    const res = await post(app, { asOf: FUTURE_ASOF });
    expect(res.body).toMatchObject({ ok: true, sent: 0, failed: 0, suppressed: 1 });
    expect(db.outbox).toHaveLength(0);
    expect(db.messages[0]!.delivery_status).toBe("suppressed");
    expect(db.messages[0]!.sent_at).not.toBeNull();
  });

  it("transactional row with only a complaint suppression → SENT anyway (bounce is the only transactional block)", async () => {
    const db = makeDb({
      messages: [makeRow({ id: 6, to_email: "complained@example.test", kind: "transactional" })],
      suppressions: [{ email: "complained@example.test", reason: "complaint", lifted_at: null }],
    });
    const mailer = createMailerFromEnv(db.dbQuery, vi.fn(), { MAIL_TRANSPORT: "capture" });
    const app = makeApp({ dbQuery: db.dbQuery, dbWithTransaction: db.dbWithTransaction, mailer });

    const res = await post(app, { asOf: FUTURE_ASOF });
    expect(res.body).toMatchObject({ ok: true, sent: 1, failed: 0, suppressed: 0 });
    expect(db.outbox).toHaveLength(1);
    expect(db.messages[0]!.delivery_status).toBe("sent");
  });

  it("asOf earlier than scheduled_for → row untouched", async () => {
    const db = makeDb({
      messages: [makeRow({ id: 7, scheduled_for: "2026-07-11T12:00:00.000Z" })],
    });
    const mailer = createMailerFromEnv(db.dbQuery, vi.fn(), { MAIL_TRANSPORT: "capture" });
    const app = makeApp({ dbQuery: db.dbQuery, dbWithTransaction: db.dbWithTransaction, mailer });

    const res = await post(app, { asOf: "2026-07-11T08:00:00.000Z" });
    expect(res.body).toMatchObject({ ok: true, sent: 0, failed: 0, suppressed: 0 });
    expect(db.outbox).toHaveLength(0);
    expect(db.messages[0]!.delivery_status).toBe("pending");
    expect(db.messages[0]!.sent_at).toBeNull();
  });

  it("send failure marks the row failed with an error_message (delivery_status='failed')", async () => {
    const db = makeDb({ messages: [makeRow({ id: 8 })] });
    const failingMailer = {
      isReal: false,
      send: vi.fn().mockRejectedValue(new Error("Resend 503")),
    };
    const app = makeApp({
      dbQuery: db.dbQuery,
      dbWithTransaction: db.dbWithTransaction,
      mailer: failingMailer,
    });

    const res = await post(app, { asOf: FUTURE_ASOF });
    expect(res.body).toMatchObject({ ok: true, sent: 0, failed: 1, suppressed: 0 });
    expect(db.outbox).toHaveLength(0);
    expect(db.messages[0]!.delivery_status).toBe("failed");
    expect(db.messages[0]!.error_message).toBe("Resend 503");
  });

  it("no-op when no mailer is wired (worker boots without email creds)", async () => {
    const db = makeDb({ messages: [makeRow({ id: 9 })] });
    const app = makeApp({ dbQuery: db.dbQuery, dbWithTransaction: db.dbWithTransaction });

    const res = await post(app, {});
    expect(res.body).toMatchObject({ ok: true, sent: 0, failed: 0, suppressed: 0 });
    expect(db.messages[0]!.delivery_status).toBe("pending");
  });

  it("REAL transport is throttled after every attempt — success AND failure", async () => {
    // Two transactional rows: the first send fails (Resend outage), the second
    // succeeds. The 600 ms throttle must fire after BOTH — a failing Resend must
    // not be hammered back-to-back. An injected sleepImpl lets us assert the
    // pause without any real wait.
    const db = makeDb({
      messages: [
        makeRow({ id: 10, kind: "transactional", to_email: "a@example.test" }),
        makeRow({ id: 11, kind: "transactional", to_email: "b@example.test" }),
      ],
    });
    const realMailer = {
      isReal: true,
      send: vi
        .fn()
        .mockRejectedValueOnce(new Error("Resend 503"))
        .mockResolvedValueOnce({ id: "resend-abc" }),
    };
    const sleepImpl = vi.fn(async () => {});
    const app = makeApp({
      dbQuery: db.dbQuery,
      dbWithTransaction: db.dbWithTransaction,
      mailer: realMailer,
      sleepImpl,
    });

    const res = await post(app, { asOf: FUTURE_ASOF });
    expect(res.body).toMatchObject({ ok: true, sent: 1, failed: 1, suppressed: 0 });
    // Throttled once per attempt: after the failed row and after the sent row.
    expect(sleepImpl).toHaveBeenCalledTimes(2);
    expect(sleepImpl).toHaveBeenCalledWith(600);
  });

  it("capture transport is NEVER throttled (keeps local/test runs fast)", async () => {
    const db = makeDb({
      messages: [makeRow({ id: 12 }), makeRow({ id: 13 })],
    });
    const mailer = createMailerFromEnv(db.dbQuery, vi.fn(), { MAIL_TRANSPORT: "capture" });
    const sleepImpl = vi.fn(async () => {});
    const app = makeApp({
      dbQuery: db.dbQuery,
      dbWithTransaction: db.dbWithTransaction,
      mailer,
      sleepImpl,
    });

    const res = await post(app, { asOf: FUTURE_ASOF });
    expect(res.body).toMatchObject({ ok: true, sent: 2 });
    expect(sleepImpl).not.toHaveBeenCalled();
  });
});
