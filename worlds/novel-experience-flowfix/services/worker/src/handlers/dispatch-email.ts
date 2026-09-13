/**
 * Email dispatch sweep (NOVA-310). Drains the email_messages outbox.
 */
import { sleep, type WorkerDeps } from "../deps.js";
import { fetchWithTimeout, ALERT_TIMEOUT_MS } from "../http.js";

export interface DispatchEmailSummary {
  /** email_messages rows sent this sweep. */
  sent: number;
  /** rows where the mailer failed (delivery_status='failed', error_message set). */
  failed: number;
  /** rows blocked by an active suppression at dispatch time. */
  suppressed: number;
}

/**
 * Drain the email_messages outbox (spec §4.2). Selects ≤50 pending rows whose
 * scheduled_for has elapsed, ordered by scheduled_for. Per row it RE-CHECKS
 * suppression at dispatch time (spec §3.4): a marketing message is blocked by
 * ANY active suppression (lifted_at IS NULL); a transactional message is blocked
 * ONLY by reason='bounce'. Suppressed rows get delivery_status='suppressed',
 * sent_at=now() and are never sent. Otherwise the row is sent via the mailer
 * with its stored `headers` JSONB (written at enqueue — the per-user unsubscribe
 * token cannot be regenerated here) and stamped sent. A REAL transport is
 * throttled with a 600 ms pause after EVERY send attempt — succeeded OR failed
 * (a failing Resend during an outage/rate-limit must not be hammered
 * back-to-back). Capture/none skip the pause so tests and local runs stay
 * fast; suppressed rows never reach the transport so they are never throttled.
 * All final writes are guarded by `AND sent_at IS NULL` for idempotency.
 *
 * No-op when no mailer is wired (returns an empty summary) so the worker boots
 * without email credentials.
 */
export async function handleDispatchEmail(now: Date, deps: WorkerDeps): Promise<DispatchEmailSummary> {
  const { dbQuery, dbWithTransaction, mailer } = deps;
  const throttle = deps.sleepImpl ?? sleep;
  const summary: DispatchEmailSummary = { sent: 0, failed: 0, suppressed: 0 };

  if (!mailer) return summary;

  const { rows: pending } = await dbQuery<{
    id: number;
    to_email: string;
    subject: string;
    html: string;
    headers: Record<string, string> | null;
    kind: "marketing" | "transactional";
  }>(
    `SELECT id, to_email, subject, html, headers, kind
       FROM email_messages
      WHERE sent_at IS NULL
        AND delivery_status = 'pending'
        AND scheduled_for <= $1
      ORDER BY scheduled_for ASC
      LIMIT 50`,
    [now.toISOString()]
  );

  // F6: batch-load active suppressions for all pending recipients in ONE query
  // instead of a SELECT per row. `email` is stored lowercased (writers insert
  // via lower(...)), so matching the lowercased recipient set is equivalent to
  // the old per-row `email = lower($1)`. Reasons are grouped by email for O(1)
  // lookup in the loop below.
  const recipients = [...new Set(pending.map((m) => m.to_email.toLowerCase()))];
  const suppressionsByEmail = new Map<string, string[]>();
  if (recipients.length > 0) {
    const { rows: suppRows } = await dbQuery<{ email: string; reason: string }>(
      `SELECT email, reason FROM email_suppressions
        WHERE email = ANY($1::text[]) AND lifted_at IS NULL`,
      [recipients]
    );
    for (const row of suppRows) {
      const existing = suppressionsByEmail.get(row.email);
      if (existing) existing.push(row.reason);
      else suppressionsByEmail.set(row.email, [row.reason]);
    }
  }

  for (const msg of pending) {
    // Re-check suppression at dispatch time (spec §3.4). Marketing is blocked by
    // any active suppression; transactional only by a bounce.
    const supp = suppressionsByEmail.get(msg.to_email.toLowerCase()) ?? [];
    const isSuppressed =
      msg.kind === "transactional"
        ? supp.includes("bounce")
        : supp.length > 0;

    if (isSuppressed) {
      await dbWithTransaction(async (client) => {
        await client.query(
          `UPDATE email_messages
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

    try {
      const { id } = await mailer.send({
        to: msg.to_email,
        subject: msg.subject,
        html: msg.html,
        ...(msg.headers ? { headers: msg.headers } : {}),
      });
      await dbWithTransaction(async (client) => {
        await client.query(
          `UPDATE email_messages
              SET sent_at             = NOW(),
                  delivery_status     = 'sent',
                  provider_message_id = $1,
                  error_message       = NULL
            WHERE id = $2
              AND sent_at IS NULL`,
          [id, msg.id]
        );
      });
      summary.sent++;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      await dbWithTransaction(async (client) => {
        await client.query(
          `UPDATE email_messages
              SET delivery_status = 'failed',
                  error_message   = $1
            WHERE id = $2
              AND sent_at IS NULL`,
          [errorMessage, msg.id]
        );
      });
      summary.failed++;
      console.error(`[worker/dispatch-email] send failed for email_messages.id=${msg.id}: ${errorMessage}`);
      const slackUrl = process.env["SLACK_WEBHOOK_URL"];
      if (slackUrl && deps.fetchImpl) {
        try {
          await fetchWithTimeout(
            slackUrl,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                text: `[worker/dispatch-email] send failed for email_messages.id=${msg.id} (${msg.kind}): ${errorMessage}`,
              }),
            },
            ALERT_TIMEOUT_MS,
            deps.fetchImpl,
          );
        } catch { /* non-fatal */ }
      }
    } finally {
      // Throttle REAL transport attempts — success AND failure (a failing
      // Resend during an outage/rate-limit must not be hammered back-to-back).
      // Capture/none skip the pause so tests and local runs stay fast.
      if (mailer.isReal) await throttle(600);
    }
  }

  return summary;
}
