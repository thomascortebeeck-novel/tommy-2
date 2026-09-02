/**
 * Partner outreach queue (2026-08-07).
 *
 * The rails, and only the rails:
 *  - nobody but an admin can dispatch, and the sender is recorded;
 *  - the send is allowlist-checked per message;
 *  - a venue with no address becomes a visible worklist item, not a silent drop;
 *  - dispatching flips the venue to `pitching`, which the publish gate reads.
 *
 * @novel/db and the mailer are fully mocked — nothing leaves this process.
 */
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
const mailerMock = vi.fn().mockResolvedValue(undefined);
vi.mock("../lib/mailer.js", () => ({ sendEmail: (p: unknown) => mailerMock(p) }));
vi.mock("../lib/notifySlack.js", () => ({ notifySlack: vi.fn().mockResolvedValue(undefined) }));

import { query } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;

const stubVerify = vi.fn().mockResolvedValue({ uid: "admin-uid" });
const app = createApp({ verifyToken: stubVerify, dispatch: vi.fn(), adminUids: ["admin-uid"] });
const adminAuth = { Authorization: "Bearer tok" };

const draftRow = (over: Record<string, unknown> = {}) => ({
  // Dispatch only ever loads rows already at 'approved' (the SQL filters on it),
  // so the fixture reflects a draft an admin has accepted.
  outreach_id: 1,
  suggestion_id: 7,
  to_email: "hallo@venue.be",
  template_id: "partner_pitch_email",
  language: "nl",
  params: { venueName: "Bar Bataf", kind: "restaurant", city: "Antwerpen", prepaymentSeen: true },
  status: "approved",
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  // mockReset, not clearAllMocks: clearAllMocks drains call history but NOT the
  // mockResolvedValueOnce queue, so an unconsumed value leaks into the next test
  // and every assertion after it slides by one.
  mockQuery.mockReset();
  stubVerify.mockResolvedValue({ uid: "admin-uid" });
  mailerMock.mockReset().mockResolvedValue(undefined);
});

/** No address on the suppression list. Dispatch re-checks per message. */
const noSuppression = () => mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });

describe("outreach — the admin rail", () => {
  it("401 without a token and 403 for a non-admin, on the dispatch route", async () => {
    expect((await request(app).post("/admin/outreach/dispatch").send({ outreachIds: [1] })).status).toBe(401);

    stubVerify.mockResolvedValue({ uid: "not-an-admin" });
    const res = await request(app).post("/admin/outreach/dispatch").set(adminAuth).send({ outreachIds: [1] });
    expect(res.status).toBe(403);
    // The rail that matters: nothing was sent.
    expect(mailerMock).not.toHaveBeenCalled();
  });

  it("records WHO dispatched, and flips the venue to pitching", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [draftRow()], rowCount: 1 }); // load drafts
    noSuppression();
    mockQuery
      .mockResolvedValueOnce({ rowCount: 1 })                     // mark sent
      .mockResolvedValueOnce({ rowCount: 1 });                    // venue -> pitching

    const res = await request(app).post("/admin/outreach/dispatch").set(adminAuth)
      .send({ outreachIds: [1] });

    expect(res.status).toBe(200);
    expect(res.body.sent).toBe(1);
    expect(mailerMock).toHaveBeenCalledTimes(1);

    const sentUpdate = mockQuery.mock.calls[2]!;
    expect(String(sentUpdate[0])).toContain("sent_by");
    expect(sentUpdate[1]).toContain("admin-uid");

    // The publish gate reads partnership_status, so this is what keeps a
    // mid-conversation venue out of the catalog.
    expect(String(mockQuery.mock.calls[3]![0])).toContain("'pitching'");
  });

  it("sends the allowlisted template id, never a free-form body", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [draftRow()], rowCount: 1 });
    noSuppression();
    mockQuery
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({ rowCount: 1 });

    await request(app).post("/admin/outreach/dispatch").set(adminAuth).send({ outreachIds: [1] });

    const mail = mailerMock.mock.calls[0]![0] as { templateId: string; text: string; to: string };
    expect(mail.templateId).toBe("partner_pitch_email");
    expect(mail.to).toBe("hallo@venue.be");
    // Rendered from params by the template, not supplied by the request.
    expect(mail.text).toContain("Bar Bataf");
  });

  it("refuses a draft with no address rather than sending nowhere", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [draftRow({ to_email: null })], rowCount: 1 });

    const res = await request(app).post("/admin/outreach/dispatch").set(adminAuth)
      .send({ outreachIds: [1] });

    expect(res.body.sent).toBe(0);
    expect(res.body.failed[0].error).toBe("no_email");
    expect(mailerMock).not.toHaveBeenCalled();
  });

  it("refuses to send to an address that opted out", async () => {
    // partner_pitch is MARKETING, so the opt-out is an obligation, not a nicety.
    mockQuery
      .mockResolvedValueOnce({ rows: [draftRow()], rowCount: 1 })
      .mockResolvedValueOnce({ rows: [{ email: "hallo@venue.be" }], rowCount: 1 });

    const res = await request(app).post("/admin/outreach/dispatch").set(adminAuth)
      .send({ outreachIds: [1] });

    expect(res.body.sent).toBe(0);
    expect(res.body.failed[0].error).toBe("suppressed");
    expect(mailerMock).not.toHaveBeenCalled();
  });

  it("ages out a pitch nobody ever answered, so it stops blocking", async () => {
    // Otherwise a silent venue sits in `pitching` forever: never re-pitched, and
    // never publishable, so it leaves the pipeline with nobody noticing.
    mockQuery
      .mockResolvedValueOnce({ rows: [{ suggestion_id: 5 }], rowCount: 1 }) // age-out
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })                     // suggestions
      .mockResolvedValueOnce({ rows: [], rowCount: 0 });                    // suppressions

    const res = await request(app).post("/admin/outreach/draft").set(adminAuth).send({});
    expect(res.body.agedOut).toBe(1);
    expect(String(mockQuery.mock.calls[0]![0])).toContain("'unreachable'");
  });

  it("refuses to dispatch a draft nobody has accepted", async () => {
    // The 2026-08-10 rail: accepting the WORDS and sending them are two acts.
    // An id that is still 'drafted' does not come back from the load, and must
    // be reported rather than silently dropped from the batch.
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 }); // nothing approved

    const res = await request(app).post("/admin/outreach/dispatch").set(adminAuth)
      .send({ outreachIds: [1] });

    expect(res.body.sent).toBe(0);
    expect(res.body.failed).toEqual([{ outreachId: 1, error: "not_approved" }]);
    expect(mailerMock).not.toHaveBeenCalled();
  });

  it("records WHO accepted a draft, separately from who sent it", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ outreach_id: 1, status: "approved" }], rowCount: 1 });
    const res = await request(app).post("/admin/outreach/1/approve").set(adminAuth).send({});
    expect(res.status).toBe(200);
    const sql = String(mockQuery.mock.calls[0]![0]);
    expect(sql).toContain("approved_by");
    // Only a 'drafted' row can be accepted — no re-accepting something sent.
    expect(sql).toContain("status = 'drafted'");
    expect(mockQuery.mock.calls[0]![1]).toContain("admin-uid");
  });

  it("409s when there is nothing to accept", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [], rowCount: 0 });
    const res = await request(app).post("/admin/outreach/1/approve").set(adminAuth).send({});
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("not_approvable");
  });

  it("re-drafting a venue clears a stale acceptance", async () => {
    // The words changed, so the earlier "I accept these words" no longer holds.
    mockQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })  // age-out
      .mockResolvedValueOnce({
        rows: [{
          suggestion_id: 9, name: "Bar Bataf", kind: "restaurant", city: "Antwerpen",
          partnership_status: "unknown", reservation_email: "hallo@venue.be",
          booking_profile: {
            provider: "resengo", channel: "email",
            prepayment: { required: true, type: "full" },
            requiredFields: [], availabilityCheck: { supported: false, method: "none" },
            contact: { generalEmail: "hallo@venue.be" },
            probedAt: "2026-08-07T09:00:00Z", confidence: 0.9,
          },
        }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })  // suppressions
      .mockResolvedValueOnce({ rowCount: 1 });           // upsert

    await request(app).post("/admin/outreach/draft").set(adminAuth).send({});
    const upsert = String(mockQuery.mock.calls[3]![0]);
    expect(upsert).toContain("approved_by = NULL");
    expect(upsert).toContain("status = 'drafted'");
  });

  it("caps how many go out in one press", async () => {
    // Deliverability: outreach shares the customer sending domain, so a single
    // click must not be able to blast the whole queue.
    const tooMany = Array.from({ length: 26 }, (_, i) => i + 1);
    const res = await request(app).post("/admin/outreach/dispatch").set(adminAuth)
      .send({ outreachIds: tooMany });
    expect(res.status).toBe(422);
    expect(mailerMock).not.toHaveBeenCalled();
  });

  it("keeps a venue with no address visible as a worklist item", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [], rowCount: 0 }) // age-out sweep
      .mockResolvedValueOnce({
        rows: [{
          suggestion_id: 9, name: "Cafe Local", kind: "restaurant", city: "Antwerpen",
          partnership_status: "unknown", reservation_email: null,
          booking_profile: {
            provider: "none", channel: "phone",
            prepayment: { required: false, type: "none" },
            requiredFields: [], availabilityCheck: { supported: false, method: "none" },
            contact: {}, probedAt: "2026-08-07T09:00:00Z", confidence: 0.9,
          },
        }],
        rowCount: 1,
      })
      .mockResolvedValueOnce({ rows: [], rowCount: 0 })  // suppression list
      .mockResolvedValueOnce({ rowCount: 1 });           // the skipped row insert

    const res = await request(app).post("/admin/outreach/draft").set(adminAuth).send({});
    expect(res.status).toBe(200);
    expect(res.body.drafted).toBe(0);
    expect(res.body.skipped.no_email).toBe(1);
    // Recorded, not silently dropped — this is the admin's one manual job.
    expect(String(mockQuery.mock.calls[3]![0])).toContain("skip_reason");
  });
});
