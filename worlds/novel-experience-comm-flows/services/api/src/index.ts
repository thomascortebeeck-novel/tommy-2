/**
 * API service entry point — loads env, wires real deps, starts server.
 */
import "dotenv/config";
import { createApp, type AppDeps } from "./app.js";
import { makeFirebaseVerifyToken } from "./auth/firebase.js";
import { makeDispatcher, makeWorkerTaskCaller } from "./lib/dispatch.js";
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
        line_items: [
          {
            price_data: {
              currency: "eur",
              product_data: { name: "novel? planning fee" },
              unit_amount: params.amountEurCents,
            },
            quantity: 1,
          },
        ],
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
        line_items: [
          {
            price_data: {
              currency: "eur",
              product_data: { name: "novel? gift voucher" },
              unit_amount: params.amountEurCents,
            },
            quantity: 1,
          },
        ],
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
            },
          );
          if (!resp.ok) return null;
          const data = (await resp.json()) as { messages?: Array<{ id: string }> };
          return data.messages?.[0]?.id ?? null;
        } catch {
          return null;
        }
      }
    : undefined;

const app = createApp({
  verifyToken: makeFirebaseVerifyToken(),
  dispatch: makeDispatcher(workerUrl, workerSecret),
  callWorkerTask: makeWorkerTaskCaller(workerUrl, workerSecret),
  adminUids,
  frontendUrl: process.env.FRONTEND_URL ?? "http://localhost:5173",
  whatsappAppSecret: process.env["WHATSAPP_APP_SECRET"],
  whatsappVerifyToken: process.env["WHATSAPP_VERIFY_TOKEN"],
  resendWebhookSecret: process.env["RESEND_WEBHOOK_SECRET"],
  partnerWebhookSecret: process.env["PARTNER_WEBHOOK_SECRET"],
  unsubscribeSecret: process.env["UNSUBSCRIBE_SECRET"],
  apiBaseUrl: process.env["API_BASE_URL"] ?? `http://localhost:${port}`,
  sendWhatsApp,
  ...stripeDeps,
});

app.listen(port, () => {
  console.log(`[api] listening on :${port}`);
});
