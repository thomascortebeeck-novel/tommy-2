/**
 * Server-side Slack alerter — posts critical errors to #claude-errors.
 * Always console.errors so the message is never silently swallowed even when
 * SLACK_WEBHOOK_URL is absent (CI, local dev without keys). Never throws.
 */

/** Hard timeout for the Slack incoming-webhook POST — a hung socket must not
 *  block the request path (review F1). AbortError falls into the catch below. */
const SLACK_TIMEOUT_MS = 5_000;

export async function notifySlack(
  scope: string,
  message: string,
  meta?: Record<string, unknown>,
): Promise<void> {
  const text = `[api:${scope}] ${message}${meta ? `\n${JSON.stringify(meta)}` : ""}`;
  console.error(text);

  const webhookUrl = process.env.SLACK_WEBHOOK_URL;
  if (!webhookUrl) return;

  try {
    await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(SLACK_TIMEOUT_MS),
    });
  } catch {
    // Non-fatal — the console.error above is the guaranteed record.
  }
}
