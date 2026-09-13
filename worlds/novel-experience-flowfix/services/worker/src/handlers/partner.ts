/**
 * Partner-outreach shared helpers: the stateless HMAC confirm token and the
 * fire-and-forget Slack alert. Shared by the orchestrate and escalate handlers.
 */
import { createHash, createHmac } from "node:crypto";
import type { WorkerDeps } from "../deps.js";
import { fetchWithTimeout, ALERT_TIMEOUT_MS } from "../http.js";

// NOVA-3865: build a 72-hour HMAC-SHA256 partner confirm token (stateless).
export function makePartnerToken(
  bookingId: number,
  partnerId: number | null,
  secret: string,
): { token: string; expiresAt: Date; tokenHash: string } {
  const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);
  const claimsJson = JSON.stringify({
    b: bookingId,
    p: partnerId,
    e: Math.floor(expiresAt.getTime() / 1000),
  });
  const claimsB64 = Buffer.from(claimsJson).toString("base64url");
  const sig = createHmac("sha256", secret).update(claimsB64).digest("hex");
  const token = `${claimsB64}.${sig}`;
  const tokenHash = createHash("sha256").update(token).digest("hex");
  return { token, expiresAt, tokenHash };
}

// NOVA-3865: fire-and-forget Slack alert using the injected fetchImpl.
export async function notifyPartnerSlack(
  message: string,
  deps: WorkerDeps,
): Promise<void> {
  const url = process.env["SLACK_WEBHOOK_URL"];
  console.error(`[worker/orchestrate] ${message}`);
  if (!url || !deps.fetchImpl) return;
  try {
    await fetchWithTimeout(
      url,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: `[worker/orchestrate] ${message}` }),
      },
      ALERT_TIMEOUT_MS,
      deps.fetchImpl,
    );
  } catch {
    // non-fatal
  }
}
