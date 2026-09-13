/**
 * Provider-agnostic email sender.
 *
 * pairing rule: change together with services/worker/src/mailer.ts
 * (the worker mirror consumes the same MAIL_TRANSPORT contract + capture INSERT
 *  shape + Resend endpoint for marketing-email dispatch — keep the two in sync).
 *
 * Transport selection (read at call time) via MAIL_TRANSPORT (J4, spec D6):
 *   MAIL_TRANSPORT=resend   → Resend via fetch (requires RESEND_API_KEY;
 *                             falls back to no-op when the key is absent or
 *                             EMAIL_PROVIDER=null, matching legacy behavior)
 *   MAIL_TRANSPORT=capture  → INSERT the rendered email into email_outbox
 *                             (append-only) instead of any network call —
 *                             rails-safe path for tests/E2E
 *   MAIL_TRANSPORT=none     → no-op
 *   unset                   → legacy behavior: no-op when EMAIL_PROVIDER=null
 *                             or RESEND_API_KEY absent (CI / tests), Resend
 *                             otherwise
 *
 * Real sends remain admin-configured (RESEND_API_KEY) — the AI/tests never
 * send real email (hard rail §24.2).
 *
 * Tests: vi.mock('../lib/mailer.js') or rely on the no-op path
 * (RESEND_API_KEY is absent in CI so the null path is automatic).
 */
import { query } from "@novel/db";
import { isE2ETestMode } from "@novel/shared";

export interface MailParams {
  to: string;
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  /** Optional booking the email belongs to — recorded on email_outbox in capture mode. */
  bookingId?: number;
  /** Optional messaging-policy template id — recorded on email_outbox in capture mode. */
  templateId?: string;
}

type MailTransport = "resend" | "capture" | "none";

/** Resolve the effective transport from env at call time. */
function resolveTransport(): MailTransport {
  const transport = process.env["MAIL_TRANSPORT"];
  // J7 (spec D8): E2E test mode defaults to capture WITHOUT needing
  // MAIL_TRANSPORT. Explicit 'none' still wins; explicit 'resend' is FORCED
  // back to capture with a loud warning — tests must never send real email
  // (hard rail §24.2). isE2ETestMode() is itself false in production.
  if (isE2ETestMode()) {
    if (transport === "none") return "none";
    if (transport === "resend") {
      console.warn(
        "[test-mode] MAIL_TRANSPORT=resend is FORBIDDEN while E2E_TEST_MODE=1 — " +
          "forcing capture transport; NO real email will be sent.",
      );
    }
    return "capture";
  }
  if (transport === "capture") return "capture";
  if (transport === "none") return "none";
  const provider = process.env["EMAIL_PROVIDER"];
  const apiKey = process.env["RESEND_API_KEY"];
  // 'resend' (explicit) and unset (legacy) share the same guard: without a key
  // (or with EMAIL_PROVIDER=null) sends are a no-op so callers never throw in CI.
  if (provider === "null" || !apiKey) return "none";
  return "resend";
}

/** Hard timeout for the Resend send — a hung provider socket must not stall the
 *  caller indefinitely (review F1). AbortError surfaces as a thrown transport
 *  error, exactly like any other Resend failure below. */
const RESEND_TIMEOUT_MS = 10_000;

async function sendResend(params: MailParams): Promise<void> {
  const apiKey = process.env["RESEND_API_KEY"]!;
  const from = process.env["RESEND_FROM"] ?? "novel? <onboarding@resend.dev>";

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
    body: JSON.stringify({
      from,
      to: [params.to],
      subject: params.subject,
      html: params.html,
      text: params.text,
      ...(params.replyTo ? { reply_to: params.replyTo } : {}),
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Resend ${res.status}: ${body}`);
  }
}

/** Capture transport: append the rendered email to email_outbox. No network. */
async function captureEmail(params: MailParams): Promise<void> {
  await query(
    `INSERT INTO email_outbox (booking_id, to_email, subject, html, template_id)
     VALUES ($1, $2, $3, $4, $5)`,
    [params.bookingId ?? null, params.to, params.subject, params.html, params.templateId ?? null],
  );
}

export async function sendEmail(params: MailParams): Promise<void> {
  const transport = resolveTransport();
  if (transport === "none") return;
  if (transport === "capture") return captureEmail(params);
  return sendResend(params);
}
