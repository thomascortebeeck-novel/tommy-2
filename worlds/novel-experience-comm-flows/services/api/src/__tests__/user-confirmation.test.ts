/**
 * J5 (spec D5): deliverUserConfirmedEmail unit tests.
 * No live Postgres, no network. @novel/db is mocked; the real mailer runs with
 * MAIL_TRANSPORT=capture so the render lands in email_outbox via the mocked
 * query — asserting the rails-safe capture path end to end (no email ever
 * leaves the system, hard rail §24.2).
 *
 * Covers: capture exactly once, idempotency via the email_outbox guard
 * (auto path + admin manual button never double-deliver), and the
 * no-user-email skip.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("@novel/db", () => ({
  query: vi.fn(),
  withTransaction: vi.fn(),
  getPool: vi.fn(),
  closePool: vi.fn(),
  fixtures: {},
}));

import { query } from "@novel/db";
import { deliverUserConfirmedEmail, USER_CONFIRMED_TEMPLATE_ID } from "../lib/user-confirmation.js";

const mockQuery = query as ReturnType<typeof vi.fn>;

const USER_ROW = {
  email: "couple@example.com",
  first_name: "Sofie",
  language: "nl",
  date: "2026-08-01",
};

/** Routes the mocked db on SQL substrings; `outboxCount` simulates whether a
 *  prior delivery already exists. Returns the captured outbox INSERT calls. */
function mockDb(opts: { outboxCount: number; userRow?: Record<string, unknown> | null }) {
  const outboxInserts: Array<ReadonlyArray<unknown>> = [];
  mockQuery.mockImplementation(async (sql: string, params?: ReadonlyArray<unknown>) => {
    if (sql.includes("count(*)") && sql.includes("email_outbox")) {
      return { rows: [{ count: opts.outboxCount }] };
    }
    if (sql.includes("INSERT INTO email_outbox")) {
      outboxInserts.push(params ?? []);
      return { rows: [] };
    }
    if (sql.includes("FROM bookings b") && sql.includes("JOIN users u")) {
      return { rows: opts.userRow === null ? [] : [opts.userRow ?? USER_ROW] };
    }
    return { rows: [] };
  });
  return outboxInserts;
}

describe("deliverUserConfirmedEmail (J5)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env["MAIL_TRANSPORT"] = "capture";
  });
  afterEach(() => {
    delete process.env["MAIL_TRANSPORT"];
  });

  it("captures the confirmation email into email_outbox exactly once", async () => {
    const inserts = mockDb({ outboxCount: 0 });

    const delivered = await deliverUserConfirmedEmail(5);

    expect(delivered).toBe(true);
    expect(inserts).toHaveLength(1);
    // booking_id + to + template recorded on the captured row
    expect(inserts[0]).toContain(5);
    expect(inserts[0]).toContain("couple@example.com");
    expect(inserts[0]).toContain(USER_CONFIRMED_TEMPLATE_ID);
    // rendered from the governed NL template
    expect(inserts[0]).toContain("Je ervaring staat vast, tot dan!");
  });

  it("is idempotent: a prior email_outbox row for this booking+template skips delivery", async () => {
    const inserts = mockDb({ outboxCount: 1 });

    const delivered = await deliverUserConfirmedEmail(5);

    expect(delivered).toBe(false);
    expect(inserts).toHaveLength(0);
    // Guard short-circuits before the user/booking read.
    expect(mockQuery).toHaveBeenCalledTimes(1);
  });

  it("skips silently when the user has no email address", async () => {
    const inserts = mockDb({ outboxCount: 0, userRow: { ...USER_ROW, email: null } });

    const delivered = await deliverUserConfirmedEmail(5);

    expect(delivered).toBe(false);
    expect(inserts).toHaveLength(0);
  });

  it("skips silently when the booking does not exist", async () => {
    const inserts = mockDb({ outboxCount: 0, userRow: null });

    const delivered = await deliverUserConfirmedEmail(404);

    expect(delivered).toBe(false);
    expect(inserts).toHaveLength(0);
  });
});
