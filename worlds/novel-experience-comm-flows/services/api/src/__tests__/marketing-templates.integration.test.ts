/**
 * Task 9 (marketing-email-core): template test-send idempotency + overview
 * aggregation — integration tests against real Postgres.
 *
 * Proves the parts a fake pool cannot: the real ON CONFLICT (dedupe_key) on a
 * repeated test-send nonce, and the real COUNT(DISTINCT provider_message_id)
 * FILTER aggregation behind GET /admin/overview (so 3 clicks on one message
 * count as clicked=1).
 *
 * Gated by RUN_DB_TESTS=1 (same idiom as marketing-audience-filter.integration):
 *
 *   pnpm db:up && pnpm db:seed
 *   RUN_DB_TESTS=1 pnpm -C services/api test -- marketing-templates.integration
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import { closePool, getPool, query } from "@novel/db";
import { createApp, type AppDeps } from "../app.js";
import { enqueueTriggeredEmails, type EnqueueDeps } from "../lib/marketing-enqueue.js";

function enqueueDeps(): EnqueueDeps {
  return { db: getPool(), unsubscribeSecret: "integration-secret", apiBaseUrl: "https://api.example.com" };
}

const RUN_DB_TESTS = process.env["RUN_DB_TESTS"] === "1";

const here = dirname(fileURLToPath(import.meta.url));
const SCHEMA_PATH = resolve(here, "../db/schema.sql");

let seq = 0;
function tag(label: string): string {
  seq += 1;
  return `mk-tpl-${label}-${Date.now()}-${seq}`;
}
/** template_key must match ^[a-z0-9_]{3,60}$ — no dashes. */
function templateKey(label: string): string {
  seq += 1;
  return `mktpl_${label}_${Date.now()}_${seq}`.toLowerCase().replace(/[^a-z0-9_]/g, "_");
}

function makeApp(): ReturnType<typeof createApp> {
  const deps: AppDeps = {
    verifyToken: async () => ({ uid: "admin-uid" }),
    dispatch: () => {},
    adminUids: ["admin-uid"],
  };
  return createApp(deps);
}
const AUTH = { Authorization: "Bearer tok" };

async function ensureAdminUser(): Promise<{ userId: number; email: string }> {
  const email = "admin-uid@novel.test";
  const { rows } = await query<{ user_id: number }>(
    `INSERT INTO users (firebase_uid, email, language, marketing_opt_in)
     VALUES ('admin-uid', $1, 'nl', true)
     ON CONFLICT (firebase_uid) DO UPDATE SET email = EXCLUDED.email
     RETURNING user_id`,
    [email],
  );
  return { userId: rows[0]!.user_id, email };
}

async function createTemplate(
  status: "draft" | "active" | "archived" = "active",
  kind: "marketing" | "transactional" = "transactional",
): Promise<{ id: number; key: string }> {
  const key = templateKey("k");
  const { rows } = await query<{ id: number }>(
    `INSERT INTO marketing_templates
       (template_key, kind, name, subject_nl, subject_en, body_md_nl, body_md_en, status)
     VALUES ($1, $2, $3, 'NL {{first_name}}', 'EN {{first_name}}', 'Hoi {{first_name}}', 'Hi {{first_name}}', $4)
     RETURNING id`,
    [key, kind, `tpl ${key}`, status],
  );
  return { id: rows[0]!.id, key };
}

/** Insert a "sent" email_messages row carrying a provider_message_id (needed for
 *  the email_events join) for a template and/or campaign run. */
async function seedMessage(opts: {
  templateKey?: string;
  campaignRunId?: number;
  providerMessageId: string;
  userId: number;
  deliveryStatus?: string;
}): Promise<void> {
  await query(
    `INSERT INTO email_messages
       (user_id, to_email, subject, html, kind, template_key, campaign_run_id,
        dedupe_key, provider_message_id, delivery_status)
     VALUES ($1, $2, 'sub', '<p>x</p>', 'marketing', $3, $4, $5, $6, $7)`,
    [
      opts.userId,
      `${tag("to")}@example.com`,
      opts.templateKey ?? null,
      opts.campaignRunId ?? null,
      tag("dedupe"),
      opts.providerMessageId,
      opts.deliveryStatus ?? "sent",
    ],
  );
}

async function seedEvent(providerMessageId: string, eventType: string): Promise<void> {
  await query(
    `INSERT INTO email_events (provider_event_id, provider_message_id, event_type, occurred_at)
     VALUES ($1, $2, $3, now())`,
    [tag("ev"), providerMessageId, eventType],
  );
}

/** Create an active marketing template carrying a specific utm_campaign (the join
 *  key the overview uses to attribute conversions). */
async function createTemplateWithCampaign(utmCampaign: string): Promise<{ id: number; key: string }> {
  const key = templateKey("cv");
  const { rows } = await query<{ id: number }>(
    `INSERT INTO marketing_templates
       (template_key, kind, name, subject_nl, subject_en, body_md_nl, body_md_en, status, utm_campaign)
     VALUES ($1, 'marketing', $2, 'NL', 'EN', 'Hoi', 'Hi', 'active', $3)
     RETURNING id`,
    [key, `tpl ${key}`, utmCampaign],
  );
  return { id: rows[0]!.id, key };
}

/** Insert a first-party conversions row for a campaign (provider_ref is UNIQUE, so
 *  each seed gets a fresh one). */
async function seedConversion(
  utmCampaign: string,
  amountEur: number,
  goal: string = "purchase",
): Promise<void> {
  await query(
    `INSERT INTO conversions (goal, amount_eur, currency, utm_campaign, provider_ref)
     VALUES ($1, $2, 'EUR', $3, $4)`,
    [goal, amountEur, utmCampaign, tag("conv")],
  );
}

describe.skipIf(!RUN_DB_TESTS)("Marketing templates: test-send + overview (real Postgres)", () => {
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

  // ── test-send: repeating the same nonce is idempotent (ON CONFLICT) ──────────
  it("test-send enqueues ONE row to the admin's own email; repeating the nonce keeps it at 1", async () => {
    const app = makeApp();
    const admin = await ensureAdminUser();
    const tpl = await createTemplate("active");
    const nonce = "n1";

    const first = await request(app).post(`/admin/templates/${tpl.id}/test-send`).set(AUTH).send({ nonce });
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ enqueued: true });

    const again = await request(app).post(`/admin/templates/${tpl.id}/test-send`).set(AUTH).send({ nonce });
    expect(again.status).toBe(200);

    const dedupeKey = `test:${tpl.key}:${admin.userId}:${nonce}`;
    const { rows } = await query<{ to_email: string }>(
      `SELECT to_email FROM email_messages WHERE dedupe_key = $1`,
      [dedupeKey],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.to_email).toBe(admin.email);
  });

  it("test-send on an archived template is rejected with 400", async () => {
    const app = makeApp();
    await ensureAdminUser();
    const tpl = await createTemplate("archived");
    const res = await request(app).post(`/admin/templates/${tpl.id}/test-send`).set(AUTH).send({ nonce: "n1" });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("template_archived");
  });

  // ── overview: per-template counts sourced from the REAL pipeline shape ───────
  // The worker sets delivery_status at dispatch WITHOUT ever writing a 'sent'
  // email_events row (that only exists if Resend's webhook fires — never in
  // capture/dev/CI). So `sent` MUST come from delivery_status, and this test
  // seeds NO 'sent' events to prove it counts anyway. Engagement (clicks) still
  // dedups by DISTINCT provider_message_id.
  it("overview counts sent from delivery_status (no 'sent' events): 2 sent, 1 delivered, 1 clicked (3 clicks → 1)", async () => {
    const app = makeApp();
    const admin = await ensureAdminUser();
    const tpl = await createTemplate("active");
    const pm1 = tag("pm1");
    const pm2 = tag("pm2");

    // pm1 advanced to 'delivered', pm2 still 'sent' — both count as sent.
    await seedMessage({ templateKey: tpl.key, providerMessageId: pm1, userId: admin.userId, deliveryStatus: "delivered" });
    await seedMessage({ templateKey: tpl.key, providerMessageId: pm2, userId: admin.userId, deliveryStatus: "sent" });
    // NO 'sent' events. 1 delivered (pm1), 3 clicks all on pm1.
    await seedEvent(pm1, "delivered");
    await seedEvent(pm1, "clicked");
    await seedEvent(pm1, "clicked");
    await seedEvent(pm1, "clicked");

    const res = await request(app).get("/admin/overview").set(AUTH);
    expect(res.status).toBe(200);

    const row = res.body.templates.find((t: { template_key: string }) => t.template_key === tpl.key);
    expect(row, "seeded template missing from overview").toBeDefined();
    expect(row.sent).toBe(2); // from delivery_status, despite zero 'sent' events
    expect(row.delivered).toBe(1);
    expect(row.clicked).toBe(1); // 3 click events, one distinct message
    expect(row.queued).toBe(0);
    expect(row.bounced).toBe(0);
  });

  // ── overview: conversions-per-campaign (Phase 2, Task 9) ─────────────────────
  // Each template row gains conversions (COUNT) + conversion_value (SUM amount_eur)
  // for goal='purchase' matched by conversions.utm_campaign = template.utm_campaign.
  // The conversions must be aggregated in a subquery keyed by utm_campaign so the
  // 1:1 LEFT JOIN cannot multiply the existing per-message send/open counts.
  it("overview attributes purchase conversions per campaign without inflating send counts", async () => {
    const app = makeApp();
    const admin = await ensureAdminUser();
    const campaign = tag("camp"); // unique so other rows can't leak in
    const tpl = await createTemplateWithCampaign(campaign);

    // 3 sent messages for this template (sent counted from delivery_status).
    await seedMessage({ templateKey: tpl.key, providerMessageId: tag("cpm1"), userId: admin.userId, deliveryStatus: "sent" });
    await seedMessage({ templateKey: tpl.key, providerMessageId: tag("cpm2"), userId: admin.userId, deliveryStatus: "sent" });
    await seedMessage({ templateKey: tpl.key, providerMessageId: tag("cpm3"), userId: admin.userId, deliveryStatus: "delivered" });

    // 2 purchase conversions on the SAME campaign; a non-purchase one must not count.
    await seedConversion(campaign, 49.0);
    await seedConversion(campaign, 29.5);
    await seedConversion(campaign, 100.0, "signup");

    const res = await request(app).get("/admin/overview").set(AUTH);
    expect(res.status).toBe(200);

    const row = res.body.templates.find((t: { template_key: string }) => t.template_key === tpl.key);
    expect(row, "seeded template missing from overview").toBeDefined();
    expect(row.conversions).toBe(2); // only goal='purchase'
    expect(row.conversion_value).toBe(78.5); // 49.00 + 29.50
    // Blow-up guard: the conversions join is 1:1 per utm_campaign, so a template
    // with 3 sends AND 2 conversions still reports 3 sends, never 3×2.
    expect(row.sent).toBe(3);
  });

  it("overview reports 0 conversions / 0 value for a template with no matching campaign", async () => {
    const app = makeApp();
    await ensureAdminUser();
    const tpl = await createTemplateWithCampaign(tag("nocamp"));

    const res = await request(app).get("/admin/overview").set(AUTH);
    expect(res.status).toBe(200);

    const row = res.body.templates.find((t: { template_key: string }) => t.template_key === tpl.key);
    expect(row, "seeded template missing from overview").toBeDefined();
    expect(row.conversions).toBe(0);
    expect(row.conversion_value).toBe(0);
  });

  // ── overview: per-run counts ─────────────────────────────────────────────────
  it("overview aggregates per campaign run (sent=2, delivered=1, clicked=1)", async () => {
    const app = makeApp();
    const admin = await ensureAdminUser();
    const tpl = await createTemplate("active");

    const autoRes = await query<{ id: number }>(
      `INSERT INTO automations (name, kind, audience_id, channel, template_id, status)
       VALUES ($1, 'adhoc', NULL, 'email', $2, 'active') RETURNING id`,
      [tag("auto"), tpl.key],
    );
    const automationId = autoRes.rows[0]!.id;
    const runRes = await query<{ id: number }>(
      `INSERT INTO campaign_runs (automation_id, recipient_count, run_status)
       VALUES ($1, 2, 'done') RETURNING id`,
      [automationId],
    );
    const runId = runRes.rows[0]!.id;

    const pm1 = tag("rpm1");
    const pm2 = tag("rpm2");
    // Same real shape: sent from delivery_status, no 'sent' events seeded.
    await seedMessage({ campaignRunId: runId, providerMessageId: pm1, userId: admin.userId, deliveryStatus: "delivered" });
    await seedMessage({ campaignRunId: runId, providerMessageId: pm2, userId: admin.userId, deliveryStatus: "sent" });
    await seedEvent(pm1, "delivered");
    await seedEvent(pm1, "clicked");
    await seedEvent(pm1, "clicked");

    const res = await request(app).get("/admin/overview").set(AUTH);
    expect(res.status).toBe(200);

    const run = res.body.runs.find((r: { id: number }) => r.id === runId);
    expect(run, "seeded run missing from overview").toBeDefined();
    expect(run.automationName).toBeDefined();
    expect(run.recipientCount).toBe(2);
    expect(run.runStatus).toBe("done");
    expect(run.sent).toBe(2); // from delivery_status, despite zero 'sent' events
    expect(run.delivered).toBe(1);
    expect(run.clicked).toBe(1);
  });

  // ── archived templates never send: run path rejects before any run row ───────
  it("POST /automations/:id/run with an archived template → 400, no campaign_run, no email_messages", async () => {
    const app = makeApp();
    await ensureAdminUser();
    const tpl = await createTemplate("archived");

    const audRes = await query<{ id: number }>(
      `INSERT INTO audiences (name, filter_expr) VALUES ($1, '{}') RETURNING id`,
      [tag("aud")],
    );
    const autoRes = await query<{ id: number }>(
      `INSERT INTO automations (name, kind, audience_id, channel, template_id, status)
       VALUES ($1, 'adhoc', $2, 'email', $3, 'active') RETURNING id`,
      [tag("auto"), audRes.rows[0]!.id, tpl.key],
    );
    const automationId = autoRes.rows[0]!.id;

    const res = await request(app).post(`/admin/automations/${automationId}/run`).set(AUTH);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("template_archived");

    const runs = await query(`SELECT id FROM campaign_runs WHERE automation_id = $1`, [automationId]);
    expect(runs.rows).toHaveLength(0);
    const msgs = await query(`SELECT id FROM email_messages WHERE template_key = $1`, [tpl.key]);
    expect(msgs.rows).toHaveLength(0);
  });

  // ── archived templates never send: triggered lifecycle enqueue is a no-op ────
  it("enqueueTriggeredEmails with an archived template enqueues 0 rows", async () => {
    const user = await ensureAdminUser();
    const tpl = await createTemplate("archived", "marketing");
    const autoRes = await query<{ id: number }>(
      `INSERT INTO automations (name, kind, trigger_event, channel, template_id, status)
       VALUES ($1, 'triggered', 'account_created', 'email', $2, 'active') RETURNING id`,
      [tag("trig"), tpl.key],
    );
    const automationId = autoRes.rows[0]!.id;

    await enqueueTriggeredEmails(enqueueDeps(), "account_created", { userId: user.userId });

    const { rows } = await query(
      `SELECT id FROM email_messages WHERE automation_id = $1 AND user_id = $2`,
      [automationId, user.userId],
    );
    expect(rows).toHaveLength(0);
  });
});
