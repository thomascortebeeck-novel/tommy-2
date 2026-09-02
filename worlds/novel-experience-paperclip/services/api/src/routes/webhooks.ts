/**
 * WhatsApp inbound webhook — NOVA-297.
 *
 * GET /webhooks/whatsapp — Meta hub.challenge verification handshake.
 * POST /webhooks/whatsapp — HMAC signature verification, message persist, 24h window.
 *
 * The POST handler is exported separately and registered with express.raw()
 * in app.ts (before express.json()) so the raw Buffer is preserved for HMAC.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { Router, type IRouter, type Request, type Response, type NextFunction } from "express";
import { query, withTransaction } from "@novel/db";
import { assertOutboundAllowed } from "@novel/shared";
import { notifySlack } from "../lib/notifySlack.js";
import { verifySvixSignature } from "../lib/svix-verify.js";
import type { AppDeps } from "../app.js";

// ── Payload shapes ────────────────────────────────────────────────────────────

interface WaTextMessage {
  id: string;
  from: string;
  timestamp: string;
  type: "text";
  text: { body: string };
}

interface WaInteractiveMessage {
  id: string;
  from: string;
  timestamp: string;
  type: "interactive";
  interactive: {
    type: "button_reply";
    button_reply: { id: string; title: string };
  };
}

type WaMessage =
  | WaTextMessage
  | WaInteractiveMessage
  | { id: string; from: string; timestamp: string; type: string };

interface WaStatus {
  id: string;
  status: string;
  recipient_id: string;
  timestamp: string;
  errors?: Array<{ code: number; title: string; message?: string; error_data?: { details?: string } }>;
}

interface WaPayload {
  object?: string;
  entry?: Array<{
    changes?: Array<{
      field?: string;
      value?: { messages?: WaMessage[]; statuses?: WaStatus[] };
    }>;
  }>;
}

// ── Dinner-game button IDs (set by the dayof_dinner_game_offer dispatch step) ─

const GAME_YES_ID = "game_yes";
const GAME_NO_ID  = "game_no";

/** Template text for the dinner game and its decline, NL + EN. Template-only.
 *  Copy mirrors worker templates.ts (user_dayof_game / user_dayof_game_decline)
 *  and follows docs/brand/VOICE-AND-TONE.md: no dashes in customer copy. */
const GAME_BODY: Record<string, string> = {
  nl:
    "Oké, we starten! Eén vraag om op te warmen:\n\n" +
    "Als jullie samen één ding van de bucketlist mochten doen, wat zou dat zijn?\n\n" +
    "Geen verkeerde antwoorden. Geniet van het eten! 🍽️\n\nnovel?",
  en:
    "Right, let's go! One question to kick things off:\n\n" +
    "If you could do one thing from your bucket list together, what would it be?\n\n" +
    "No wrong answers. Enjoy the food! 🍽️\n\nnovel?",
};

const DECLINE_BODY: Record<string, string> = {
  nl: "Geen probleem. Geniet van het eten, tot later!\n\nnovel?",
  en: "No worries. Enjoy dinner, see you later!\n\nnovel?",
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function verifySignature(appSecret: string, rawBody: Buffer, sigHeader: string): boolean {
  const expected = `sha256=${createHmac("sha256", appSecret).update(rawBody).digest("hex")}`;
  try {
    return timingSafeEqual(Buffer.from(expected), Buffer.from(sigHeader));
  } catch {
    return false;
  }
}

function allMessages(payload: WaPayload): WaMessage[] {
  const out: WaMessage[] = [];
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field === "messages") out.push(...(change.value?.messages ?? []));
    }
  }
  return out;
}

/** Delivery-status callbacks (sent/delivered/read/failed) arrive on their own
 *  "statuses" field, separate from "messages" — previously not read at all,
 *  so a template send that Meta accepted but then failed to deliver (e.g.
 *  international authentication-rate settings, expired session window) left
 *  no trace anywhere (2026-07-22, NOVA-onboarding OTP investigation). */
function allStatuses(payload: WaPayload): WaStatus[] {
  const out: WaStatus[] = [];
  for (const entry of payload.entry ?? []) {
    for (const change of entry.changes ?? []) {
      if (change.field === "statuses") out.push(...(change.value?.statuses ?? []));
    }
  }
  return out;
}

/**
 * Meta delivers `messages[].from` as bare digits ("32476389242") while the app
 * stores phones E.164-with-plus ("+32476389242") — users.phone and
 * whatsapp_flow_state.from_phone are matched by exact string equality, so an
 * unnormalized inbound would never advance a flow or capture feedback.
 */
export function normalizeWaPhone(from: string): string {
  const trimmed = from.trim();
  return trimmed.startsWith("+") ? trimmed : `+${trimmed}`;
}

function extractContent(msg: WaMessage): { body: string | null; buttonId: string | null } {
  if (msg.type === "text") return { body: (msg as WaTextMessage).text?.body ?? null, buttonId: null };
  if (msg.type === "interactive") {
    const br = (msg as WaInteractiveMessage).interactive?.button_reply;
    return { body: br?.title ?? null, buttonId: br?.id ?? null };
  }
  return { body: null, buttonId: null };
}

// ── Dinner-game reply handler ─────────────────────────────────────────────────

/**
 * Called after a game_yes/game_no button reply is persisted. Looks up the
 * user's language, enforces assertOutboundAllowed, then sends the appropriate
 * template text back via sendWhatsApp (if configured).
 *
 * Non-fatal: if sendWhatsApp is absent (no WA token in env) or the lookup
 * returns no user, the error is logged to Slack but the 200 ack still fires.
 */
async function handleDinnerGameReply(
  fromPhone: string,
  buttonId: string,
  sendWhatsApp: AppDeps["sendWhatsApp"],
): Promise<void> {
  if (!sendWhatsApp) return;

  const isYes = buttonId === GAME_YES_ID;
  const trigger = isYes ? "dayof_dinner_game" : "dayof_dinner_game_decline";
  const templateId = isYes ? "user_dayof_game" : "user_dayof_game_decline";
  const bodyMap = isYes ? GAME_BODY : DECLINE_BODY;

  // Policy gate — throws if trigger not on allowlist (would be a build-time bug,
  // not a runtime edge case, but asserting here keeps the hard rail in place).
  assertOutboundAllowed({ trigger, channel: "whatsapp", templateId });

  // Language lookup — best-effort; default to "nl" when user not found.
  let lang = "nl";
  try {
    const result = await query<{ language: string }>(
      `SELECT language FROM users WHERE phone = $1 LIMIT 1`,
      [fromPhone],
    );
    if (result.rows[0]?.language) lang = result.rows[0].language;
  } catch {
    // non-fatal — use default language
  }

  const body = bodyMap[lang] ?? bodyMap["nl"]!;

  try {
    await sendWhatsApp(fromPhone, body);
  } catch (err) {
    await notifySlack("webhooks/whatsapp", `dinner game reply send failed: ${String(err)}`, {
      trigger,
      fromPhone,
    });
  }
}

// ── POST handler (raw body — registered before express.json() in app.ts) ──────

/** True for the two button IDs that drive the dinner-game reply flow. */
function isDinnerGameButton(buttonId: string | null): buttonId is string {
  return buttonId === GAME_YES_ID || buttonId === GAME_NO_ID;
}

/** NOVA-299: when this phone has an active flow state, ask the worker to
 *  advance it with the inbound button/keyword. No active state → no-op. */
async function advanceActiveFlow(
  fromPhone: string,
  buttonId: string | null,
  body: string | null,
  deps: AppDeps,
): Promise<void> {
  if (!deps.callWorkerTask) return;
  const { rows } = await query<{ booking_id: number; language: string }>(
    `SELECT ws.booking_id, b.language
       FROM whatsapp_flow_state ws
       JOIN bookings b ON b.booking_id = ws.booking_id
      WHERE ws.from_phone = $1 AND ws.status = 'active'
      ORDER BY ws.started_at DESC
      LIMIT 1`,
    [fromPhone],
  );
  const st = rows[0];
  if (!st) return;
  await deps.callWorkerTask("flow/advance", {
    bookingId: Number(st.booking_id),
    toPhone: fromPhone,
    lang: st.language === "en" ? "en" : "nl",
    ...(buttonId ? { inboundButtonId: buttonId } : {}),
    ...(body ? { inboundKeyword: body.trim().slice(0, 100) } : {}),
  });
}

/** Flows v2 (2026-07-09): a bare 1–5 text reply first tries to answer the
 *  sender's oldest OPEN feedback ask (worker feedback/capture — stores the
 *  rating + chains the next question). Only when nothing is open does the
 *  digit fall through to the flow engine as a possible keyword. */
async function routeInboundReply(
  fromPhone: string,
  buttonId: string | null,
  body: string | null,
  deps: AppDeps,
): Promise<void> {
  const trimmed = body?.trim() ?? "";
  if (!buttonId && /^[1-5]$/.test(trimmed) && deps.callWorkerTask) {
    try {
      const result = await deps.callWorkerTask("feedback/capture", {
        fromPhone,
        rating: Number(trimmed),
      });
      if ((result?.body as { captured?: boolean } | undefined)?.captured) return;
    } catch (err) {
      void notifySlack("webhooks/whatsapp", "feedback capture dispatch failed", {
        fromPhone,
        err: String(err),
      });
    }
  }
  await advanceActiveFlow(fromPhone, buttonId, body, deps);
}

export function whatsappWebhookHandler(deps: AppDeps) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const sig = (req.headers["x-hub-signature-256"] ?? "") as string;
    const appSecret = deps.whatsappAppSecret;

    // App secret not configured (dev/CI) — ack silently so Meta stops retrying.
    if (!appSecret) {
      res.status(200).json({ received: true });
      return;
    }

    const rawBody = req.body as Buffer;
    if (!sig || !verifySignature(appSecret, rawBody, sig)) {
      await notifySlack("webhooks/whatsapp", "HMAC signature mismatch", {
        sig: sig.slice(0, 20),
      });
      res.status(401).json({ error: "invalid_signature" });
      return;
    }

    let payload: WaPayload;
    try {
      payload = JSON.parse(rawBody.toString("utf8")) as WaPayload;
    } catch {
      res.status(400).json({ error: "invalid_json" });
      return;
    }

    // Non-message notifications (delivery receipts, read receipts, etc.) — ack.
    if (payload.object !== "whatsapp_business_account") {
      res.status(200).json({ received: true });
      return;
    }

    const messages = allMessages(payload);
    const statuses = allStatuses(payload);

    try {
      for (const st of statuses) {
        if (st.status === "failed") {
          const err = st.errors?.[0];
          await notifySlack("webhooks/whatsapp", "message delivery failed", {
            messageId: st.id,
            recipient: st.recipient_id,
            code: err?.code,
            title: err?.title,
            details: err?.error_data?.details ?? err?.message,
          });
        }
      }

      for (const msg of messages) {
        const { body, buttonId } = extractContent(msg);
        const fromPhone = normalizeWaPhone(msg.from);

        // Idempotent: provider_message_id UNIQUE + ON CONFLICT DO NOTHING.
        const inserted = await query<{ id: number }>(
          `INSERT INTO whatsapp_inbound_messages
             (provider_message_id, from_phone, message_type, body, button_id, raw_payload)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb)
           ON CONFLICT (provider_message_id) DO NOTHING
           RETURNING id`,
          [msg.id, fromPhone, msg.type, body, buttonId, rawBody.toString("utf8")],
        );

        if ((inserted.rowCount ?? 0) === 0) {
          // Already processed this message id — skip window refresh too.
          continue;
        }

        const inboundId = inserted.rows[0]!.id;

        // Open / refresh the 24h customer-service window for this phone number.
        await query(
          `INSERT INTO whatsapp_conversations (from_phone, window_expires_at, last_inbound_id)
           VALUES ($1, now() + interval '24 hours', $2)
           ON CONFLICT (from_phone) DO UPDATE
             SET window_expires_at = now() + interval '24 hours',
                 last_inbound_id   = EXCLUDED.last_inbound_id,
                 updated_at        = now()`,
          [fromPhone, inboundId],
        );

        // Route dinner-game Yes/No button replies (reply-gated, template-only).
        if (isDinnerGameButton(buttonId)) {
          // Fire-and-forget: errors are logged to Slack inside the helper.
          void handleDinnerGameReply(fromPhone, buttonId, deps.sendWhatsApp);
        }

        // NOVA-299: a reply from a phone with an ACTIVE flow state advances
        // that flow (e.g. the couple-challenge Yes/No offer). Fire-and-forget
        // via the worker's flow engine — reply-gated by design: nothing sends
        // unless a next_rule matches this button/keyword.
        void routeInboundReply(fromPhone, buttonId, body, deps).catch((err) => {
          void notifySlack("webhooks/whatsapp", "flow advance dispatch failed", {
            fromPhone,
            err: String(err),
          });
        });
      }

      res.status(200).json({ received: true });
    } catch (err) {
      await notifySlack("webhooks/whatsapp", "inbound message persist failed", {
        err: String(err),
      });
      next(err);
    }
  };
}

// ── Resend inbound webhook (Task 8, marketing-email-core) ─────────────────────
//
// POST /webhooks/resend — Svix signature verification, email_events ingest.
// Registered with express.raw() in app.ts (before express.json()) so the raw
// Buffer is preserved for the Svix HMAC.

interface ResendEventPayload {
  type?: string;
  created_at?: string;
  data?: {
    email_id?: string;
    to?: string[];
    click?: { link?: string };
  };
}

/** email_events.event_type CHECK values (schema.sql §3.3) — the wire event
 *  type arrives prefixed "email." (e.g. "email.delivered"); this is the
 *  post-strip allowlist. */
const KNOWN_EVENT_TYPES = new Set([
  "sent",
  "delivered",
  "delivery_delayed",
  "bounced",
  "complained",
  "opened",
  "clicked",
]);

/** delivered/bounced/complained denormalize onto email_messages.delivery_status;
 *  bounced/complained additionally suppress the recipient. */
const TERMINAL_EVENT_TYPES = new Set(["delivered", "bounced", "complained"]);
const SUPPRESSING_EVENT_TYPES = new Set(["bounced", "complained"]);

const RESEND_EVENT_PREFIX = "email.";

function stripEventPrefix(rawType: string): string {
  return rawType.startsWith(RESEND_EVENT_PREFIX)
    ? rawType.slice(RESEND_EVENT_PREFIX.length)
    : rawType;
}

export function resendWebhookHandler(deps: AppDeps) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const secret = deps.resendWebhookSecret;

    // Signing secret not configured (dev/CI) — ack so Resend stops retrying,
    // but warn loudly since this means events are silently dropped.
    if (!secret) {
      console.warn("[webhooks/resend] RESEND_WEBHOOK_SECRET not configured — acking without verifying or persisting");
      res.status(200).json({ received: true });
      return;
    }

    const svixId = (req.headers["svix-id"] ?? "") as string;
    const svixTimestamp = (req.headers["svix-timestamp"] ?? "") as string;
    const svixSignature = (req.headers["svix-signature"] ?? "") as string;
    const rawBody = req.body as Buffer;

    const valid = verifySvixSignature({
      secret,
      id: svixId,
      timestamp: svixTimestamp,
      rawBody,
      signatureHeader: svixSignature,
    });

    if (!valid) {
      await notifySlack("webhooks/resend", "svix signature mismatch", { svixId });
      res.status(401).json({ error: "invalid_signature" });
      return;
    }

    let payload: ResendEventPayload;
    try {
      payload = JSON.parse(rawBody.toString("utf8")) as ResendEventPayload;
    } catch {
      res.status(400).json({ error: "invalid_json" });
      return;
    }

    const eventType = stripEventPrefix(payload.type ?? "");
    if (!KNOWN_EVENT_TYPES.has(eventType)) {
      // Forward-compatible: an event type Resend adds later is ignored, not an error.
      res.status(200).json({ received: true });
      return;
    }

    const messageId = payload.data?.email_id ?? null;
    if (!messageId) {
      // Structurally incomplete payload — ack (avoid a retry storm) but don't persist.
      await notifySlack("webhooks/resend", "event missing data.email_id", { svixId, eventType });
      res.status(200).json({ received: true });
      return;
    }

    const occurredAt = payload.created_at ?? new Date().toISOString();
    const clickedUrl = payload.data?.click?.link ?? null;
    const recipient = payload.data?.to?.[0] ?? null;

    try {
      // All three dependent writes run in ONE transaction so a partial failure
      // never leaves an event recorded without its denorm/suppression side
      // effects committed. Every statement is individually idempotent
      // (ON CONFLICT DO NOTHING on both inserts; the UPDATE's WHERE guard), so
      // the whole unit is safely re-runnable: a Svix retry after a transient
      // mid-transaction failure re-inserts nothing new BUT still completes the
      // status denorm and suppression — the earlier bug skipped both when the
      // event INSERT hit ON CONFLICT, leaving a bounced address un-suppressed.
      await withTransaction(async (client) => {
        // Idempotent: provider_event_id (svix-id) UNIQUE + ON CONFLICT DO NOTHING.
        // We deliberately do NOT short-circuit on a conflict — the denorm and
        // suppression below must still run so a retry finishes what a prior
        // partial commit started.
        await client.query(
          `INSERT INTO email_events
             (provider_event_id, provider_message_id, event_type, clicked_url, payload, occurred_at)
           VALUES ($1, $2, $3, $4, $5::jsonb, $6)
           ON CONFLICT (provider_event_id) DO NOTHING`,
          [svixId, messageId, eventType, clickedUrl, JSON.stringify(payload), occurredAt],
        );

        // Terminal denorm — never regress a bounced/complained message back to
        // delivered: the guard lives in the WHERE clause, not app logic, so it
        // holds even under concurrent/out-of-order webhook delivery.
        if (TERMINAL_EVENT_TYPES.has(eventType)) {
          await client.query(
            `UPDATE email_messages
                SET delivery_status = $1
              WHERE provider_message_id = $2
                AND delivery_status IN ('sent', 'delivered')`,
            [eventType, messageId],
          );
        }

        // Deliverability suppression — separate from consent/opt-in (schema.sql §3.4).
        if (SUPPRESSING_EVENT_TYPES.has(eventType) && recipient) {
          const reason = eventType === "bounced" ? "bounce" : "complaint";
          await client.query(
            `INSERT INTO email_suppressions (email, reason, detail)
             VALUES (lower($1), $2, $3)
             ON CONFLICT (email) DO NOTHING`,
            [recipient, reason, `resend ${payload.type ?? eventType} event (svix-id ${svixId})`],
          );
        }
      });

      res.status(200).json({ received: true });
    } catch (err) {
      await notifySlack("webhooks/resend", "event ingest failed", { err: String(err), svixId });
      next(err);
    }
  };
}

// ── GET router (challenge verification — no raw body needed) ──────────────────

export function webhooksRouter(deps: AppDeps): IRouter {
  const router = Router();

  /**
   * GET /webhooks/whatsapp
   * Meta webhook verification handshake.
   * hub.verify_token must match WHATSAPP_VERIFY_TOKEN; responds with hub.challenge.
   */
  router.get("/whatsapp", (req: Request, res: Response) => {
    const mode = req.query["hub.mode"];
    const token = req.query["hub.verify_token"];
    const challenge = req.query["hub.challenge"];

    if (
      mode === "subscribe" &&
      typeof token === "string" &&
      deps.whatsappVerifyToken &&
      token === deps.whatsappVerifyToken
    ) {
      res.status(200).send(String(challenge ?? ""));
      return;
    }

    res.status(403).json({ error: "verification_failed" });
  });

  return router;
}
