/**
 * Shared Slack alerting utility (NOVA-141).
 *
 * Server-side only — never called from the browser bundle.
 * Deduplicates repeated alerts (1 per signature / 5 min) to prevent storms.
 * NO-OPs gracefully when SLACK_WEBHOOK_URL is unset (CI, local dev).
 * Never includes PII or venue/surprise details in payloads.
 * Always console.errors first so the message is never silently swallowed.
 */

export type AlertLevel = "info" | "warning" | "error" | "critical";

const LEVEL_ORDER: AlertLevel[] = ["info", "warning", "error", "critical"];

const LEVEL_COLOR: Record<AlertLevel, string> = {
  info: "#2196F3",
  warning: "#FF9800",
  error: "#F44336",
  critical: "#7C00FE",
};

const DEDUP_WINDOW_MS = 5 * 60 * 1000;

const _dedupCache = new Map<string, number>();

export interface AlertContext {
  service?: string;
  env?: string;
  route?: string;
  job?: string;
  requestId?: string;
  [key: string]: unknown;
}

/** Clears the dedup cache. FOR TESTING ONLY. */
export function _resetDedupCache(): void {
  _dedupCache.clear();
}

function minLevel(): AlertLevel {
  const raw = process.env["ALERT_MIN_LEVEL"] as AlertLevel | undefined;
  return raw && LEVEL_ORDER.includes(raw) ? raw : "warning";
}

function shouldAlert(level: AlertLevel, signature: string, now: number): boolean {
  if (LEVEL_ORDER.indexOf(level) < LEVEL_ORDER.indexOf(minLevel())) return false;
  const last = _dedupCache.get(signature);
  if (last !== undefined && now - last < DEDUP_WINDOW_MS) return false;
  _dedupCache.set(signature, now);
  return true;
}

const PII_KEYS = new Set(["email", "phone", "name", "venue", "venueName", "address", "location", "partnerAddress"]);

function stripPii(ctx: AlertContext): Record<string, unknown> {
  return Object.fromEntries(Object.entries(ctx).filter(([k]) => !PII_KEYS.has(k)));
}

export async function notifyCritical(
  level: AlertLevel,
  title: string,
  context: AlertContext = {},
): Promise<void> {
  console.error(`[${level.toUpperCase()}] ${title}`, JSON.stringify(context));

  const webhookUrl = process.env["SLACK_WEBHOOK_URL"];
  if (!webhookUrl) return;

  const now = Date.now();
  const signature = `${level}:${context.service ?? ""}:${title}:${context.route ?? context.job ?? ""}`;
  if (!shouldAlert(level, signature, now)) return;

  const env = context.env ?? process.env["NODE_ENV"] ?? "unknown";
  const service = context.service ?? "unknown";
  const safeCtx = stripPii(context);

  const fields: { type: string; text: string }[] = [
    { type: "mrkdwn", text: `*Service:*\n${service}` },
    { type: "mrkdwn", text: `*Env:*\n${env}` },
  ];
  if (context.route) fields.push({ type: "mrkdwn", text: `*Route:*\n${context.route}` });
  if (context.job) fields.push({ type: "mrkdwn", text: `*Job:*\n${context.job}` });
  if (context.requestId) fields.push({ type: "mrkdwn", text: `*Request ID:*\n${context.requestId}` });
  fields.push({ type: "mrkdwn", text: `*Time:*\n${new Date(now).toISOString()}` });

  const blocks: unknown[] = [
    { type: "header", text: { type: "plain_text", text: `${level.toUpperCase()}: ${title}`, emoji: false } },
    { type: "section", fields },
  ];

  const extra = Object.entries(safeCtx).filter(
    ([k]) => !["service", "env", "route", "job", "requestId"].includes(k),
  );
  if (extra.length > 0) {
    const text = extra.map(([k, v]) => `*${k}:* ${JSON.stringify(v)}`).join("\n");
    blocks.push({ type: "section", text: { type: "mrkdwn", text } });
  }

  try {
    await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ attachments: [{ color: LEVEL_COLOR[level], blocks }] }),
    });
  } catch {
    // Non-fatal — console.error above is the guaranteed record.
  }
}
