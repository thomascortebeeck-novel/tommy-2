/**
 * Partner-confirm escalation sweep (J5, spec D5). Times out stale confirm
 * tokens, re-points slots to the next ranked candidate via orchestrate, or moves
 * a booking to no_availability when candidates are exhausted.
 */
import {
  assertTransition,
  assertOutboundAllowed,
  isE2ETestMode,
  E2E_PARTNER_CONFIRM_TIMEOUT_MS,
  type BookingStatus,
} from "@novel/shared";
import type { WorkerDeps } from "../deps.js";
import { scheduleMessage } from "@novel/scheduling";
import { notifyPartnerSlack } from "./partner.js";
import { handleOrchestrate } from "./orchestrate.js";

export interface EscalateSummary {
  /** contacting bookings inspected this sweep. */
  processed: number;
  /** bookings escalated to their next ranked candidate (new token + outreach). */
  escalated: number;
  /** bookings that ran out of candidates → moved to no_availability. */
  exhausted: number;
}

const DEFAULT_PARTNER_CONFIRM_TIMEOUT_MS = 24 * 60 * 60 * 1000; // 24h

/** Effective partner-confirm timeout, in cascade order (J5 + J7 spec D8):
 *  injected dep → explicit PARTNER_CONFIRM_TIMEOUT_MS env → 30s when
 *  E2E_TEST_MODE=1 → 24h prod default. Exported for the cascade tests. */
export function resolvePartnerConfirmTimeoutMs(
  deps: Pick<WorkerDeps, "partnerConfirmTimeoutMs">,
): number {
  if (deps.partnerConfirmTimeoutMs !== undefined) return deps.partnerConfirmTimeoutMs;
  const env = Number(process.env["PARTNER_CONFIRM_TIMEOUT_MS"] ?? "");
  if (Number.isFinite(env) && env > 0) return env;
  if (isE2ETestMode()) return E2E_PARTNER_CONFIRM_TIMEOUT_MS;
  return DEFAULT_PARTNER_CONFIRM_TIMEOUT_MS;
}

/**
 * Partner-confirm escalation sweep (J5, spec D5). For every booking in
 * `contacting` (optionally scoped to `onlyBookingId`, as the API's
 * partner-decline path does):
 *
 *   1. If its newest unused confirm token is older than the timeout, the token
 *      is invalidated (used_at stamped, action left NULL) and the contacted
 *      candidate — the current top-ranked non-excluded candidate belonging to
 *      that token's partner — is marked `excluded_reason='timeout'`.
 *   2. Every slot whose top eligible candidate lacks a live (unused) token is
 *      re-contacted through the orchestrate machinery (token mint + templated
 *      partner outreach — never duplicated template logic).
 *   3. When any slot has no eligible candidates left, the booking transitions
 *      contacting → no_availability (assertTransition) and the user
 *      notification is enqueued the same way the decline path does (append-only
 *      whatsapp_messages row, idempotent via step_key).
 *
 * Idempotent: a fresh unused token means the slot is covered and skipped, so
 * repeated runs (any `asOf`) are no-ops until the next timeout actually lapses.
 */
export async function handleEscalate(
  now: Date,
  deps: WorkerDeps,
  onlyBookingId?: number,
): Promise<EscalateSummary> {
  const { dbQuery, dbWithTransaction } = deps;
  const summary: EscalateSummary = { processed: 0, escalated: 0, exhausted: 0 };

  // Legacy mode (no partner webhook secret): orchestrate auto-confirms and no
  // tokens exist — there is nothing to escalate.
  if (!deps.partnerWebhookSecret) return summary;

  const timeoutMs = resolvePartnerConfirmTimeoutMs(deps);

  const { rows: bookings } = await dbQuery<{
    booking_id: number;
    user_id: number;
    date: string;
    start_time_pref: string | null;
  }>(
    `SELECT booking_id, user_id, date::text AS date, start_time_pref
       FROM bookings
      WHERE status = 'contacting'
        AND ($1::bigint IS NULL OR booking_id = $1::bigint)`,
    [onlyBookingId ?? null]
  );

  for (const b of bookings) {
    summary.processed++;

    // Newest unused confirm token for this booking (spec D5 keys the timeout
    // on it; a decline consumes its token so tok is absent on that path).
    const { rows: tokRows } = await dbQuery<{
      id: number;
      partner_id: number | null;
      created_at: string;
    }>(
      `SELECT id, partner_id, created_at
         FROM partner_confirm_tokens
        WHERE booking_id = $1 AND used_at IS NULL
        ORDER BY created_at DESC
        LIMIT 1`,
      [b.booking_id]
    );
    const tok = tokRows[0];

    if (tok && now.getTime() - new Date(tok.created_at).getTime() >= timeoutMs) {
      // Timed out: invalidate the token (single-use rail — the partner can no
      // longer accept a booking we are escalating away from) and exhaust the
      // candidate that partner was contacted about.
      await dbWithTransaction(async (client) => {
        await client.query(
          `UPDATE partner_confirm_tokens SET used_at = $1
            WHERE id = $2 AND used_at IS NULL`,
          [now.toISOString(), tok.id]
        );
        await client.query(
          `UPDATE match_candidates SET excluded_reason = 'timeout'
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
          [b.booking_id, tok.partner_id]
        );
      });
    }

    // Re-evaluate the booking's slots: per slot, the top eligible candidate
    // (NULL entity_id → exhausted) and whether that candidate's partner still
    // holds a live token (no live token → outreach needed). Slots already
    // confirmed by a partner accept (J8 partial accept, spec D5) are settled:
    // they must never be re-contacted and can never exhaust the booking.
    const { rows: slotStates } = await dbQuery<{
      slot_type: "activity" | "restaurant";
      entity_id: number | null;
      partner_id: number | null;
      has_unused_token: boolean;
    }>(
      `SELECT st.slot_type,
              top.entity_id,
              top.partner_id,
              EXISTS (
                SELECT 1 FROM partner_confirm_tokens t
                 WHERE t.booking_id = $1
                   AND t.partner_id = top.partner_id
                   AND t.used_at IS NULL
              ) AS has_unused_token
         FROM (SELECT DISTINCT mc.slot_type
                 FROM match_candidates mc
                WHERE mc.booking_id = $1
                  AND NOT EXISTS (
                    SELECT 1 FROM booking_slots bs
                     WHERE bs.booking_id = $1
                       AND bs.slot_type = mc.slot_type
                       AND bs.slot_status = 'confirmed'
                  )) st
         LEFT JOIN LATERAL (
           SELECT mc.entity_id, COALESCE(a.partner_id, r.partner_id) AS partner_id
             FROM match_candidates mc
             LEFT JOIN activities  a ON mc.slot_type = 'activity'   AND a.activity_id   = mc.entity_id
             LEFT JOIN restaurants r ON mc.slot_type = 'restaurant' AND r.restaurant_id = mc.entity_id
            WHERE mc.booking_id = $1 AND mc.slot_type = st.slot_type
              AND mc.excluded_reason IS NULL
              -- Skip entities already attached to ANOTHER active booking:
              -- the booking_slots_active_entity_uniq backstop (NOVA-659)
              -- would reject the re-point with a 23505 and 500 the sweep.
              AND NOT EXISTS (
                SELECT 1 FROM booking_slots held
                 WHERE held.matched_entity_id = mc.entity_id
                   AND held.booking_id <> $1
                   AND held.slot_status NOT IN ('cancelled', 'refunded')
              )
            ORDER BY mc.rank ASC
            LIMIT 1
         ) top ON true`,
      [b.booking_id]
    );

    const anySlotExhausted = slotStates.some((s) => s.entity_id === null);
    const needySlots = slotStates.filter((s) => s.entity_id !== null && !s.has_unused_token);

    if (anySlotExhausted) {
      // No candidates remain for at least one slot → the evening cannot be
      // arranged. contacting → no_availability + user notification, enqueued
      // the same way the decline path does (hard rail §24.2: append-only,
      // never sent directly; idempotent via step_key).
      await dbWithTransaction(async (client) => {
        const { rows: lockRows } = await client.query<{ status: string }>(
          `SELECT status FROM bookings WHERE booking_id = $1 FOR UPDATE`,
          [b.booking_id]
        );
        const status = lockRows[0]?.status as BookingStatus | undefined;
        if (status !== "contacting") return;
        assertTransition("contacting", "no_availability");
        await client.query(
          `UPDATE bookings SET status = 'no_availability' WHERE booking_id = $1`,
          [b.booking_id]
        );

        assertOutboundAllowed({
          trigger: "booking_declined",
          channel: "whatsapp",
          templateId: "user_booking_declined",
        });
        const { rows: existing } = await client.query<{ count: string }>(
          `SELECT count(*)::int AS count FROM whatsapp_messages
            WHERE booking_id = $1 AND step_key = 'booking_no_availability'`,
          [b.booking_id]
        );
        if (Number(existing[0]?.count ?? 0) === 0) {
          const startTime = b.start_time_pref ?? "20:00";
          const declinedScheduledFor = `${b.date} ${startTime}:00+02`;
          const { rows: declinedRows } = await client.query<{ id: number }>(
            `INSERT INTO whatsapp_messages
               (booking_id, user_id, step_key, template_id, scheduled_for)
             VALUES ($1, $2, 'booking_no_availability', 'user_booking_declined', $3::timestamptz)
             RETURNING id`,
            [b.booking_id, b.user_id, declinedScheduledFor]
          );
          if (declinedRows[0]) {
            await scheduleMessage({
              channel: "whatsapp",
              messageId: declinedRows[0].id,
              scheduledFor: new Date(declinedScheduledFor),
            });
          }
        }
      });
      summary.exhausted++;
      await notifyPartnerSlack(
        `Booking #${b.booking_id} exhausted all ranked candidates — moved to no_availability`,
        deps
      );
      continue;
    }

    if (needySlots.length === 0) continue; // every slot covered by a live token — no-op

    // Point the slots at their new top candidate, then reuse the orchestrate
    // machinery (token mint + templated partner outreach) for those slots only.
    await dbWithTransaction(async (client) => {
      for (const s of needySlots) {
        await client.query(
          `UPDATE booking_slots
              SET matched_entity_id = $1
            WHERE booking_id = $2 AND slot_type = $3 AND slot_status <> 'confirmed'`,
          [s.entity_id, b.booking_id, s.slot_type]
        );
      }
    });
    await handleOrchestrate(b.booking_id, deps, {
      slotTypes: needySlots.map((s) => s.slot_type),
    });
    summary.escalated++;
    await notifyPartnerSlack(
      `Booking #${b.booking_id} escalated to next candidate for slot(s): ${needySlots
        .map((s) => s.slot_type)
        .join(", ")}`,
      deps
    );
  }

  return summary;
}
