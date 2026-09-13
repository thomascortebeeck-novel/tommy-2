/**
 * Worker shared dependency contract + tiny cross-handler primitives.
 *
 * `WorkerDeps` is injected into `createApp` and threaded to every task handler
 * so tests can run without Postgres or network. Kept in its own module (rather
 * than app.ts) so handler modules can import the contract without importing the
 * whole app factory. `app.ts` re-exports these types for backward compatibility
 * with existing `../app.js` importers (tests, flowEngine, tokenParams).
 */
import type { Request, Response, NextFunction } from "express";
import type { FlowButton } from "./flow-engine.js";
import type { DayofOffsets } from "./dayof/offsets.js";
import type { WorkerMailer } from "./mailer.js";
import type { PushTransport, FcmSend } from "./push-sender.js";

/** Inter-send throttle / poll sleep. Injectable variants live on WorkerDeps. */
export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

// ─── Injectable deps ──────────────────────────────────────────────────────────

export type DbQuery = <T extends Record<string, unknown>>(
  text: string,
  params?: ReadonlyArray<unknown>
) => Promise<{ rows: T[] }>;

export type DbWithTransaction = <R>(fn: (client: DbClient) => Promise<R>) => Promise<R>;

export interface DbClient {
  query<T extends Record<string, unknown>>(
    text: string,
    params?: ReadonlyArray<unknown>
  ): Promise<{ rows: T[] }>;
}

export type FetchImpl = typeof fetch;

export interface WorkerDeps {
  /** Database query function (injectable for tests). */
  dbQuery: DbQuery;
  /** Database transaction helper (injectable for tests). */
  dbWithTransaction: DbWithTransaction;
  /** Worker shared secret from env (injectable for tests). */
  workerSecret: string;
  /** fetch implementation (injectable so tests skip network). */
  fetchImpl?: FetchImpl;
  /** GDPR PII retention window in days (NOVA-22). Defaults to PII_RETENTION_DAYS;
   *  a per-task `retentionDays` overrides it for a single sweep. */
  retentionDays?: number;
  /** NOVA-3865: HMAC-SHA256 secret for partner booking-confirm signed URLs.
   *  When absent, orchestrate falls back to legacy auto-confirm behavior. */
  partnerWebhookSecret?: string;
  /** NOVA-3865: Base URL of the API service (for partner confirm endpoint URL). */
  apiBaseUrl?: string;
  /** J5 (spec D5): how long an unused partner confirm token may sit before the
   *  escalation sweep moves on to the next ranked candidate. Falls back to the
   *  PARTNER_CONFIRM_TIMEOUT_MS env var, then to 24h. */
  partnerConfirmTimeoutMs?: number;
  /** J6 (spec D7): day-of sequence offsets. Falls back to the env-resolved
   *  config (DAYOF_OFFSETS_COMPRESSED=1 → seconds-scale), then prod defaults. */
  dayofOffsets?: DayofOffsets;
  /** NOVA-299: Send a WhatsApp message via the Meta Cloud API.
   *  Optional — when absent the engine logs intent but skips actual delivery
   *  (useful in tests and when WHATSAPP_API_TOKEN is not configured). */
  sendWhatsApp?: (
    toPhone: string,
    body: string,
    buttons?: FlowButton[],
    media?: { url: string; mime: string },
    lang?: "nl" | "en",
    cta?: { displayText: string; url: string },
    /** Meta-approved template send — the only shape deliverable outside the
     *  24h service window (essentials_24h). Wins over every other shape. */
    template?: { name: string; languageCode: string; params: string[] }
  ) => Promise<string | null>;
  /** NOVA-310: marketing/transactional email sender for /tasks/dispatch-email.
   *  Optional — when absent the email dispatch sweep is a no-op (worker boots
   *  cleanly without email credentials). Wired via createMailerFromEnv. */
  mailer?: WorkerMailer;
  /** NOVA-310: injectable inter-send throttle sleep (defaults to a real
   *  setTimeout). Only awaited between REAL transport sends — injected so tests
   *  can assert the throttle without waiting. Shared by dispatch-email and
   *  dispatch-push. */
  sleepImpl?: (ms: number) => Promise<void>;
  /** NOVA-313: resolved web-push transport for POST /tasks/dispatch-push
   *  ('fcm' | 'capture' | 'none'). Absent OR 'none' → the push sweep is a no-op
   *  so the worker boots without FCM config. PUSH_TRANSPORT=capture (the ONLY
   *  guard against a real send) is resolved here at boot, mirroring the mailer. */
  pushTransport?: PushTransport;
  /** NOVA-313: injectable raw FCM network sender (mirrors the mailer's real
   *  transport). Tests pass a spy so the sweep never hits FCM AND capture can be
   *  proven to never call it; prod index.ts wires the env-built sender. */
  pushFcmSend?: FcmSend;
}

// ─── Auth middleware ──────────────────────────────────────────────────────────

export function workerAuth(secret: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const token = req.headers["x-worker-token"];
    if (token !== secret) {
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    next();
  };
}
