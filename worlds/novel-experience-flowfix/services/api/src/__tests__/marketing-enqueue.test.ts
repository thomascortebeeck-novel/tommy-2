/**
 * Task 6 (marketing-email-core): email enqueue pipeline — unit tests.
 *
 * No live Postgres: a FAKE pool routes SQL by substring so we can assert the
 * exact rows the lib would INSERT (dedupe keys, per-language subjects, opt-in +
 * suppression gating) without a DB. Real ON CONFLICT dedupe + real audience SQL
 * are proven against Postgres in marketing-enqueue.integration.test.ts.
 */
import { describe, it, expect, vi } from "vitest";
import {
  runAdhocEmailCampaign,
  enqueueTriggeredEmails,
  enqueueTriggeredPush,
  toIsoDate,
  type EnqueueDeps,
} from "../lib/marketing/enqueue.js";
import { formatDate } from "../lib/marketing/email-templates.js";

/* ── template fixtures ─────────────────────────────────────────────────── */

const MARKETING_TPL = {
  template_key: "summer_promo",
  kind: "marketing",
  subject_nl: "Zomerdeal voor jou",
  subject_en: "A summer deal for you",
  body_md_nl: "Hoi {{first_name}}, kom langs.",
  body_md_en: "Hi {{first_name}}, drop by.",
  cta_label_nl: null,
  cta_label_en: null,
  cta_url: null,
  utm_campaign: null,
};

const TRANSACTIONAL_TPL = {
  ...MARKETING_TPL,
  template_key: "payment_ok",
  kind: "transactional",
  subject_nl: "Betaling gelukt",
  subject_en: "Payment received",
};

/* ── fake pool ─────────────────────────────────────────────────────────── */

interface Handler {
  match: string;
  rows: Record<string, unknown>[];
  rowCount?: number;
}

function makeDeps(handlers: Handler[]): {
  deps: EnqueueDeps;
  inserts: { sql: string; params: unknown[] }[];
  query: ReturnType<typeof vi.fn>;
} {
  const inserts: { sql: string; params: unknown[] }[] = [];
  const query = vi.fn(async (sql: string, params: unknown[] = []) => {
    if (sql.includes("INSERT INTO email_messages")) {
      inserts.push({ sql, params });
      return { rows: [{ id: inserts.length }], rowCount: 1 };
    }
    if (sql.includes("INSERT INTO campaign_runs")) {
      return { rows: [{ id: 999 }], rowCount: 1 };
    }
    if (sql.includes("UPDATE campaign_runs")) {
      return { rows: [], rowCount: 1 };
    }
    for (const h of handlers) {
      if (sql.includes(h.match)) {
        return { rows: h.rows, rowCount: h.rowCount ?? h.rows.length };
      }
    }
    return { rows: [], rowCount: 0 };
  });
  const deps = {
    db: { query } as unknown as EnqueueDeps["db"],
    unsubscribeSecret: "test-secret",
    apiBaseUrl: "https://api.example.com",
  };
  return { deps, inserts, query };
}

/* ── toIsoDate (Date-branch regression, spec §3) ───────────────────────── */

describe("toIsoDate", () => {
  // node-postgres returns DATE columns as JS Date objects at LOCAL midnight
  // (no OID 1082 type parser registered), NOT 'YYYY-MM-DD' strings. Reading
  // LOCAL components (not a UTC round-trip) is what keeps the day from rolling
  // back in a positive-UTC-offset zone. This runs in the DEFAULT (no-DB) suite
  // so a refactor that reintroduces the toISOString() day-rollback fails fast.
  it("reads LOCAL calendar components from a Date object without a UTC day-shift", () => {
    // 31 July 2026 as a Date at LOCAL midnight (month is 0-indexed: 6 = July).
    expect(toIsoDate(new Date(2026, 6, 31))).toBe("2026-07-31");
    expect(toIsoDate(new Date(2026, 6, 31))).not.toBe("2026-07-30");
  });

  it("passes a 'YYYY-MM-DD' string through unchanged", () => {
    expect(toIsoDate("2026-08-01")).toBe("2026-08-01");
  });

  it("returns null for null/empty/unparseable input", () => {
    expect(toIsoDate(null)).toBeNull();
    expect(toIsoDate(undefined)).toBeNull();
    expect(toIsoDate("")).toBeNull();
    expect(toIsoDate(new Date(NaN))).toBeNull();
  });
});

/* ── enqueueTriggeredEmails ────────────────────────────────────────────── */

describe("enqueueTriggeredEmails", () => {
  it("is NON-THROWING when the pool is broken (never breaks the caller)", async () => {
    const brokenDeps = {
      db: { query: vi.fn().mockRejectedValue(new Error("connection refused")) } as unknown as EnqueueDeps["db"],
      unsubscribeSecret: "s",
      apiBaseUrl: "https://api.example.com",
    };
    await expect(
      enqueueTriggeredEmails(brokenDeps, "payment_succeeded", { userId: 1, bookingId: 7 }),
    ).resolves.toBeUndefined();
  });

  it("enqueues one row with dedupe key trig:<autoId>:<event>:<bookingId> for a booking payment", async () => {
    const { deps, inserts } = makeDeps([
      { match: "FROM automations", rows: [{ id: 42, template_id: "payment_ok" }] },
      { match: "FROM users WHERE user_id", rows: [{ user_id: 1, email: "u@test.com", first_name: "Sam", language: "en", marketing_opt_in: false }] },
      { match: "FROM marketing_templates", rows: [TRANSACTIONAL_TPL] },
      { match: "FROM email_suppressions", rows: [] },
    ]);

    await enqueueTriggeredEmails(deps, "payment_succeeded", { userId: 1, bookingId: 7 });

    expect(inserts).toHaveLength(1);
    const params = inserts[0]!.params;
    // dedupe_key is param $11
    expect(params).toContain("trig:42:payment_succeeded:7");
    // subject rendered in EN
    expect(params).toContain("Payment received");
  });

  it("uses u<userId> in the dedupe key when there is no bookingId (voucher payment)", async () => {
    const { deps, inserts } = makeDeps([
      { match: "FROM automations", rows: [{ id: 8, template_id: "payment_ok" }] },
      { match: "FROM users WHERE user_id", rows: [{ user_id: 55, email: "v@test.com", first_name: null, language: "nl", marketing_opt_in: false }] },
      { match: "FROM marketing_templates", rows: [TRANSACTIONAL_TPL] },
      { match: "FROM email_suppressions", rows: [] },
    ]);

    await enqueueTriggeredEmails(deps, "payment_succeeded", { userId: 55, bookingId: null });

    expect(inserts).toHaveLength(1);
    expect(inserts[0]!.params).toContain("trig:8:payment_succeeded:u55");
  });

  it("skips a MARKETING template when the user has marketing_opt_in=false (0 rows)", async () => {
    const { deps, inserts } = makeDeps([
      { match: "FROM automations", rows: [{ id: 3, template_id: "summer_promo" }] },
      { match: "FROM users WHERE user_id", rows: [{ user_id: 2, email: "n@test.com", first_name: "N", language: "nl", marketing_opt_in: false }] },
      { match: "FROM marketing_templates", rows: [MARKETING_TPL] },
      { match: "FROM email_suppressions", rows: [] },
    ]);

    await enqueueTriggeredEmails(deps, "account_created", { userId: 2 });
    expect(inserts).toHaveLength(0);
  });

  it("enqueues a MARKETING template when the user IS opted in", async () => {
    const { deps, inserts } = makeDeps([
      { match: "FROM automations", rows: [{ id: 3, template_id: "summer_promo" }] },
      { match: "FROM users WHERE user_id", rows: [{ user_id: 2, email: "y@test.com", first_name: "Y", language: "nl", marketing_opt_in: true }] },
      { match: "FROM marketing_templates", rows: [MARKETING_TPL] },
      { match: "FROM email_suppressions", rows: [] },
    ]);

    await enqueueTriggeredEmails(deps, "account_created", { userId: 2 });
    expect(inserts).toHaveLength(1);
  });

  it("suppression: transactional is blocked ONLY by bounce (spec §3.4) — complaint and manual must still enqueue", async () => {
    function transactionalWith(reason: string | null) {
      return makeDeps([
        { match: "FROM automations", rows: [{ id: 9, template_id: "payment_ok" }] },
        { match: "FROM users WHERE user_id", rows: [{ user_id: 4, email: "c@test.com", first_name: "C", language: "en", marketing_opt_in: true }] },
        { match: "FROM marketing_templates", rows: [TRANSACTIONAL_TPL] },
        { match: "FROM email_suppressions", rows: reason ? [{ reason }] : [] },
      ]);
    }

    // complaint present → transactional still sends (a spam complaint is a
    // marketing signal, not a deliverability failure)
    const withComplaint = transactionalWith("complaint");
    await enqueueTriggeredEmails(withComplaint.deps, "payment_succeeded", { userId: 4, bookingId: 1 });
    expect(withComplaint.inserts).toHaveLength(1);

    // manual suppression present → transactional still sends (a contracted
    // booking confirmation/receipt must not be stopped by a manual list entry)
    const withManual = transactionalWith("manual");
    await enqueueTriggeredEmails(withManual.deps, "payment_succeeded", { userId: 4, bookingId: 1 });
    expect(withManual.inserts).toHaveLength(1);

    // bounce present → transactional blocked (the address genuinely fails)
    const withBounce = transactionalWith("bounce");
    await enqueueTriggeredEmails(withBounce.deps, "payment_succeeded", { userId: 4, bookingId: 1 });
    expect(withBounce.inserts).toHaveLength(0);
  });

  it("suppression: marketing is blocked by ANY active suppression (even a complaint)", async () => {
    const { deps, inserts } = makeDeps([
      { match: "FROM automations", rows: [{ id: 3, template_id: "summer_promo" }] },
      { match: "FROM users WHERE user_id", rows: [{ user_id: 2, email: "m@test.com", first_name: "M", language: "nl", marketing_opt_in: true }] },
      { match: "FROM marketing_templates", rows: [MARKETING_TPL] },
      { match: "FROM email_suppressions", rows: [{ reason: "complaint" }] },
    ]);
    await enqueueTriggeredEmails(deps, "account_created", { userId: 2 });
    expect(inserts).toHaveLength(0);
  });

  it("does nothing when there is no active triggered automation for the event", async () => {
    const { deps, inserts } = makeDeps([{ match: "FROM automations", rows: [] }]);
    await enqueueTriggeredEmails(deps, "booking_confirmed", { userId: 1, bookingId: 1 });
    expect(inserts).toHaveLength(0);
  });

  it("passes last_name, city, and last_booking_date (humanized) through to the rendered email (spec §3)", async () => {
    const tplWithTokens = {
      ...TRANSACTIONAL_TPL,
      body_md_nl: "Hoi {{first_name}} {{last_name}} uit {{city}}, laatste keer op {{last_booking_date}}.",
      body_md_en: "Hi {{first_name}} {{last_name}} from {{city}}, last time on {{last_booking_date}}.",
    };
    const { deps, inserts } = makeDeps([
      { match: "FROM automations", rows: [{ id: 42, template_id: "payment_ok" }] },
      {
        match: "FROM users WHERE user_id",
        rows: [
          {
            user_id: 1,
            email: "u@test.com",
            first_name: "Sam",
            last_name: "Janssens",
            city: "Gent",
            language: "nl",
            marketing_opt_in: false,
            last_booking_date: "2026-05-01",
          },
        ],
      },
      { match: "FROM marketing_templates", rows: [tplWithTokens] },
      { match: "FROM email_suppressions", rows: [] },
    ]);

    await enqueueTriggeredEmails(deps, "payment_succeeded", { userId: 1, bookingId: 7 });

    expect(inserts).toHaveLength(1);
    const html = inserts[0]!.params[3] as string; // $4 = html
    expect(html).toContain("Sam Janssens");
    expect(html).toContain("Gent");
    expect(html).toContain(formatDate("2026-05-01", "nl"));
    expect(html).not.toMatch(/\d{4}-\d{2}-\d{2}/); // humanized, never raw ISO
  });

  it("humanizes last_booking_date when the pool returns a real Date OBJECT (node-pg's runtime shape), never a rolled-back day", async () => {
    // The exact value node-postgres hands back for a DATE column: a JS Date at
    // LOCAL midnight, NOT a 'YYYY-MM-DD' string. The other mocked tests pass a
    // string, which skips toIsoDate's `v instanceof Date` branch — this one
    // drives it, in the DEFAULT (no RUN_DB_TESTS) suite, so the day-rollback
    // regression can never slip past `pnpm test` again.
    const lastBooking = new Date(2026, 6, 31); // 31 July 2026, local midnight
    const tplWithTokens = {
      ...TRANSACTIONAL_TPL,
      body_md_nl: "Je laatste ervaring was op {{last_booking_date}}.",
      body_md_en: "Your last experience was on {{last_booking_date}}.",
    };
    const { deps, inserts } = makeDeps([
      { match: "FROM automations", rows: [{ id: 42, template_id: "payment_ok" }] },
      {
        match: "FROM users WHERE user_id",
        rows: [
          {
            user_id: 1,
            email: "u@test.com",
            first_name: "Sam",
            last_name: null,
            city: null,
            language: "nl",
            marketing_opt_in: false,
            last_booking_date: lastBooking, // Date object, not a string
          },
        ],
      },
      { match: "FROM marketing_templates", rows: [tplWithTokens] },
      { match: "FROM email_suppressions", rows: [] },
    ]);

    await enqueueTriggeredEmails(deps, "payment_succeeded", { userId: 1, bookingId: 7 });

    expect(inserts).toHaveLength(1);
    const html = inserts[0]!.params[3] as string; // $4 = html
    // The CORRECT day (31), humanized — not the UTC-rolled-back 30th.
    expect(html).toContain(formatDate("2026-07-31", "nl"));
    expect(html).not.toContain("2026-07-30");
    expect(html).not.toMatch(/\d{4}-\d{2}-\d{2}/); // no raw ISO of any kind
  });

  it("renders last_name/city/last_booking_date as empty when the recipient row omits them", async () => {
    const tplWithTokens = {
      ...TRANSACTIONAL_TPL,
      body_md_nl: "Hoi {{first_name}} {{last_name}}, kom terug naar {{city}}.",
    };
    const { deps, inserts } = makeDeps([
      { match: "FROM automations", rows: [{ id: 9, template_id: "payment_ok" }] },
      {
        match: "FROM users WHERE user_id",
        rows: [{ user_id: 3, email: "o@test.com", first_name: "Otto", language: "nl", marketing_opt_in: false }],
      },
      { match: "FROM marketing_templates", rows: [tplWithTokens] },
      { match: "FROM email_suppressions", rows: [] },
    ]);

    await enqueueTriggeredEmails(deps, "payment_succeeded", { userId: 3, bookingId: 2 });

    expect(inserts).toHaveLength(1);
    const html = inserts[0]!.params[3] as string;
    expect(html).not.toContain("{{");
    expect(html).toContain("Hoi Otto, kom terug naar.");
  });

  it("skips a user with no email", async () => {
    const { deps, inserts } = makeDeps([
      { match: "FROM automations", rows: [{ id: 3, template_id: "payment_ok" }] },
      { match: "FROM users WHERE user_id", rows: [{ user_id: 2, email: null, first_name: "N", language: "nl", marketing_opt_in: true }] },
      { match: "FROM marketing_templates", rows: [TRANSACTIONAL_TPL] },
    ]);
    await enqueueTriggeredEmails(deps, "payment_succeeded", { userId: 2, bookingId: 1 });
    expect(inserts).toHaveLength(0);
  });
});

/* ── runAdhocEmailCampaign ─────────────────────────────────────────────── */

describe("runAdhocEmailCampaign", () => {
  it("renders per recipient in their own language and inserts one row each with run:<runId>:<userId> keys", async () => {
    const { deps, inserts } = makeDeps([
      { match: "FROM automations WHERE id", rows: [{ audience_id: 1, template_id: "summer_promo", channel: "email" }] },
      { match: "FROM marketing_templates", rows: [MARKETING_TPL] },
      { match: "FROM audiences WHERE id", rows: [{ filter_expr: {} }] },
      {
        match: "u.marketing_opt_in = true",
        rows: [
          { user_id: 10, email: "nl@test.com", first_name: "Noor", language: "nl", marketing_opt_in: true },
          { user_id: 11, email: "en@test.com", first_name: "Ed", language: "en", marketing_opt_in: true },
        ],
      },
    ]);

    const res = await runAdhocEmailCampaign(deps, 77, 5);
    expect(res.enqueued).toBe(2);
    expect(res.skipped).toBe(0);
    expect(res.runId).toBe(999);
    expect(inserts).toHaveLength(2);

    // dedupe keys carry the runId + userId
    expect(inserts[0]!.params).toContain("run:999:10");
    expect(inserts[1]!.params).toContain("run:999:11");
    // subjects rendered per language
    expect(inserts[0]!.params).toContain("Zomerdeal voor jou");
    expect(inserts[1]!.params).toContain("A summer deal for you");
  });

  it("passes last_name, city, and last_booking_date (humanized) through for adhoc recipients (spec §3)", async () => {
    const tplWithTokens = {
      ...MARKETING_TPL,
      body_md_nl: "Hoi {{first_name}} {{last_name}} uit {{city}}, laatste keer op {{last_booking_date}}.",
      body_md_en: "Hi {{first_name}} {{last_name}} from {{city}}, last time on {{last_booking_date}}.",
    };
    const { deps, inserts } = makeDeps([
      { match: "FROM automations WHERE id", rows: [{ audience_id: 1, template_id: "summer_promo", channel: "email" }] },
      { match: "FROM marketing_templates", rows: [tplWithTokens] },
      { match: "FROM audiences WHERE id", rows: [{ filter_expr: {} }] },
      {
        match: "u.marketing_opt_in = true",
        rows: [
          {
            user_id: 10,
            email: "nl@test.com",
            first_name: "Noor",
            last_name: "de Wit",
            city: "Rotterdam",
            language: "nl",
            marketing_opt_in: true,
            last_booking_date: "2026-06-15",
          },
        ],
      },
    ]);

    const res = await runAdhocEmailCampaign(deps, 77, 5);
    expect(res.enqueued).toBe(1);
    expect(inserts).toHaveLength(1);
    const html = inserts[0]!.params[3] as string; // $4 = html
    expect(html).toContain("Noor de Wit");
    expect(html).toContain("Rotterdam");
    expect(html).toContain(formatDate("2026-06-15", "nl"));
  });

  it("marks the campaign_run failed and rethrows if the template is missing", async () => {
    const { deps } = makeDeps([
      { match: "FROM automations WHERE id", rows: [{ audience_id: 1, template_id: "ghost", channel: "email" }] },
      { match: "FROM marketing_templates", rows: [] },
    ]);
    await expect(runAdhocEmailCampaign(deps, 77, null)).rejects.toThrow();
  });
});

/* ── scheduleMessage wiring (Task 6) ───────────────────────────────────── */

// Mocked so we can assert the exact-time-dispatch call without a real Cloud
// Tasks client; scheduleMessage itself is unit-tested in @novel/scheduling.
vi.mock("@novel/scheduling", () => ({ scheduleMessage: vi.fn() }));

describe("scheduleMessage wiring", () => {
  it("schedules the email task with the inserted row's id and scheduled_for when enqueueTriggeredEmails inserts a new row", async () => {
    const { scheduleMessage } = await import("@novel/scheduling");

    // Same fixture setup as the "enqueues one row with dedupe key ..." test
    // above — that's how this file's existing tests reach insertEmailMessage
    // indirectly (it isn't exported). makeDeps's INSERT INTO email_messages
    // branch always returns { id: inserts.length }, so the first insert here
    // is id 1.
    const { deps, inserts } = makeDeps([
      { match: "FROM automations", rows: [{ id: 42, template_id: "payment_ok" }] },
      { match: "FROM users WHERE user_id", rows: [{ user_id: 1, email: "u@test.com", first_name: "Sam", language: "en", marketing_opt_in: false }] },
      { match: "FROM marketing_templates", rows: [TRANSACTIONAL_TPL] },
      { match: "FROM email_suppressions", rows: [] },
    ]);

    // This mock is module-scoped for the whole file (no per-test isolation
    // like partner-confirm.test.ts's beforeEach), and earlier describe blocks
    // above also drive insertEmailMessage — clear its call history so this
    // assertion is about THIS call, not the file's cumulative call count.
    vi.mocked(scheduleMessage).mockClear();

    await enqueueTriggeredEmails(deps, "payment_succeeded", { userId: 1, bookingId: 7 });

    expect(inserts).toHaveLength(1);
    expect(scheduleMessage).toHaveBeenCalledTimes(1);
    expect(scheduleMessage).toHaveBeenCalledWith({
      channel: "email",
      messageId: 1,
      scheduledFor: expect.any(Date),
    });
  });
});

/* ── scheduleMessage wiring — push channel (Task 6 review fix) ───────────
 *
 * insertPushMessage (the push_messages INSERT) is not reachable through
 * makeDeps's shared fixture above — that fixture only special-cases
 * "INSERT INTO email_messages" and is depended on by 15+ existing tests in
 * this file, so it isn't touched here. Instead this uses the SAME standalone,
 * SQL-substring-routed mock-client technique as partner-confirm.test.ts's
 * mockTransaction (see the "INSERT INTO whatsapp_messages" branch there) —
 * a one-off `db.query` mock local to this test, not the shared fixture.
 */
describe("scheduleMessage wiring — push channel", () => {
  const PUSH_TPL = {
    template_key: "booking_confirmed_push",
    kind: "transactional",
    subject_nl: "Bevestigd {{first_name}}",
    subject_en: "Confirmed {{first_name}}",
    body_md_nl: "Hoi {{first_name}}, tot snel!",
    body_md_en: "Hi {{first_name}}, see you soon!",
    cta_label_nl: null,
    cta_label_en: null,
    cta_url: "https://novel-experience.com/booking",
    utm_campaign: null,
    status: "active",
  };

  /** Standalone db mock for enqueueTriggeredPush: automations -> users ->
   *  push_subscriptions -> marketing_templates -> INSERT INTO push_messages.
   *  `insertRows` lets the two tests below control whether the INSERT
   *  RETURNING id yields a real row (new insert) or none (ON CONFLICT DO
   *  NOTHING dedupe hit). */
  function makePushDeps(insertRows: Record<string, unknown>[]): EnqueueDeps {
    const query = vi.fn(async (sql: string, _params: unknown[] = []) => {
      if (sql.includes("FROM automations") && sql.includes("channel = 'push'")) {
        return { rows: [{ id: 77, template_id: PUSH_TPL.template_key }], rowCount: 1 };
      }
      if (sql.includes("FROM users WHERE user_id")) {
        return {
          rows: [{ user_id: 1, email: "u@test.com", first_name: "Sam", language: "en", marketing_opt_in: false }],
          rowCount: 1,
        };
      }
      if (sql.includes("FROM push_subscriptions")) {
        return { rows: [{ id: 501 }], rowCount: 1 };
      }
      if (sql.includes("FROM marketing_templates")) {
        return { rows: [PUSH_TPL], rowCount: 1 };
      }
      if (sql.includes("INSERT INTO push_messages")) {
        return { rows: insertRows, rowCount: insertRows.length };
      }
      return { rows: [], rowCount: 0 };
    });
    return {
      db: { query } as unknown as EnqueueDeps["db"],
      unsubscribeSecret: "test-secret",
      apiBaseUrl: "https://api.example.com",
    };
  }

  it("schedules the push task with the inserted row's id and scheduled_for when enqueueTriggeredPush inserts a new row", async () => {
    const { scheduleMessage } = await import("@novel/scheduling");
    vi.mocked(scheduleMessage).mockClear();

    const deps = makePushDeps([{ id: 55 }]);

    const res = await enqueueTriggeredPush(deps, "booking_confirmed", { userId: 1, bookingId: 7 });

    expect(res.enqueued).toBe(1);
    expect(scheduleMessage).toHaveBeenCalledTimes(1);
    expect(scheduleMessage).toHaveBeenCalledWith({
      channel: "push",
      messageId: 55,
      scheduledFor: expect.any(Date),
    });
  });

  it("does not call scheduleMessage when the push insert is a no-op (ON CONFLICT DO NOTHING dedupe hit)", async () => {
    const { scheduleMessage } = await import("@novel/scheduling");
    vi.mocked(scheduleMessage).mockClear();

    const deps = makePushDeps([]); // RETURNING id yields no row → dedupe_key conflict

    const res = await enqueueTriggeredPush(deps, "booking_confirmed", { userId: 1, bookingId: 7 });

    expect(res.enqueued).toBe(0);
    expect(scheduleMessage).not.toHaveBeenCalled();
  });
});
