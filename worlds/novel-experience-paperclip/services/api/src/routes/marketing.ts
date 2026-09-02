/**
 * NOVA-303: Marketing automation — admin CRUD for audiences, automations,
 * and campaign runs. All sends are admin-triggered; assertAudienceSendAllowed
 * enforces the marketing consent gate per-recipient (hard rail §15).
 */
import { Router, type IRouter } from "express";
import { z } from "zod";
import { query } from "@novel/db";
import { scheduleMessage } from "@novel/scheduling";
import {
  assertAudienceSendAllowed,
  AudienceCreate,
  AudienceUpdate,
  AutomationCreate,
  AutomationUpdate,
  MarketingTemplateCreate,
  MarketingTemplatePatch,
  MarketingTemplatePreview,
  MarketingTemplateTestSend,
  TEMPLATE_KEY_RE,
} from "@novel/shared";
import type { AppDeps } from "../app.js";
import type { AuthRequest } from "./middleware.js";
import { requireAuth, requireAdmin } from "./middleware.js";
import { notifySlack } from "../lib/notifySlack.js";
import { runAdhocEmailCampaign, enqueueDepsFromApp } from "../lib/marketing/enqueue.js";
import { renderMarketingEmail, type MarketingTemplateRow } from "../lib/marketing/email.js";
import { buildAudienceFilter } from "../lib/marketing/audience-filter.js";

// Re-exported for backward compatibility — buildAudienceFilter moved to
// lib/audience-filter.ts (Task 6) to break the route ↔ enqueue import cycle.
// The Task 5 integration test imports it from this module.
export { buildAudienceFilter };

// Optional scheduling for an ad hoc run: ISO datetime, must be in the future and
// no more than 90 days out (spec §4.4 — a schedule window, not an open-ended one).
const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;
const RunCampaignBody = z
  .object({
    scheduledFor: z
      .string()
      .datetime({ message: "scheduledFor must be an ISO datetime" })
      .refine((v) => {
        const t = new Date(v).getTime();
        return t > Date.now() && t <= Date.now() + NINETY_DAYS_MS;
      }, "scheduledFor must be in the future and within 90 days")
      .optional(),
  })
  .strict();

/* -------------------------------------------------------------------------- */
/* Marketing template helpers (Task 9)                                          */
/* -------------------------------------------------------------------------- */

// Full column list for a marketing_templates row (static — safe to concat).
const TEMPLATE_SELECT_COLS =
  "id, template_key, channel, kind, name, subject_nl, subject_en, " +
  "body_md_nl, body_md_en, cta_label_nl, cta_label_en, cta_url, " +
  "utm_campaign, goal, status, created_by, created_at, updated_at";

interface TemplateDbRow {
  id: number;
  template_key: string;
  channel: string;
  kind: "marketing" | "transactional";
  name: string;
  subject_nl: string;
  subject_en: string;
  body_md_nl: string;
  body_md_en: string;
  cta_label_nl: string | null;
  cta_label_en: string | null;
  cta_url: string | null;
  utm_campaign: string | null;
  goal: string | null;
  status: string;
  created_by: number | null;
  created_at: string;
  updated_at: string;
}

/** Narrow a persisted row down to the shape renderMarketingEmail consumes. */
function dbRowToTemplateRow(t: TemplateDbRow): MarketingTemplateRow {
  return {
    template_key: t.template_key,
    kind: t.kind,
    subject_nl: t.subject_nl,
    subject_en: t.subject_en,
    body_md_nl: t.body_md_nl,
    body_md_en: t.body_md_en,
    cta_label_nl: t.cta_label_nl,
    cta_label_en: t.cta_label_en,
    cta_url: t.cta_url,
    utm_campaign: t.utm_campaign,
  };
}

/** Build a render row from unsaved (camelCase) preview fields. */
function previewToTemplateRow(p: {
  templateKey: string;
  kind: "marketing" | "transactional";
  subjectNl: string;
  subjectEn: string;
  bodyMdNl: string;
  bodyMdEn: string;
  ctaLabelNl?: string;
  ctaLabelEn?: string;
  ctaUrl?: string;
  utmCampaign?: string;
}): MarketingTemplateRow {
  return {
    template_key: p.templateKey,
    kind: p.kind,
    subject_nl: p.subjectNl,
    subject_en: p.subjectEn,
    body_md_nl: p.bodyMdNl,
    body_md_en: p.bodyMdEn,
    cta_label_nl: p.ctaLabelNl ?? null,
    cta_label_en: p.ctaLabelEn ?? null,
    cta_url: p.ctaUrl ?? null,
    utm_campaign: p.utmCampaign ?? null,
  };
}

/** The lifecycle status of a template_key, or null when it does not exist. */
async function templateStatus(templateKey: string): Promise<string | null> {
  const { rows } = await query<{ status: string }>(
    `SELECT status FROM marketing_templates WHERE template_key = $1`,
    [templateKey],
  );
  return rows[0]?.status ?? null;
}

/** Email automations may only reference a template_key that exists and is NOT
 *  archived (Task 9 automation POST/PATCH validation). */
async function emailTemplateUsable(templateKey: string): Promise<boolean> {
  const st = await templateStatus(templateKey);
  return st !== null && st !== "archived";
}

/* -------------------------------------------------------------------------- */
/* Router                                                                       */
/* -------------------------------------------------------------------------- */

export function marketingRouter(deps: AppDeps): IRouter {
  const router = Router();
  router.use(requireAuth(deps));
  router.use(requireAdmin(deps));

  // ─── Audiences ─────────────────────────────────────────────────────────────

  router.get("/audiences", async (_req, res, next) => {
    try {
      const { rows } = await query<{
        id: number;
        name: string;
        description: string | null;
        filter_expr: Record<string, unknown>;
        estimated_size: number | null;
        created_at: string;
        updated_at: string;
      }>(
        `SELECT id, name, description, filter_expr, estimated_size, created_at, updated_at
         FROM audiences ORDER BY created_at DESC LIMIT 200`,
        [],
      );
      res.json({ audiences: rows });
    } catch (err) {
      next(err);
    }
  });

  router.post("/audiences", async (req, res, next) => {
    const parsed = AudienceCreate.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const { name, description, filterExpr } = parsed.data;

    try {
      const { rows } = await query<{ id: number }>(
        `INSERT INTO audiences (name, description, filter_expr)
         VALUES ($1, $2, $3) RETURNING id`,
        [name, description ?? null, JSON.stringify(filterExpr)],
      );
      res.status(201).json({ ok: true, id: rows[0]!.id });
    } catch (err) {
      next(err);
    }
  });

  router.get("/audiences/:id", async (req, res, next) => {
    const id = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(id)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }

    try {
      const { rows, rowCount } = await query<{
        id: number;
        name: string;
        description: string | null;
        filter_expr: Record<string, unknown>;
        estimated_size: number | null;
        created_at: string;
        updated_at: string;
      }>(
        `SELECT id, name, description, filter_expr, estimated_size, created_at, updated_at
         FROM audiences WHERE id = $1`,
        [id],
      );
      if ((rowCount ?? 0) === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }

      const aud = rows[0]!;
      const filterExpr = (aud.filter_expr as Record<string, unknown>) ?? {};
      const { clause, params: filterParams } = buildAudienceFilter(filterExpr, 1);

      const sizeSql =
        "SELECT count(*)::int AS cnt FROM users u WHERE u.marketing_opt_in = true " + clause;
      const sizeRes = await query<{ cnt: number }>(sizeSql, filterParams);
      const estimatedSize = sizeRes.rows[0]?.cnt ?? 0;

      await query(
        `UPDATE audiences SET estimated_size = $1, updated_at = now() WHERE id = $2`,
        [estimatedSize, id],
      );

      res.json({ ...aud, estimatedSize });
    } catch (err) {
      next(err);
    }
  });

  router.patch("/audiences/:id", async (req, res, next) => {
    const id = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(id)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }

    const parsed = AudienceUpdate.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }

    try {
      const existing = await query<{ id: number }>(
        `SELECT id FROM audiences WHERE id = $1`,
        [id],
      );
      if ((existing.rowCount ?? 0) === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }

      const { name, description, filterExpr } = parsed.data;
      const updates: string[] = [];
      const params: unknown[] = [];
      let idx = 1;

      if (name !== undefined) {
        updates.push(`name = $${idx++}`);
        params.push(name);
      }
      if (description !== undefined) {
        updates.push(`description = $${idx++}`);
        params.push(description);
      }
      if (filterExpr !== undefined) {
        updates.push(`filter_expr = $${idx++}`);
        params.push(JSON.stringify(filterExpr));
      }

      if (updates.length === 0) {
        res.status(422).json({ error: "no_fields_to_update" });
        return;
      }
      updates.push(`updated_at = now()`);
      params.push(id);

      const audUpdateSql = "UPDATE audiences SET " + updates.join(", ") + " WHERE id = $" + String(idx);
      await query(audUpdateSql, params);
      res.json({ ok: true, id });
    } catch (err) {
      next(err);
    }
  });

  // ─── Marketing templates (NOVA-310, Task 9) ─────────────────────────────────

  router.get("/templates", async (_req, res, next) => {
    try {
      const { rows } = await query<TemplateDbRow>(
        "SELECT " + TEMPLATE_SELECT_COLS +
          " FROM marketing_templates ORDER BY created_at DESC LIMIT 500",
        [],
      );
      res.json({ templates: rows });
    } catch (err) {
      next(err);
    }
  });

  // Server-side preview of an UNSAVED template. No DB write — renders the given
  // fields with placeholder params (first_name "Lena", unsubscribe_url "#").
  // Declared before "/templates/:id" style routes to avoid any ambiguity.
  router.post("/templates/preview", async (req, res, next) => {
    const parsed = MarketingTemplatePreview.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    try {
      const p = parsed.data;
      const rendered = renderMarketingEmail(previewToTemplateRow(p), p.lang, {
        first_name: "Lena",
        unsubscribe_url: "#",
      });
      res.json({ subject: rendered.subject, html: rendered.html });
    } catch (err) {
      next(err);
    }
  });

  router.post("/templates", async (req, res, next) => {
    // template_key is an identifier — a malformed one is a 400 (mirrors the
    // invalid_id pattern), separate from the 422 body-shape validation below.
    const key = (req.body ?? {})?.["templateKey"];
    if (typeof key !== "string" || !TEMPLATE_KEY_RE.test(key)) {
      res.status(400).json({ error: "invalid_template_key" });
      return;
    }
    const parsed = MarketingTemplateCreate.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const t = parsed.data;
    try {
      const { rows } = await query<{ id: number }>(
        `INSERT INTO marketing_templates
           (template_key, channel, kind, name, subject_nl, subject_en,
            body_md_nl, body_md_en, cta_label_nl, cta_label_en, cta_url,
            utm_campaign, goal, status, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14,
                 (SELECT user_id FROM users WHERE firebase_uid = $15))
         RETURNING id`,
        [
          t.templateKey,
          t.channel,
          t.kind,
          t.name,
          t.subjectNl,
          t.subjectEn,
          t.bodyMdNl,
          t.bodyMdEn,
          t.ctaLabelNl ?? null,
          t.ctaLabelEn ?? null,
          t.ctaUrl ?? null,
          t.utmCampaign ?? null,
          t.goal ?? null,
          t.status,
          (req as AuthRequest).uid,
        ],
      );
      res.status(201).json({ ok: true, id: rows[0]!.id });
    } catch (err) {
      // A duplicate template_key is a routine admin mistake, not a server fault —
      // 409 instead of letting the UNIQUE violation (pg 23505) page via the 5xx
      // notifyCritical handler.
      if (err && typeof err === "object" && (err as { code?: string }).code === "23505") {
        res.status(409).json({ error: "duplicate_template_key" });
        return;
      }
      next(err);
    }
  });

  router.patch("/templates/:id", async (req, res, next) => {
    const id = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(id)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }

    const parsed = MarketingTemplatePatch.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }

    try {
      const existing = await query<{ id: number }>(
        `SELECT id FROM marketing_templates WHERE id = $1`,
        [id],
      );
      if ((existing.rowCount ?? 0) === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }

      // camelCase field → snake_case column. Values are the ONLY user input;
      // column names come from this fixed allowlist (string concat, no interp).
      const colMap: [keyof typeof parsed.data, string][] = [
        ["name", "name"],
        ["kind", "kind"],
        ["subjectNl", "subject_nl"],
        ["subjectEn", "subject_en"],
        ["bodyMdNl", "body_md_nl"],
        ["bodyMdEn", "body_md_en"],
        ["ctaLabelNl", "cta_label_nl"],
        ["ctaLabelEn", "cta_label_en"],
        ["ctaUrl", "cta_url"],
        ["utmCampaign", "utm_campaign"],
        ["goal", "goal"],
        ["status", "status"],
      ];
      const updates: string[] = [];
      const params: unknown[] = [];
      let idx = 1;
      for (const [field, col] of colMap) {
        const val = parsed.data[field];
        if (val !== undefined) {
          updates.push(col + " = $" + String(idx));
          params.push(val);
          idx += 1;
        }
      }

      if (updates.length === 0) {
        res.status(422).json({ error: "no_fields_to_update" });
        return;
      }
      updates.push("updated_at = now()");
      params.push(id);

      const sql = "UPDATE marketing_templates SET " + updates.join(", ") + " WHERE id = $" + String(idx);
      await query(sql, params);
      res.json({ ok: true, id });
    } catch (err) {
      next(err);
    }
  });

  // Test-send: enqueue ONE immediate email_messages row to a chosen recipient
  // (the `to` field), falling back to the authenticated admin's own
  // users.email when `to` is omitted. Bypasses opt-in (the admin is
  // deliberately choosing a test recipient); idempotent per
  // (template_key, admin, nonce) via ON CONFLICT (dedupe_key). Nothing is
  // transmitted here — the capture-pinned worker dispatches later.
  router.post("/templates/:id/test-send", async (req, res, next) => {
    const id = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(id)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }
    const parsed = MarketingTemplateTestSend.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const { nonce, to } = parsed.data;

    try {
      // `:id` route param makes req a Request<{id}>, which does not cast to
      // AuthRequest directly — go through unknown (per TS2352 guidance).
      const { uid } = req as unknown as AuthRequest;
      const adminRes = await query<{ user_id: number; email: string | null; language: string }>(
        `SELECT user_id, email, language FROM users WHERE firebase_uid = $1`,
        [uid],
      );
      const admin = adminRes.rows[0];
      // `to` (validated as an email above) wins when present; otherwise fall
      // back to the admin's own address. Neither present → nothing to send to.
      const recipient = to ?? admin?.email ?? null;
      if (!admin || !recipient) {
        res.status(400).json({
          error: "no_recipient",
          message: "No recipient email available. Enter an email address or add one to your admin account.",
        });
        return;
      }

      const tplRes = await query<TemplateDbRow>(
        "SELECT " + TEMPLATE_SELECT_COLS + " FROM marketing_templates WHERE id = $1",
        [id],
      );
      const tpl = tplRes.rows[0];
      if (!tpl) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      if (tpl.status === "archived") {
        res.status(400).json({ error: "template_archived" });
        return;
      }

      // Honesty gate: opt-in is bypassed (the admin picked this recipient),
      // but an ACTIVE suppression on that address means the worker would
      // silently mark the row suppressed. Don't claim enqueued:true — report
      // it instead.
      const supRes = await query<{ one: number }>(
        `SELECT 1 AS one FROM email_suppressions WHERE email = lower($1) AND lifted_at IS NULL LIMIT 1`,
        [recipient],
      );
      if ((supRes.rowCount ?? 0) > 0) {
        res.json({ enqueued: false, reason: "suppressed" });
        return;
      }

      const lang: "nl" | "en" = admin.language === "en" ? "en" : "nl";
      const rendered = renderMarketingEmail(dbRowToTemplateRow(tpl), lang, {
        first_name: "Lena",
        unsubscribe_url: "#",
      });
      const dedupeKey = `test:${tpl.template_key}:${admin.user_id}:${nonce}`;

      const { rows: testSendRows } = await query<{ id: number }>(
        `INSERT INTO email_messages
           (user_id, to_email, subject, html, headers, template_key, kind,
            campaign_run_id, automation_id, booking_id, dedupe_key, scheduled_for, delivery_status)
         VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, NULL, NULL, NULL, $8, now(), 'pending')
         ON CONFLICT (dedupe_key) DO NOTHING
         RETURNING id`,
        [
          admin.user_id,
          recipient,
          rendered.subject,
          rendered.html,
          JSON.stringify(rendered.headers),
          tpl.template_key,
          tpl.kind,
          dedupeKey,
        ],
      );
      if (testSendRows[0]) {
        await scheduleMessage({ channel: "email", messageId: testSendRows[0].id, scheduledFor: new Date() });
      }
      res.json({ enqueued: true });
    } catch (err) {
      next(err);
    }
  });

  // ─── Automations ────────────────────────────────────────────────────────────

  router.get("/automations", async (_req, res, next) => {
    try {
      const { rows } = await query<{
        id: number;
        name: string;
        kind: string;
        trigger_event: string | null;
        audience_id: number | null;
        channel: string;
        template_id: string;
        status: string;
        created_at: string;
        updated_at: string;
      }>(
        `SELECT id, name, kind, trigger_event, audience_id, channel, template_id,
                status, created_at, updated_at
         FROM automations ORDER BY created_at DESC LIMIT 200`,
        [],
      );
      res.json({ automations: rows });
    } catch (err) {
      next(err);
    }
  });

  router.post("/automations", async (req, res, next) => {
    const parsed = AutomationCreate.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const { name, kind, triggerEvent, audienceId, channel, templateId } = parsed.data;

    try {
      // Email automations must reference a real, non-archived marketing template.
      if (channel === "email" && !(await emailTemplateUsable(templateId))) {
        res.status(400).json({ error: "template_not_found_or_archived" });
        return;
      }

      const { rows } = await query<{ id: number }>(
        `INSERT INTO automations (name, kind, trigger_event, audience_id, channel, template_id)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
        [name, kind, triggerEvent ?? null, audienceId ?? null, channel, templateId],
      );
      res.status(201).json({ ok: true, id: rows[0]!.id });
    } catch (err) {
      next(err);
    }
  });

  router.get("/automations/:id", async (req, res, next) => {
    const id = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(id)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }

    try {
      const { rows, rowCount } = await query<{
        id: number;
        name: string;
        kind: string;
        trigger_event: string | null;
        audience_id: number | null;
        channel: string;
        template_id: string;
        status: string;
        created_at: string;
        updated_at: string;
      }>(
        `SELECT id, name, kind, trigger_event, audience_id, channel, template_id,
                status, created_at, updated_at
         FROM automations WHERE id = $1`,
        [id],
      );
      if ((rowCount ?? 0) === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }

      const recentRuns = await query<{
        id: number;
        run_status: string;
        recipient_count: number;
        started_at: string;
        completed_at: string | null;
      }>(
        `SELECT id, run_status, recipient_count, started_at, completed_at
         FROM campaign_runs WHERE automation_id = $1
         ORDER BY started_at DESC LIMIT 10`,
        [id],
      );

      res.json({ automation: rows[0], recentRuns: recentRuns.rows });
    } catch (err) {
      next(err);
    }
  });

  router.patch("/automations/:id", async (req, res, next) => {
    const id = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(id)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }

    const parsed = AutomationUpdate.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }

    try {
      const existing = await query<{ id: number; channel: string; kind: string }>(
        `SELECT id, channel, kind FROM automations WHERE id = $1`,
        [id],
      );
      if ((existing.rowCount ?? 0) === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }

      const { name, status, audienceId, templateId, triggerEvent } = parsed.data;

      // Re-point of an email automation's template must stay on a real,
      // non-archived template_key (channel is immutable, so read the existing row).
      if (
        templateId !== undefined &&
        existing.rows[0]!.channel === "email" &&
        !(await emailTemplateUsable(templateId))
      ) {
        res.status(400).json({ error: "template_not_found_or_archived" });
        return;
      }

      const updates: string[] = [];
      const params: unknown[] = [];
      let idx = 1;

      if (name !== undefined) {
        updates.push(`name = $${idx++}`);
        params.push(name);
      }
      if (status !== undefined) {
        updates.push(`status = $${idx++}`);
        params.push(status);
      }
      if (audienceId !== undefined) {
        updates.push(`audience_id = $${idx++}`);
        params.push(audienceId);
      }
      if (templateId !== undefined) {
        updates.push(`template_id = $${idx++}`);
        params.push(templateId);
      }
      // trigger_event is only meaningful for a triggered automation. kind is
      // immutable, so read it from the existing row: for a triggered automation
      // persist the (already allowlist-validated) new value; for an adhoc one
      // ignore it silently (mirrors the create path, which never stores a
      // trigger for an adhoc automation).
      if (triggerEvent !== undefined && existing.rows[0]!.kind === "triggered") {
        updates.push(`trigger_event = $${idx++}`);
        params.push(triggerEvent);
      }

      if (updates.length === 0) {
        res.status(422).json({ error: "no_fields_to_update" });
        return;
      }
      updates.push(`updated_at = now()`);
      params.push(id);

      const autoUpdateSql = "UPDATE automations SET " + updates.join(", ") + " WHERE id = $" + String(idx);
      await query(autoUpdateSql, params);
      res.json({ ok: true, id });
    } catch (err) {
      next(err);
    }
  });

  // ─── Campaign runs ──────────────────────────────────────────────────────────

  router.get("/campaign-runs", async (_req, res, next) => {
    try {
      const { rows } = await query<{
        id: number;
        automation_id: number;
        automation_name: string;
        booking_id: number | null;
        recipient_count: number;
        run_status: string;
        started_at: string;
        completed_at: string | null;
        summary: Record<string, number>;
        error_message: string | null;
      }>(
        `SELECT cr.id, cr.automation_id, a.name AS automation_name,
                cr.booking_id, cr.recipient_count, cr.run_status,
                cr.started_at, cr.completed_at, cr.summary, cr.error_message
         FROM campaign_runs cr
         JOIN automations a ON a.id = cr.automation_id
         ORDER BY cr.started_at DESC
         LIMIT 200`,
        [],
      );
      res.json({ runs: rows });
    } catch (err) {
      next(err);
    }
  });

  // POST /admin/automations/:id/run — admin triggers an ad-hoc campaign (§15 hard rail).
  // Only adhoc + active automations can be manually run. assertAudienceSendAllowed is
  // called per-recipient before any send so the marketing consent gate is enforced.
  router.post("/automations/:id/run", async (req, res, next) => {
    const automationId = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(automationId)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }

    try {
      const autoRes = await query<{
        id: number;
        name: string;
        kind: string;
        audience_id: number | null;
        channel: string;
        template_id: string;
        status: string;
      }>(
        `SELECT id, name, kind, audience_id, channel, template_id, status
         FROM automations WHERE id = $1`,
        [automationId],
      );
      if ((autoRes.rowCount ?? 0) === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }

      const automation = autoRes.rows[0]!;
      if (automation.kind !== "adhoc") {
        res.status(422).json({ error: "only_adhoc_automations_can_be_manually_run" });
        return;
      }
      if (automation.status !== "active") {
        res.status(409).json({ error: "automation_not_active", status: automation.status });
        return;
      }
      if (!automation.audience_id) {
        res.status(422).json({ error: "automation_has_no_audience" });
        return;
      }

      const parsedBody = RunCampaignBody.safeParse(req.body ?? {});
      if (!parsedBody.success) {
        res.status(422).json({ error: "validation", issues: parsedBody.error.issues });
        return;
      }
      const scheduledFor = parsedBody.data.scheduledFor
        ? new Date(parsedBody.data.scheduledFor)
        : undefined;

      // ── Email: the real enqueue pipeline (Task 6). runAdhocEmailCampaign owns
      // the campaign_runs lifecycle (running → done|failed), resolves the audience
      // (opt-in forced + suppressions excluded), renders per recipient, and bulk
      // INSERTs email_messages. Nothing is transmitted here — sending is Task 7.
      if (automation.channel === "email") {
        // Archived templates never send — reject BEFORE runAdhocEmailCampaign
        // creates a campaign_run row (same shape as test-send's rejection).
        const st = await templateStatus(automation.template_id);
        if (st === "archived") {
          res.status(400).json({ error: "template_archived" });
          return;
        }
        // triggered_by stays null: the run is attributable via automation_id; we
        // don't resolve the admin's user_id here (avoids an extra lookup).
        const result = await runAdhocEmailCampaign(
          enqueueDepsFromApp(deps),
          automationId,
          null,
          scheduledFor,
        );
        res.status(202).json({
          ok: true,
          runId: result.runId,
          enqueued: result.enqueued,
          skipped: result.skipped,
          recipientCount: result.enqueued,
        });
        return;
      }

      // ── WhatsApp: unchanged fire-and-forget dispatcher (Task 6 leaves this path
      // exactly as it was; only the email branch became real).
      const audRes = await query<{
        id: number;
        filter_expr: Record<string, unknown>;
      }>(
        `SELECT id, filter_expr FROM audiences WHERE id = $1`,
        [automation.audience_id],
      );
      if ((audRes.rowCount ?? 0) === 0) {
        res.status(404).json({ error: "audience_not_found" });
        return;
      }

      const filterExpr = (audRes.rows[0]!.filter_expr as Record<string, unknown>) ?? {};
      const { clause, params: filterParams } = buildAudienceFilter(filterExpr, 1);

      const recipSql =
        "SELECT u.user_id, u.marketing_opt_in, u.email FROM users u WHERE u.marketing_opt_in = true " +
        clause;
      const recipRes = await query<{
        user_id: number;
        marketing_opt_in: boolean;
        email: string | null;
      }>(recipSql, filterParams);

      // Governance gate — assertAudienceSendAllowed per recipient (never throws here
      // since we pre-filter to marketing_opt_in=true, but the call is the hard rail).
      for (const r of recipRes.rows) {
        assertAudienceSendAllowed("marketing", { marketingOptIn: r.marketing_opt_in });
      }

      const recipientCount = recipRes.rows.length;

      const runRes = await query<{ id: number }>(
        `INSERT INTO campaign_runs (automation_id, recipient_count, run_status, summary)
         VALUES ($1, $2, 'running', $3) RETURNING id`,
        [automationId, recipientCount, JSON.stringify({ sent: 0, failed: 0 })],
      );
      const runId = runRes.rows[0]!.id;

      void dispatchCampaignRun(runId, automation, recipRes.rows).catch((err) => {
        void notifySlack("marketing/automations/run", "campaign run dispatch failed", {
          runId,
          automationId,
          error: err instanceof Error ? err.message : String(err),
        });
      });

      res.status(202).json({ ok: true, runId, recipientCount });
    } catch (err) {
      next(err);
    }
  });

  // ─── Overview metrics (NOVA-310, Task 9) ─────────────────────────────────────
  //
  // Two aggregations, per design.md §metrics. Pipeline states come from
  // email_messages.delivery_status (the worker sets 'sent' at dispatch with NO
  // events row — a 'sent' event only exists if Resend's webhook arrives, never in
  // capture/dev/CI — so sent MUST be sourced from the message row, not events):
  //   queued     = delivery_status 'pending'
  //   sent       = delivery_status IN ('sent','delivered','bounced','complained')
  //                (handed to transport, regardless of later outcome — the status
  //                 advances sent→delivered/bounced/complained via webhook, so
  //                 counting 'sent' alone would undercount)
  //   failed     = delivery_status 'failed'
  //   suppressed = delivery_status 'suppressed'
  // Downstream engagement/outcome metrics come from email_events, COUNT DISTINCT
  // provider_message_id per event type so multiple opens/clicks by one reader
  // collapse to one.
  router.get("/overview", async (_req, res, next) => {
    try {
      const templatesRes = await query<{
        template_key: string;
        name: string;
        kind: string;
        channel: string;
        status: string;
        queued: number;
        sent: number;
        failed: number;
        suppressed: number;
        delivered: number;
        bounced: number;
        complained: number;
        opened: number;
        clicked: number;
        conversions: number;
        conversion_value: number;
      }>(
        // A template is either email or push, so at most one of the two outbox
        // aggregations (m = email_messages, pm = push_messages) has rows — sent /
        // failed sum both so a push template surfaces its own counts. Push has no
        // opens/clicks/bounces (browsers don't report them), so ev stays 0 there.
        `SELECT
           t.template_key,
           t.name,
           t.kind,
           t.channel,
           t.status,
           COALESCE(m.queued, 0)::int                           AS queued,
           (COALESCE(m.sent, 0)   + COALESCE(pm.sent, 0))::int   AS sent,
           (COALESCE(m.failed, 0) + COALESCE(pm.failed, 0))::int AS failed,
           COALESCE(m.suppressed, 0)::int AS suppressed,
           COALESCE(ev.delivered, 0)::int  AS delivered,
           COALESCE(ev.bounced, 0)::int    AS bounced,
           COALESCE(ev.complained, 0)::int AS complained,
           COALESCE(ev.opened, 0)::int     AS opened,
           COALESCE(ev.clicked, 0)::int    AS clicked,
           COALESCE(cv.conversions, 0)::int        AS conversions,
           COALESCE(cv.conversion_value, 0)::float8 AS conversion_value
         FROM marketing_templates t
         LEFT JOIN (
           SELECT template_key,
                  count(*) FILTER (WHERE delivery_status = 'pending')    AS queued,
                  count(*) FILTER (WHERE delivery_status IN ('sent','delivered','bounced','complained')) AS sent,
                  count(*) FILTER (WHERE delivery_status = 'failed')     AS failed,
                  count(*) FILTER (WHERE delivery_status = 'suppressed') AS suppressed
           FROM email_messages
           WHERE template_key IS NOT NULL
           GROUP BY template_key
         ) m ON m.template_key = t.template_key
         LEFT JOIN (
           SELECT template_key,
                  count(*) FILTER (WHERE delivery_status = 'sent')   AS sent,
                  count(*) FILTER (WHERE delivery_status = 'failed') AS failed
           FROM push_messages
           WHERE template_key IS NOT NULL
           GROUP BY template_key
         ) pm ON pm.template_key = t.template_key
         LEFT JOIN (
           SELECT em.template_key,
                  count(DISTINCT ee.provider_message_id) FILTER (WHERE ee.event_type = 'delivered')  AS delivered,
                  count(DISTINCT ee.provider_message_id) FILTER (WHERE ee.event_type = 'bounced')    AS bounced,
                  count(DISTINCT ee.provider_message_id) FILTER (WHERE ee.event_type = 'complained') AS complained,
                  count(DISTINCT ee.provider_message_id) FILTER (WHERE ee.event_type = 'opened')     AS opened,
                  count(DISTINCT ee.provider_message_id) FILTER (WHERE ee.event_type = 'clicked')    AS clicked
           FROM email_messages em
           JOIN email_events ee ON ee.provider_message_id = em.provider_message_id
           WHERE em.template_key IS NOT NULL
           GROUP BY em.template_key
         ) ev ON ev.template_key = t.template_key
         -- Conversions attributed per campaign (Phase 2, Task 9). Pre-aggregated
         -- in a subquery keyed by utm_campaign so the LEFT JOIN is 1:1 per template
         -- and CANNOT multiply the m/ev per-message send/open counts above.
         LEFT JOIN (
           SELECT utm_campaign,
                  count(*)                     AS conversions,
                  COALESCE(sum(amount_eur), 0) AS conversion_value
           FROM conversions
           WHERE goal = 'purchase' AND utm_campaign IS NOT NULL
           GROUP BY utm_campaign
         ) cv ON cv.utm_campaign = t.utm_campaign
         ORDER BY t.created_at DESC
         LIMIT 500`,
        [],
      );

      const runsRes = await query<{
        id: number;
        automation_name: string;
        started_at: string;
        recipient_count: number;
        run_status: string;
        sent: number;
        delivered: number;
        bounced: number;
        opened: number;
        clicked: number;
      }>(
        `SELECT
           cr.id,
           a.name AS automation_name,
           cr.started_at,
           cr.recipient_count,
           cr.run_status,
           COALESCE(m.sent, 0)::int       AS sent,
           COALESCE(ev.delivered, 0)::int AS delivered,
           COALESCE(ev.bounced, 0)::int   AS bounced,
           COALESCE(ev.opened, 0)::int    AS opened,
           COALESCE(ev.clicked, 0)::int   AS clicked
         FROM campaign_runs cr
         JOIN automations a ON a.id = cr.automation_id
         LEFT JOIN (
           SELECT campaign_run_id,
                  count(*) FILTER (WHERE delivery_status IN ('sent','delivered','bounced','complained')) AS sent
           FROM email_messages
           WHERE campaign_run_id IS NOT NULL
           GROUP BY campaign_run_id
         ) m ON m.campaign_run_id = cr.id
         LEFT JOIN (
           SELECT em.campaign_run_id,
                  count(DISTINCT ee.provider_message_id) FILTER (WHERE ee.event_type = 'delivered') AS delivered,
                  count(DISTINCT ee.provider_message_id) FILTER (WHERE ee.event_type = 'bounced')   AS bounced,
                  count(DISTINCT ee.provider_message_id) FILTER (WHERE ee.event_type = 'opened')    AS opened,
                  count(DISTINCT ee.provider_message_id) FILTER (WHERE ee.event_type = 'clicked')   AS clicked
           FROM email_messages em
           JOIN email_events ee ON ee.provider_message_id = em.provider_message_id
           WHERE em.campaign_run_id IS NOT NULL
           GROUP BY em.campaign_run_id
         ) ev ON ev.campaign_run_id = cr.id
         ORDER BY cr.started_at DESC
         LIMIT 200`,
        [],
      );

      res.json({
        templates: templatesRes.rows,
        runs: runsRes.rows.map((r) => ({
          id: r.id,
          automationName: r.automation_name,
          startedAt: r.started_at,
          recipientCount: r.recipient_count,
          runStatus: r.run_status,
          sent: r.sent,
          delivered: r.delivered,
          bounced: r.bounced,
          opened: r.opened,
          clicked: r.clicked,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

/* -------------------------------------------------------------------------- */
/* Fire-and-forget send dispatcher                                              */
/* -------------------------------------------------------------------------- */

interface AutomationRow {
  id: number;
  name: string;
  channel: string;
  template_id: string;
}

interface RecipientRow {
  user_id: number;
  marketing_opt_in: boolean;
  email: string | null;
}

/**
 * WhatsApp-only fire-and-forget dispatcher (Task 6 left this path untouched).
 * The email channel no longer reaches here — it goes through the real enqueue
 * pipeline (runAdhocEmailCampaign). Phone-based per-user routing for WhatsApp is
 * a follow-up NOVA ticket, so this still only records admin intent.
 */
async function dispatchCampaignRun(
  runId: number,
  automation: AutomationRow,
  recipients: RecipientRow[],
): Promise<void> {
  let sent = 0;
  let failed = 0;

  for (const recipient of recipients) {
    try {
      // Defense-in-depth: re-verify consent in the dispatch path so a bypassed
      // pre-filter can never reach the actual send (same hard rail as the route handler).
      assertAudienceSendAllowed("marketing", { marketingOptIn: recipient.marketing_opt_in });

      if (automation.channel === "whatsapp") {
        const waToken = process.env["WHATSAPP_API_TOKEN"];
        const waPhoneId = process.env["WHATSAPP_PHONE_ID"];
        if (waToken && waPhoneId) {
          // Phone-based routing per user is a follow-up NOVA ticket.
          // Increment sent to record admin intent; actual Graph API call needs
          // user phone lookup wired in that ticket.
          sent++;
        } else {
          failed++;
        }
      } else {
        failed++;
      }
    } catch {
      failed++;
    }
  }

  const runStatus = recipients.length === 0 || sent > 0 ? "done" : "failed";
  await query(
    `UPDATE campaign_runs
     SET run_status = $1, completed_at = now(), summary = $2
     WHERE id = $3`,
    [runStatus, JSON.stringify({ sent, failed }), runId],
  );
}
