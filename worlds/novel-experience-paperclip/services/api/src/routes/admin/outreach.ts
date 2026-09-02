/**
 * Admin partner-outreach queue (2026-08-07).
 *
 * POST /admin/outreach/draft     — build/refresh drafts for pitchable suggestions
 * GET  /admin/outreach           — the queue (?status=)
 * POST /admin/outreach/dispatch  — SEND selected drafts. Admin-pressed, always.
 * PATCH /admin/outreach/:id      — record a reply / mark skipped
 *
 * HARD RAIL: the app never sends on its own. `partner_pitch` is an ADMIN-ONLY
 * action in the messaging policy, NOT an automated trigger — the automated
 * allowlist is transactional-only by a guarded invariant, and a partnership
 * pitch is marketing (the venue is not a partner yet). Dispatch therefore
 * requires an admin identity, records who pressed it, and runs
 * `assertAdminActionAllowed` per message. Drafting is automatic; dispatching is
 * not, by design.
 *
 * HARD RAIL: marketing carries an opt-out. `outreach_suppressions` is it —
 * checked at draft time AND again at send time.
 *
 * HARD RAIL: template-only. `params` feed a renderer; no free-form body is ever
 * accepted from a request.
 *
 * HARD RAIL (operator 2026-08-10): TWO separate human acts. An admin must first
 * ACCEPT the draft's content (`drafted` -> `approved`, POST .../approve), and
 * only then may dispatch it. Dispatch skips anything not `approved`, and the DB
 * refuses a `sent` row that carries no approver. Before this, one click could
 * approve and send in the same motion, which is not review.
 */
import type { IRouter } from "express";
import { query } from "@novel/db";
import { z } from "zod";
import type { AppDeps } from "../../app.js";
import { requireAuth, requireAdmin, type AuthRequest } from "../middleware.js";
import { notifySlack } from "../../lib/notifySlack.js";
import { assertAdminActionAllowed, type BookingProfile } from "@novel/shared";
import { buildPitchDraft, type SuggestionForDraft } from "../../lib/outreach/draft-builder.js";
import { renderPartnerPitch } from "../../lib/marketing/email-templates.js";
import { sendEmail } from "../../lib/mailer.js";

/** Cold-outreach volume cap per dispatch (deliverability: outreach shares the
 *  customer sending domain, operator decision 2026-08-06). */
const MAX_PER_DISPATCH = 25;

const DispatchBody = z.object({
  outreachIds: z.array(z.number().int().positive()).min(1).max(MAX_PER_DISPATCH),
});

const ReplyBody = z.object({
  status: z.enum(["replied", "skipped", "bounced"]),
  replySummary: z.string().max(2000).optional(),
  skipReason: z.string().max(200).optional(),
});

interface DraftRow {
  outreach_id: number;
  suggestion_id: number;
  to_email: string | null;
  template_id: string;
  language: "nl" | "en";
  params: Record<string, unknown>;
  status: string;
}

export function registerOutreachRoutes(router: IRouter, deps: AppDeps): void {
  const adminOnly = [requireAuth(deps), requireAdmin(deps)];

  // POST /admin/outreach/draft — auto-draft for every suggestion that needs a
  // pitch and can be reached. Idempotent: the partial unique index on
  // (suggestion_id, kind) means re-running refreshes rather than duplicating.
  router.post("/outreach/draft", ...adminOnly, async (_req, res, next) => {
    try {
      // Age out pitches nobody ever answered. Without this a silent venue sits
      // in `pitching` forever: never re-pitched (we do not re-pitch a venue
      // mid-conversation) and never publishable (the gate needs `agreed`), so
      // it would quietly leave the pipeline without anyone noticing.
      //
      // Done here rather than as a worker sweep because the whole loop is
      // admin-paced anyway — nothing sends without a click, so ageing on the
      // same click is proportionate. Move it to /tasks if dispatch ever
      // becomes automatic.
      const staleDays = Number(process.env["OUTREACH_STALE_DAYS"] ?? "14");
      const aged = await query(
        `UPDATE venue_suggestions
            SET partnership_status = 'unreachable', updated_at = now()
          WHERE partnership_status = 'pitching'
            AND suggestion_id IN (
              SELECT suggestion_id FROM outreach_drafts
               WHERE kind = 'pitch' AND status = 'sent' AND reply_at IS NULL
                 AND sent_at < now() - ($1 || ' days')::interval
            )
          RETURNING suggestion_id`,
        [String(staleDays)],
      );
      const agedOut = aged.rowCount ?? 0;

      const rows = await query<{
        suggestion_id: number;
        name: string;
        kind: "restaurant" | "activity";
        city: string;
        partnership_status: string;
        reservation_email: string | null;
        booking_profile: BookingProfile | null;
      }>(
        `SELECT suggestion_id, name, kind, city, partnership_status,
                reservation_email, booking_profile
           FROM venue_suggestions
          WHERE status IN ('approved','needs_review')
            AND partnership_status IN ('unknown','unreachable')
          ORDER BY created_at
          LIMIT 200`,
      );

      // partner_pitch is MARKETING, so the opt-out list is a real gate, not a
      // nicety. Loaded once and passed in, so a suppressed address never even
      // reaches the queue for someone to tick.
      const supp = await query<{ email: string }>(`SELECT email FROM outreach_suppressions`);
      const suppressed = new Set(supp.rows.map((r) => r.email.toLowerCase()));

      let drafted = 0;
      const skipped: Record<string, number> = {};

      for (const r of rows.rows) {
        const input: SuggestionForDraft = {
          suggestionId: r.suggestion_id,
          name: r.name,
          kind: r.kind,
          city: r.city,
          partnershipStatus: r.partnership_status,
          reservationEmail: r.reservation_email,
          bookingProfile: r.booking_profile,
        };
        const outcome = buildPitchDraft(input, suppressed);

        if (outcome.action === "skip") {
          skipped[outcome.reason] = (skipped[outcome.reason] ?? 0) + 1;
          // A venue we cannot reach is the admin's worklist, so it is recorded
          // as a visible skipped row rather than silently omitted.
          if (outcome.reason === "no_email") {
            await query(
              `INSERT INTO outreach_drafts (suggestion_id, kind, template_id, status, skip_reason)
               VALUES ($1, 'pitch', 'partner_pitch_email', 'skipped', 'no_email')
               ON CONFLICT DO NOTHING`,
              [r.suggestion_id],
            );
          }
          continue;
        }

        await query(
          `INSERT INTO outreach_drafts
             (suggestion_id, kind, to_email, template_id, language, params, status)
           VALUES ($1, 'pitch', $2, $3, 'nl', $4, 'drafted')
           ON CONFLICT (suggestion_id, kind) WHERE status IN ('drafted','approved','queued')
           DO UPDATE SET to_email = EXCLUDED.to_email,
                         params = EXCLUDED.params,
                         -- Content changed, so any prior acceptance is stale:
                         -- drop back to 'drafted' and make someone read it again.
                         status = 'drafted',
                         approved_by = NULL,
                         approved_at = NULL,
                         updated_at = now()`,
          [r.suggestion_id, outcome.toEmail, outcome.templateId, JSON.stringify(outcome.params)],
        );
        drafted += 1;
      }

      res.json({ drafted, skipped, agedOut });
    } catch (err) {
      next(err);
    }
  });

  // GET /admin/outreach — the queue. `skipped` rows surface the human worklist.
  router.get("/outreach", ...adminOnly, async (req, res, next) => {
    const status = typeof req.query["status"] === "string" ? req.query["status"] : "";
    try {
      const rows = await query(
        `SELECT o.outreach_id, o.suggestion_id, o.kind, o.to_email, o.template_id,
                o.language, o.params, o.status, o.skip_reason, o.sent_at, o.sent_by,
                o.approved_by, o.approved_at,
                o.reply_at, o.reply_summary, o.created_at,
                s.name AS venue_name, s.kind AS venue_kind, s.partnership_status
           FROM outreach_drafts o
           JOIN venue_suggestions s ON s.suggestion_id = o.suggestion_id
          WHERE ($1 = '' OR o.status = $1)
          ORDER BY (o.status = 'skipped') DESC, o.created_at
          LIMIT 200`,
        [status],
      );
      res.json({ outreach: rows.rows });
    } catch (err) {
      next(err);
    }
  });

  // GET /admin/outreach/:id/preview — the exact rendered email, plus a mailto:
  // so the admin can open it in their own client and send it by hand instead.
  // Sending from your own mailbox is the most conservative option there is: the
  // human literally writes the send, and nothing leaves this service.
  router.get("/outreach/:id/preview", ...adminOnly, async (req, res, next) => {
    const id = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(id)) { res.status(400).json({ error: "invalid_id" }); return; }
    try {
      const rows = await query<DraftRow>(
        `SELECT outreach_id, suggestion_id, to_email, template_id, language, params, status
           FROM outreach_drafts WHERE outreach_id = $1`,
        [id],
      );
      const d = rows.rows[0];
      if (!d) { res.status(404).json({ error: "not_found" }); return; }

      const p = d.params ?? {};
      const content = renderPartnerPitch({
        lang: d.language === "en" ? "en" : "nl",
        venueName: String(p["venueName"] ?? ""),
        kind: p["kind"] === "restaurant" ? "restaurant" : "activity",
        prepaymentSeen: p["prepaymentSeen"] === true,
        city: String(p["city"] ?? "Antwerpen"),
      });

      const mailto = d.to_email
        ? `mailto:${encodeURIComponent(d.to_email)}` +
          `?subject=${encodeURIComponent(content.subject)}` +
          `&body=${encodeURIComponent(content.text)}`
        : null;

      res.json({
        outreachId: d.outreach_id,
        toEmail: d.to_email,
        status: d.status,
        subject: content.subject,
        text: content.text,
        html: content.html,
        mailtoUrl: mailto,
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /admin/outreach/:id/suppress — record an opt-out. partner_pitch is
  // MARKETING, so this is the obligation that category carries: once someone
  // says no, that address is never written to again by any outreach path.
  router.post("/outreach/:id/suppress", ...adminOnly, async (req, res, next) => {
    const id = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(id)) { res.status(400).json({ error: "invalid_id" }); return; }
    const reason = ["declined", "bounced", "complaint", "manual"].includes(String(req.body?.reason))
      ? String(req.body.reason)
      : "manual";
    const { uid } = req as AuthRequest;
    try {
      const rows = await query<{ to_email: string | null; suggestion_id: number }>(
        `SELECT to_email, suggestion_id FROM outreach_drafts WHERE outreach_id = $1`, [id],
      );
      const d = rows.rows[0];
      if (!d) { res.status(404).json({ error: "not_found" }); return; }
      if (d.to_email) {
        await query(
          `INSERT INTO outreach_suppressions (email, reason, created_by)
           VALUES (lower($1), $2, $3)
           ON CONFLICT (email) DO UPDATE SET reason = EXCLUDED.reason`,
          [d.to_email, reason, uid],
        );
      }
      await query(
        `UPDATE outreach_drafts SET status = 'skipped', skip_reason = $2, updated_at = now()
          WHERE outreach_id = $1`,
        [id, reason],
      );
      await query(
        `UPDATE venue_suggestions SET partnership_status = 'declined', updated_at = now()
          WHERE suggestion_id = $1 AND partnership_status IN ('unknown','pitching','unreachable')`,
        [d.suggestion_id],
      );
      res.json({ suppressed: d.to_email, reason });
    } catch (err) {
      next(err);
    }
  });

  // POST /admin/outreach/:id/approve — the admin has READ this draft and accepts
  // the content. Separate from sending it: accepting is a judgement about the
  // words, dispatching is a judgement about the moment.
  router.post("/outreach/:id/approve", ...adminOnly, async (req, res, next) => {
    const id = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(id)) { res.status(400).json({ error: "invalid_id" }); return; }
    const { uid } = req as AuthRequest;
    try {
      const result = await query(
        `UPDATE outreach_drafts
            SET status = 'approved', approved_by = $2, approved_at = now(), updated_at = now()
          WHERE outreach_id = $1 AND status = 'drafted'
        RETURNING outreach_id, status`,
        [id, uid],
      );
      if ((result.rowCount ?? 0) === 0) {
        res.status(409).json({ error: "not_approvable" });
        return;
      }
      res.json({ outreach: result.rows[0] });
    } catch (err) {
      next(err);
    }
  });

  // POST /admin/outreach/:id/unapprove — change of mind before sending. Clears
  // the approver so the row cannot satisfy the sent-row constraint.
  router.post("/outreach/:id/unapprove", ...adminOnly, async (req, res, next) => {
    const id = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(id)) { res.status(400).json({ error: "invalid_id" }); return; }
    try {
      const result = await query(
        `UPDATE outreach_drafts
            SET status = 'drafted', approved_by = NULL, approved_at = NULL, updated_at = now()
          WHERE outreach_id = $1 AND status = 'approved'
        RETURNING outreach_id, status`,
        [id],
      );
      if ((result.rowCount ?? 0) === 0) { res.status(409).json({ error: "not_unapprovable" }); return; }
      res.json({ outreach: result.rows[0] });
    } catch (err) {
      next(err);
    }
  });

  // POST /admin/outreach/dispatch — THE send. Admin-pressed, and only for drafts
  // an admin has already accepted.
  router.post("/outreach/dispatch", ...adminOnly, async (req, res, next) => {
    const parsed = DispatchBody.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const { uid } = req as AuthRequest;

    try {
      const rows = await query<DraftRow>(
        // 'approved' only: an unread draft is not dispatchable, however it was
        // selected. Ids that are still 'drafted' simply do not come back.
        `SELECT outreach_id, suggestion_id, to_email, template_id, language, params, status
           FROM outreach_drafts
          WHERE outreach_id = ANY($1::bigint[]) AND status = 'approved'`,
        [parsed.data.outreachIds],
      );

      const sent: number[] = [];
      const failed: Array<{ outreachId: number; error: string }> = [];
      // Anything the caller asked for that did not come back was not approved —
      // surface it rather than silently sending fewer than they expected.
      const loaded = new Set(rows.rows.map((r) => r.outreach_id));
      for (const id of parsed.data.outreachIds) {
        if (!loaded.has(id)) failed.push({ outreachId: id, error: "not_approved" });
      }

      for (const d of rows.rows) {
        if (!d.to_email) {
          failed.push({ outreachId: d.outreach_id, error: "no_email" });
          continue;
        }
        try {
          // Re-checked at send time as well as at draft time: a decline recorded
          // after the draft was built must still stop the send.
          const supp = await query<{ email: string }>(
            `SELECT email FROM outreach_suppressions WHERE lower(email) = lower($1)`,
            [d.to_email],
          );
          if ((supp.rowCount ?? 0) > 0) {
            failed.push({ outreachId: d.outreach_id, error: "suppressed" });
            continue;
          }

          // Per-send policy check. partner_pitch is an ADMIN-ONLY action, not an
          // automated trigger: AUTOMATED_MESSAGE_ALLOWLIST is transactional-only
          // by a guarded invariant, and this is marketing pressed by a human.
          assertAdminActionAllowed("partner_pitch", { freeform: false });

          const p = d.params ?? {};
          const content = renderPartnerPitch({
            lang: d.language === "en" ? "en" : "nl",
            venueName: String(p["venueName"] ?? ""),
            kind: p["kind"] === "restaurant" ? "restaurant" : "activity",
            prepaymentSeen: p["prepaymentSeen"] === true,
            city: String(p["city"] ?? "Antwerpen"),
          });

          await sendEmail({
            to: d.to_email,
            ...content,
            templateId: "partner_pitch_email",
          });

          await query(
            `UPDATE outreach_drafts
                SET status = 'sent', sent_by = $2, sent_at = now(), updated_at = now()
              WHERE outreach_id = $1`,
            [d.outreach_id, uid],
          );
          // The venue is now mid-conversation; the publish gate keeps it out of
          // the catalog until someone says yes.
          await query(
            `UPDATE venue_suggestions
                SET partnership_status = 'pitching', updated_at = now()
              WHERE suggestion_id = $1 AND partnership_status IN ('unknown','unreachable')`,
            [d.suggestion_id],
          );
          sent.push(d.outreach_id);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          failed.push({ outreachId: d.outreach_id, error: message });
          void notifySlack("admin/outreach", "partner pitch send failed", {
            outreachId: d.outreach_id,
            error: message,
          });
        }
      }

      res.json({ sent: sent.length, sentIds: sent, failed });
    } catch (err) {
      next(err);
    }
  });

  // PATCH /admin/outreach/:id — record a reply, a bounce, or a manual skip.
  router.patch("/outreach/:id", ...adminOnly, async (req, res, next) => {
    const id = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(id)) { res.status(400).json({ error: "invalid_id" }); return; }

    const parsed = ReplyBody.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const d = parsed.data;

    try {
      const result = await query(
        `UPDATE outreach_drafts
            SET status = $2,
                reply_summary = COALESCE($3, reply_summary),
                skip_reason = COALESCE($4, skip_reason),
                reply_at = CASE WHEN $2 = 'replied' THEN now() ELSE reply_at END,
                updated_at = now()
          WHERE outreach_id = $1
        RETURNING outreach_id, status`,
        [id, d.status, d.replySummary ?? null, d.skipReason ?? null],
      );
      if ((result.rowCount ?? 0) === 0) { res.status(404).json({ error: "not_found" }); return; }
      res.json({ outreach: result.rows[0] });
    } catch (err) {
      next(err);
    }
  });
}
