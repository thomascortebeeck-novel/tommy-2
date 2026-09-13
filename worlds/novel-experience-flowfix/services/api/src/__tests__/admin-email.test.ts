/**
 * Admin email endpoint tests (NOVA-294).
 * Verifies that sendEmail is called with correct params after
 * request-availability and send-confirmation transitions.
 * The mailer module is mocked — Resend is never called.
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

import { query, withTransaction } from "@novel/db";
import { sendEmail } from "../lib/mailer.js";

const mockQuery = query as ReturnType<typeof vi.fn>;
const mockWithTransaction = withTransaction as ReturnType<typeof vi.fn>;
const mockSendEmail = sendEmail as ReturnType<typeof vi.fn>;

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

// ─── email-templates unit tests ────────────────────────────────────────────

describe("email-templates", () => {
  it("renderPartnerOutreach: NL subject contains venue name and date", async () => {
    const { renderPartnerOutreach } = await import("../lib/marketing/email-templates.js");
    const { subject, html, text } = renderPartnerOutreach({
      lang: "nl",
      partnerName: "An",
      venueName: "Atelier Lumière",
      bookingDate: "2026-08-01",
      groupSize: 2,
    });
    expect(subject).toContain("Atelier Lumière");
    // Raw YYYY-MM-DD never reaches customer copy (voice guide operator rule).
    expect(subject).toContain("zaterdag 1 augustus 2026");
    expect(subject).not.toContain("2026-08-01");
    expect(text).toContain("2 personen");
    expect(html).toContain("<strong>Atelier Lumière</strong>");
  });

  it("renderPartnerOutreach: EN subject and body in English", async () => {
    const { renderPartnerOutreach } = await import("../lib/marketing/email-templates.js");
    const { subject, text } = renderPartnerOutreach({
      lang: "en",
      partnerName: "Bob",
      venueName: "The Studio",
      bookingDate: "2026-08-01",
      groupSize: 4,
    });
    expect(subject).toContain("Availability request");
    expect(text).toContain("4 guests");
    expect(text).toContain("Warm regards");
  });

  it("renderUserConfirmed: NL subject and body", async () => {
    const { renderUserConfirmed } = await import("../lib/marketing/email-templates.js");
    const { subject, text, html } = renderUserConfirmed({
      lang: "nl",
      firstName: "Sofie",
      bookingDate: "2026-08-01",
    });
    expect(subject).toBe("Je ervaring staat vast, tot dan!");
    expect(text).toContain("Sofie");
    expect(text).toContain("zaterdag 1 augustus 2026");
    expect(html).toContain("<strong>zaterdag 1 augustus 2026</strong>");
  });

  it("renderUserConfirmed: EN subject, falls back to 'there' when firstName is null", async () => {
    const { renderUserConfirmed } = await import("../lib/marketing/email-templates.js");
    const { subject, text } = renderUserConfirmed({
      lang: "en",
      firstName: null,
      bookingDate: "2026-09-06",
    });
    expect(subject).toContain("locked in");
    expect(text).toContain("Hey there");
  });
});

// ─── request-availability → partner outreach email ─────────────────────────

describe("POST /admin/bookings/:id/request-availability — email (NOVA-294)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "admin-uid" });
    mockSendEmail.mockResolvedValue(undefined);
  });

  it("sends a partner outreach email and inserts partner_messages row", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ status: "approved" }], rowCount: 1 }) // SELECT status
      .mockResolvedValueOnce({ rows: [], rowCount: 1 }) // UPDATE bookings
      // sendPartnerOutreachEmails: slots query
      .mockResolvedValueOnce({
        rows: [
          {
            slot_id: 1,
            booking_date: "2026-08-01",
            group_size: 2,
            booking_language: "nl",
            partner_id: 10,
            partner_name: "An Janssen",
            partner_email: "an@partner.com",
            venue_name: "Atelier Lumière",
          },
        ],
        rowCount: 1,
      })
      // sendPartnerOutreachEmails: INSERT into partner_messages
      .mockResolvedValueOnce({ rows: [], rowCount: 1 });

    const res = await request(app)
      .post("/admin/bookings/7/request-availability")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, bookingId: 7, status: "contacting" });

    // Wait for fire-and-forget email to execute
    await vi.waitFor(() => expect(mockSendEmail).toHaveBeenCalledOnce(), { timeout: 2000 });

    expect(mockSendEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "an@partner.com" }),
    );
    expect(mockQuery).toHaveBeenCalledWith(
      expect.stringContaining("INSERT INTO partner_messages"),
      expect.arrayContaining([7, 1, 10]),
    );
  });

  it("skips email silently when slot has no partner email", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ status: "approved" }], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [], rowCount: 1 }) // UPDATE
      .mockResolvedValueOnce({
        rows: [
          {
            slot_id: 2,
            booking_date: "2026-08-01",
            group_size: 2,
            booking_language: "en",
            partner_id: null,
            partner_name: null,
            partner_email: null,
            venue_name: null,
          },
        ],
        rowCount: 1,
      });

    const res = await request(app)
      .post("/admin/bookings/7/request-availability")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    // Allow microtasks to drain
    await new Promise((r) => setTimeout(r, 50));
    expect(mockSendEmail).not.toHaveBeenCalled();
  });
});

// ─── send-confirmation → user confirmed email ──────────────────────────────

describe("POST /admin/bookings/:id/send-confirmation — email (NOVA-294)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    stubVerify.mockResolvedValue({ uid: "admin-uid" });
    mockSendEmail.mockResolvedValue(undefined);
  });

  it("sends a user confirmation email in NL after confirming the booking", async () => {
    mockWithTransaction.mockImplementationOnce(async (fn: (c: unknown) => Promise<unknown>) => {
      const client = {
        query: vi.fn()
          .mockResolvedValueOnce({ rows: [{ booking_id: 5 }], rowCount: 1 }) // UPDATE bookings
          .mockResolvedValueOnce({ rows: [], rowCount: 1 }), // UPDATE slots
      };
      return fn(client);
    });
    // deliverUserConfirmedEmail (J5): email_outbox idempotency guard, then
    // the user + booking query.
    mockQuery
      .mockResolvedValueOnce({ rows: [{ count: 0 }], rowCount: 1 })
      .mockResolvedValueOnce({
        rows: [{
          email: "couple@example.com",
          first_name: "Sofie",
          language: "nl",
          date: "2026-08-01",
        }],
        rowCount: 1,
      });

    const res = await request(app)
      .post("/admin/bookings/5/send-confirmation")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, bookingId: 5, status: "confirmed" });

    await vi.waitFor(() => expect(mockSendEmail).toHaveBeenCalledOnce(), { timeout: 2000 });

    expect(mockSendEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        to: "couple@example.com",
        subject: "Je ervaring staat vast, tot dan!",
      }),
    );
  });

  it("skips user email silently when user has no email address", async () => {
    mockWithTransaction.mockImplementationOnce(async (fn: (c: unknown) => Promise<unknown>) => {
      const client = {
        query: vi.fn()
          .mockResolvedValueOnce({ rows: [{ booking_id: 5 }], rowCount: 1 })
          .mockResolvedValueOnce({ rows: [], rowCount: 1 }),
      };
      return fn(client);
    });
    mockQuery
      .mockResolvedValueOnce({ rows: [{ count: 0 }], rowCount: 1 }) // outbox guard (J5)
      .mockResolvedValueOnce({
        rows: [{ email: null, first_name: "Sofie", language: "nl", date: "2026-08-01" }],
        rowCount: 1,
      });

    const res = await request(app)
      .post("/admin/bookings/5/send-confirmation")
      .set("Authorization", "Bearer tok");

    expect(res.status).toBe(200);
    await new Promise((r) => setTimeout(r, 50));
    expect(mockSendEmail).not.toHaveBeenCalled();
  });
});
