/**
 * Task 6 (marketing-email-core, spec §3.2 / §4.4): the email ENQUEUE pipeline.
 *
 * Two entry points, both of which only ever INSERT rows into email_messages
 * (the outbox queue). NOTHING is transmitted here — dispatch/send is Task 7
 * (worker), capture-gated. Idempotency is a UNIQUE dedupe_key + ON CONFLICT
 * DO NOTHING, so a double-fire (Stripe retry, signup re-hit, escalation replay)
 * can never enqueue a recipient twice.
 *
 *   runAdhocEmailCampaign   — admin broadcast. Resolves an audience segment
 *                             (buildAudienceFilter, which forces marketing_opt_in
 *                             + excludes active suppressions), renders per
 *                             recipient, bulk-inserts, and owns the campaign_runs
 *                             row lifecycle (running → done|failed).
 *   enqueueTriggeredEmails  — lifecycle event → ONE user. NON-THROWING: every
 *                             failure is caught + logged so it can never break
 *                             the webhook / signup / confirmation path it hangs
 *                             off. Applies the per-kind consent/suppression rules
 *                             itself (the triggered path has no audience builder).
 *
 * Dedupe-key formats (spec §3.2, verbatim):
 *   triggered  trig:<automationId>:<triggerEvent>:<bookingId ?? "u"+userId>
 *   ad hoc     run:<runId>:<userId>
 */
import { getPool, pushSubscriptions } from "@novel/db";
import { scheduleMessage } from "@novel/scheduling";
import { assertAudienceSendAllowed, assertOutboundAllowed } from "@novel/shared";
import { buildAudienceFilter } from "./audience-filter.js";
import { renderMarketingEmail, type MarketingTemplateRow } from "./email.js";
import { renderPush, type RenderedPush } from "./push.js";
import { makeUnsubscribeToken } from "../unsubscribe.js";
import { formatDate } from "./email-templates.js";

/** Minimal pool surface used here — satisfied by pg.Pool (getPool()). */
export type EnqueueDb = ReturnType<typeof getPool>;

export interface EnqueueDeps {
  db: EnqueueDb;
  unsubscribeSecret: string;
  apiBaseUrl: string;
}

export type TriggerEvent = "account_created" | "payment_succeeded" | "booking_confirmed";

interface RecipientRow {
  user_id: number;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  city: string | null;
  language: string;
  marketing_opt_in: boolean;
  /** MAX(bookings.date) for this user, or null when the user has no bookings.
   *  Typed `string` (matches every other DATE column read in this codebase,
   *  e.g. partner-confirm.ts's `booking.date`) but node-postgres actually
   *  hands back a `Date` at runtime (no OID 1082 type parser registered) —
   *  toIsoDate() below normalizes either shape. Humanized via formatDate
   *  before it reaches the renderer, same as bookingDateIso below (spec §3). */
  last_booking_date: string | null;
}

/** Build EnqueueDeps from the app-level deps (getPool() + wired secrets). */
export function enqueueDepsFromApp(deps: {
  unsubscribeSecret?: string;
  apiBaseUrl?: string;
}): EnqueueDeps {
  return {
    db: getPool(),
    unsubscribeSecret: deps.unsubscribeSecret ?? "",
    apiBaseUrl: deps.apiBaseUrl ?? "",
  };
}

const TEMPLATE_COLS =
  "template_key, kind, subject_nl, subject_en, body_md_nl, body_md_en, " +
  "cta_label_nl, cta_label_en, cta_url, utm_campaign, status";

/** A rendered template row plus its lifecycle status — archived templates must
 *  never send (spec: rejected by the run path and skipped on triggered sends). */
type LoadedTemplate = MarketingTemplateRow & { status: "draft" | "active" | "archived" };

async function loadTemplate(
  db: EnqueueDb,
  templateKey: string,
): Promise<LoadedTemplate | null> {
  const { rows } = await db.query<LoadedTemplate>(
    // String concat (not template interpolation) — TEMPLATE_COLS is a static
    // column list; the repo's no-raw-SQL-interpolation lint rail wants this shape.
    "SELECT " + TEMPLATE_COLS + " FROM marketing_templates WHERE template_key = $1",
    [templateKey],
  );
  return rows[0] ?? null;
}

function langOf(language: string | null | undefined): "nl" | "en" {
  return language === "en" ? "en" : "nl";
}

/** One-click unsubscribe URL for a recipient (RFC 8058 / Task 4 shape). */
function unsubscribeUrlFor(deps: EnqueueDeps, userId: number): string {
  const token = makeUnsubscribeToken(userId, deps.unsubscribeSecret);
  return `${deps.apiBaseUrl}/unsubscribe?token=${token}`;
}

/**
 * Normalize a booking date to YYYY-MM-DD before humanization. The doc comment
 * this replaced claimed "pg returns DATE columns as 'YYYY-MM-DD' strings" —
 * NOT true by default: node-postgres has no type parser registered for OID
 * 1082 (date) in this repo, so a raw `SELECT date FROM bookings` (or a
 * `MAX(date)` subquery, per spec §3's last_booking_date) comes back as a JS
 * `Date` built at LOCAL midnight, mistyped as `string` by the query generic.
 * The old code's `new Date(v).toISOString().slice(0, 10)` fallback then
 * converts that local midnight to UTC, which rolls the date back a day in
 * any positive-UTC-offset timezone (verified against local Postgres: local
 * midnight 2026-08-01 in Europe/Paris -> toISOString() "2026-07-31T22:00Z").
 * Read the Date's LOCAL components instead — no UTC conversion, no shift.
 */
export function toIsoDate(v: string | Date | null | undefined): string | null {
  if (!v) return null;
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null;
    const y = v.getFullYear();
    const m = String(v.getMonth() + 1).padStart(2, "0");
    const d = String(v.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

/** Normalize + humanize a possibly-raw date value for the renderer (spec §3:
 *  {{booking_date}} / {{last_booking_date}} must arrive already humanized,
 *  never a raw ISO string). Missing/unparseable input -> null (renders empty).
 *  Accepts the mistyped-as-string `Date` shape too (see toIsoDate above). */
function humanizeIsoDate(v: string | Date | null | undefined, lang: "nl" | "en"): string | null {
  const iso = toIsoDate(v);
  return iso ? formatDate(iso, lang) : null;
}

interface InsertParams {
  tpl: MarketingTemplateRow;
  recipient: RecipientRow;
  dedupeKey: string;
  campaignRunId: number | null;
  automationId: number | null;
  bookingId: number | null;
  bookingDateIso: string | null;
  scheduledFor?: Date | null;
}

/**
 * Render + INSERT one email_messages row. Returns true when a NEW row was
 * inserted, false when it was a no-op (no email, or dedupe_key conflict).
 */
async function insertEmailMessage(deps: EnqueueDeps, p: InsertParams): Promise<boolean> {
  if (!p.recipient.email) return false;

  const lang = langOf(p.recipient.language);
  const unsubscribeUrl = p.tpl.kind === "marketing" ? unsubscribeUrlFor(deps, p.recipient.user_id) : null;
  const bookingDate = humanizeIsoDate(p.bookingDateIso, lang);
  const lastBookingDate = humanizeIsoDate(p.recipient.last_booking_date, lang);

  const rendered = renderMarketingEmail(p.tpl, lang, {
    first_name: p.recipient.first_name,
    last_name: p.recipient.last_name,
    city: p.recipient.city,
    booking_date: bookingDate,
    last_booking_date: lastBookingDate,
    unsubscribe_url: unsubscribeUrl,
  });

  const scheduled = (p.scheduledFor ?? new Date()).toISOString();

  const { rows } = await deps.db.query<{ id: number }>(
    `INSERT INTO email_messages
       (user_id, to_email, subject, html, headers, template_key, kind,
        campaign_run_id, automation_id, booking_id, dedupe_key, scheduled_for, delivery_status)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11, $12, 'pending')
     ON CONFLICT (dedupe_key) DO NOTHING
     RETURNING id`,
    [
      p.recipient.user_id,
      p.recipient.email,
      rendered.subject,
      rendered.html,
      JSON.stringify(rendered.headers),
      p.tpl.template_key,
      p.tpl.kind,
      p.campaignRunId,
      p.automationId,
      p.bookingId,
      p.dedupeKey,
      scheduled,
    ],
  );
  if (rows[0]) {
    await scheduleMessage({ channel: "email", messageId: rows[0].id, scheduledFor: new Date(scheduled) });
  }
  return rows.length > 0;
}

/* -------------------------------------------------------------------------- */
/* Web push (NOVA-313, spec §7)                                                */
/* -------------------------------------------------------------------------- */

/** Render a loaded template into a push notification for one recipient. */
function renderPushForRecipient(tpl: LoadedTemplate, recipient: RecipientRow): RenderedPush {
  return renderPush(
    {
      subjectNl: tpl.subject_nl,
      subjectEn: tpl.subject_en,
      bodyMdNl: tpl.body_md_nl,
      bodyMdEn: tpl.body_md_en,
      ctaUrl: tpl.cta_url,
    },
    // Full known token set so no {{token}} is left dangling in the notification.
    { first_name: recipient.first_name ?? "", booking_date: "" },
    langOf(recipient.language),
  );
}

interface PushInsertParams {
  tpl: LoadedTemplate;
  userId: number;
  subscriptionId: number;
  rendered: RenderedPush;
  dedupeKey: string;
  campaignRunId: number | null;
  automationId: number | null;
  bookingId: number | null;
  scheduledFor?: Date | null;
}

/**
 * INSERT one push_messages row (the push outbox). Returns true when a NEW row was
 * inserted, false when it was a no-op (dedupe_key conflict). ON CONFLICT
 * (dedupe_key) DO NOTHING makes a double-fire (webhook retry) / run re-enqueue
 * idempotent — a device can never be queued twice for the same message.
 */
async function insertPushMessage(deps: EnqueueDeps, p: PushInsertParams): Promise<boolean> {
  const scheduled = (p.scheduledFor ?? new Date()).toISOString();
  const { rows } = await deps.db.query<{ id: number }>(
    `INSERT INTO push_messages
       (user_id, subscription_id, title, body, deep_link, template_key, kind,
        campaign_run_id, automation_id, booking_id, dedupe_key, scheduled_for, delivery_status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'pending')
     ON CONFLICT (dedupe_key) DO NOTHING
     RETURNING id`,
    [
      p.userId,
      p.subscriptionId,
      p.rendered.title,
      p.rendered.body,
      p.rendered.deepLink ?? null,
      p.tpl.template_key,
      p.tpl.kind,
      p.campaignRunId,
      p.automationId,
      p.bookingId,
      p.dedupeKey,
      scheduled,
    ],
  );
  if (rows[0]) {
    await scheduleMessage({ channel: "push", messageId: rows[0].id, scheduledFor: new Date(scheduled) });
  }
  return rows.length > 0;
}

/* -------------------------------------------------------------------------- */
/* Ad hoc campaign runs                                                        */
/* -------------------------------------------------------------------------- */

interface AdhocAutomationRow {
  audience_id: number | null;
  template_id: string;
  channel: string;
}

/**
 * Enqueue the email_messages rows for an EXISTING campaign run. Resolves the
 * automation's audience segment through buildAudienceFilter (opt-in forced,
 * active suppressions excluded) and inserts one row per recipient with a
 * run:<runId>:<userId> dedupe key. Split out from runAdhocEmailCampaign so a
 * retry of the same run stays idempotent (ON CONFLICT DO NOTHING) — proven in
 * the integration test by re-invoking with the same runId.
 */
export async function enqueueForRun(
  deps: EnqueueDeps,
  runId: number,
  automationId: number,
  scheduledFor?: Date,
): Promise<{ enqueued: number; skipped: number }> {
  const { rows: aRows } = await deps.db.query<AdhocAutomationRow>(
    `SELECT audience_id, template_id, channel FROM automations WHERE id = $1`,
    [automationId],
  );
  const automation = aRows[0];
  if (!automation) throw new Error(`automation ${automationId} not found`);

  const tpl = await loadTemplate(deps.db, automation.template_id);
  if (!tpl) throw new Error(`marketing template "${automation.template_id}" not found`);

  let filterExpr: Record<string, unknown> = {};
  if (automation.audience_id != null) {
    const { rows: audRows } = await deps.db.query<{ filter_expr: Record<string, unknown> }>(
      `SELECT filter_expr FROM audiences WHERE id = $1`,
      [automation.audience_id],
    );
    filterExpr = (audRows[0]?.filter_expr as Record<string, unknown>) ?? {};
  }

  const { clause, params } = buildAudienceFilter(filterExpr, 1);
  // String concat (not template interpolation) — clause is a static allowlisted
  // fragment; all user values are bound via $N in params (same shape as the
  // WhatsApp recipient query in routes/marketing.ts). last_booking_date is a
  // correlated MAX(bookings.date) per spec §3 (expanded dynamic variables).
  const recipSql =
    "SELECT u.user_id, u.email, u.first_name, u.last_name, u.city, u.language, u.marketing_opt_in, " +
    "(SELECT MAX(b.date) FROM bookings b WHERE b.user_id = u.user_id) AS last_booking_date " +
    "FROM users u WHERE u.marketing_opt_in = true " +
    clause;
  const { rows: recipients } = await deps.db.query<RecipientRow>(recipSql, params);

  const category = tpl.kind === "marketing" ? "marketing" : "transactional";
  let enqueued = 0;
  let skipped = 0;

  // ── push channel: fan the audience to each recipient's active devices ──
  // Same audience resolution as email (opt-in forced + suppressions excluded);
  // one push_messages row per (recipient × active subscription), dedupe on
  // run:<runId>:<subId>. Marketing consent is re-asserted per recipient.
  if (automation.channel === "push") {
    for (const recipient of recipients) {
      assertAudienceSendAllowed(category, { marketingOptIn: recipient.marketing_opt_in });

      const subIds = await pushSubscriptions.listActiveIds(deps.db, recipient.user_id);
      if (subIds.length === 0) {
        skipped += 1;
        continue;
      }
      const rendered = renderPushForRecipient(tpl, recipient);
      for (const subId of subIds) {
        const inserted = await insertPushMessage(deps, {
          tpl,
          userId: recipient.user_id,
          subscriptionId: subId,
          rendered,
          dedupeKey: `run:${runId}:${subId}`,
          campaignRunId: runId,
          automationId,
          bookingId: null,
          scheduledFor,
        });
        if (inserted) enqueued += 1;
        else skipped += 1;
      }
    }
    return { enqueued, skipped };
  }

  for (const recipient of recipients) {
    // Defense-in-depth hard rail: the audience SQL already forces opt-in, but
    // re-assert per recipient so a future builder change can never leak a send.
    assertAudienceSendAllowed(category, { marketingOptIn: recipient.marketing_opt_in });

    const inserted = await insertEmailMessage(deps, {
      tpl,
      recipient,
      dedupeKey: `run:${runId}:${recipient.user_id}`,
      campaignRunId: runId,
      automationId,
      bookingId: null,
      bookingDateIso: null,
      scheduledFor,
    });
    if (inserted) enqueued += 1;
    else skipped += 1;
  }

  return { enqueued, skipped };
}

/**
 * Admin ad hoc broadcast: creates the campaign_runs row (running), enqueues the
 * audience, then transitions the run to done (or failed + error_message on any
 * throw). campaign_runs is append-only; only its run_status / completed_at /
 * summary / recipient_count are updated (the documented exception).
 */
export async function runAdhocEmailCampaign(
  deps: EnqueueDeps,
  automationId: number,
  triggeredBy: number | null,
  scheduledFor?: Date,
): Promise<{ runId: number; enqueued: number; skipped: number }> {
  const { rows } = await deps.db.query<{ id: number }>(
    `INSERT INTO campaign_runs (automation_id, triggered_by, run_status)
     VALUES ($1, $2, 'running') RETURNING id`,
    [automationId, triggeredBy],
  );
  const runId = rows[0]!.id;

  try {
    const { enqueued, skipped } = await enqueueForRun(deps, runId, automationId, scheduledFor);
    await deps.db.query(
      `UPDATE campaign_runs
          SET run_status = 'done', recipient_count = $1, completed_at = now(), summary = $2::jsonb
        WHERE id = $3`,
      [enqueued, JSON.stringify({ enqueued, skipped }), runId],
    );
    return { runId, enqueued, skipped };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await deps.db
      .query(
        `UPDATE campaign_runs
            SET run_status = 'failed', completed_at = now(), error_message = $1
          WHERE id = $2`,
        [message, runId],
      )
      .catch(() => {
        /* best-effort — the original error is what matters */
      });
    throw err;
  }
}

/* -------------------------------------------------------------------------- */
/* Triggered lifecycle emails                                                  */
/* -------------------------------------------------------------------------- */

interface TriggeredAutomationRow {
  id: number;
  template_id: string;
}

/**
 * Enqueue triggered lifecycle emails for ONE user on a lifecycle event.
 *
 * NON-THROWING by contract: everything is wrapped so a failure (bad pool, missing
 * table, render error) is caught + logged and NEVER propagates to the caller —
 * a marketing enqueue must never break a webhook, signup, or confirmation.
 *
 * Per-kind gating (the triggered path has no audience builder, so it enforces
 * consent + deliverability itself), per spec §3.4:
 *   - marketing kind      → user.marketing_opt_in must be true; ANY active
 *                           suppression (bounce/complaint/manual) blocks.
 *   - transactional kind  → no opt-in requirement; blocked ONLY by an active
 *                           reason='bounce' suppression. Complaints and manual
 *                           entries are marketing signals — they must never stop
 *                           a contracted booking confirmation or receipt.
 */
export async function enqueueTriggeredEmails(
  deps: EnqueueDeps,
  triggerEvent: TriggerEvent,
  ctx: { userId: number; bookingId?: number | null; bookingDateIso?: string | null },
): Promise<void> {
  try {
    const { rows: autos } = await deps.db.query<TriggeredAutomationRow>(
      `SELECT id, template_id FROM automations
        WHERE kind = 'triggered' AND status = 'active'
          AND channel = 'email' AND trigger_event = $1`,
      [triggerEvent],
    );
    if (autos.length === 0) return;

    const { rows: uRows } = await deps.db.query<RecipientRow>(
      `SELECT user_id, email, first_name, last_name, city, language, marketing_opt_in,
              (SELECT MAX(b.date) FROM bookings b WHERE b.user_id = users.user_id) AS last_booking_date
         FROM users WHERE user_id = $1`,
      [ctx.userId],
    );
    const user = uRows[0];
    if (!user || !user.email) return;

    const { rows: sup } = await deps.db.query<{ reason: string }>(
      `SELECT reason FROM email_suppressions
        WHERE email = lower($1) AND lifted_at IS NULL`,
      [user.email],
    );
    const activeReasons = sup.map((s) => s.reason);

    const dedupeSuffix = ctx.bookingId ?? `u${ctx.userId}`;

    for (const auto of autos) {
      const tpl = await loadTemplate(deps.db, auto.template_id);
      if (!tpl) continue;

      // Archived templates never send (spec): a lifecycle trigger on one is a
      // no-op, not a send. Non-throwing path — log and skip, never enqueue.
      if (tpl.status === "archived") {
        console.warn("[marketing-enqueue] skipping archived template on triggered send", {
          templateKey: auto.template_id,
          triggerEvent,
          automationId: auto.id,
        });
        continue;
      }

      // Consent gate (marketing kind only).
      if (tpl.kind === "marketing" && !user.marketing_opt_in) continue;

      // Suppression gate (spec §3.4): marketing blocked by ANY active
      // suppression; transactional blocked ONLY by an active bounce.
      const blocked =
        tpl.kind === "marketing"
          ? activeReasons.length > 0
          : activeReasons.includes("bounce");
      if (blocked) continue;

      await insertEmailMessage(deps, {
        tpl,
        recipient: user,
        dedupeKey: `trig:${auto.id}:${triggerEvent}:${dedupeSuffix}`,
        campaignRunId: null,
        automationId: auto.id,
        bookingId: ctx.bookingId ?? null,
        bookingDateIso: ctx.bookingDateIso ?? null,
        scheduledFor: null,
      });
    }
  } catch (err) {
    // Swallow: a triggered enqueue must never break the caller (webhook/signup/
    // confirmation). Logged for observability.
    console.error("[marketing-enqueue] enqueueTriggeredEmails failed", {
      triggerEvent,
      userId: ctx?.userId,
      bookingId: ctx?.bookingId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/* -------------------------------------------------------------------------- */
/* Triggered web push (NOVA-313, spec §7)                                      */
/* -------------------------------------------------------------------------- */

/**
 * Enqueue triggered lifecycle PUSH for ONE user on a lifecycle event. Mirrors
 * enqueueTriggeredEmails: finds active `triggered` `push`-channel automations for
 * the trigger, resolves the user's ACTIVE `push_subscriptions`, renders the push
 * template, and INSERTs one `push_messages` row per device.
 *
 * NON-THROWING by contract (like the email path): every failure is caught +
 * logged so a push enqueue can never break the webhook / signup / confirmation
 * path it hangs off.
 *
 * Hard governance rail: `assertOutboundAllowed(trigger, 'push')` is asserted
 * before any row is written — an un-allowlisted push trigger throws (and is then
 * swallowed by the non-throwing wrapper), so an un-governed push can never be
 * enqueued. Marketing-kind templates additionally require the user's opt-in.
 *
 * Dedupe: `trig:<trigger>:<userId>:<subId>:<automationId>`, UNIQUE +
 * ON CONFLICT DO NOTHING → a double-fire never double-queues a device.
 */
export async function enqueueTriggeredPush(
  deps: EnqueueDeps,
  trigger: string,
  ctx: { userId: number; bookingId?: number | null },
): Promise<{ enqueued: number }> {
  try {
    const { rows: autos } = await deps.db.query<TriggeredAutomationRow>(
      `SELECT id, template_id FROM automations
        WHERE kind = 'triggered' AND status = 'active'
          AND channel = 'push' AND trigger_event = $1`,
      [trigger],
    );
    if (autos.length === 0) return { enqueued: 0 };

    // Governance hard rail: throws unless (trigger, 'push') is on the allowlist.
    assertOutboundAllowed({ trigger, channel: "push" });

    const { rows: uRows } = await deps.db.query<RecipientRow>(
      `SELECT user_id, email, first_name, language, marketing_opt_in
         FROM users WHERE user_id = $1`,
      [ctx.userId],
    );
    const user = uRows[0];
    if (!user) return { enqueued: 0 };

    const subIds = await pushSubscriptions.listActiveIds(deps.db, ctx.userId);
    if (subIds.length === 0) return { enqueued: 0 };

    let enqueued = 0;
    for (const auto of autos) {
      const tpl = await loadTemplate(deps.db, auto.template_id);
      if (!tpl) continue;

      // Archived templates never send (spec) — log + skip, never enqueue.
      if (tpl.status === "archived") {
        console.warn("[marketing-enqueue] skipping archived template on triggered push", {
          templateKey: auto.template_id,
          trigger,
          automationId: auto.id,
        });
        continue;
      }

      // Consent gate (marketing kind only) — mirrors the email triggered path.
      if (tpl.kind === "marketing" && !user.marketing_opt_in) continue;

      const rendered = renderPushForRecipient(tpl, user);
      for (const subId of subIds) {
        const inserted = await insertPushMessage(deps, {
          tpl,
          userId: user.user_id,
          subscriptionId: subId,
          rendered,
          dedupeKey: `trig:${trigger}:${ctx.userId}:${subId}:${auto.id}`,
          campaignRunId: null,
          automationId: auto.id,
          bookingId: ctx.bookingId ?? null,
          scheduledFor: null,
        });
        if (inserted) enqueued += 1;
      }
    }
    return { enqueued };
  } catch (err) {
    // Swallow: a triggered enqueue must never break the caller.
    console.error("[marketing-enqueue] enqueueTriggeredPush failed", {
      trigger,
      userId: ctx?.userId,
      bookingId: ctx?.bookingId,
      error: err instanceof Error ? err.message : String(err),
    });
    return { enqueued: 0 };
  }
}
