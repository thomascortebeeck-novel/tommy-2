/**
 * Resend inbound webhook tests — Task 8 (marketing-email-core).
 * Svix signature verification + email_events/email_messages/email_suppressions
 * ingest, all three writes in ONE transaction. No live Postgres, no network.
 * @novel/db is fully mocked (same idiom as unsubscribe-route.test.ts:
 * withTransaction hands a client whose query mock routes on SQL substrings).
 */
import { createHmac } from "node:crypto";
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { createApp, type AppDeps } from "../app.js";

// ─── Mock @novel/db ────────────────────────────────────────────────────────
vi.mock("@novel/db", () => ({
  query: vi.fn(),
  withTransaction: vi.fn(),
  getPool: vi.fn(),
  closePool: vi.fn(),
  fixtures: {},
}));

import { withTransaction } from "@novel/db";
const mockWithTransaction = withTransaction as ReturnType<typeof vi.fn>;

// ─── Constants ────────────────────────────────────────────────────────────────

const RESEND_SECRET = "whsec_" + Buffer.from("test-resend-signing-key-32bytes").toString("base64");

function sign(secret: string, id: string, timestamp: string, body: string): string {
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const signedContent = `${id}.${timestamp}.${body}`;
  const sig = createHmac("sha256", key).update(signedContent).digest("base64");
  return `v1,${sig}`;
}

function nowSeconds(): string {
  return String(Math.floor(Date.now() / 1000));
}

function makePayload(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    type: "email.delivered",
    created_at: "2026-07-11T10:00:00.000Z",
    data: {
      email_id: "email_abc123",
      to: ["Guest@Example.com"],
    },
    ...overrides,
  });
}

/** Sends a signed POST /webhooks/resend and returns the supertest response. */
function postSigned(app: ReturnType<typeof createApp>, body: string, id: string, secret = RESEND_SECRET) {
  const timestamp = nowSeconds();
  return request(app)
    .post("/webhooks/resend")
    .set("content-type", "application/json")
    .set("svix-id", id)
    .set("svix-timestamp", timestamp)
    .set("svix-signature", sign(secret, id, timestamp, body))
    .send(body);
}

/**
 * Routes the transaction client's query() on SQL substrings and records every
 * call. opts.eventConflict simulates a duplicate svix-id (the email_events
 * INSERT hits ON CONFLICT DO NOTHING → rowCount 0). opts.messageRows controls
 * how many email_messages rows the guarded UPDATE touches (0 = already
 * bounced/complained, guard excluded it).
 */
function mockTransaction(opts: { eventConflict?: boolean; messageRows?: number } = {}) {
  const calls: Array<[string, ReadonlyArray<unknown>]> = [];
  mockWithTransaction.mockImplementationOnce(async (fn: (client: unknown) => Promise<unknown>) => {
    const client = {
      query: vi.fn().mockImplementation(async (sql: string, params?: ReadonlyArray<unknown>) => {
        calls.push([sql, params ?? []]);
        if (sql.includes("INSERT INTO email_events")) {
          return opts.eventConflict ? { rows: [], rowCount: 0 } : { rows: [], rowCount: 1 };
        }
        if (sql.includes("UPDATE email_messages")) {
          return { rows: [], rowCount: opts.messageRows ?? 1 };
        }
        if (sql.includes("INSERT INTO email_suppressions")) {
          return { rows: [], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      }),
    };
    return fn(client);
  });
  return calls;
}

/** Find a recorded tx call by a SQL substring. */
function findCall(calls: Array<[string, ReadonlyArray<unknown>]>, needle: string) {
  return calls.find(([sql]) => sql.includes(needle));
}

// ─── App factory ─────────────────────────────────────────────────────────────

const stubVerify = vi.fn().mockResolvedValue({ uid: "u1" });
const stubDispatch = vi.fn();

function makeApp(overrides?: Partial<AppDeps>) {
  return createApp({
    verifyToken: stubVerify,
    dispatch: stubDispatch,
    adminUids: [],
    resendWebhookSecret: RESEND_SECRET,
    ...overrides,
  });
}

const app = makeApp();

describe("POST /webhooks/resend", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("acks silently (200) when resendWebhookSecret is not configured", async () => {
    const unconfiguredApp = makeApp({ resendWebhookSecret: undefined });
    const body = makePayload();
    const res = await request(unconfiguredApp)
      .post("/webhooks/resend")
      .set("content-type", "application/json")
      .set("svix-id", "msg_1")
      .set("svix-timestamp", nowSeconds())
      .set("svix-signature", "v1,irrelevant")
      .send(body);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ received: true });
    expect(mockWithTransaction).not.toHaveBeenCalled();
  });

  it("returns 401 and writes nothing when the signature is invalid", async () => {
    const body = makePayload();
    const res = await request(app)
      .post("/webhooks/resend")
      .set("content-type", "application/json")
      .set("svix-id", "msg_bad_sig")
      .set("svix-timestamp", nowSeconds())
      .set("svix-signature", "v1,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")
      .send(body);

    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ error: "invalid_signature" });
    expect(mockWithTransaction).not.toHaveBeenCalled();
  });

  it("email.delivered: inserts an event row and updates message status to delivered", async () => {
    const calls = mockTransaction();
    const body = makePayload({ type: "email.delivered" });

    const res = await postSigned(app, body, "msg_delivered_1");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ received: true });
    expect(mockWithTransaction).toHaveBeenCalledTimes(1);
    // Only the event insert + status update run — delivered is not a suppressing type.
    expect(calls).toHaveLength(2);

    const eventCall = findCall(calls, "INSERT INTO email_events")!;
    expect(eventCall[0]).toContain("ON CONFLICT (provider_event_id) DO NOTHING");
    expect(eventCall[1][0]).toBe("msg_delivered_1"); // provider_event_id = svix-id
    expect(eventCall[1][1]).toBe("email_abc123"); // provider_message_id = data.email_id
    expect(eventCall[1][2]).toBe("delivered"); // event_type (email. prefix stripped)

    const updateCall = findCall(calls, "UPDATE email_messages")!;
    expect(updateCall[0]).toContain("delivery_status");
    expect(updateCall[1]).toContain("delivered");
    expect(updateCall[1]).toContain("email_abc123");
    expect(findCall(calls, "INSERT INTO email_suppressions")).toBeUndefined();
  });

  it("RETRY-SAFE: a duplicate svix-id for a bounced event STILL completes the denorm + suppression", async () => {
    // Simulates the failure/retry path: the email_events row already exists
    // (svix-id seen before → ON CONFLICT DO NOTHING, rowCount 0), the message
    // is still marked 'sent' (a prior partial commit never ran the UPDATE), and
    // no suppression row exists yet. The retry MUST finish the side effects, not
    // skip them — otherwise a bounced address is never suppressed.
    const calls = mockTransaction({ eventConflict: true, messageRows: 1 });
    const body = makePayload({ type: "email.bounced" });

    const res = await postSigned(app, body, "msg_retry_bounce");

    expect(res.status).toBe(200);
    // Despite the event INSERT being a no-op, BOTH the status update and the
    // suppression insert still executed inside the same transaction.
    expect(calls).toHaveLength(3);

    const updateCall = findCall(calls, "UPDATE email_messages")!;
    expect(updateCall[1]).toContain("bounced");
    const suppressionCall = findCall(calls, "INSERT INTO email_suppressions")!;
    expect(suppressionCall[0]).toContain("ON CONFLICT (email) DO NOTHING");
    expect(suppressionCall[1][0]).toBe("Guest@Example.com"); // raw; SQL lower()s it
    expect(suppressionCall[1][1]).toBe("bounce");
  });

  it("email.bounced: inserts a suppression row and sets message status to bounced", async () => {
    const calls = mockTransaction();
    const body = makePayload({ type: "email.bounced" });

    const res = await postSigned(app, body, "msg_bounced_1");

    expect(res.status).toBe(200);
    expect(calls).toHaveLength(3); // event insert + status update + suppression insert

    const suppressionCall = findCall(calls, "INSERT INTO email_suppressions")!;
    expect(suppressionCall[0]).toContain("ON CONFLICT (email) DO NOTHING");
    expect(suppressionCall[1][0]).toBe("Guest@Example.com");
    expect(suppressionCall[1][1]).toBe("bounce");

    const updateCall = findCall(calls, "UPDATE email_messages")!;
    expect(updateCall[1]).toContain("bounced");
  });

  it("does NOT regress an already-bounced message's status on a later email.delivered event", async () => {
    // The guarded UPDATE touches 0 rows because the message is already 'bounced'
    // (not in ('sent','delivered')). The non-regression guard must live in the
    // SQL itself, not app logic that could race.
    const calls = mockTransaction({ messageRows: 0 });
    const body = makePayload({ type: "email.delivered" });

    const res = await postSigned(app, body, "msg_delivered_after_bounce");

    expect(res.status).toBe(200);
    const updateCall = findCall(calls, "UPDATE email_messages")!;
    expect(updateCall[0]).toMatch(/delivery_status\s+IN\s*\(\s*'sent'\s*,\s*'delivered'\s*\)/);
    // delivered is not a suppressing type — no suppression write regardless.
    expect(findCall(calls, "INSERT INTO email_suppressions")).toBeUndefined();
  });

  it("email.clicked: stores clicked_url from payload.data.click.link and writes no denorm", async () => {
    const calls = mockTransaction();
    const body = makePayload({
      type: "email.clicked",
      data: { email_id: "email_click1", to: ["guest@example.com"], click: { link: "https://novel-experience.com/browse" } },
    });

    const res = await postSigned(app, body, "msg_clicked_1");

    expect(res.status).toBe(200);
    // 'clicked' is neither terminal nor suppressing — only the event insert runs.
    expect(calls).toHaveLength(1);

    const eventCall = findCall(calls, "INSERT INTO email_events")!;
    expect(eventCall[1][2]).toBe("clicked");
    expect(eventCall[1][3]).toBe("https://novel-experience.com/browse"); // clicked_url
  });

  it("acks 200 and writes nothing for an unrecognized event type", async () => {
    const body = makePayload({ type: "email.some_future_event" });

    const res = await postSigned(app, body, "msg_unknown_1");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ received: true });
    expect(mockWithTransaction).not.toHaveBeenCalled();
  });
});
