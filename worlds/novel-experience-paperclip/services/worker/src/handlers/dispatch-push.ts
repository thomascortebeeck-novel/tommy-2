/**
 * Web-push dispatch sweep (NOVA-313). Drains the push_messages outbox.
 */
import { sleep, type WorkerDeps } from "../deps.js";
import { pushSubscriptions } from "@novel/db";
import { sendPush } from "../push-sender.js";
import { fetchWithTimeout, ALERT_TIMEOUT_MS } from "../http.js";

export interface DispatchPushSummary {
  /** push_messages rows sent this sweep. */
  sent: number;
  /** rows where the FCM send failed transiently (delivery_status='failed'). */
  failed: number;
  /** rows blocked by the send-time consent gate (revoked sub / push off). */
  suppressed: number;
  /** rows whose token FCM reported dead (message 'revoked' + subscription revoked). */
  revoked: number;
}

/**
 * Drain the push_messages outbox (spec §7). Selects ≤100 pending rows whose
 * scheduled_for has elapsed, LEFT JOINed to their push_subscription (for the
 * FCM token + revoked_at) and the user's channel prefs (push_enabled). Per row
 * it RE-CHECKS the consent gate at dispatch time: a message whose subscription
 * was revoked (or is missing a token) OR whose user turned push off is NOT sent
 * — it is stamped delivery_status='suppressed' (never reaches the sender).
 *
 * Otherwise the row is sent via sendPush over the resolved transport:
 *   - success        → delivery_status='sent', sent_at, provider_message_id
 *   - invalid token  → message 'revoked' AND the push_subscriptions row is
 *                      revoked (revoked_at stamped — never deleted, §24.2)
 *   - transient error→ delivery_status='failed', error_message (retried next sweep)
 *
 * capture marks rows 'sent' with a `capture:*` provider id WITHOUT calling FCM
 * (the ONLY guard against a real send). A REAL (fcm) transport is throttled with
 * a pause after EVERY send attempt — success OR failure — so a failing FCM is
 * not hammered back-to-back; capture/none skip the pause. Suppressed rows never
 * reach the transport so they are never throttled. All final writes are guarded
 * by `AND sent_at IS NULL` for idempotency (a 'sent' row is never re-sent).
 *
 * No-op when the push transport is unset or 'none' (returns an empty summary) so
 * the worker boots without FCM config.
 */
export async function handleDispatchPush(now: Date, deps: WorkerDeps): Promise<DispatchPushSummary> {
  const { dbQuery, dbWithTransaction } = deps;
  const throttle = deps.sleepImpl ?? sleep;
  const summary: DispatchPushSummary = { sent: 0, failed: 0, suppressed: 0, revoked: 0 };

  const transport = deps.pushTransport;
  if (!transport || transport === "none") return summary;
  const isReal = transport === "fcm";

  const { rows: pending } = await dbQuery<{
    id: number;
    title: string;
    body: string;
    deep_link: string | null;
    token: string | null;
    sub_revoked_at: string | null;
    subscription_id: number | null;
    push_enabled: boolean;
  }>(
    `SELECT pm.id, pm.title, pm.body, pm.deep_link,
            ps.fcm_token   AS token,
            ps.revoked_at  AS sub_revoked_at,
            ps.id          AS subscription_id,
            COALESCE(ucp.push_enabled, FALSE) AS push_enabled
       FROM push_messages pm
       LEFT JOIN push_subscriptions ps ON ps.id = pm.subscription_id
       LEFT JOIN user_channel_prefs ucp ON ucp.user_id = pm.user_id
      WHERE pm.sent_at IS NULL
        AND pm.delivery_status = 'pending'
        AND pm.scheduled_for <= $1
      ORDER BY pm.scheduled_for ASC
      LIMIT 100`,
    [now.toISOString()]
  );

  for (const msg of pending) {
    // Send-time consent gate (spec §7): an inactive subscription (revoked or
    // missing a token) OR a user who turned push off blocks the send. Mark
    // 'suppressed' and never reach the transport.
    const active = msg.sub_revoked_at === null && msg.token != null && msg.token !== "";
    const consented = msg.push_enabled === true;
    if (!active || !consented) {
      await dbWithTransaction(async (client) => {
        await client.query(
          `UPDATE push_messages
              SET delivery_status = 'suppressed',
                  sent_at         = NOW()
            WHERE id = $1
              AND sent_at IS NULL`,
          [msg.id]
        );
      });
      summary.suppressed++;
      continue;
    }

    const token = msg.token as string;
    let result;
    try {
      result = await sendPush(
        transport,
        { title: msg.title, body: msg.body, deepLink: msg.deep_link },
        token,
        { fcmSend: deps.pushFcmSend, env: process.env, fetchImpl: deps.fetchImpl }
      );
    } catch (err) {
      // sendPush never throws, but treat an unexpected throw as a transient
      // failure rather than crashing the whole sweep.
      result = { ok: false, error: err instanceof Error ? err.message : String(err) };
    }

    try {
      if (result.ok) {
        await dbWithTransaction(async (client) => {
          await client.query(
            `UPDATE push_messages
                SET sent_at             = NOW(),
                    delivery_status     = 'sent',
                    provider_message_id = $1,
                    error_message       = NULL
              WHERE id = $2
                AND sent_at IS NULL`,
            [result.providerId ?? null, msg.id]
          );
        });
        summary.sent++;
      } else if (result.invalidToken) {
        // Dead token: revoke the message AND the subscription (stamp revoked_at,
        // never delete — §24.2). A subsequent enqueue won't target this sub.
        await dbWithTransaction(async (client) => {
          await client.query(
            `UPDATE push_messages
                SET delivery_status = 'revoked',
                    error_message   = $1
              WHERE id = $2
                AND sent_at IS NULL`,
            ["invalid_token", msg.id]
          );
          if (msg.subscription_id != null) {
            await pushSubscriptions.revokeById(client, msg.subscription_id);
          }
        });
        summary.revoked++;
      } else {
        const errorMessage = result.error ?? "push send failed";
        await dbWithTransaction(async (client) => {
          await client.query(
            `UPDATE push_messages
                SET delivery_status = 'failed',
                    error_message   = $1
              WHERE id = $2
                AND sent_at IS NULL`,
            [errorMessage, msg.id]
          );
        });
        summary.failed++;
        console.error(`[worker/dispatch-push] send failed for push_messages.id=${msg.id}: ${errorMessage}`);
        const slackUrl = process.env["SLACK_WEBHOOK_URL"];
        if (slackUrl && deps.fetchImpl) {
          try {
            await fetchWithTimeout(
              slackUrl,
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  text: `[worker/dispatch-push] send failed for push_messages.id=${msg.id}: ${errorMessage}`,
                }),
              },
              ALERT_TIMEOUT_MS,
              deps.fetchImpl,
            );
          } catch { /* non-fatal */ }
        }
      }
    } finally {
      // Throttle REAL transport attempts — success AND failure (a failing FCM
      // during an outage must not be hammered back-to-back). Capture/none skip
      // the pause so tests and local runs stay fast.
      if (isReal) await throttle(600);
    }
  }

  return summary;
}
