/**
 * API service entry point — loads env, wires real deps, starts server.
 */
import "dotenv/config";
import { createApp, type AppDeps } from "./app.js";
import { makeFirebaseVerifyToken } from "./auth/firebase.js";
import { makeDispatcher, makeRevalidateDispatcher, makeWorkerTaskCaller } from "./lib/dispatch.js";
import { buildOtpTemplatePayload } from "./lib/whatsappOtpPayload.js";
import { configureScheduler } from "@novel/scheduling";
import { telemetry } from "@novel/shared";
import { notifySlack } from "./lib/notifySlack.js";

telemetry.configure({
  onError: (err, event) => {
    void notifySlack("telemetry", "funnel emit failed", {
      eventType: event.eventType,
      err: err instanceof Error ? err.message : String(err),
    });
  },
});

const port = parseInt(process.env.API_PORT ?? "8080", 10);
const workerUrl = process.env.WORKER_URL ?? "http://localhost:8081";
// Guard: WORKER_SHARED_SECRET must be set — empty string is not a valid secret (§11, §24).
const workerSecret = process.env.WORKER_SHARED_SECRET;
if (!workerSecret) {
  console.error("[api] WORKER_SHARED_SECRET is required");
  process.exit(1);
}
// 2026-07-20: Cloud Tasks-driven exact-time dispatch. Absent in local/dev →
// sweep-only fallback (scheduleMessage() no-ops when unconfigured).
const gcpProject = process.env["GOOGLE_CLOUD_PROJECT"];
const queueLocation = process.env["QUEUE_LOCATION"];
const queueName = process.env["QUEUE_NAME"];
configureScheduler(
  gcpProject && queueLocation && queueName
    ? {
        projectId: gcpProject,
        location: queueLocation,
        queue: queueName,
        workerUrl,
        workerSharedSecret: workerSecret,
      }
    : null
);
const adminUids = (process.env.ADMIN_UIDS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

// NOVA-282: Stripe TEST-mode checkout. Keys live in services/api/.env.
// If STRIPE_SECRET_KEY is absent the billing route degrades gracefully (passthrough URL).
let stripeDeps: Pick<AppDeps, "createCheckoutSession" | "constructWebhookEvent" | "stripeWebhookSecret" | "createVoucherCheckoutSession"> = {};
const stripeSecretKey = process.env.STRIPE_SECRET_KEY;
const stripeWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
if (stripeSecretKey) {
  const { default: Stripe } = await import("stripe");
  const stripe = new Stripe(stripeSecretKey);

  // H5 (2026-07-23): real Stripe catalog — the three fee Prices are looked up
  // ONCE at boot by lookup_key (created per environment by
  // scripts/stripe-setup.ts; never by hand). Checkout references the Price id
  // so Stripe reporting groups revenue by product; a missing/failed lookup
  // falls back to the legacy inline price_data — catalog resolution must
  // NEVER block checkout.
  const CATALOG_LOOKUP_KEYS = {
    single: "novel_fee_single",
    multi: "novel_fee_multi",
    themed: "novel_fee_themed",
  } as const;
  const catalogPriceIds = new Map<"single" | "multi" | "themed", string>();
  try {
    const prices = await stripe.prices.list({
      lookup_keys: Object.values(CATALOG_LOOKUP_KEYS),
      active: true,
      limit: 10,
    });
    for (const [type, key] of Object.entries(CATALOG_LOOKUP_KEYS) as Array<["single" | "multi" | "themed", string]>) {
      const price = prices.data.find((p) => p.lookup_key === key);
      if (price) catalogPriceIds.set(type, price.id);
    }
    if (catalogPriceIds.size < 3) {
      console.warn(`[stripe] catalog incomplete (${catalogPriceIds.size}/3 lookup_keys found) — run scripts/stripe-setup.ts; checkouts fall back to inline price_data`);
    }
  } catch (err) {
    console.warn("[stripe] catalog lookup failed — checkouts fall back to inline price_data", err);
  }

  /** Price-ref line item when the catalog resolved, inline price_data otherwise. */
  const feeLineItem = (
    bookingType: "single" | "multi" | "themed",
    amountEurCents: number,
    inlineName: string,
  ) => {
    const priceId = catalogPriceIds.get(bookingType);
    return priceId
      ? [{ price: priceId, quantity: 1 }]
      : [{
          price_data: {
            currency: "eur",
            product_data: { name: inlineName },
            unit_amount: amountEurCents,
          },
          quantity: 1,
        }];
  };

  // NOVA-311: map optional last-touch attribution → Stripe session metadata.
  // Only present keys are included (Stripe metadata values must be strings);
  // the checkout.session.completed webhook reads these back onto a conversions row.
  const utmMetadata = (attribution?: {
    utm_source?: string;
    utm_medium?: string;
    utm_campaign?: string;
  }): Record<string, string> => {
    const m: Record<string, string> = {};
    if (attribution?.utm_source) m["utm_source"] = attribution.utm_source;
    if (attribution?.utm_medium) m["utm_medium"] = attribution.utm_medium;
    if (attribution?.utm_campaign) m["utm_campaign"] = attribution.utm_campaign;
    return m;
  };

  stripeDeps = {
    createCheckoutSession: async (params) => {
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        line_items: feeLineItem(params.bookingType, params.amountEurCents, "novel? planning fee"),
        success_url: params.successUrl,
        cancel_url: params.cancelUrl,
        metadata: {
          bookingId: String(params.bookingId),
          userId: String(params.userId),
          ...utmMetadata(params.attribution),
        },
        payment_intent_data: {
          metadata: {
            bookingId: String(params.bookingId),
            userId: String(params.userId),
            ...utmMetadata(params.attribution),
          },
        },
      }, {
        // Idempotency: a retried checkout POST for the same booking returns the SAME
        // session instead of creating a duplicate Stripe session (PRD §15 money rail).
        idempotencyKey: `checkout:booking:${params.bookingId}:${params.userId}`,
      });
      return session.url;
    },

    createVoucherCheckoutSession: async (params) => {
      const session = await stripe.checkout.sessions.create({
        mode: "payment",
        // G4: a gift IS one of the three fee products — same Prices as booking
        // checkout, so "only 3 products" holds across all Stripe reporting.
        line_items: feeLineItem(params.bookingType, params.amountEurCents, "novel? gift voucher"),
        success_url: params.successUrl,
        cancel_url: params.cancelUrl,
        metadata: {
          type: "voucher",
          voucherCode: params.voucherCode,
          userId: String(params.userId),
          ...utmMetadata(params.attribution),
        },
      }, {
        // Idempotency: retried voucher checkout returns the SAME session (one code = one session).
        idempotencyKey: `checkout:voucher:${params.voucherCode}:${params.userId}`,
      });
      return session.url;
    },

  };
}

// J8 (spec D9): webhook signature verification is pure HMAC — it needs only the
// signing secret, never the API key. Wire it whenever STRIPE_WEBHOOK_SECRET is
// set so a keyless environment (E2E journey, CI) can still verify + ledger
// signed events. The placeholder key is never used for any API call.
if (stripeWebhookSecret) {
  const { default: Stripe } = await import("stripe");
  // `||` not `??`: an explicitly empty STRIPE_SECRET_KEY (hermetic test runs)
  // must also fall back — new Stripe("") throws at construction.
  const stripeForWebhooks = new Stripe(stripeSecretKey || "sk_test_webhook_verification_only");
  stripeDeps = {
    ...stripeDeps,
    constructWebhookEvent: (body, sig) =>
      // The Stripe SDK union type doesn't overlap our minimal interface directly;
      // cast via unknown so the compiler accepts the narrowed shape we need.
      stripeForWebhooks.webhooks.constructEvent(body, sig, stripeWebhookSecret) as unknown as {
        type: string;
        data: { object: Record<string, unknown> };
      },
    stripeWebhookSecret,
  };
}

const waToken = process.env["WHATSAPP_API_TOKEN"];
const waPhoneId = process.env["WHATSAPP_PHONE_ID"];
// Hard timeout for WhatsApp Graph sends — a hung provider socket must not hang
// the request path (review F1). AbortError falls into each send's existing
// try/catch (logs + returns null), preserving graceful degradation.
const WHATSAPP_SEND_TIMEOUT_MS = 10_000;
const sendWhatsApp =
  waToken && waPhoneId
    ? async (toPhone: string, body: string): Promise<string | null> => {
        try {
          const resp = await fetch(
            `https://graph.facebook.com/v25.0/${waPhoneId}/messages`,
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${waToken}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                messaging_product: "whatsapp",
                to: toPhone,
                type: "text",
                text: { body, preview_url: false },
              }),
              signal: AbortSignal.timeout(WHATSAPP_SEND_TIMEOUT_MS),
            },
          );
          if (!resp.ok) {
            // 2026-07-21: log Meta's actual rejection — previously silent,
            // making every WhatsApp send failure a black box in prod.
            const errorBody = await resp.text().catch(() => "<unreadable body>");
            console.error(`[whatsapp] send failed: HTTP ${resp.status} — ${errorBody}`);
            return null;
          }
          const data = (await resp.json()) as { messages?: Array<{ id: string }> };
          return data.messages?.[0]?.id ?? null;
        } catch (err) {
          console.error("[whatsapp] send threw:", err);
          return null;
        }
      }
    : undefined;

// 2026-07-20: send an approved WhatsApp Authentication template — the ONLY
// send path Meta allows for a first-contact recipient (outside the 24h
// session window, which is where every brand-new onboarding OTP starts).
// Absent until WHATSAPP_OTP_TEMPLATE is set (after WhatsApp Manager approval).
const sendWhatsAppTemplate =
  waToken && waPhoneId
    ? async (
        toPhone: string,
        templateName: string,
        languageCode: string,
        code: string,
      ): Promise<string | null> => {
        try {
          const resp = await fetch(
            `https://graph.facebook.com/v25.0/${waPhoneId}/messages`,
            {
              method: "POST",
              headers: {
                Authorization: `Bearer ${waToken}`,
                "Content-Type": "application/json",
              },
              body: JSON.stringify(buildOtpTemplatePayload(toPhone, templateName, languageCode, code)),
              signal: AbortSignal.timeout(WHATSAPP_SEND_TIMEOUT_MS),
            },
          );
          if (!resp.ok) {
            // 2026-07-21: log Meta's actual rejection reason (e.g. template
            // not approved yet, wrong language code) — previously silent.
            const errorBody = await resp.text().catch(() => "<unreadable body>");
            console.error(
              `[whatsapp] template "${templateName}" (${languageCode}) send failed: HTTP ${resp.status} — ${errorBody}`
            );
            return null;
          }
          const data = (await resp.json()) as { messages?: Array<{ id: string }> };
          return data.messages?.[0]?.id ?? null;
        } catch (err) {
          console.error(`[whatsapp] template "${templateName}" send threw:`, err);
          return null;
        }
      }
    : undefined;

const otpTemplateName = process.env["WHATSAPP_OTP_TEMPLATE"];
const whatsappOtpTemplate = otpTemplateName
  ? {
      name: otpTemplateName,
      langNl: process.env["WHATSAPP_OTP_TEMPLATE_LANG_NL"] ?? "nl",
      langEn: process.env["WHATSAPP_OTP_TEMPLATE_LANG_EN"] ?? "en_US",
    }
  : undefined;

const app = createApp({
  verifyToken: makeFirebaseVerifyToken(),
  dispatch: makeDispatcher(workerUrl, workerSecret),
  dispatchRevalidate: makeRevalidateDispatcher(workerUrl, workerSecret),
  callWorkerTask: makeWorkerTaskCaller(workerUrl, workerSecret),
  adminUids,
  frontendUrl: process.env.FRONTEND_URL ?? "http://localhost:5173",
  whatsappAppSecret: process.env["WHATSAPP_APP_SECRET"],
  whatsappVerifyToken: process.env["WHATSAPP_VERIFY_TOKEN"],
  resendWebhookSecret: process.env["RESEND_WEBHOOK_SECRET"],
  partnerWebhookSecret: process.env["PARTNER_WEBHOOK_SECRET"],
  unsubscribeSecret: process.env["UNSUBSCRIBE_SECRET"],
  discoveryServiceSecret: process.env["DISCOVERY_SERVICE_SECRET"],
  apiBaseUrl: process.env["API_BASE_URL"] ?? `http://localhost:${port}`,
  sendWhatsApp,
  sendWhatsAppTemplate,
  whatsappOtpTemplate,
  ...stripeDeps,
});

app.listen(port, () => {
  console.log(`[api] listening on :${port}`);
});
