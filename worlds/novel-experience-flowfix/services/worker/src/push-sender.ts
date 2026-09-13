/**
 * Worker-side web-push sender (NOVA-313 Task 7).
 *
 * pairing rule: mirrors services/worker/src/mailer.ts's transport contract.
 * ── `resolvePushTransport` is the push twin of `resolveMailTransport`: the same
 *    precedence (explicit capture/none win) and the same E2E cascade (capture
 *    default; the real transport FORCED back to capture with a loud warning). It
 *    DIVERGES on one point for safety (see below): the mailer's credential
 *    (RESEND_API_KEY) is Resend-specific, but a bare GOOGLE_APPLICATION_
 *    CREDENTIALS is a GENERIC GCP var, so the unset-PUSH_TRANSPORT opt-in is
 *    gated on the FCM-SPECIFIC FCM_SERVICE_ACCOUNT only.
 *
 * SAFETY RAIL — `PUSH_TRANSPORT=capture` is the ONLY guard against real FCM
 * sends (mirrors MAIL_TRANSPORT), so a real push requires an EXPLICIT opt-in.
 * Exactly two paths reach 'fcm'; nothing else does:
 *   - PUSH_TRANSPORT=fcm set explicitly (the send still needs a real
 *     service-account credential — createFcmSend throws without one), or
 *   - the FCM-SPECIFIC credential FCM_SERVICE_ACCOUNT set with PUSH_TRANSPORT
 *     unset.
 * A bare GOOGLE_APPLICATION_CREDENTIALS (commonly present locally for other
 * Google SDKs) with PUSH_TRANSPORT unset resolves to 'none', NOT 'fcm' — ambient
 * GCP creds must never cause a real send. Capture wins over everything and
 * short-circuits BEFORE the network sender is ever invoked, so tests and dev/CI
 * never reach FCM. Real sends stay admin-configured (a service-account
 * credential + PUSH_TRANSPORT=fcm on the prod worker only).
 *
 * Transport selection:
 *   PUSH_TRANSPORT=capture  → mark the push_messages row sent with a synthetic
 *                             `capture:<n>` provider id; NO network call (wins)
 *   PUSH_TRANSPORT=fcm      → FCM HTTP v1 (send needs a service-account
 *                             credential; createFcmSend throws without one)
 *   PUSH_TRANSPORT=none     → no-op
 *   unset                   → fcm ONLY when FCM_SERVICE_ACCOUNT is set; a bare
 *                             GOOGLE_APPLICATION_CREDENTIALS → none
 */
import { readFileSync } from "node:fs";
import { createSign } from "node:crypto";
import { isE2ETestMode } from "@novel/shared";
import { fetchWithTimeout, PROVIDER_TIMEOUT_MS } from "./http.js";

export type PushTransport = "fcm" | "capture" | "none";

/** The rendered push payload sent to a device. */
export interface PushPayload {
  title: string;
  body: string;
  /** URL opened on notification click (FCM webpush `fcm_options.link`). */
  deepLink?: string | null;
}

/** Outcome of a single send. `invalidToken` means the FCM token is dead
 *  (UNREGISTERED / INVALID_ARGUMENT) — the dispatch loop revokes the
 *  subscription and marks the message 'revoked'. `error` carries a transient
 *  failure's message for `delivery_status='failed'`. */
export interface PushSendResult {
  ok: boolean;
  providerId?: string;
  invalidToken?: boolean;
  error?: string;
}

/**
 * The raw FCM HTTP v1 network send. Returns the provider message name
 * (`projects/<id>/messages/<id>`) on success; throws on failure (an invalid
 * token throws an FcmSendError with invalidToken=true). Injectable so tests
 * NEVER hit the network — the dispatch loop and sendPush both accept a spy.
 */
export type FcmSend = (msg: PushPayload, token: string) => Promise<{ name: string }>;

/** Thrown by the real FCM sender; carries whether the failure is a dead token. */
export class FcmSendError extends Error {
  readonly invalidToken: boolean;
  readonly status?: number;
  constructor(message: string, opts: { invalidToken: boolean; status?: number }) {
    super(message);
    this.name = "FcmSendError";
    this.invalidToken = opts.invalidToken;
    this.status = opts.status;
  }
}

/**
 * Resolve the effective transport from env. Mirrors resolveMailTransport
 * (pairing rule) — keep the two in lock-step.
 *
 * capture is the ONLY guard: it wins even when a real credential is present.
 */
export function resolvePushTransport(
  env: Record<string, string | undefined> = process.env,
): PushTransport {
  const transport = env["PUSH_TRANSPORT"];
  // E2E test mode defaults to capture WITHOUT PUSH_TRANSPORT. Explicit 'none'
  // still wins; explicit 'fcm' is FORCED back to capture with a loud warning —
  // tests must NEVER send a real push (mirrors MAIL_TRANSPORT / hard rail §24.2).
  if (isE2ETestMode(env)) {
    if (transport === "none") return "none";
    if (transport === "fcm") {
      console.warn(
        "[test-mode] PUSH_TRANSPORT=fcm is FORBIDDEN while E2E_TEST_MODE=1 — " +
          "forcing capture transport; NO real push will be sent.",
      );
    }
    return "capture";
  }
  if (transport === "capture") return "capture";
  if (transport === "none") return "none";
  // Explicit opt-in to real sends. The resolver records the operator's intent;
  // the SEND still requires a real service-account credential (createFcmSend
  // throws without one), so a misconfigured 'fcm' fails loudly per-message
  // rather than silently sending.
  if (transport === "fcm") return "fcm";
  // PUSH_TRANSPORT unset: ONLY the FCM-SPECIFIC credential opts in to a real
  // send. A bare GOOGLE_APPLICATION_CREDENTIALS (a generic GCP var, commonly set
  // locally for other Google SDKs) must NOT trigger real pushes — capture is the
  // only guard, so ambient GCP creds resolve to none (send-safety, NOVA-313).
  if (env["FCM_SERVICE_ACCOUNT"]) return "fcm";
  return "none";
}

let captureSeq = 0;

export interface SendPushDeps {
  /** Injectable raw FCM network send (tests). Defaults to a fetch-based FCM
   *  HTTP v1 sender built from the service-account credential in env. */
  fcmSend?: FcmSend;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}

/**
 * Send one push over the resolved transport.
 *   capture → return { ok:true, providerId:'capture:<n>' } WITHOUT any network.
 *   none    → { ok:true, providerId:'noop' } (defensive; the loop no-ops first).
 *   fcm     → call the (injectable) FCM sender; classify the outcome. A dead
 *             token (UNREGISTERED / INVALID_ARGUMENT) → { ok:false,
 *             invalidToken:true }; any other error → { ok:false, error }.
 * Never throws — the outcome is always a PushSendResult.
 */
export async function sendPush(
  transport: PushTransport,
  msg: PushPayload,
  token: string,
  deps: SendPushDeps = {},
): Promise<PushSendResult> {
  if (transport === "capture") {
    captureSeq += 1;
    return { ok: true, providerId: `capture:${Date.now()}-${captureSeq}` };
  }
  if (transport === "none") {
    return { ok: true, providerId: "noop" };
  }

  const fcmSend = deps.fcmSend ?? createFcmSend(deps.env ?? process.env, deps.fetchImpl ?? fetch);
  try {
    const { name } = await fcmSend(msg, token);
    return { ok: true, providerId: name };
  } catch (err) {
    if (isInvalidTokenError(err)) return { ok: false, invalidToken: true };
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** An FCM failure is a dead-token failure when the sender flags it, or when the
 *  error text carries FCM's UNREGISTERED / INVALID_ARGUMENT / invalid-token
 *  markers (covers injected test spies that throw a plain Error). */
function isInvalidTokenError(err: unknown): boolean {
  if (err instanceof FcmSendError) return err.invalidToken;
  if (err && typeof err === "object" && "invalidToken" in err) {
    return (err as { invalidToken?: unknown }).invalidToken === true;
  }
  const msg = err instanceof Error ? err.message : String(err);
  return /UNREGISTERED|INVALID_ARGUMENT|not.?registered|invalid.?(registration|token)/i.test(msg);
}

// ── Real FCM HTTP v1 sender (admin-configured; never exercised by tests) ───────

interface ServiceAccount {
  client_email: string;
  private_key: string;
  project_id: string;
}

const FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";

/** Load the service account from FCM_SERVICE_ACCOUNT (inline JSON) or the file
 *  at GOOGLE_APPLICATION_CREDENTIALS. */
function loadServiceAccount(env: Record<string, string | undefined>): ServiceAccount {
  const inline = env["FCM_SERVICE_ACCOUNT"];
  const raw = inline ?? (env["GOOGLE_APPLICATION_CREDENTIALS"]
    ? readFileSync(env["GOOGLE_APPLICATION_CREDENTIALS"], "utf8")
    : undefined);
  if (!raw) throw new Error("FCM credential missing (FCM_SERVICE_ACCOUNT / GOOGLE_APPLICATION_CREDENTIALS)");
  const sa = JSON.parse(raw) as Partial<ServiceAccount>;
  if (!sa.client_email || !sa.private_key || !sa.project_id) {
    throw new Error("FCM service account is missing client_email/private_key/project_id");
  }
  return { client_email: sa.client_email, private_key: sa.private_key, project_id: sa.project_id };
}

function base64url(input: Buffer | string): string {
  return (input instanceof Buffer ? input : Buffer.from(input))
    .toString("base64")
    .replace(/=/g, "")
    .replace(/\+/g, "-")
    .replace(/\//g, "_");
}

/**
 * Build the FCM HTTP v1 sender. Mints a Google OAuth2 access token from the
 * service account (RS256 JWT grant, signed with node:crypto — no SDK, mirroring
 * the mailer's fetch-only Resend transport) and caches it until ~1 min before
 * expiry. Sends via fetch to fcm.googleapis.com. A 404/UNREGISTERED or
 * 400/INVALID_ARGUMENT is thrown as a dead-token FcmSendError so the dispatch
 * loop revokes the subscription.
 */
export function createFcmSend(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): FcmSend {
  const sa = loadServiceAccount(env);
  let cached: { token: string; expEpochMs: number } | null = null;

  async function accessToken(): Promise<string> {
    if (cached && Date.now() < cached.expEpochMs - 60_000) return cached.token;
    const nowSec = Math.floor(Date.now() / 1000);
    const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claims = base64url(
      JSON.stringify({
        iss: sa.client_email,
        scope: FCM_SCOPE,
        aud: GOOGLE_TOKEN_URL,
        iat: nowSec,
        exp: nowSec + 3600,
      }),
    );
    const signingInput = `${header}.${claims}`;
    const signature = base64url(createSign("RSA-SHA256").update(signingInput).sign(sa.private_key));
    const assertion = `${signingInput}.${signature}`;

    const res = await fetchWithTimeout(
      GOOGLE_TOKEN_URL,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
          assertion,
        }).toString(),
      },
      PROVIDER_TIMEOUT_MS,
      fetchImpl,
    );
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`FCM OAuth token exchange failed (${res.status}): ${text}`);
    }
    const data = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) throw new Error("FCM OAuth token exchange returned no access_token");
    cached = {
      token: data.access_token,
      expEpochMs: Date.now() + (data.expires_in ?? 3600) * 1000,
    };
    return cached.token;
  }

  const endpoint = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;

  return async (msg: PushPayload, token: string): Promise<{ name: string }> => {
    const bearer = await accessToken();
    const message: Record<string, unknown> = {
      token,
      notification: { title: msg.title, body: msg.body },
      ...(msg.deepLink ? { webpush: { fcm_options: { link: msg.deepLink } } } : {}),
    };
    const res = await fetchWithTimeout(
      endpoint,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${bearer}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ message }),
      },
      PROVIDER_TIMEOUT_MS,
      fetchImpl,
    );

    if (res.ok) {
      const data = (await res.json().catch(() => ({}))) as { name?: string };
      return { name: data.name ?? "" };
    }

    const errText = await res.text().catch(() => "");
    const invalidToken =
      res.status === 404 ||
      /UNREGISTERED|INVALID_ARGUMENT|not.?registered|invalid.?(registration|token)/i.test(errText);
    throw new FcmSendError(`FCM ${res.status}: ${errText}`, { invalidToken, status: res.status });
  };
}
