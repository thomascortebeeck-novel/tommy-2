/**
 * Task 6 (marketing-email-core): email enqueue pipeline — integration tests
 * against real Postgres. Proves the parts a fake pool cannot: real ON CONFLICT
 * (dedupe_key) idempotency, the real audience SQL, and the real per-recipient
 * INSERTs into email_messages.
 *
 * Gated by RUN_DB_TESTS=1 (same idiom as marketing-audience-filter.integration):
 *
 *   pnpm db:up && pnpm db:seed
 *   RUN_DB_TESTS=1 pnpm -C services/api test -- marketing-enqueue.integration
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { closePool, getPool, query } from "@novel/db";
import {
  runAdhocEmailCampaign,
  enqueueForRun,
  enqueueTriggeredEmails,
  enqueueTriggeredPush,
  type EnqueueDeps,
} from "../lib/marketing/enqueue.js";
import { formatDate } from "../lib/marketing/email-templates.js";

const RUN_DB_TESTS = process.env["RUN_DB_TESTS"] === "1";

const here = dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = resolve(here, "../db/schema.sql");

let seq = 0;
function tag(label: string): string {
  seq += 1;
  return `mk-enq-${label}-${Date.now()}-${seq}`;
}

function deps(): EnqueueDeps {
  return { db: getPool(), unsubscribeSecret: "integration-secret", apiBaseUrl: "https://api.example.com" };
}

async function createUser(
  label: string,
  opts: { lang?: "nl" | "en"; optIn?: boolean } = {},
): Promise<{ userId: number; email: string }> {
  const uid = tag(label);
  const email = `${uid}@example.com`;
  const { rows } = await query<{ user_id: number }>(
    `INSERT INTO users (firebase_uid, email, first_name, language, marketing_opt_in)
     VALUES ($1, $2, 'Test', $3, $4) RETURNING user_id`,
    [uid, email, opts.lang ?? "nl", opts.optIn ?? true],
  );
  return { userId: rows[0]!.user_id, email };
}

async function createTemplate(
  kind: "marketing" | "transactional",
  body?: { nl: string; en: string },
): Promise<string> {
  const key = tag(`tpl-${kind}`);
  await query(
    `INSERT INTO marketing_templates
       (template_key, kind, name, subject_nl, subject_en, body_md_nl, body_md_en)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      key,
      kind,
      `tpl ${key}`,
      "NL onderwerp voor {{first_name}}",
      "EN subject for {{first_name}}",
      body?.nl ?? "Hoi {{first_name}}",
      body?.en ?? "Hi {{first_name}}",
    ],
  );
  return key;
}

async function createBooking(userId: number): Promise<number> {
  const { rows } = await query<{ booking_id: number }>(
    `INSERT INTO bookings (user_id, type, group_size, budget_tier, date, language, status)
     VALUES ($1, 'single', 2, 2, '2026-08-01', 'nl', 'queued') RETURNING booking_id`,
    [userId],
  );
  return rows[0]!.booking_id;
}

async function createAudience(filterExpr: Record<string, unknown>): Promise<number> {
  const { rows } = await query<{ id: number }>(
    `INSERT INTO audiences (name, filter_expr) VALUES ($1, $2) RETURNING id`,
    [tag("aud"), JSON.stringify(filterExpr)],
  );
  return rows[0]!.id;
}

async function createAdhocAutomation(templateKey: string, audienceId: number): Promise<number> {
  const { rows } = await query<{ id: number }>(
    `INSERT INTO automations (name, kind, audience_id, channel, template_id, status)
     VALUES ($1, 'adhoc', $2, 'email', $3, 'active') RETURNING id`,
    [tag("auto-adhoc"), audienceId, templateKey],
  );
  return rows[0]!.id;
}

async function createTriggeredAutomation(
  templateKey: string,
  triggerEvent: string,
): Promise<number> {
  const { rows } = await query<{ id: number }>(
    `INSERT INTO automations (name, kind, trigger_event, channel, template_id, status)
     VALUES ($1, 'triggered', $2, 'email', $3, 'active') RETURNING id`,
    [tag("auto-trig"), triggerEvent, templateKey],
  );
  return rows[0]!.id;
}

/* ── push fixtures (Task 6, spec §7) ───────────────────────────────────── */

async function createPushTemplate(kind: "marketing" | "transactional"): Promise<string> {
  const key = tag(`ptpl-${kind}`);
  await query(
    `INSERT INTO marketing_templates
       (template_key, channel, kind, name, subject_nl, subject_en, body_md_nl, body_md_en, cta_url, status)
     VALUES ($1, 'push', $2, $3, $4, $5, $6, $7, $8, 'active')`,
    [
      key,
      kind,
      `ptpl ${key}`,
      "Bevestigd {{first_name}}",
      "Confirmed {{first_name}}",
      "Hoi {{first_name}}, **tot snel**!",
      "Hi {{first_name}}, **see you soon**!",
      "https://novel-experience.com/booking",
    ],
  );
  return key;
}

async function createTriggeredPushAutomation(
  templateKey: string,
  triggerEvent: string,
): Promise<number> {
  const { rows } = await query<{ id: number }>(
    `INSERT INTO automations (name, kind, trigger_event, channel, template_id, status)
     VALUES ($1, 'triggered', $2, 'push', $3, 'active') RETURNING id`,
    [tag("pauto-trig"), triggerEvent, templateKey],
  );
  return rows[0]!.id;
}

async function createAdhocPushAutomation(templateKey: string, audienceId: number): Promise<number> {
  const { rows } = await query<{ id: number }>(
    `INSERT INTO automations (name, kind, audience_id, channel, template_id, status)
     VALUES ($1, 'adhoc', $2, 'push', $3, 'active') RETURNING id`,
    [tag("pauto-adhoc"), audienceId, templateKey],
  );
  return rows[0]!.id;
}

/** Add one ACTIVE (revoked_at IS NULL) device token for a user; returns its id. */
async function addPushSub(userId: number): Promise<number> {
  const { rows } = await query<{ id: number }>(
    `INSERT INTO push_subscriptions (user_id, fcm_token) VALUES ($1, $2) RETURNING id`,
    [userId, tag("fcm")],
  );
  return rows[0]!.id;
}

interface PushRow {
  user_id: number;
  subscription_id: number;
  title: string;
  body: string;
  kind: string;
  deep_link: string | null;
  dedupe_key: string;
  delivery_status: string;
}

async function pushMessagesForAuto(autoId: number, userId: number): Promise<PushRow[]> {
  const { rows } = await query<PushRow>(
    `SELECT user_id, subscription_id, title, body, kind, deep_link, dedupe_key, delivery_status
       FROM push_messages WHERE automation_id = $1 AND user_id = $2 ORDER BY subscription_id`,
    [autoId, userId],
  );
  return rows;
}

async function pushMessagesForRun(runId: number): Promise<PushRow[]> {
  const { rows } = await query<PushRow>(
    `SELECT user_id, subscription_id, title, body, kind, deep_link, dedupe_key, delivery_status
       FROM push_messages WHERE campaign_run_id = $1 ORDER BY subscription_id`,
    [runId],
  );
  return rows;
}

async function messagesForRun(runId: number): Promise<
  { user_id: number; subject: string; kind: string; dedupe_key: string; delivery_status: string }[]
> {
  const { rows } = await query<{
    user_id: number;
    subject: string;
    kind: string;
    dedupe_key: string;
    delivery_status: string;
  }>(
    `SELECT user_id, subject, kind, dedupe_key, delivery_status
       FROM email_messages WHERE campaign_run_id = $1 ORDER BY user_id`,
    [runId],
  );
  return rows;
}

describe.skipIf(!RUN_DB_TESTS)("Email enqueue pipeline (real Postgres)", () => {
  beforeAll(async () => {
    if (!process.env["DATABASE_URL"]) {
      process.env["DATABASE_URL"] = "postgres://novel:novel@localhost:5432/novel";
    }
    const ddl = readFileSync(SCHEMA_PATH, "utf8");
    await getPool().query(ddl);
  }, 30_000);

  afterAll(async () => {
    await closePool();
  });

  // ── ad hoc: 2 opt-in users → 2 pending rows, per-language subject, run done ──
  it("ad hoc run with 2 opt-in users enqueues 2 pending rows (per-language subject) + a done run", async () => {
    // Capture the scope window BEFORE seeding so createdAfter isolates to exactly
    // this test's two users (the shared local DB has unrelated rows).
    const scopeStart = new Date().toISOString();
    const nlUser = await createUser("adhoc-nl", { lang: "nl" });
    const enUser = await createUser("adhoc-en", { lang: "en" });
    const tpl = await createTemplate("marketing");
    const audienceId = await createAudience({ createdAfter: scopeStart });
    const automationId = await createAdhocAutomation(tpl, audienceId);

    const res = await runAdhocEmailCampaign(deps(), automationId, null);
    expect(res.enqueued).toBe(2);
    expect(res.skipped).toBe(0);

    const rows = await messagesForRun(res.runId);
    expect(rows).toHaveLength(2);
    for (const r of rows) {
      expect(r.delivery_status).toBe("pending");
      expect(r.kind).toBe("marketing");
    }
    const nlRow = rows.find((r) => r.user_id === nlUser.userId)!;
    const enRow = rows.find((r) => r.user_id === enUser.userId)!;
    expect(nlRow.subject).toContain("NL onderwerp");
    expect(enRow.subject).toContain("EN subject");
    expect(nlRow.dedupe_key).toBe(`run:${res.runId}:${nlUser.userId}`);

    const { rows: runRows } = await query<{ run_status: string; recipient_count: number }>(
      `SELECT run_status, recipient_count FROM campaign_runs WHERE id = $1`,
      [res.runId],
    );
    expect(runRows[0]!.run_status).toBe("done");
    expect(runRows[0]!.recipient_count).toBe(2);
  });

  // ── ad hoc dedupe: re-enqueuing the SAME run is idempotent (still 2 rows) ──
  it("re-running the enqueue for the SAME run is idempotent (ON CONFLICT DO NOTHING)", async () => {
    const scopeStart = new Date().toISOString();
    await createUser("dedupe-a");
    await createUser("dedupe-b");
    const tpl = await createTemplate("marketing");
    const audienceId = await createAudience({ createdAfter: scopeStart });
    const automationId = await createAdhocAutomation(tpl, audienceId);

    const first = await runAdhocEmailCampaign(deps(), automationId, null);
    expect(first.enqueued).toBe(2);

    // Re-enqueue for the SAME run id → every dedupe_key already exists.
    const again = await enqueueForRun(deps(), first.runId, automationId);
    expect(again.enqueued).toBe(0);
    expect(again.skipped).toBe(2);

    const rows = await messagesForRun(first.runId);
    expect(rows).toHaveLength(2);
  });

  // ── triggered: payment_succeeded → 1 row; firing twice for same booking → 1 ──
  it("triggered payment_succeeded enqueues 1 row and is idempotent per booking (double-fire → 1 row)", async () => {
    const user = await createUser("trig-pay");
    // email_messages.booking_id has an FK to bookings — use a real booking id.
    const bookingId = await createBooking(user.userId);
    const tpl = await createTemplate("transactional");
    const automationId = await createTriggeredAutomation(tpl, "payment_succeeded");

    await enqueueTriggeredEmails(deps(), "payment_succeeded", { userId: user.userId, bookingId });
    await enqueueTriggeredEmails(deps(), "payment_succeeded", { userId: user.userId, bookingId });

    const { rows } = await query<{ dedupe_key: string }>(
      `SELECT dedupe_key FROM email_messages WHERE automation_id = $1 AND user_id = $2`,
      [automationId, user.userId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.dedupe_key).toBe(`trig:${automationId}:payment_succeeded:${bookingId}`);
  });

  // ── triggered: marketing template + user opted OUT → 0 rows ──
  it("triggered marketing template does NOT enqueue for a user with marketing_opt_in=false", async () => {
    const user = await createUser("trig-optout", { optIn: false });
    const tpl = await createTemplate("marketing");
    const automationId = await createTriggeredAutomation(tpl, "account_created");

    await enqueueTriggeredEmails(deps(), "account_created", { userId: user.userId });

    const { rows } = await query(
      `SELECT id FROM email_messages WHERE automation_id = $1 AND user_id = $2`,
      [automationId, user.userId],
    );
    expect(rows).toHaveLength(0);
  });

  // ── expanded tokens (spec §3): last_name/city/last_booking_date fetched + humanized ──
  it("enqueue supplies last_name, city, and last_booking_date (humanized, never raw ISO) per recipient", async () => {
    const user = await createUser("trig-tokens", { lang: "nl" });
    await query(`UPDATE users SET last_name = $1, city = $2 WHERE user_id = $3`, [
      "Janssens",
      "Gent",
      user.userId,
    ]);
    await createBooking(user.userId); // date '2026-08-01' (see helper above)
    const tpl = await createTemplate("transactional", {
      nl: "Hoi {{first_name}} {{last_name}} uit {{city}}, laatste keer op {{last_booking_date}}.",
      en: "Hi {{first_name}} {{last_name}} from {{city}}, last time on {{last_booking_date}}.",
    });
    const automationId = await createTriggeredAutomation(tpl, "account_created");

    await enqueueTriggeredEmails(deps(), "account_created", { userId: user.userId });

    const { rows } = await query<{ html: string }>(
      `SELECT html FROM email_messages WHERE automation_id = $1 AND user_id = $2`,
      [automationId, user.userId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.html).toContain("Janssens");
    expect(rows[0]!.html).toContain("Gent");
    expect(rows[0]!.html).toContain(formatDate("2026-08-01", "nl"));
    expect(rows[0]!.html).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  /* ── web push (Task 6, spec §7) ──────────────────────────────────────── */

  // triggered push: one push_message per ACTIVE device; double-fire → dedupe.
  it("triggered push enqueues one row per active subscription and is idempotent (double-fire → no new rows)", async () => {
    const user = await createUser("ptrig", { lang: "en" });
    const bookingId = await createBooking(user.userId);
    const sub1 = await addPushSub(user.userId);
    const sub2 = await addPushSub(user.userId);
    const tpl = await createPushTemplate("transactional");
    // Isolation (shared test DB): a triggered enqueue fans out to EVERY active
    // matching automation, so leftover active push automations from prior runs
    // would inflate the returned `enqueued` total. Archive them first so the
    // total reflects only this test's automation. Archive, never delete (§24.2).
    await query(
      `UPDATE automations SET status = 'archived'
         WHERE channel = 'push' AND trigger_event = 'booking_confirmed' AND status = 'active'`,
    );
    const autoId = await createTriggeredPushAutomation(tpl, "booking_confirmed");

    const first = await enqueueTriggeredPush(deps(), "booking_confirmed", {
      userId: user.userId,
      bookingId,
    });
    expect(first.enqueued).toBe(2);

    const rows = await pushMessagesForAuto(autoId, user.userId);
    expect(rows).toHaveLength(2);
    for (const r of rows) {
      expect(r.title).toContain("Confirmed"); // EN subject → title
      expect(r.body).toContain("see you soon"); // body_md → body, markdown stripped
      expect(r.body).not.toContain("**");
      expect(r.deep_link).toBe("https://novel-experience.com/booking");
      expect(r.kind).toBe("transactional");
      expect(r.delivery_status).toBe("pending");
    }
    // distinct dedupe_key per (trigger, user, subscription, automation)
    expect(rows.map((r) => r.dedupe_key).sort()).toEqual(
      [
        `trig:booking_confirmed:${user.userId}:${sub1}:${autoId}`,
        `trig:booking_confirmed:${user.userId}:${sub2}:${autoId}`,
      ].sort(),
    );

    // Double-fire (e.g. a re-processed webhook) → ON CONFLICT DO NOTHING, no dupes.
    const again = await enqueueTriggeredPush(deps(), "booking_confirmed", {
      userId: user.userId,
      bookingId,
    });
    expect(again.enqueued).toBe(0);
    expect(await pushMessagesForAuto(autoId, user.userId)).toHaveLength(2);
  });

  // triggered push: a user with no ACTIVE subscription (a revoked one does not count) → 0 rows.
  it("triggered push enqueues 0 rows when the user has no active subscription", async () => {
    const user = await createUser("pnosub");
    const bookingId = await createBooking(user.userId);
    const revoked = await addPushSub(user.userId);
    await query(`UPDATE push_subscriptions SET revoked_at = now() WHERE id = $1`, [revoked]);
    const tpl = await createPushTemplate("transactional");
    const autoId = await createTriggeredPushAutomation(tpl, "booking_confirmed");

    const res = await enqueueTriggeredPush(deps(), "booking_confirmed", {
      userId: user.userId,
      bookingId,
    });
    expect(res.enqueued).toBe(0);
    expect(await pushMessagesForAuto(autoId, user.userId)).toHaveLength(0);
  });

  // adhoc marketing push: fans ONLY to opted-in users' active subscriptions.
  it("adhoc marketing push run enqueues only to opted-in users' active subscriptions", async () => {
    const scopeStart = new Date().toISOString();
    const optIn = await createUser("padhoc-in", { optIn: true });
    const optOut = await createUser("padhoc-out", { optIn: false });
    const subIn = await addPushSub(optIn.userId);
    await addPushSub(optOut.userId); // opted-OUT user, WITH a device → must be skipped
    const tpl = await createPushTemplate("marketing");
    const audienceId = await createAudience({ createdAfter: scopeStart });
    const autoId = await createAdhocPushAutomation(tpl, audienceId);

    const res = await runAdhocEmailCampaign(deps(), autoId, null);
    expect(res.enqueued).toBe(1);

    const rows = await pushMessagesForRun(res.runId);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.user_id).toBe(optIn.userId);
    expect(rows[0]!.kind).toBe("marketing");
    expect(rows[0]!.dedupe_key).toBe(`run:${res.runId}:${subIn}`);
  });
});
