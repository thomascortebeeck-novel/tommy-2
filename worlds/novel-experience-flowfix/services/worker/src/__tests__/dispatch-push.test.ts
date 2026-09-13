/**
 * Web-push dispatch task tests (NOVA-313 Task 7).
 *
 * POST /tasks/dispatch-push drains the push_messages outbox: for each pending
 * due row it re-checks the send-time consent gate (an ACTIVE push_subscription
 * for the token AND user_channel_prefs.push_enabled = TRUE), then sends via the
 * push sender and stamps the row (idempotent `WHERE id=$x AND sent_at IS NULL`).
 * No Postgres, no network: an in-memory pg mock drives the SQL and an injected
 * FCM spy stands in for the network — PUSH_TRANSPORT=capture never calls it, so
 * a real FCM send is impossible here (the capture rail mirrors MAIL_TRANSPORT).
 */
import { describe, it, expect, vi } from "vitest";
import request from "supertest";
import { createApp, type WorkerDeps, type DbQuery, type DbWithTransaction } from "../app.js";
import { resolvePushTransport, sendPush, type FcmSend } from "../push-sender.js";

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
const SA = '{"client_email":"x@y.iam","private_key":"k","project_id":"p"}';

// ── In-memory push_messages / push_subscriptions / prefs harness ──────────────

interface SubRow {
  id: number;
  fcm_token: string;
  revoked_at: string | null;
}
interface PushRow {
  id: number;
  user_id: number;
  title: string;
  body: string;
  deep_link: string | null;
  subscription_id: number | null;
  scheduled_for: string; // ISO
  sent_at: string | null;
  delivery_status: string;
  provider_message_id: string | null;
  error_message: string | null;
}

function makeRow(over: Partial<PushRow> = {}): PushRow {
  return {
    id: 1,
    user_id: 1,
    title: "Your evening is confirmed",
    body: "Tap to see tonight's plan",
    deep_link: "/bookings/1",
    subscription_id: 1,
    scheduled_for: "2026-07-11T09:00:00.000Z",
    sent_at: null,
    delivery_status: "pending",
    provider_message_id: null,
    error_message: null,
    ...over,
  };
}

function makeDb(opts: {
  messages: PushRow[];
  subscriptions?: SubRow[];
  pushEnabledByUser?: Record<number, boolean>;
}) {
  const messages = opts.messages.map((m) => ({ ...m }));
  const subscriptions = (opts.subscriptions ?? [{ id: 1, fcm_token: "tok-1", revoked_at: null }]).map(
    (s) => ({ ...s }),
  );
  const prefs = opts.pushEnabledByUser ?? { 1: true };
  const updates: { sql: string; params: ReadonlyArray<unknown> }[] = [];

  const runQuery = async (
    sql: string,
    params: ReadonlyArray<unknown> = [],
  ): Promise<{ rows: Record<string, unknown>[] }> => {
    if (/SELECT/i.test(sql) && /FROM push_messages/i.test(sql)) {
      const asOf = String(params[0]);
      const rows = messages
        .filter(
          (m) =>
            m.sent_at === null &&
            m.delivery_status === "pending" &&
            m.scheduled_for <= asOf,
        )
        .sort((a, b) => a.scheduled_for.localeCompare(b.scheduled_for))
        .slice(0, 100)
        .map((m) => {
          const sub = subscriptions.find((s) => s.id === m.subscription_id);
          return {
            id: m.id,
            title: m.title,
            body: m.body,
            deep_link: m.deep_link,
            token: sub?.fcm_token ?? null,
            sub_revoked_at: sub?.revoked_at ?? null,
            subscription_id: sub?.id ?? null,
            push_enabled: prefs[m.user_id] ?? false,
          };
        });
      return { rows };
    }
    if (/UPDATE push_subscriptions/i.test(sql)) {
      updates.push({ sql, params });
      const id = Number(params[params.length - 1]);
      const sub = subscriptions.find((s) => s.id === id);
      if (sub && sub.revoked_at === null) sub.revoked_at = "2026-07-11T10:00:00.000Z";
      return { rows: [] };
    }
    if (/UPDATE push_messages/i.test(sql)) {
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
        } else if (/delivery_status\s*=\s*'revoked'/.test(sql)) {
          row.delivery_status = "revoked";
          row.error_message = String(params[0]);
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
  return { dbQuery, dbWithTransaction, messages, subscriptions, updates };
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

// Far-future asOf so due-row selection is clock-independent.
const FUTURE_ASOF = "2099-01-01T00:00:00.000Z";

function post(app: ReturnType<typeof createApp>, body: Record<string, unknown>, token = WORKER_SECRET) {
  const req = request(app).post("/tasks/dispatch-push");
  if (token) req.set("x-worker-token", token);
  return req.send(body);
}

// ── resolvePushTransport (the capture rail — mirrors resolveMailTransport) ─────

describe("resolvePushTransport", () => {
  it("real sends need an EXPLICIT opt-in; capture wins; a bare GCP cred → none (NOVA-313)", () => {
    // capture is the ONLY guard: it wins even when a real credential is present.
    expect(resolvePushTransport({ PUSH_TRANSPORT: "capture" })).toBe("capture");
    expect(resolvePushTransport({ PUSH_TRANSPORT: "capture", FCM_SERVICE_ACCOUNT: SA })).toBe("capture");
    expect(resolvePushTransport({ PUSH_TRANSPORT: "capture", GOOGLE_APPLICATION_CREDENTIALS: "/secrets/sa.json" })).toBe("capture");
    expect(resolvePushTransport({ PUSH_TRANSPORT: "none" })).toBe("none");
    // Path 1 to a real send: PUSH_TRANSPORT=fcm set explicitly (the operator's
    // opt-in). The resolver returns fcm; the SEND still needs a real credential
    // (createFcmSend throws without one), so a bare 'fcm' is not a silent send.
    expect(resolvePushTransport({ PUSH_TRANSPORT: "fcm" })).toBe("fcm");
    expect(resolvePushTransport({ PUSH_TRANSPORT: "fcm", FCM_SERVICE_ACCOUNT: SA })).toBe("fcm");
    // Path 2: the FCM-SPECIFIC credential FCM_SERVICE_ACCOUNT with PUSH_TRANSPORT unset.
    expect(resolvePushTransport({ FCM_SERVICE_ACCOUNT: SA })).toBe("fcm");
    // SAFETY: a bare GOOGLE_APPLICATION_CREDENTIALS (a GENERIC GCP var, commonly
    // set locally for other Google SDKs) with PUSH_TRANSPORT unset must NOT
    // trigger real sends — ambient GCP creds resolve to none, not fcm.
    expect(resolvePushTransport({ GOOGLE_APPLICATION_CREDENTIALS: "/secrets/sa.json" })).toBe("none");
    // unset + no credential at all → none.
    expect(resolvePushTransport({})).toBe("none");
  });

  it("E2E test mode forces capture; explicit none still wins; fcm forced back with a warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(resolvePushTransport({ E2E_TEST_MODE: "1" })).toBe("capture");
    expect(resolvePushTransport({ E2E_TEST_MODE: "1", PUSH_TRANSPORT: "none" })).toBe("none");
    expect(
      resolvePushTransport({ E2E_TEST_MODE: "1", PUSH_TRANSPORT: "fcm", FCM_SERVICE_ACCOUNT: SA }),
    ).toBe("capture");
    expect(warn.mock.calls.map((c) => String(c[0])).join("\n")).toContain("forcing capture");
    warn.mockRestore();
  });
});

// ── sendPush (capture short-circuit + FCM classification) ─────────────────────

describe("sendPush", () => {
  it("capture returns ok with a capture:* providerId WITHOUT calling the FCM sender", async () => {
    const fcmSend = vi.fn();
    const r = await sendPush("capture", { title: "T", body: "B" }, "tok", { fcmSend });
    expect(r.ok).toBe(true);
    expect(r.providerId).toMatch(/^capture:/);
    expect(fcmSend).not.toHaveBeenCalled();
  });

  it("fcm success maps the FCM message name to providerId", async () => {
    const fcmSend = vi.fn().mockResolvedValue({ name: "projects/p/messages/xyz" });
    const r = await sendPush("fcm", { title: "T", body: "B", deepLink: "/x" }, "tok", { fcmSend });
    expect(r).toMatchObject({ ok: true, providerId: "projects/p/messages/xyz" });
    expect(fcmSend).toHaveBeenCalledWith({ title: "T", body: "B", deepLink: "/x" }, "tok");
  });

  it("fcm UNREGISTERED error → invalidToken result (no throw)", async () => {
    const fcmSend = vi.fn().mockRejectedValue(new Error("FCM 404 UNREGISTERED"));
    const r = await sendPush("fcm", { title: "T", body: "B" }, "tok", { fcmSend });
    expect(r).toMatchObject({ ok: false, invalidToken: true });
  });

  it("fcm transient error → ok:false with error, NOT invalidToken", async () => {
    const fcmSend = vi.fn().mockRejectedValue(new Error("FCM 503 unavailable"));
    const r = await sendPush("fcm", { title: "T", body: "B" }, "tok", { fcmSend });
    expect(r.ok).toBe(false);
    expect(r.invalidToken).toBeFalsy();
    expect(r.error).toContain("503");
  });
});

// ── POST /tasks/dispatch-push ─────────────────────────────────────────────────

describe("POST /tasks/dispatch-push", () => {
  it("401 without the x-worker-token", async () => {
    const app = makeApp({});
    const res = await post(app, {}, "");
    expect(res.status).toBe(401);
  });

  it("capture mode: marks 2 pending rows sent WITHOUT calling the FCM sender", async () => {
    const db = makeDb({
      messages: [makeRow({ id: 1 }), makeRow({ id: 2 })],
      subscriptions: [{ id: 1, fcm_token: "tok-1", revoked_at: null }],
    });
    const fcmSend = vi.fn() as unknown as FcmSend;
    const app = makeApp({
      dbQuery: db.dbQuery,
      dbWithTransaction: db.dbWithTransaction,
      pushTransport: "capture",
      pushFcmSend: fcmSend,
    });

    const res = await post(app, { asOf: FUTURE_ASOF });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, sent: 2, failed: 0, suppressed: 0, revoked: 0 });
    expect(fcmSend).not.toHaveBeenCalled(); // capture is the ONLY guard — no real send
    for (const m of db.messages) {
      expect(m.delivery_status).toBe("sent");
      expect(m.sent_at).not.toBeNull();
      expect(m.provider_message_id).toMatch(/^capture:/);
    }
  });

  it("invalidToken result → message 'revoked' AND subscription revoked_at stamped", async () => {
    const db = makeDb({
      messages: [makeRow({ id: 3, subscription_id: 7 })],
      subscriptions: [{ id: 7, fcm_token: "dead-token", revoked_at: null }],
    });
    const fcmSend = vi.fn().mockRejectedValue(new Error("404 UNREGISTERED")) as unknown as FcmSend;
    const app = makeApp({
      dbQuery: db.dbQuery,
      dbWithTransaction: db.dbWithTransaction,
      pushTransport: "fcm",
      pushFcmSend: fcmSend,
      sleepImpl: vi.fn(async () => {}),
    });

    const res = await post(app, { asOf: FUTURE_ASOF });
    expect(res.body).toMatchObject({ ok: true, sent: 0, failed: 0, suppressed: 0, revoked: 1 });
    expect(db.messages[0]!.delivery_status).toBe("revoked");
    expect(db.subscriptions[0]!.revoked_at).not.toBeNull(); // subscription revoked, never deleted
  });

  it("transient FCM error → row 'failed' with error_message (subscription untouched)", async () => {
    const db = makeDb({
      messages: [makeRow({ id: 4, subscription_id: 9 })],
      subscriptions: [{ id: 9, fcm_token: "tok-9", revoked_at: null }],
    });
    const fcmSend = vi.fn().mockRejectedValue(new Error("FCM 503")) as unknown as FcmSend;
    const app = makeApp({
      dbQuery: db.dbQuery,
      dbWithTransaction: db.dbWithTransaction,
      pushTransport: "fcm",
      pushFcmSend: fcmSend,
      sleepImpl: vi.fn(async () => {}),
    });

    const res = await post(app, { asOf: FUTURE_ASOF });
    expect(res.body).toMatchObject({ ok: true, sent: 0, failed: 1, suppressed: 0, revoked: 0 });
    expect(db.messages[0]!.delivery_status).toBe("failed");
    expect(db.messages[0]!.error_message).toContain("503");
    expect(db.subscriptions[0]!.revoked_at).toBeNull(); // transient ≠ invalid token
  });

  it("subscription revoked at dispatch time → 'suppressed', sender NOT called", async () => {
    const db = makeDb({
      messages: [makeRow({ id: 5, subscription_id: 2 })],
      subscriptions: [{ id: 2, fcm_token: "tok-2", revoked_at: "2026-07-01T00:00:00.000Z" }],
    });
    const fcmSend = vi.fn() as unknown as FcmSend;
    const app = makeApp({
      dbQuery: db.dbQuery,
      dbWithTransaction: db.dbWithTransaction,
      pushTransport: "capture",
      pushFcmSend: fcmSend,
    });

    const res = await post(app, { asOf: FUTURE_ASOF });
    expect(res.body).toMatchObject({ ok: true, sent: 0, suppressed: 1 });
    expect(db.messages[0]!.delivery_status).toBe("suppressed");
    expect(fcmSend).not.toHaveBeenCalled();
  });

  it("user push_enabled=false at dispatch time → 'suppressed', sender NOT called", async () => {
    const db = makeDb({
      messages: [makeRow({ id: 6, user_id: 42, subscription_id: 3 })],
      subscriptions: [{ id: 3, fcm_token: "tok-3", revoked_at: null }],
      pushEnabledByUser: { 42: false },
    });
    const fcmSend = vi.fn() as unknown as FcmSend;
    const app = makeApp({
      dbQuery: db.dbQuery,
      dbWithTransaction: db.dbWithTransaction,
      pushTransport: "capture",
      pushFcmSend: fcmSend,
    });

    const res = await post(app, { asOf: FUTURE_ASOF });
    expect(res.body).toMatchObject({ ok: true, sent: 0, suppressed: 1 });
    expect(db.messages[0]!.delivery_status).toBe("suppressed");
    expect(fcmSend).not.toHaveBeenCalled();
  });

  it("a second dispatch does NOT re-send an already-sent row (sent_at guard)", async () => {
    const db = makeDb({
      messages: [makeRow({ id: 8 })],
      subscriptions: [{ id: 1, fcm_token: "tok-1", revoked_at: null }],
    });
    const fcmSend = vi.fn() as unknown as FcmSend;
    const app = makeApp({
      dbQuery: db.dbQuery,
      dbWithTransaction: db.dbWithTransaction,
      pushTransport: "capture",
      pushFcmSend: fcmSend,
    });

    const first = await post(app, { asOf: FUTURE_ASOF });
    expect(first.body).toMatchObject({ sent: 1 });
    const second = await post(app, { asOf: FUTURE_ASOF });
    expect(second.body).toMatchObject({ ok: true, sent: 0, failed: 0, suppressed: 0, revoked: 0 });
    expect(db.messages[0]!.delivery_status).toBe("sent");
  });

  it("no-op when the push transport is not configured (worker boots without FCM)", async () => {
    const db = makeDb({ messages: [makeRow({ id: 9 })] });
    const app = makeApp({ dbQuery: db.dbQuery, dbWithTransaction: db.dbWithTransaction });

    const res = await post(app, {});
    expect(res.body).toMatchObject({ ok: true, sent: 0, failed: 0, suppressed: 0, revoked: 0 });
    expect(db.messages[0]!.delivery_status).toBe("pending"); // left untouched
  });

  it("REAL (fcm) transport is throttled after every attempt — success AND failure", async () => {
    const db = makeDb({
      messages: [
        makeRow({ id: 10, subscription_id: 1 }),
        makeRow({ id: 11, subscription_id: 1 }),
      ],
      subscriptions: [{ id: 1, fcm_token: "tok-1", revoked_at: null }],
    });
    const fcmSend = vi
      .fn()
      .mockRejectedValueOnce(new Error("FCM 503"))
      .mockResolvedValueOnce({ name: "projects/p/messages/ok" }) as unknown as FcmSend;
    const sleepImpl = vi.fn(async () => {});
    const app = makeApp({
      dbQuery: db.dbQuery,
      dbWithTransaction: db.dbWithTransaction,
      pushTransport: "fcm",
      pushFcmSend: fcmSend,
      sleepImpl,
    });

    const res = await post(app, { asOf: FUTURE_ASOF });
    expect(res.body).toMatchObject({ ok: true, sent: 1, failed: 1 });
    expect(sleepImpl).toHaveBeenCalledTimes(2); // after the failed row AND the sent row
  });

  it("capture transport is NEVER throttled (keeps local/test runs fast)", async () => {
    const db = makeDb({
      messages: [makeRow({ id: 12 }), makeRow({ id: 13 })],
      subscriptions: [{ id: 1, fcm_token: "tok-1", revoked_at: null }],
    });
    const fcmSend = vi.fn() as unknown as FcmSend;
    const sleepImpl = vi.fn(async () => {});
    const app = makeApp({
      dbQuery: db.dbQuery,
      dbWithTransaction: db.dbWithTransaction,
      pushTransport: "capture",
      pushFcmSend: fcmSend,
      sleepImpl,
    });

    const res = await post(app, { asOf: FUTURE_ASOF });
    expect(res.body).toMatchObject({ ok: true, sent: 2 });
    expect(sleepImpl).not.toHaveBeenCalled();
  });
});
