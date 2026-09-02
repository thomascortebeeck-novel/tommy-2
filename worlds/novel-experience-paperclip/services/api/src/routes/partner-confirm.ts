/**
 * NOVA-3865: Partner booking-confirm webhook.
 *
 * POST /partner/confirm
 *   Body: { token: string, action: "partner_accept" | "partner_decline" }
 *   No auth header — the signed token IS the credential.
 *
 * Validates the HMAC-SHA256 token, checks expiry, enforces single-use
 * idempotency, and acts on the booking:
 *   - partner_accept  → contacting → confirmed (assertTransition) + the user
 *     confirmation email is delivered automatically through the same shared
 *     path as POST /admin/bookings/:id/send-confirmation (J5, spec D5; the
 *     admin button stays as manual fallback and email_outbox guards double
 *     delivery).
 *   - partner_decline → escalation instead of hard-cancel (J5, spec D5): the
 *     declined partner's current top candidate is marked
 *     excluded_reason='partner_declined'; when a next ranked candidate remains
 *     the booking STAYS in `contacting` and the worker /tasks/escalate task is
 *     dispatched to mint a fresh token + partner outreach; when no candidates
 *     remain the booking transitions contacting → no_availability and the user
 *     notification is enqueued (append-only whatsapp_messages, never sent
 *     directly — hard rail §24.2).
 *
 * Admin visibility via Slack is preserved on both paths.
 */
import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { withTransaction } from "@novel/db";
import { scheduleMessage } from "@novel/scheduling";
import { assertTransition, isBookingStatus, assertOutboundAllowed } from "@novel/shared";
import { notifySlack } from "../lib/notifySlack.js";
import { verifyPartnerToken, hashToken } from "../lib/partnerToken.js";
import { deliverUserConfirmedEmail } from "../lib/user-confirmation.js";
import { enqueueTriggeredEmails, enqueueDepsFromApp } from "../lib/marketing/enqueue.js";
import { startConfirmedFlows } from "./flows.js";
import type { AppDeps } from "../app.js";

const VALID_ACTIONS = ["partner_accept", "partner_decline"] as const;
type ConfirmAction = (typeof VALID_ACTIONS)[number];

function isValidAction(v: unknown): v is ConfirmAction {
  return typeof v === "string" && (VALID_ACTIONS as readonly string[]).includes(v);
}

// Sentinel for business-logic errors that map to specific HTTP responses.
class ConfirmError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly responseBody: object,
  ) {
    super();
  }
}

export function partnerConfirmRouter(deps: AppDeps): IRouter {
  const router = Router();

  router.post("/confirm", async (req: Request, res: Response, next: NextFunction) => {
    const body = (req.body ?? {}) as { token?: unknown; action?: unknown };

    if (typeof body.token !== "string" || !isValidAction(body.action)) {
      res.status(422).json({
        error: "token (string) and action (partner_accept|partner_decline) are required",
      });
      return;
    }

    const token: string = body.token;
    const action: ConfirmAction = body.action;
    const secret = deps.partnerWebhookSecret;

    if (!secret) {
      res.status(503).json({ error: "partner_webhook_not_configured" });
      return;
    }

    // Stateless HMAC verification — no DB required at this stage.
    const claims = verifyPartnerToken(token, secret);
    if (!claims) {
      res.status(401).json({ error: "invalid_token" });
      return;
    }

    // Reject tokens past their 72-hour TTL before touching the DB.
    if (claims.expiresAt <= new Date()) {
      res.status(410).json({ error: "token_expired" });
      return;
    }

    const tokenHash = hashToken(token);
    let userId = 0;
    // Booking date (YYYY-MM-DD) captured inside the transaction so the post-commit
    // booking_confirmed enqueue can humanize it into params.booking_date.
    let bookingDateIso: string | null = null;
    // Resolved inside the transaction:
    //   accept → "confirmed"; decline → "contacting" (escalated) or
    //   "no_availability" (candidates exhausted).
    type ResultStatus = "confirmed" | "contacting" | "no_availability";
    // Cast keeps the union wide — assignments happen inside the transaction
    // closure, which TS control-flow analysis cannot see.
    let resultStatus: ResultStatus = "contacting" as ResultStatus;

    try {
      await withTransaction(async (client) => {
        // Lock the token row first to prevent concurrent replay.
        const tokenRow = await client.query<{ used_at: string | null }>(
          `SELECT used_at FROM partner_confirm_tokens WHERE token_hash = $1 FOR UPDATE`,
          [tokenHash],
        );

        if (tokenRow.rows.length === 0) {
          throw new ConfirmError(401, { error: "invalid_token" });
        }
        if (tokenRow.rows[0]!.used_at !== null) {
          throw new ConfirmError(409, { error: "token_already_used" });
        }

        // Lock and validate booking state.
        const bookingRow = await client.query<{
          status: string;
          user_id: number;
          date: string;
          start_time_pref: string | null;
        }>(
          `SELECT status, user_id, date, start_time_pref
           FROM bookings WHERE booking_id = $1 FOR UPDATE`,
          [claims.bookingId],
        );

        if (bookingRow.rows.length === 0) {
          throw new ConfirmError(404, { error: "booking_not_found" });
        }

        const booking = bookingRow.rows[0]!;
        userId = booking.user_id;
        bookingDateIso = booking.date;

        if (!isBookingStatus(booking.status) || booking.status !== "contacting") {
          throw new ConfirmError(409, { error: "wrong_state", currentStatus: booking.status });
        }

        // Consume the token — single-use guard (both paths).
        await client.query(
          `UPDATE partner_confirm_tokens SET used_at = now(), action = $1 WHERE token_hash = $2`,
          [action, tokenHash],
        );

        if (action === "partner_accept") {
          // J8 (spec D5 "partner accept of the LAST open slot"): an accept
          // confirms only THIS partner's slot(s). The booking transitions to
          // `confirmed` when no open (non-confirmed) slot remains — until then
          // it stays in `contacting` while the other slot's partner responds
          // (or the escalation sweep re-contacts the next candidate).
          //
          // The accepting partner's slot(s): per slot type, the current
          // top-ranked non-excluded candidate owned by claims.partnerId (same
          // convention as the decline path / escalation sweep). A legacy token
          // without a partner id (p=null) keeps the pre-J8 semantics: it
          // confirms every slot that has a top candidate.
          const { rows: acceptedSlots } = await client.query<{
            slot_type: string;
            entity_id: number;
          }>(
            `SELECT mc.slot_type, mc.entity_id
               FROM match_candidates mc
               LEFT JOIN activities  a ON mc.slot_type = 'activity'   AND a.activity_id   = mc.entity_id
               LEFT JOIN restaurants r ON mc.slot_type = 'restaurant' AND r.restaurant_id = mc.entity_id
              WHERE mc.booking_id = $1
                AND mc.excluded_reason IS NULL
                AND ($2::bigint IS NULL OR COALESCE(a.partner_id, r.partner_id) = $2::bigint)
                -- Never attach an entity another active booking already holds:
                -- booking_slots_active_entity_uniq (NOVA-659) would 23505 the
                -- whole accept otherwise (same guard as the escalation sweep).
                AND NOT EXISTS (
                  SELECT 1 FROM booking_slots held
                   WHERE held.matched_entity_id = mc.entity_id
                     AND held.booking_id <> $1
                     AND held.slot_status NOT IN ('cancelled', 'refunded')
                )
                -- Top rank among candidates that are BOTH non-excluded AND
                -- attachable — a held-but-not-excluded row must not shadow
                -- the candidate the escalation sweep actually contacted.
                AND mc.rank = (
                  SELECT min(mc2.rank) FROM match_candidates mc2
                   WHERE mc2.booking_id = mc.booking_id
                     AND mc2.slot_type = mc.slot_type
                     AND mc2.excluded_reason IS NULL
                     AND NOT EXISTS (
                       SELECT 1 FROM booking_slots held2
                        WHERE held2.matched_entity_id = mc2.entity_id
                          AND held2.booking_id <> mc2.booking_id
                          AND held2.slot_status NOT IN ('cancelled', 'refunded')
                     )
                )`,
            [claims.bookingId, claims.partnerId],
          );

          // Attach the accepted entity + mark the slot confirmed. This also
          // activates the DB-level uniqueness backstop on matched_entity_id
          // (booking_slots_active_entity_uniq, NOVA-659).
          for (const s of acceptedSlots) {
            await client.query(
              `UPDATE booking_slots
                  SET matched_entity_id = $1, slot_status = 'confirmed'
                WHERE booking_id = $2 AND slot_type = $3 AND slot_status <> 'confirmed'`,
              [s.entity_id, claims.bookingId, s.slot_type],
            );
          }

          // An accepted partner's other outstanding invites are void — without
          // this, the escalation sweep can pick up their still-unused token,
          // "time it out", and wrongly exclude a candidate whose partner
          // already said yes (single-use rail extended to the partner level).
          if (claims.partnerId != null) {
            await client.query(
              `UPDATE partner_confirm_tokens SET used_at = now()
                WHERE booking_id = $1 AND partner_id = $2 AND used_at IS NULL`,
              [claims.bookingId, claims.partnerId],
            );
          }

          const { rows: openSlots } = await client.query<{ count: number }>(
            `SELECT count(*)::int AS count FROM booking_slots
              WHERE booking_id = $1 AND slot_status <> 'confirmed'`,
            [claims.bookingId],
          );
          if (Number(openSlots[0]?.count ?? 0) > 0) {
            // Other slot(s) still open — booking stays `contacting`; no user
            // confirmation yet (that fires on the LAST accept only).
            resultStatus = "contacting";
            return;
          }

          // Last open slot accepted → the evening is locked in.
          // State transition (state machine enforced by assertTransition).
          assertTransition(booking.status, "confirmed");
          await client.query(
            `UPDATE bookings SET status = 'confirmed' WHERE booking_id = $1`,
            [claims.bookingId],
          );
          resultStatus = "confirmed";

          // Queue user notification (append-only hard rail §24.2 — never sent, logged only).
          // assertOutboundAllowed enforces the messaging governance allowlist before any enqueue.
          await enqueueUserNotification(client, {
            bookingId: claims.bookingId,
            userId,
            trigger: "booking_confirmed_whatsapp",
            templateId: "user_booking_confirmed",
            stepKey: "booking_confirmed_partner",
          });
          return;
        }

        // ── partner_decline → escalation (J5, spec D5) ──────────────────────
        // Mark the declined partner's currently-contacted candidate exhausted:
        // the top-ranked non-excluded candidate per slot whose entity belongs
        // to this partner (NOVA-291 excluded_reason convention).
        await client.query(
          `UPDATE match_candidates SET excluded_reason = 'partner_declined'
            WHERE id IN (
              SELECT mc.id
                FROM match_candidates mc
                LEFT JOIN activities  a ON mc.slot_type = 'activity'   AND a.activity_id   = mc.entity_id
                LEFT JOIN restaurants r ON mc.slot_type = 'restaurant' AND r.restaurant_id = mc.entity_id
               WHERE mc.booking_id = $1
                 AND mc.excluded_reason IS NULL
                 AND COALESCE(a.partner_id, r.partner_id) = $2
                 AND mc.rank = (
                   SELECT min(mc2.rank) FROM match_candidates mc2
                    WHERE mc2.booking_id = mc.booking_id
                      AND mc2.slot_type = mc.slot_type
                      AND mc2.excluded_reason IS NULL
                 )
            )`,
          [claims.bookingId, claims.partnerId],
        );

        // Does every slot still have an eligible next candidate?
        const exhausted = await client.query<{ slot_type: string }>(
          `SELECT st.slot_type
             FROM (SELECT DISTINCT slot_type FROM match_candidates WHERE booking_id = $1) st
            WHERE NOT EXISTS (
              SELECT 1 FROM match_candidates mc
               WHERE mc.booking_id = $1
                 AND mc.slot_type = st.slot_type
                 AND mc.excluded_reason IS NULL
            )`,
          [claims.bookingId],
        );

        if (exhausted.rows.length > 0) {
          // No candidates remain → contacting → no_availability + user
          // notification (same enqueue machinery as before, hard rail §24.2).
          assertTransition(booking.status, "no_availability");
          await client.query(
            `UPDATE bookings SET status = 'no_availability' WHERE booking_id = $1`,
            [claims.bookingId],
          );
          resultStatus = "no_availability";

          await enqueueUserNotification(client, {
            bookingId: claims.bookingId,
            userId,
            trigger: "booking_declined",
            templateId: "user_booking_declined",
            stepKey: "booking_declined_partner",
          });
          return;
        }

        // A next ranked candidate exists: the booking stays in `contacting`;
        // outreach + fresh token are minted by the worker escalate task
        // (dispatched after commit — reuses the orchestrate machinery, no
        // duplicated template logic here).
        resultStatus = "contacting";
      });

      if (action === "partner_accept" && resultStatus === "confirmed") {
        // J5: auto user confirmation through the shared admin code path — only
        // on the FINAL accept (booking now `confirmed`, J8 partial accepts skip).
        // Fire-and-forget; idempotent via email_outbox inside the helper.
        void deliverUserConfirmedEmail(claims.bookingId).catch((err) => {
          void notifySlack("partner/confirm", "user confirmation email failed", {
            bookingId: claims.bookingId,
            error: err instanceof Error ? err.message : String(err),
          });
        });
        // Marketing-platform booking_confirmed trigger (Task 6): enqueue any active
        // triggered email automations for this event. Wrapped so it can never
        // disturb the confirmation path.
        try {
          void enqueueTriggeredEmails(enqueueDepsFromApp(deps), "booking_confirmed", {
            userId,
            bookingId: claims.bookingId,
            bookingDateIso,
          });
        } catch (triggerErr) {
          void notifySlack("partner/confirm", "booking_confirmed enqueue failed", {
            bookingId: claims.bookingId,
            error: triggerErr instanceof Error ? triggerErr.message : String(triggerErr),
          });
        }
        // Confirmation is the moment the WhatsApp conversation starts —
        // kick off active booking_confirmed flows (e.g. the couple challenge).
        // Idempotent: whatsapp_flow_state is UNIQUE per (booking, flow).
        void startConfirmedFlows(claims.bookingId, deps.callWorkerTask).catch((err) => {
          void notifySlack("partner/confirm", "booking_confirmed flow start failed", {
            bookingId: claims.bookingId,
            error: err instanceof Error ? err.message : String(err),
          });
        });
      } else if (action === "partner_decline" && resultStatus === "contacting") {
        // J5: escalate to the next ranked candidate (fire-and-forget).
        deps.dispatch("escalate", claims.bookingId);
      }

      // Admin visibility via Slack (fire-and-forget — non-fatal).
      const alertMsg =
        action === "partner_accept"
          ? resultStatus === "confirmed"
            ? `Partner confirmed booking #${claims.bookingId} — now confirmed`
            : `Partner accepted their slot on booking #${claims.bookingId} — other slot(s) still open, stays contacting`
          : resultStatus === "no_availability"
            ? `Partner DECLINED booking #${claims.bookingId} — no candidates left, now no_availability`
            : `Partner DECLINED booking #${claims.bookingId} — escalating to next candidate`;
      void notifySlack("partner/confirm", alertMsg, {
        bookingId: claims.bookingId,
        partnerId: claims.partnerId,
        action,
      });

      res.json({ ok: true, bookingId: claims.bookingId, action, status: resultStatus });
    } catch (err) {
      if (err instanceof ConfirmError) {
        res.status(err.statusCode).json(err.responseBody);
        return;
      }
      await notifySlack("partner/confirm", "partner confirm transaction failed", {
        bookingId: claims.bookingId,
        action,
        error: err instanceof Error ? err.message : String(err),
      });
      next(err);
    }
  });

  return router;
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

interface NotificationParams {
  bookingId: number;
  userId: number;
  trigger: string;
  templateId: string;
  stepKey: string;
}

/** Enqueue a governed user notification on whatsapp_messages (append-only,
 *  never sent directly — hard rail §24.2). Idempotent via step_key.
 *
 *  scheduled_for = now(): confirmed/declined news goes out on the next
 *  dispatch sweep. (It was previously scheduled for the booking EVENING —
 *  the couple would have heard nothing until the day itself.) The body is
 *  rendered by the dispatch sweep from template_id at send time. */
async function enqueueUserNotification(
  client: { query: <T extends Record<string, unknown>>(text: string, params?: ReadonlyArray<unknown>) => Promise<{ rows: T[] }> },
  p: NotificationParams,
): Promise<void> {
  assertOutboundAllowed({ trigger: p.trigger, channel: "whatsapp", templateId: p.templateId });
  const existingStep = await client.query<{ count: string }>(
    `SELECT count(*)::int AS count FROM whatsapp_messages
     WHERE booking_id = $1 AND step_key = $2`,
    [p.bookingId, p.stepKey],
  );
  if (Number(existingStep.rows[0]?.count ?? 0) === 0) {
    const { rows } = await client.query<{ id: number }>(
      `INSERT INTO whatsapp_messages
         (booking_id, user_id, step_key, template_id, scheduled_for)
       VALUES ($1, $2, $3, $4, now())
       RETURNING id`,
      [p.bookingId, p.userId, p.stepKey, p.templateId],
    );
    if (rows[0]) {
      await scheduleMessage({ channel: "whatsapp", messageId: rows[0].id, scheduledFor: new Date() });
    }
  }
}
