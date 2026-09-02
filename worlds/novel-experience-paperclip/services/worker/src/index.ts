/**
 * Worker service entry point.
 * Reads env, wires real deps, starts Express on WORKER_PORT (default 8081).
 */
import "dotenv/config";
import { query, withTransaction } from "@novel/db";
import { configureScheduler } from "@novel/scheduling";
import { createApp } from "./app.js";
import {
  createCaptureWhatsAppClient,
  createWhatsAppClient,
  resolveWhatsAppTransportMode,
} from "./whatsapp.js";
import { createMailerFromEnv } from "./mailer.js";
import { resolvePushTransport, createFcmSend, type FcmSend } from "./push-sender.js";

const port = Number(process.env["WORKER_PORT"] ?? 8081);
const secret = process.env["WORKER_SHARED_SECRET"];
if (!secret) {
  console.error("[worker] WORKER_SHARED_SECRET is required");
  process.exit(1);
}

const retentionEnv = process.env["PII_RETENTION_DAYS"];
const retentionDays = retentionEnv ? Number(retentionEnv) : undefined;

// 2026-07-20: Cloud Tasks-driven exact-time dispatch (replaces 5/10-min
// Scheduler polling as the primary path). Absent in local/dev → sweep-only
// fallback (scheduleMessage() no-ops when unconfigured).
const gcpProject = process.env["GOOGLE_CLOUD_PROJECT"];
const queueLocation = process.env["QUEUE_LOCATION"];
const queueName = process.env["QUEUE_NAME"];
const selfUrl = process.env["WORKER_URL"];
configureScheduler(
  gcpProject && queueLocation && queueName && selfUrl
    ? {
        projectId: gcpProject,
        location: queueLocation,
        queue: queueName,
        workerUrl: selfUrl,
        workerSharedSecret: secret,
      }
    : null
);

// NOVA-295: WhatsApp Cloud API v25 sender (template-only rail).
// J4 (spec D6): WHATSAPP_TRANSPORT=capture wins over real credentials — sends
// "succeed" without any network call (whatsapp_messages rows get sent_at set
// by the dispatch sweep). Otherwise: real client when credentials are present,
// logged-not-sent stub when absent (dev / CI without real token).
// J7 (spec D8): E2E_TEST_MODE=1 forces capture (resolveWhatsAppTransportMode).
const waTransportMode = resolveWhatsAppTransportMode(process.env);
const waToken = process.env["WHATSAPP_API_TOKEN"];
const waPhoneId = process.env["WHATSAPP_PHONE_ID"];
const sendWhatsApp = waTransportMode === "capture"
  ? createCaptureWhatsAppClient()
  : waTransportMode === "real" && waToken && waPhoneId
    ? createWhatsAppClient({ apiToken: waToken, phoneId: waPhoneId, fetchImpl: fetch })
    : (toPhone: string, body: string): Promise<string | null> => {
        console.log(`[worker/wa] not configured — would send to ${toPhone}: ${body.slice(0, 60)}`);
        return Promise.resolve(null);
      };

// NOVA-310: marketing/transactional email sender for /tasks/dispatch-email.
// MAIL_TRANSPORT=capture (services/worker/.env default) makes sends "succeed"
// by appending to email_outbox — no network. Real Resend sends stay
// admin-configured (RESEND_API_KEY + MAIL_TRANSPORT=resend). E2E_TEST_MODE=1
// forces capture (createMailerFromEnv → resolveMailTransport).
const mailer = createMailerFromEnv(
  query as Parameters<typeof createMailerFromEnv>[0],
  fetch,
);

// NOVA-313: web-push transport for /tasks/dispatch-push. PUSH_TRANSPORT=capture
// (services/worker/.env default) makes sends "succeed" by marking push_messages
// rows sent — no FCM call. It is the ONLY guard against a real send: FCM sends
// stay admin-configured (a service-account credential + PUSH_TRANSPORT=fcm on
// the prod worker only). E2E_TEST_MODE=1 forces capture (resolvePushTransport).
const pushTransport = resolvePushTransport(process.env);
const pushFcmSend: FcmSend | undefined =
  pushTransport === "fcm" ? createFcmSend(process.env, fetch) : undefined;

const app = createApp({
  dbQuery: query as Parameters<typeof createApp>[0]["dbQuery"],
  dbWithTransaction: withTransaction as Parameters<typeof createApp>[0]["dbWithTransaction"],
  workerSecret: secret,
  fetchImpl: fetch,
  sendWhatsApp,
  mailer,
  pushTransport,
  ...(pushFcmSend ? { pushFcmSend } : {}),
  partnerWebhookSecret: process.env["PARTNER_WEBHOOK_SECRET"],
  apiBaseUrl: process.env["API_BASE_URL"] ?? "http://localhost:8080",
  ...(retentionDays && Number.isFinite(retentionDays) ? { retentionDays } : {}),
});

app.listen(port, () => {
  console.log(`[worker] listening on :${port}`);
});
