/**
 * Worker-side email sender (NOVA-310 Task 7).
 *
 * pairing rule: change together with services/api/src/lib/mailer.ts
 * ── This is the worker mirror of the API mailer's transport contract. The
 *    MAIL_TRANSPORT resolution (resend|capture|none), the E2E test-mode cascade
 *    (capture default; resend FORCED back to capture with a loud warning), the
 *    capture INSERT shape, the Resend endpoint, and the RESEND_FROM fallback
 *    ("novel? <onboarding@resend.dev>" — the "novel?" wordmark is intentional)
 *    MUST stay in lock-step with the API. The worker copy exists because dispatch runs in the worker process
 *    and additionally (a) sends the row's stored `headers` JSONB verbatim (the
 *    per-user unsubscribe token, un-regenerable at dispatch) and (b) returns a
 *    provider message id + `isReal` flag the dispatch loop needs.
 *
 * Transport selection (read once at construction via createMailerFromEnv):
 *   MAIL_TRANSPORT=resend   → Resend via fetch (requires RESEND_API_KEY; falls
 *                             back to no-op when the key is absent or
 *                             EMAIL_PROVIDER=null)
 *   MAIL_TRANSPORT=capture  → INSERT the rendered email into email_outbox
 *                             (append-only) instead of any network call
 *   MAIL_TRANSPORT=none     → no-op
 *   unset                   → legacy: no-op without a key, Resend otherwise
 *
 * Real sends stay admin-configured (RESEND_API_KEY) — the AI/tests never send
 * real email (hard rail §24.2). The resend path is exercised ONLY by unit tests
 * mocking fetch.
 */
import { isE2ETestMode } from "@novel/shared";
import { fetchWithTimeout, PROVIDER_TIMEOUT_MS } from "./http.js";

/** Minimal db query shape (matches the worker's injected DbQuery). */
export type MailerDbQuery = <T extends Record<string, unknown>>(
  text: string,
  params?: ReadonlyArray<unknown>,
) => Promise<{ rows: T[] }>;

export interface MailMessage {
  to: string;
  subject: string;
  html: string;
  /** Stored headers JSONB (e.g. List-Unsubscribe); passed to the transport verbatim. */
  headers?: Record<string, string>;
}

export interface WorkerMailer {
  /** Sends one message. Returns the provider id (`resend id | captured:<n> | noop`).
   *  Throws on a permanent transport failure — the dispatch loop marks the row
   *  failed with the error message. */
  send(msg: MailMessage): Promise<{ id: string }>;
  /** true only for the real network transport (resend); capture/none are false,
   *  so the dispatch loop skips its inter-send throttle in tests/local. */
  isReal: boolean;
}

export type MailTransport = "resend" | "capture" | "none";

/**
 * Resolve the effective transport from env. Mirrors the API mailer's
 * resolveTransport (pairing rule) — keep the two identical.
 */
export function resolveMailTransport(
  env: Record<string, string | undefined> = process.env,
): MailTransport {
  const transport = env["MAIL_TRANSPORT"];
  // J7 (spec D8): E2E test mode defaults to capture WITHOUT MAIL_TRANSPORT.
  // Explicit 'none' still wins; explicit 'resend' is FORCED back to capture with
  // a loud warning — tests must never send real email (hard rail §24.2).
  if (isE2ETestMode(env)) {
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
  const provider = env["EMAIL_PROVIDER"];
  const apiKey = env["RESEND_API_KEY"];
  // 'resend' (explicit) and unset (legacy) share the same guard: without a key
  // (or with EMAIL_PROVIDER=null) sends are a no-op so the worker boots in CI.
  if (provider === "null" || !apiKey) return "none";
  return "resend";
}

// Default From MUST match the API mailer's fallback exactly (pairing rule) —
// "novel?" is the brand wordmark, the question mark is intentional, not a typo.
const DEFAULT_FROM = "novel? <onboarding@resend.dev>";
const RESEND_MAX_ATTEMPTS = 3;
const RESEND_BASE_DELAY_MS = 1_000;

const realSleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** No-op transport: succeeds without any side effect. */
function createNoopMailer(): WorkerMailer {
  return {
    isReal: false,
    send: () => Promise.resolve({ id: "noop" }),
  };
}

/**
 * Capture transport: append the rendered email to email_outbox (booking_id +
 * template_id NULL — those live on email_messages, not the mailer contract) and
 * return a synthetic `captured:<n>` id so the dispatch loop takes its normal
 * success path. No network. Mirrors the API capture INSERT (pairing rule).
 */
export function createCaptureMailer(dbQuery: MailerDbQuery): WorkerMailer {
  let seq = 0;
  return {
    isReal: false,
    async send(msg) {
      seq += 1;
      const id = `captured:${Date.now()}-${seq}`;
      await dbQuery(
        `INSERT INTO email_outbox (booking_id, to_email, subject, html, template_id)
         VALUES ($1, $2, $3, $4, $5)`,
        [null, msg.to, msg.subject, msg.html, null],
      );
      return { id };
    },
  };
}

export interface ResendMailerDeps {
  apiKey: string;
  from: string;
  fetchImpl: typeof fetch;
  /** Injectable so unit tests skip the real backoff delay. */
  sleep?: (ms: number) => Promise<void>;
  maxAttempts?: number;
}

/**
 * Resend transport: POST the rendered email to api.resend.com/emails, passing
 * the stored `headers` verbatim (the per-user List-Unsubscribe token). Retries
 * up to 3 attempts with exponential backoff on 5xx / network errors; 4xx are
 * non-retryable. Throws on permanent failure so the dispatch loop records
 * error_message + delivery_status='failed'.
 */
export function createResendMailer(deps: ResendMailerDeps): WorkerMailer {
  const { apiKey, from, fetchImpl } = deps;
  const sleep = deps.sleep ?? realSleep;
  const maxAttempts = deps.maxAttempts ?? RESEND_MAX_ATTEMPTS;

  return {
    isReal: true,
    async send(msg) {
      const body = JSON.stringify({
        from,
        to: [msg.to],
        subject: msg.subject,
        html: msg.html,
        ...(msg.headers ? { headers: msg.headers } : {}),
      });

      let lastErr = "";
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        let res: Awaited<ReturnType<typeof fetch>>;
        try {
          res = await fetchWithTimeout(
            "https://api.resend.com/emails",
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${apiKey}`,
                "Content-Type": "application/json",
              },
              body,
            },
            PROVIDER_TIMEOUT_MS,
            fetchImpl,
          );
        } catch (err) {
          lastErr = err instanceof Error ? err.message : String(err);
          if (attempt < maxAttempts) {
            await sleep(RESEND_BASE_DELAY_MS * 2 ** (attempt - 1));
            continue;
          }
          throw new Error(`Resend request failed after ${maxAttempts} attempts: ${lastErr}`);
        }

        if (res.ok) {
          const data = (await res.json().catch(() => ({}))) as {
            id?: string;
            data?: { id?: string };
          };
          return { id: data.id ?? data.data?.id ?? "" };
        }

        // 4xx are permanent (bad address / key) — no retry.
        if (res.status >= 400 && res.status < 500) {
          const errText = await res.text().catch(() => "");
          throw new Error(`Resend ${res.status}: ${errText}`);
        }

        // 5xx — retry with backoff.
        lastErr = `Resend ${res.status}`;
        if (attempt < maxAttempts) {
          await sleep(RESEND_BASE_DELAY_MS * 2 ** (attempt - 1));
        }
      }

      throw new Error(`Resend failed after ${maxAttempts} attempts: ${lastErr}`);
    },
  };
}

/**
 * Build the worker mailer from env. `dbQuery` backs the capture transport;
 * `fetchImpl` backs resend. Transport is resolved once at construction (the
 * worker builds this at boot).
 */
export function createMailerFromEnv(
  dbQuery: MailerDbQuery,
  fetchImpl: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env,
): WorkerMailer {
  const transport = resolveMailTransport(env);
  if (transport === "none") return createNoopMailer();
  if (transport === "capture") return createCaptureMailer(dbQuery);
  return createResendMailer({
    apiKey: env["RESEND_API_KEY"]!,
    from: env["RESEND_FROM"] ?? DEFAULT_FROM,
    fetchImpl,
  });
}
