/**
 * Express app factory (PRD §7.1).
 * All dependencies are injected so tests can stub them.
 */
import path from "node:path";
import express, { type Request, type Response, type NextFunction, type Express } from "express";
import cors from "cors";
import { ZodError } from "zod";

import { notifyCritical } from "@novel/shared";
import { query as dbQuery } from "@novel/db";
import { recordApiError, getErrorBuffer } from "./lib/error-buffer.js";
import { runSchemaCanary, type CanaryQuery } from "./lib/schema-canary.js";
import { meRouter } from "./routes/me.js";
import { quizRouter } from "./routes/quiz.js";
import { browseRouter } from "./routes/browse.js";
import { bookingsRouter } from "./routes/bookings.js";
import { waitlistRouter } from "./routes/waitlist.js";
import { adminRouter } from "./routes/admin.js";
import { billingWebhookHandler, billingRouter } from "./routes/billing.js";
import { whatsappWebhookHandler, resendWebhookHandler, webhooksRouter } from "./routes/webhooks.js";
import { partnerConfirmRouter } from "./routes/partner-confirm.js";
import { unsubscribeRouter } from "./routes/unsubscribe.js";
import { sitemapRouter } from "./routes/sitemap.js";
import { voucherRouter } from "./routes/vouchers.js";
import { marketingRouter } from "./routes/marketing.js";
import { partnersRouter } from "./routes/partners.js";
import { suggestionsRouter } from "./routes/suggestions.js";
import { discoveryJobsRouter } from "./routes/discovery-jobs.js";
import { flowsRouter } from "./routes/flows.js";
import { mediaRouter } from "./routes/media.js";
import { taxaRouter } from "./routes/taxa.js";
import { adminImpersonationRouter } from "./routes/admin-impersonation.js";
import type { RateLimitConfig, ThrottleEvent } from "./routes/rate-limit.js";
import type { RevalidateBody } from "./lib/dispatch.js";

export type VerifyToken = (
  token: string,
) => Promise<{ uid: string; email?: string; name?: string; emailVerified?: boolean }>;

/** NOVA-311: last-touch UTM attribution captured client-side, threaded into the
 *  Stripe session metadata so the payment webhook can record a conversions row. */
export type Attribution = {
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
};

export type CheckoutParams = {
  bookingId: number;
  bookingType: "single" | "multi" | "themed";
  userId: number;
  amountEurCents: number;
  successUrl: string;
  cancelUrl: string;
  /** NOVA-311: written into the Stripe session metadata (utm_*). */
  attribution?: Attribution;
};

/** NOVA-39: Stripe checkout params for gift-voucher purchase. */
export type VoucherCheckoutParams = {
  voucherCode: string;
  userId: number;
  /** G4 (2026-07-23): the gifted product — one of the three SERVICE_FEE fees. */
  bookingType: "single" | "multi" | "themed";
  amountEurCents: number;
  successUrl: string;
  cancelUrl: string;
  /** NOVA-311: written into the Stripe session metadata (utm_*). */
  attribution?: Attribution;
};

export type StripeEvent = { type: string; data: { object: Record<string, unknown> } };

export interface AppDeps {
  /** Firebase token verifier (injectable for tests). */
  verifyToken: VerifyToken;
  /** Fire-and-forget worker dispatcher (injectable for tests). */
  dispatch: (task: "match" | "orchestrate" | "escalate", bookingId: number) => void;
  /** Wave 2 (review A5/A6): fire-and-forget POST /tasks/revalidate dispatcher —
   *  enqueued after a partner venue edit (trigger:"venue") or a user profile
   *  restriction edit (trigger:"user"). Optional so existing unit tests that
   *  don't wire it keep working; the edit routes call it defensively. */
  dispatchRevalidate?: (body: RevalidateBody) => void;
  /** Awaited worker task caller (simulate-dayof, flow trigger/advance).
   *  Absent in unit tests and when the worker is unreachable → route 503s. */
  callWorkerTask?: (task: "dayof" | "dispatch" | "flow/trigger" | "flow/advance" | "feedback/capture", body: Record<string, unknown>) => Promise<{ ok: boolean; status: number; body: unknown }>;
  /** Comma-separated firebase UIDs with admin access. */
  adminUids: string[];
  /** NOVA-14 per-route rate-limit overrides (defaults applied per router). */
  rateLimits?: { quiz?: RateLimitConfig; booking?: RateLimitConfig; waitlist?: RateLimitConfig };
  /** NOVA-14 injectable clock for the rate limiters (test seam). */
  rateLimitClock?: () => number;
  /** NOVA-14 throttle-event sink for monitoring (defaults to console.warn). */
  onThrottle?: (event: ThrottleEvent) => void;
  /** NOVA-282: creates a Stripe Checkout Session, returns hosted URL. Nil = Stripe unconfigured. */
  createCheckoutSession?: (params: CheckoutParams) => Promise<string | null>;
  /** NOVA-282: verifies Stripe webhook signature, returns parsed event. Nil = secret unconfigured. */
  constructWebhookEvent?: (body: Buffer, signature: string) => StripeEvent;
  /** NOVA-282: Stripe webhook signing secret (passed through for guard checks). */
  stripeWebhookSecret?: string;
  /** NOVA-282: frontend base URL for Stripe success/cancel redirects. */
  frontendUrl?: string;
  /** NOVA-297: Meta app secret for inbound webhook HMAC-SHA256 verification. */
  whatsappAppSecret?: string;
  /** NOVA-297: WhatsApp verify token for GET hub.challenge handshake. */
  whatsappVerifyToken?: string;
  /** Task 8 (marketing-email-core): Resend webhook signing secret ("whsec_...",
   *  Svix format) for inbound email-event verification. Nil = unconfigured;
   *  the route acks without verifying (matches the WhatsApp posture). */
  resendWebhookSecret?: string;
  /** NOVA-3865: HMAC-SHA256 secret for partner booking-confirm signed URLs. */
  partnerWebhookSecret?: string;
  /** Task 4 (marketing-email-core): HMAC-SHA256 secret for one-click unsubscribe tokens. */
  unsubscribeSecret?: string;
  /** Phase 6: scoped shared secret for the discovery-automation routine. Presented as
   *  `Authorization: Bearer service:<secret>`; grants ONLY the discovery surface (all
   *  /admin/discovery-jobs + POST /admin/suggestions), never publish or other admin routes.
   *  Nil = the service-token path is disabled (only Firebase admins can reach those routes). */
  discoveryServiceSecret?: string;
  /** Task 6 (marketing-email-core): public API base URL for unsubscribe links
   *  embedded in enqueued marketing emails (e.g. https://api.novel-experience.com). */
  apiBaseUrl?: string;
  /** NOVA-39: creates a Stripe Checkout Session for a gift voucher purchase. Nil = Stripe unconfigured. */
  createVoucherCheckoutSession?: (params: VoucherCheckoutParams) => Promise<string | null>;
  /** NOVA-3872: send a WhatsApp text message. Injectable for tests; absent → send skipped.
   *  Session-window only (Meta rejects it for a recipient outside the 24h
   *  customer-service window) — fine for replies inside a live conversation,
   *  NOT for first-contact sends like the onboarding OTP. */
  sendWhatsApp?: (toPhone: string, body: string) => Promise<string | null>;
  /** 2026-07-20: send an approved WhatsApp Authentication template (works
   *  outside the 24h session window — the whole reason first-contact OTP
   *  needs a template rather than sendWhatsApp). Body carries the code as its
   *  one variable; a matching copy-code button parameter is included when the
   *  template has one. Absent → verify-start falls back to sendWhatsApp. */
  sendWhatsAppTemplate?: (
    toPhone: string,
    templateName: string,
    languageCode: string,
    code: string
  ) => Promise<string | null>;
  /** Template name + per-language Meta language codes for the OTP send.
   *  Set once the WhatsApp Manager "Authentication" template is approved. */
  whatsappOtpTemplate?: { name: string; langNl: string; langEn: string };
}

/**
 * NOVA-77 security headers (helmet-style, dependency-free).
 * The API only ever returns JSON, so it locks itself down hard: nothing may be
 * loaded, framed, or rendered from a response. `frame-ancestors 'none'` (plus the
 * legacy X-Frame-Options) denies clickjacking; HSTS is set so a TLS-terminating
 * proxy in front of us advertises it. Static, so it's defined once at module load.
 */
function isLocalhost(ip: string): boolean {
  return ip === "::1" || ip.startsWith("127.") || ip.startsWith("::ffff:127.");
}

function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  );
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  // 2 years, subdomains, preload-eligible. Honoured by clients only over HTTPS.
  res.setHeader("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
  res.removeHeader("X-Powered-By");
  next();
}

export function createApp(deps: AppDeps): Express {
  const app = express();

  app.disable("x-powered-by");
  app.use(securityHeaders);
  app.use(cors());

  // NOVA-282: Stripe webhook must receive raw body for signature verification.
  // Register BEFORE express.json() so the Buffer is preserved.
  app.post(
    "/billing/webhook",
    express.raw({ type: "application/json" }),
    billingWebhookHandler(deps),
  );

  // NOVA-297: WhatsApp inbound webhook — raw body before express.json() for HMAC verification.
  app.post(
    "/webhooks/whatsapp",
    express.raw({ type: "*/*" }),
    whatsappWebhookHandler(deps),
  );

  // Task 8 (marketing-email-core): Resend inbound webhook — raw body before
  // express.json() so the exact signed bytes are preserved for Svix verification.
  app.post(
    "/webhooks/resend",
    express.raw({ type: "*/*" }),
    resendWebhookHandler(deps),
  );

  app.use(express.json());

  // Health check — no auth. `/livez` is an alias because some corporate
  // TLS-inspection proxies (Zscaler/Netskope) transparently intercept the exact
  // path `/healthz` on every host and answer it themselves, making /healthz
  // unobservable from behind such a proxy. /livez gives an equivalent endpoint.
  app.get(["/healthz", "/livez"], (_req: Request, res: Response) => {
    res.json({ ok: true, service: "api" });
  });

  // Schema-drift canary (2026-07-17) — no auth, no data exposure (LIMIT 0
  // probes, identifiers only in errors). deploy.yml calls this after the prod
  // api deploy and fails the run when the deployed code reads columns the
  // prod DB does not have yet (prod migrations are applied manually; this is
  // the net for the /me-500-after-NOVA-316 class of drift).
  app.get("/readyz", async (_req: Request, res: Response) => {
    const result = await runSchemaCanary(dbQuery as CanaryQuery);
    if (result.ok) {
      res.json({ ok: true, service: "api" });
    } else {
      res.status(503).json({ ok: false, service: "api", missing: result.missing });
    }
  });

  // Internal error buffer — localhost-only, used by ceo-inspect discover cycle (NOVA-3860)
  app.get("/internal/errors", (req: Request, res: Response) => {
    const ip = req.socket.remoteAddress ?? "";
    if (!isLocalhost(ip)) {
      res.status(403).json({ error: "forbidden" });
      return;
    }
    res.json(getErrorBuffer());
  });

  app.use("/me", meRouter(deps));
  app.use("/quiz", quizRouter(deps));
  app.use("/browse", browseRouter(deps));
  app.use("/bookings", bookingsRouter(deps));
  app.use("/billing", billingRouter(deps));
  app.use("/waitlist", waitlistRouter(deps));
  // These two carry the scoped discovery service-token path (serviceOrAdmin), so they must
  // be mounted BEFORE the blanket-`requireAuth` admin routers below — otherwise those would
  // 401 a `Bearer service:` token before it ever reaches these routers. Both use per-route
  // auth, so they only handle their own paths and let other /admin requests fall through.
  app.use("/admin", discoveryJobsRouter(deps));
  app.use("/admin", suggestionsRouter(deps));
  app.use("/admin", adminRouter(deps));
  app.use("/admin", marketingRouter(deps));
  app.use("/admin", partnersRouter(deps));
  app.use("/admin", flowsRouter(deps));
  app.use("/admin", mediaRouter(deps));
  app.use("/admin", taxaRouter(deps));
  app.use("/admin", adminImpersonationRouter(deps));
  // Local-dev media serving (Firebase Storage serves prod URLs directly).
  app.use("/media", express.static(path.resolve(process.cwd(), "uploads")));
  app.use("/webhooks", webhooksRouter(deps));
  app.use("/partner", partnerConfirmRouter(deps));
  app.use("/vouchers", voucherRouter(deps));
  // Task 4 (marketing-email-core): UNauthenticated — clicked from email clients.
  app.use("/unsubscribe", unsubscribeRouter(deps));
  // Task 7 (final-review fix): UNauthenticated — crawled by search engines.
  app.use(sitemapRouter(deps));

  // Generic error handler (PRD §7.3 — never leak internals)
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      res.status(422).json({ error: "validation", issues: err.issues });
      return;
    }
    // Oversized JSON bodies (express.json limit / NOVA-14 abuse protection).
    if (err && typeof err === "object" && (err as { type?: string }).type === "entity.too.large") {
      res.status(413).json({ error: "payload_too_large" });
      return;
    }
    // Alert 5xx only — 4xx (ZodError/413/auth) already returned above.
    const errMsg = err instanceof Error ? err.message : "internal_server_error";
    recordApiError(errMsg, `${req.method} ${req.path}`);
    void notifyCritical("critical", errMsg, {
      service: "api",
      env: process.env["NODE_ENV"] ?? "unknown",
      route: `${req.method} ${req.path}`,
      requestId: (req.headers["x-request-id"] as string | undefined) ?? undefined,
    });
    console.error("[api] unhandled error:", err);
    res.status(500).json({ error: "internal_server_error" });
  });

  return app;
}
