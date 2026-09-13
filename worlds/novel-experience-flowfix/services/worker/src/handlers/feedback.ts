/**
 * Post-experience feedback chain + confirmed-flow kickoff. Enqueues the
 * one-at-a-time activity/restaurant/overall feedback asks, captures a bare 1–5
 * WhatsApp reply, and (legacy auto-confirm path) starts booking_confirmed flows.
 */
import type { WorkerDeps } from "../deps.js";
import { assertOutboundAllowed } from "@novel/shared";
import { renderTemplate, type TemplateId } from "../templates.js";
import { scheduleMessage } from "@novel/scheduling";
import { startFlow, type FlowEngineDeps } from "../flow-engine.js";
import { loadBookingVenues } from "./venues.js";

const FEEDBACK_ASKS = [
  { slot: "activity", trigger: "dayof_feedback_activity", templateId: "user_feedback_activity" as TemplateId, stepKey: "dayof_feedback_activity" },
  { slot: "restaurant", trigger: "dayof_feedback_restaurant", templateId: "user_feedback_restaurant" as TemplateId, stepKey: "dayof_feedback_restaurant" },
  { slot: null, trigger: "dayof_feedback_overall", templateId: "user_feedback_overall" as TemplateId, stepKey: "dayof_feedback_overall" },
] as const;

/** Whether a feedback ask has a stored answer: activity/restaurant land in
 *  `reviews` (booking_id, slot_type), overall in `experience_review`. */
async function feedbackAskAnswered(
  bookingId: number,
  slot: "activity" | "restaurant" | null,
  deps: WorkerDeps,
): Promise<boolean> {
  const { rows } = slot
    ? await deps.dbQuery<{ n: number }>(
        `SELECT 1 AS n FROM reviews WHERE booking_id = $1 AND slot_type = $2 LIMIT 1`,
        [bookingId, slot],
      )
    : await deps.dbQuery<{ n: number }>(
        `SELECT 1 AS n FROM experience_review WHERE booking_id = $1 LIMIT 1`,
        [bookingId],
      );
  return rows.length > 0;
}

/** Enqueue the NEXT open post-experience feedback ask for a finished evening:
 *  activity / restaurant only when that slot existed, overall always; one at a
 *  time in that order. Re-entrant + idempotent: already-sent-but-unanswered →
 *  do nothing (waiting on the reply); answered → move to the next question. */
export async function enqueueFeedbackAsks(
  b: { booking_id: number; user_id: number; language: string },
  deps: WorkerDeps,
): Promise<void> {
  const { rows: slots } = await deps.dbQuery<{ slot_type: string }>(
    `SELECT DISTINCT slot_type FROM booking_slots WHERE booking_id = $1`,
    [b.booking_id]
  );
  const had = new Set(slots.map((s) => s.slot_type));
  const lang = (b.language === "en" ? "en" : "nl") as "nl" | "en";

  for (const ask of FEEDBACK_ASKS) {
    if (ask.slot && !had.has(ask.slot)) continue;

    if (await feedbackAskAnswered(b.booking_id, ask.slot, deps)) continue;

    const { rows: sent } = await deps.dbQuery<{ n: number }>(
      `SELECT 1 AS n FROM whatsapp_messages WHERE booking_id = $1 AND step_key = $2 LIMIT 1`,
      [b.booking_id, ask.stepKey],
    );
    if (sent.length > 0) return; // pending answer — the chain waits here

    assertOutboundAllowed({ trigger: ask.trigger, channel: "whatsapp", templateId: ask.templateId });
    const body = renderTemplate(ask.templateId, lang, { bookingId: b.booking_id });
    const { rows: feedbackRows } = await deps.dbQuery<{ id: number }>(
      // C2: atomic idempotent enqueue — key equals the old (booking_id, step_key).
      `INSERT INTO whatsapp_messages
         (booking_id, user_id, step_key, body, template_id, scheduled_for, dedupe_key)
       VALUES ($1, $2, $3, $4, $5, now(), 'wa:' || $3 || ':' || $1)
       ON CONFLICT (dedupe_key) DO NOTHING
       RETURNING id`,
      [b.booking_id, b.user_id, ask.stepKey, body, ask.templateId]
    );
    if (feedbackRows[0]) {
      await scheduleMessage({ channel: "whatsapp", messageId: feedbackRows[0].id, scheduledFor: new Date() });
    }
    return; // one question at a time
  }
}

export interface FeedbackCaptureResult {
  captured: boolean;
  bookingId?: number;
  stepKey?: string;
}

/** Capture a bare 1–5 WhatsApp reply as the answer to the couple's OLDEST
 *  open feedback ask (sent, unanswered, within 72h), store it in
 *  reviews / experience_review (append-only, idempotent) and send the next
 *  question in the chain. Returns captured:false when nothing is open — the
 *  webhook then treats the digit as a possible flow keyword instead. */
export async function handleFeedbackCapture(
  fromPhone: string,
  rating: number,
  deps: WorkerDeps,
): Promise<FeedbackCaptureResult> {
  const { rows: open } = await deps.dbQuery<{
    booking_id: number;
    user_id: number;
    language: string;
    step_key: string;
  }>(
    `SELECT wm.booking_id, b.user_id, b.language, wm.step_key
       FROM whatsapp_messages wm
       JOIN bookings b ON b.booking_id = wm.booking_id
       JOIN users u ON u.user_id = b.user_id
      WHERE u.phone = $1
        AND wm.step_key IN ('dayof_feedback_activity','dayof_feedback_restaurant','dayof_feedback_overall')
        AND wm.sent_at IS NOT NULL
        AND wm.sent_at > now() - interval '72 hours'
        AND CASE wm.step_key
              WHEN 'dayof_feedback_activity' THEN NOT EXISTS (
                SELECT 1 FROM reviews r WHERE r.booking_id = wm.booking_id AND r.slot_type = 'activity')
              WHEN 'dayof_feedback_restaurant' THEN NOT EXISTS (
                SELECT 1 FROM reviews r WHERE r.booking_id = wm.booking_id AND r.slot_type = 'restaurant')
              ELSE NOT EXISTS (
                SELECT 1 FROM experience_review er WHERE er.booking_id = wm.booking_id)
            END
      ORDER BY wm.sent_at ASC
      LIMIT 1`,
    [fromPhone],
  );
  const ask = open[0];
  if (!ask) return { captured: false };

  const bookingId = Number(ask.booking_id);
  if (ask.step_key === "dayof_feedback_overall") {
    await deps.dbQuery(
      `INSERT INTO experience_review (booking_id, user_id, rating, language)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (booking_id) DO NOTHING`,
      [bookingId, Number(ask.user_id), rating, ask.language === "en" ? "en" : "nl"],
    );
  } else {
    const slot = ask.step_key === "dayof_feedback_activity" ? "activity" : "restaurant";
    await deps.dbQuery(
      `INSERT INTO reviews (booking_id, slot_type, overall_score)
       SELECT $1, $2, $3
        WHERE NOT EXISTS (
          SELECT 1 FROM reviews WHERE booking_id = $1 AND slot_type = $2
        )`,
      [bookingId, slot, rating],
    );
  }

  // Chain: send the next open question (if any).
  await enqueueFeedbackAsks(
    { booking_id: bookingId, user_id: Number(ask.user_id), language: ask.language },
    deps,
  );

  return { captured: true, bookingId, stepKey: ask.step_key };
}

/** Start every active `booking_confirmed` flow for a just-confirmed booking.
 *  Used by the legacy auto-confirm path (no partner webhook secret); the
 *  partner-accept path starts flows via the API's startConfirmedFlows. */
export async function startBookingConfirmedFlows(
  bookingId: number,
  userId: number,
  lang: "nl" | "en",
  deps: WorkerDeps,
): Promise<void> {
  const { rows: flows } = await deps.dbQuery<{ id: string }>(
    `SELECT id FROM whatsapp_flows WHERE trigger = 'booking_confirmed' AND active = true`,
    []
  );
  if (flows.length === 0) return;

  const { rows: users } = await deps.dbQuery<{ phone: string | null }>(
    `SELECT phone FROM users WHERE user_id = $1`,
    [userId]
  );
  const phone = users[0]?.phone;
  if (!phone) return;

  assertOutboundAllowed({
    trigger: "flow_booking_confirmed",
    channel: "whatsapp",
    templateId: "whatsapp_flow_node",
  });

  const venues = await loadBookingVenues(bookingId, deps.dbQuery);
  const flowDeps: FlowEngineDeps = {
    dbQuery: deps.dbQuery,
    dbWithTransaction: deps.dbWithTransaction,
    sendWhatsApp: deps.sendWhatsApp ?? (() => Promise.resolve(null)),
  };
  for (const f of flows) {
    await startFlow(flowDeps, { bookingId, flowId: f.id, toPhone: phone, lang, venues });
  }
}
