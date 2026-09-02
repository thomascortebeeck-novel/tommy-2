/**
 * NOVA-296: conversations + messages data model — unit tests.
 * No live Postgres, no network. @novel/db is fully mocked.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  createConversation,
  appendMessage,
  upsertChannelPref,
  getChannelPref,
} from "../lib/conversations.js";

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

beforeEach(() => {
  vi.clearAllMocks();
});

// ─── createConversation ────────────────────────────────────────────────────

describe("createConversation", () => {
  it("inserts a conversation and returns its id", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 5 }], rowCount: 1 });

    const id = await createConversation({ userId: 1, channel: "whatsapp" });

    expect(id).toBe(5);
    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("INSERT INTO conversations");
    expect(params[0]).toBe(1);        // user_id
    expect(params[2]).toBe("whatsapp"); // channel
  });

  it("includes booking_id when provided", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 7 }], rowCount: 1 });

    await createConversation({ userId: 1, bookingId: 42, channel: "whatsapp" });

    const [, params] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(params[1]).toBe(42); // booking_id
  });

  it("sets booking_id to null when omitted", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 8 }], rowCount: 1 });

    await createConversation({ userId: 2, channel: "email" });

    const [, params] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(params[1]).toBeNull(); // booking_id defaults to null
  });

  it("passes window_expires_at when provided", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 9 }], rowCount: 1 });
    const expiry = new Date("2026-07-02T20:00:00Z");

    await createConversation({ userId: 3, channel: "whatsapp", windowExpiresAt: expiry });

    const [, params] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(params[3]).toBe(expiry); // window_expires_at
  });
});

// ─── appendMessage ─────────────────────────────────────────────────────────

describe("appendMessage", () => {
  it("inserts an outbound text message and returns its id", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 100 }], rowCount: 1 });

    const id = await appendMessage({
      conversationId: 5,
      direction: "out",
      type: "text",
      payload: { body: "Jouw verrassing staat klaar." },
    });

    expect(id).toBe(100);
    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("INSERT INTO messages");
    expect(params[0]).toBe(5);    // conversation_id
    expect(params[1]).toBe("out"); // direction
    expect(params[2]).toBe("text"); // type
    expect(JSON.parse(params[3] as string)).toMatchObject({ body: "Jouw verrassing staat klaar." });
  });

  it("inserts an inbound interactive message with button_payload", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 101 }], rowCount: 1 });

    await appendMessage({
      conversationId: 5,
      direction: "in",
      type: "interactive",
      payload: {},
      buttonPayload: "confirm_yes",
      providerRef: "wamid.abc123",
    });

    const [, params] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(params[1]).toBe("in");
    expect(params[2]).toBe("interactive");
    expect(params[5]).toBe("confirm_yes"); // button_payload
    expect(params[6]).toBe("wamid.abc123"); // provider_ref
  });

  it("inserts a template message with template_id", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 102 }], rowCount: 1 });

    await appendMessage({
      conversationId: 5,
      direction: "out",
      type: "template",
      payload: {},
      templateId: "booking_confirmation_v2",
      status: "sent",
    });

    const [, params] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(params[4]).toBe("booking_confirmation_v2"); // template_id
    expect(params[7]).toBe("sent"); // status
  });

  it("defaults status to 'pending' when not specified", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 103 }], rowCount: 1 });

    await appendMessage({
      conversationId: 5,
      direction: "out",
      type: "text",
      payload: {},
    });

    const [, params] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(params[7]).toBe("pending");
  });

  it("serializes payload as JSON string for the JSONB cast", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 104 }], rowCount: 1 });
    const payload = { components: [{ type: "body", text: "Hello" }] };

    await appendMessage({ conversationId: 5, direction: "out", type: "template", payload });

    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("$4::jsonb");
    expect(() => JSON.parse(params[3] as string)).not.toThrow();
    expect(JSON.parse(params[3] as string)).toEqual(payload);
  });
});

// ─── upsertChannelPref ─────────────────────────────────────────────────────

describe("upsertChannelPref", () => {
  it("upserts an opt-in preference for a user+category", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 });

    await upsertChannelPref({ userId: 1, category: "day_of_reminder", optedIn: true });

    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("user_channel_category_prefs");
    expect(sql).toContain("ON CONFLICT");
    expect(params[0]).toBe(1);                   // user_id
    expect(params[1]).toBe("day_of_reminder");   // category
    expect(params[2]).toBe(true);                // opted_in
  });

  it("upserts an opt-out preference", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 1 });

    await upsertChannelPref({ userId: 2, category: "review_request", optedIn: false });

    const [, params] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(params[2]).toBe(false);
  });
});

// ─── getChannelPref ────────────────────────────────────────────────────────

describe("getChannelPref", () => {
  it("returns the stored opted_in value", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ opted_in: false }], rowCount: 1 });

    const result = await getChannelPref(1, "day_of_reminder");

    expect(result).toBe(false);
    const [sql, params] = mockQuery.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain("user_channel_category_prefs");
    expect(params[0]).toBe(1);
    expect(params[1]).toBe("day_of_reminder");
  });

  it("defaults to true (opted-in) when no row exists", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });

    const result = await getChannelPref(1, "booking_confirmation");

    expect(result).toBe(true);
  });
});
