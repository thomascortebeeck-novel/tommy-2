// Slack alerting helper — used across all services for critical operational alerts.
//
// Posts to a Slack Incoming Webhook URL via Block Kit. One webhook, one channel,
// vary emoji + color per severity. All calls are non-blocking and fail silently
// if the webhook is missing or returns an error — we never let a Slack failure
// cascade into a real user-facing error.
//
// Rate limiting: identical alert titles are deduped within a 1-hour window PER
// Cloud Run instance. Multiple instances may each emit once per window for the
// same issue — that's OK and actually desirable for redundancy on critical
// incidents. For production-grade distributed dedup we'd need a shared store
// (Redis or a DB row) — explicitly out of scope.

export type AlertSeverity = 'info' | 'warning' | 'critical';

export interface AlertOptions {
  severity: AlertSeverity;
  /** Short, stable title. Used as the dedup key — so keep it descriptive but NOT variable. */
  title: string;
  /** Key/value fields rendered as a block in the Slack message. Good for IDs, errors, counts. */
  fields?: Record<string, string>;
  /** Override the "Service: …" context line. Defaults to process.env.SERVICE_NAME or 'unknown'. */
  context?: string;
  /** Optional link — renders as an action button in the Slack message. */
  actionUrl?: string;
  actionLabel?: string;
  /** Skip rate limiting. Use for test alerts and user-triggered events. */
  bypassRateLimit?: boolean;
}

const RATE_LIMIT_MS = 60 * 60 * 1000; // 1 hour
const lastSent = new Map<string, number>();

// Unicode characters rather than Slack shortcodes. Slack's Block Kit plain_text
// headers don't always render :shortcode: emoji (they came through as "?" in
// the first prod test) — unicode always renders because it's just text.
const SEVERITY_EMOJI: Record<AlertSeverity, string> = {
  info: 'ℹ️',     // U+2139 + U+FE0F
  warning: '⚠️',  // U+26A0 + U+FE0F
  critical: '🚨', // U+1F6A8
};

const SEVERITY_COLOR: Record<AlertSeverity, string> = {
  info: '#3b82f6',      // blue
  warning: '#f59e0b',   // amber
  critical: '#dc2626',  // red
};

/**
 * Fire-and-forget alert poster. Returns true on success, false on silent failure.
 * Never throws — callers don't need try/catch.
 */
export async function sendSlackAlert(opts: AlertOptions): Promise<boolean> {
  const webhookUrl = process.env.SLACK_WEBHOOK_URL;
  if (!webhookUrl) {
    console.warn(`[slack] SLACK_WEBHOOK_URL not set — skipping alert: ${opts.title}`);
    return false;
  }

  // Dedup: same title within rate window = skip
  if (!opts.bypassRateLimit) {
    const now = Date.now();
    const last = lastSent.get(opts.title);
    if (last && now - last < RATE_LIMIT_MS) {
      console.log(`[slack] rate-limited: "${opts.title}" (last sent ${Math.round((now - last) / 1000)}s ago)`);
      return false;
    }
    lastSent.set(opts.title, now);
  }

  const emoji = SEVERITY_EMOJI[opts.severity];
  const color = SEVERITY_COLOR[opts.severity];
  const context = opts.context || process.env.SERVICE_NAME || 'kidsnovel';
  const envName = process.env.NODE_ENV === 'production' ? 'prod' : (process.env.K_SERVICE?.startsWith('kidsnovel-dev-') ? 'dev' : 'prod');

  const fields = Object.entries(opts.fields || {}).map(([k, v]) => ({
    type: 'mrkdwn' as const,
    text: `*${k}:*\n${truncate(v, 500)}`,
  }));

  const blocks: any[] = [
    {
      type: 'header',
      text: {
        type: 'plain_text',
        text: `${emoji} ${opts.severity.toUpperCase()} — ${truncate(opts.title, 140)}`,
        emoji: true,
      },
    },
  ];

  if (fields.length > 0) {
    // Slack limits sections to 10 fields
    blocks.push({ type: 'section', fields: fields.slice(0, 10) });
  }

  if (opts.actionUrl && opts.actionLabel) {
    blocks.push({
      type: 'actions',
      elements: [
        {
          type: 'button',
          text: { type: 'plain_text', text: opts.actionLabel },
          url: opts.actionUrl,
        },
      ],
    });
  }

  blocks.push({
    type: 'context',
    elements: [
      {
        type: 'mrkdwn',
        text: `Service: \`${context}\` · Env: \`${envName}\` · ${new Date().toISOString()}`,
      },
    ],
  });

  const payload = {
    attachments: [{ color, blocks }],
  };

  try {
    const resp = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!resp.ok) {
      const body = await resp.text().catch(() => '');
      console.error(`[slack] webhook returned ${resp.status}: ${body.slice(0, 200)}`);
      return false;
    }
    return true;
  } catch (err) {
    // Never cascade. Alerting is best-effort.
    console.error(`[slack] webhook failed: ${(err as Error)?.message || err}`);
    return false;
  }
}

function truncate(s: string, max: number): string {
  if (!s) return '';
  return s.length > max ? s.slice(0, max - 3) + '...' : s;
}

/**
 * Convenience wrapper for error-path alerts. Extracts the error message safely
 * and includes it as a field. Returns void so it can be awaited or fire-and-
 * forget without type confusion.
 */
export async function alertError(
  title: string,
  err: unknown,
  extraFields?: Record<string, string>,
): Promise<void> {
  const msg = (err as Error)?.message || String(err);
  const stack = (err as Error)?.stack?.split('\n').slice(0, 3).join('\n');
  await sendSlackAlert({
    severity: 'critical',
    title,
    fields: {
      Error: msg,
      ...(stack ? { Stack: `\`\`\`${stack}\`\`\`` } : {}),
      ...extraFields,
    },
  });
}
