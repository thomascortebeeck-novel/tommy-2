/**
 * WhatsApp dispatch sweep (NOVA-295). Drains the whatsapp_messages outbox.
 */
import type { WorkerDeps } from "../deps.js";
import { renderTemplate, type TemplateId } from "../templates.js";
import { fetchWithTimeout, ALERT_TIMEOUT_MS } from "../http.js";

export interface DispatchSummary {
  /** whatsapp_messages rows successfully sent this sweep. */
  dispatched: number;
  /** whatsapp_messages rows where the send failed after retries. */
  failed: number;
}

/**
 * Dispatch pending WhatsApp messages whose scheduled_for time has elapsed.
 * Looks up the user's phone via users.phone, calls sendWhatsApp, then
 * records provider_message_id + delivery_status on the row (idempotent via
 * the `AND sent_at IS NULL` guard on the UPDATE).
 *
 * No-op when sendWhatsApp is not configured (returns empty summary) so the
 * worker boots cleanly without WhatsApp credentials.
 */
export async function handleDispatch(now: Date, deps: WorkerDeps): Promise<DispatchSummary> {
  const { dbQuery, dbWithTransaction } = deps;
  const summary: DispatchSummary = { dispatched: 0, failed: 0 };

  if (!deps.sendWhatsApp) return summary;

  const { rows: pending } = await dbQuery<{
    id: number;
    booking_id: number;
    user_id: number;
    body: string | null;
    step_key: string | null;
    template_id: string | null;
    to_phone: string;
    first_name: string | null;
    language: string;
    date: string;
    start_time_pref: string | null;
    media_url: string | null;
    media_mime: string | null;
    cta_url: string | null;
  }>(
    `SELECT wm.id, wm.booking_id, wm.user_id, wm.body, wm.step_key, wm.template_id,
            wm.media_url, wm.media_mime, wm.cta_url,
            u.phone AS to_phone, u.first_name,
            b.language, b.date::text AS date, b.start_time_pref
       FROM whatsapp_messages wm
       JOIN users u ON u.user_id = wm.user_id
       JOIN bookings b ON b.booking_id = wm.booking_id
      WHERE wm.sent_at IS NULL
        AND wm.delivery_status = 'pending'
        AND wm.scheduled_for <= $1
        AND u.phone IS NOT NULL
      ORDER BY wm.scheduled_for ASC
      LIMIT 100`,
    [now.toISOString()]
  );

  // Reply-button definitions for the dinner-game offer step.
  const GAME_OFFER_BUTTONS = [
    { id: "game_yes", title_nl: "Ja, doen!", title_en: "Yes, let's!" },
    { id: "game_no",  title_nl: "Nee, bedankt", title_en: "No thanks" },
  ];

  for (const msg of pending) {
    // Template-only rows (body NULL — e.g. the partner-confirm user
    // notifications) render at send time. Before this fallback they were
    // skipped forever: body stayed NULL and nothing ever backfilled it, so
    // "your evening is confirmed" never reached the couple.
    let body = msg.body;
    if (!body && msg.template_id) {
      try {
        body = renderTemplate(msg.template_id as TemplateId, msg.language === "en" ? "en" : "nl", {
          bookingId: msg.booking_id,
          bookingDate: msg.date.slice(0, 10),
          startTime: msg.start_time_pref ?? "20:00",
          userName: msg.first_name ?? undefined,
        });
      } catch {
        body = null; // unknown template id — leave the row pending, skip below
      }
    }
    if (!body) continue;

    // dayof_dinner_game_offer (any leg position — J6 step keys are suffixed
    // per leg) is interactive reply_buttons — pass buttons so the WhatsApp
    // client renders it correctly. All other steps send as plain text.
    const buttons =
      msg.step_key?.startsWith("dayof_dinner_game_offer") ? GAME_OFFER_BUTTONS : undefined;

    const media =
      msg.media_url && msg.media_mime ? { url: msg.media_url, mime: msg.media_mime } : undefined;
    // Phase 5: directions rows carry a Maps deep link — sent as a cta_url
    // interactive message (button label is language-neutral).
    const cta = msg.cta_url ? { displayText: "Open in Google Maps", url: msg.cta_url } : undefined;
    // T-24h essentials goes out as the Meta-approved `essentials_24h` utility
    // template — at T-24h the service window is closed, so a session message
    // would be rejected. The row's stored body IS the {{3}} content parameter
    // (single line, "•"-joined); name and start time come from the join.
    const template =
      msg.step_key === "essentials_24h"
        ? {
            name: "essentials_24h",
            languageCode: msg.language === "en" ? "en_US" : "nl",
            params: [
              msg.first_name ?? (msg.language === "en" ? "there" : "daar"),
              msg.start_time_pref ?? "20:00",
              body,
            ],
          }
        : undefined;
    const msgId = await deps.sendWhatsApp(
      msg.to_phone,
      body,
      buttons,
      media,
      msg.language === "en" ? "en" : "nl",
      cta,
      template,
    );
    const status = msgId ? "sent" : "failed";

    await dbWithTransaction(async (client) => {
      await client.query(
        `UPDATE whatsapp_messages
            SET sent_at             = NOW(),
                provider_message_id = $1,
                delivery_status     = $2,
                body                = COALESCE(body, $3)
          WHERE id        = $4
            AND sent_at IS NULL`,
        [msgId, status, body, msg.id]
      );
    });

    if (msgId) {
      summary.dispatched++;
    } else {
      summary.failed++;
      const slackUrl = process.env["SLACK_WEBHOOK_URL"];
      if (slackUrl && deps.fetchImpl) {
        try {
          await fetchWithTimeout(
            slackUrl,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                text: `[worker/dispatch] WA send failed for whatsapp_messages.id=${msg.id} booking=${msg.booking_id} step=${msg.step_key ?? "?"}`,
              }),
            },
            ALERT_TIMEOUT_MS,
            deps.fetchImpl,
          );
        } catch { /* non-fatal */ }
      }
    }
  }

  return summary;
}
