/**
 * WhatsApp inbound webhook tests — NOVA-297.
 * No live Postgres, no network. @novel/db is fully mocked.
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

import { query } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;

// ─── Constants ────────────────────────────────────────────────────────────────

const APP_SECRET = "test-app-secret-32-bytes-abcdef12";
const VERIFY_TOKEN = "test-verify-token";

function sign(secret: string, body: string): string {
  return `sha256=${createHmac("sha256", secret).update(Buffer.from(body)).digest("hex")}`;
}

function makePayload(messages: unknown[] = []): string {
  return JSON.stringify({
    object: "whatsapp_business_account",
    entry: [
      {
        changes: [
          {
            field: "messages",
            value: { messages },
          },
        ],
      },
    ],
  });
}

// ─── App factory ─────────────────────────────────────────────────────────────

const stubVerify = vi.fn().mockResolvedValue({ uid: "u1" });
const stubDispatch = vi.fn();
const stubSendWhatsApp = vi.fn().mockResolvedValue("wamid.game1");

function makeApp(overrides?: Partial<AppDeps>) {
  return createApp({
    verifyToken: stubVerify,
    dispatch: stubDispatch,
    adminUids: [],
    whatsappAppSecret: APP_SECRET,
    whatsappVerifyToken: VERIFY_TOKEN,
    sendWhatsApp: stubSendWhatsApp,
    ...overrides,
  });
}

const app = makeApp();

// ─── GET /webhooks/whatsapp (hub.challenge verification) ──────────────────────

describe("GET /webhooks/whatsapp", () => {
  it("echoes hub.challenge when mode=subscribe and token matches", async () => {
    const res = await request(app).get(
      `/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${VERIFY_TOKEN}&hub.challenge=abc123`,
    );
    expect(res.status).toBe(200);
    expect(res.text).toBe("abc123");
  });

  it("returns 403 when verify_token is wrong", async () => {
    const res = await request(app).get(
      `/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=abc123`,
    );
    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ error: "verification_failed" });
  });

  it("returns 403 when mode is not subscribe", async () => {
    const res = await request(app).get(
      `/webhooks/whatsapp?hub.mode=unsubscribe&hub.verify_token=${VERIFY_TOKEN}&hub.challenge=abc123`,
    );
    expect(res.status).toBe(403);
  });

  it("returns 403 when whatsappVerifyToken is not configured", async () => {
    const unconfiguredApp = makeApp({ whatsappVerifyToken: undefined });
    const res = await request(unconfiguredApp).get(
      `/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${VERIFY_TOKEN}&hub.challenge=abc123`,
    );
    expect(res.status).toBe(403);
  });
});

// ─── POST /webhooks/whatsapp (inbound message ingestion) ──────────────────────

describe("POST /webhooks/whatsapp", () => {
  beforeEach(() => {
    // mockReset clears the once-queue (clearAllMocks does not).
    mockQuery.mockReset();
    vi.clearAllMocks();
    stubSendWhatsApp.mockResolvedValue("wamid.stub");
  });

  it("acks silently (200) when whatsappAppSecret is not configured", async () => {
    const unconfiguredApp = makeApp({ whatsappAppSecret: undefined });
    const body = makePayload();
    const res = await request(unconfiguredApp)
      .post("/webhooks/whatsapp")
      .set("content-type", "application/json")
      .send(body);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ received: true });
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("returns 401 when X-Hub-Signature-256 header is missing", async () => {
    const body = makePayload();
    const res = await request(app)
      .post("/webhooks/whatsapp")
      .set("content-type", "application/json")
      .send(body);
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ error: "invalid_signature" });
  });

  it("returns 401 when signature is wrong", async () => {
    const body = makePayload();
    const res = await request(app)
      .post("/webhooks/whatsapp")
      .set("content-type", "application/json")
      .set("x-hub-signature-256", "sha256=deadbeef")
      .send(body);
    expect(res.status).toBe(401);
  });

  it("persists a text message and opens a 24h window (happy path)", async () => {
    const textMsg = {
      id: "wamid.text1",
      from: "32495000001",
      timestamp: "1700000000",
      type: "text",
      text: { body: "Hello!" },
    };
    const body = makePayload([textMsg]);
    const sig = sign(APP_SECRET, body);

    // First query: INSERT INTO whatsapp_inbound_messages → returns new row id
    mockQuery
      .mockResolvedValueOnce({ rows: [{ id: 42 }], rowCount: 1 })
      // Second query: INSERT INTO whatsapp_conversations → no return value needed
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    const res = await request(app)
      .post("/webhooks/whatsapp")
      .set("content-type", "application/json")
      .set("x-hub-signature-256", sig)
      .send(body);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ received: true });
    expect(mockQuery).toHaveBeenCalledTimes(2);

    // Verify inbound insert args
    const [inboundSql, inboundParams] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(inboundSql).toContain("whatsapp_inbound_messages");
    expect(inboundParams[0]).toBe("wamid.text1");    // provider_message_id
    expect(inboundParams[1]).toBe("+32495000001");   // from_phone (normalized to E.164)
    expect(inboundParams[2]).toBe("text");           // message_type
    expect(inboundParams[3]).toBe("Hello!");         // body

    // Verify conversation upsert
    const [convSql, convParams] = mockQuery.mock.calls[1] as [string, unknown[]];
    expect(convSql).toContain("whatsapp_conversations");
    expect(convParams[0]).toBe("+32495000001");      // from_phone (normalized)
    expect(convParams[1]).toBe(42);                  // last_inbound_id
  });

  it("persists an interactive button_reply and extracts button_id", async () => {
    const buttonMsg = {
      id: "wamid.btn1",
      from: "32495000002",
      timestamp: "1700000001",
      type: "interactive",
      interactive: {
        type: "button_reply",
        button_reply: { id: "confirm_yes", title: "Yes, confirm!" },
      },
    };
    const body = makePayload([buttonMsg]);
    const sig = sign(APP_SECRET, body);

    mockQuery
      .mockResolvedValueOnce({ rows: [{ id: 99 }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    const res = await request(app)
      .post("/webhooks/whatsapp")
      .set("content-type", "application/json")
      .set("x-hub-signature-256", sig)
      .send(body);

    expect(res.status).toBe(200);

    const [, inboundParams] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(inboundParams[2]).toBe("interactive");        // message_type
    expect(inboundParams[3]).toBe("Yes, confirm!");      // body = button title
    expect(inboundParams[4]).toBe("confirm_yes");        // button_id
  });

  it("is idempotent — duplicate provider_message_id does not insert or refresh window", async () => {
    const textMsg = {
      id: "wamid.dup1",
      from: "32495000003",
      timestamp: "1700000002",
      type: "text",
      text: { body: "Dup" },
    };
    const body = makePayload([textMsg]);
    const sig = sign(APP_SECRET, body);

    // ON CONFLICT DO NOTHING → rowCount 0, no rows returned
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const res = await request(app)
      .post("/webhooks/whatsapp")
      .set("content-type", "application/json")
      .set("x-hub-signature-256", sig)
      .send(body);

    expect(res.status).toBe(200);
    // Only the inbound INSERT was attempted; conversation upsert was skipped
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });

  it("acks 200 for non-message notifications (e.g. delivery receipts)", async () => {
    const deliveryPayload = JSON.stringify({ object: "not_whatsapp_business_account" });
    const sig = sign(APP_SECRET, deliveryPayload);

    const res = await request(app)
      .post("/webhooks/whatsapp")
      .set("content-type", "application/json")
      .set("x-hub-signature-256", sig)
      .send(deliveryPayload);

    expect(res.status).toBe(200);
    expect(mockQuery).not.toHaveBeenCalled();
  });

  it("routes game_yes button reply: sends dayof_dinner_game template", async () => {
    const yesMsg = {
      id: "wamid.gameyes1",
      from: "32495000010",
      timestamp: "1700000010",
      type: "interactive",
      interactive: {
        type: "button_reply",
        button_reply: { id: "game_yes", title: "Ja, doen!" },
      },
    };
    const body = makePayload([yesMsg]);
    const sig = sign(APP_SECRET, body);

    mockQuery
      .mockResolvedValueOnce({ rows: [{ id: 77 }], rowCount: 1 })  // inbound INSERT
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })             // window upsert
      .mockResolvedValueOnce({ rows: [{ language: "nl" }], rowCount: 1 }); // language lookup

    const res = await request(app)
      .post("/webhooks/whatsapp")
      .set("content-type", "application/json")
      .set("x-hub-signature-256", sig)
      .send(body);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ received: true });

    // Wait briefly for the fire-and-forget send to resolve.
    await new Promise((r) => setTimeout(r, 10));
    expect(stubSendWhatsApp).toHaveBeenCalledTimes(1);
    const [toPhone, sentBody] = stubSendWhatsApp.mock.calls[0] as [string, string];
    expect(toPhone).toBe("+32495000010");
    // Verify it's the NL game template (contains the bucketlist question)
    expect(sentBody).toContain("bucketlist");
  });

  it("routes game_no button reply: sends dayof_dinner_game_decline template", async () => {
    const noMsg = {
      id: "wamid.gameno1",
      from: "32495000011",
      timestamp: "1700000011",
      type: "interactive",
      interactive: {
        type: "button_reply",
        button_reply: { id: "game_no", title: "Nee, bedankt" },
      },
    };
    const body = makePayload([noMsg]);
    const sig = sign(APP_SECRET, body);

    mockQuery
      .mockResolvedValueOnce({ rows: [{ id: 88 }], rowCount: 1 })  // inbound INSERT
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })             // window upsert
      .mockResolvedValueOnce({ rows: [{ language: "en" }], rowCount: 1 }); // language lookup

    const res = await request(app)
      .post("/webhooks/whatsapp")
      .set("content-type", "application/json")
      .set("x-hub-signature-256", sig)
      .send(body);

    expect(res.status).toBe(200);

    await new Promise((r) => setTimeout(r, 10));
    expect(stubSendWhatsApp).toHaveBeenCalledTimes(1);
    const [toPhone, sentBody] = stubSendWhatsApp.mock.calls[0] as [string, string];
    expect(toPhone).toBe("+32495000011");
    // EN decline template
    expect(sentBody).toContain("No worries");
  });

  it("does NOT call sendWhatsApp for non-game button IDs", async () => {
    const otherBtn = {
      id: "wamid.otherbtn",
      from: "32495000012",
      timestamp: "1700000012",
      type: "interactive",
      interactive: {
        type: "button_reply",
        button_reply: { id: "some_other_id", title: "Other" },
      },
    };
    const body = makePayload([otherBtn]);
    const sig = sign(APP_SECRET, body);

    mockQuery
      .mockResolvedValueOnce({ rows: [{ id: 90 }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    await request(app)
      .post("/webhooks/whatsapp")
      .set("content-type", "application/json")
      .set("x-hub-signature-256", sig)
      .send(body);

    await new Promise((r) => setTimeout(r, 10));
    expect(stubSendWhatsApp).not.toHaveBeenCalled();
  });

  it("game reply works without sendWhatsApp configured (skips send gracefully)", async () => {
    const appNoWA = makeApp({ sendWhatsApp: undefined });
    const yesMsg = {
      id: "wamid.gameyes2",
      from: "32495000013",
      timestamp: "1700000013",
      type: "interactive",
      interactive: {
        type: "button_reply",
        button_reply: { id: "game_yes", title: "Yes" },
      },
    };
    const body = makePayload([yesMsg]);
    const sig = sign(APP_SECRET, body);

    mockQuery
      .mockResolvedValueOnce({ rows: [{ id: 91 }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    const res = await request(appNoWA)
      .post("/webhooks/whatsapp")
      .set("content-type", "application/json")
      .set("x-hub-signature-256", sig)
      .send(body);

    expect(res.status).toBe(200);
    expect(stubSendWhatsApp).not.toHaveBeenCalled();
  });

  it("normalizes Meta's bare-digit `from` to E.164 with '+' (real payloads omit it)", async () => {
    // Realistic Meta shape: from has NO leading '+'. Everything downstream
    // (users.phone, whatsapp_flow_state.from_phone) matches by exact string,
    // so the boundary must add it exactly once.
    const bareMsg = {
      id: "wamid.norm1",
      from: "32476389242",
      timestamp: "1700000020",
      type: "text",
      text: { body: "4" },
    };
    const capture = vi.fn().mockResolvedValue({ ok: true, status: 200, body: { captured: true } });
    const appWithWorker = makeApp({ callWorkerTask: capture });

    const body = makePayload([bareMsg]);
    mockQuery
      .mockResolvedValueOnce({ rows: [{ id: 120 }], rowCount: 1 }) // inbound INSERT
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });           // window upsert

    const res = await request(appWithWorker)
      .post("/webhooks/whatsapp")
      .set("content-type", "application/json")
      .set("x-hub-signature-256", sign(APP_SECRET, body))
      .send(body);

    expect(res.status).toBe(200);
    const [, inboundParams] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(inboundParams[1]).toBe("+32476389242");

    // The bare 1–5 digit routes to feedback capture with the NORMALIZED phone.
    await new Promise((r) => setTimeout(r, 10));
    expect(capture).toHaveBeenCalledWith("feedback/capture", {
      fromPhone: "+32476389242",
      rating: 4,
    });
  });

  it("leaves an already-normalized `from` unchanged (no double plus)", async () => {
    const plusMsg = {
      id: "wamid.norm2",
      from: "+32476389242",
      timestamp: "1700000021",
      type: "text",
      text: { body: "hoi" },
    };
    const body = makePayload([plusMsg]);
    mockQuery
      .mockResolvedValueOnce({ rows: [{ id: 121 }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }); // advanceActiveFlow: no active state

    const res = await request(app)
      .post("/webhooks/whatsapp")
      .set("content-type", "application/json")
      .set("x-hub-signature-256", sign(APP_SECRET, body))
      .send(body);

    expect(res.status).toBe(200);
    const [, inboundParams] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(inboundParams[1]).toBe("+32476389242");
  });

  it("processes multiple messages in one payload", async () => {
    const messages = [
      { id: "wamid.m1", from: "32495000004", timestamp: "1", type: "text", text: { body: "A" } },
      { id: "wamid.m2", from: "32495000004", timestamp: "2", type: "text", text: { body: "B" } },
    ];
    const body = makePayload(messages);
    const sig = sign(APP_SECRET, body);

    mockQuery
      .mockResolvedValueOnce({ rows: [{ id: 10 }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ id: 11 }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    const res = await request(app)
      .post("/webhooks/whatsapp")
      .set("content-type", "application/json")
      .set("x-hub-signature-256", sig)
      .send(body);

    expect(res.status).toBe(200);
    expect(mockQuery).toHaveBeenCalledTimes(4); // 2 inserts + 2 window upserts
  });
});
