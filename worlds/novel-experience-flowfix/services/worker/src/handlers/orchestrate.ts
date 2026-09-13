/**
 * Orchestrate handler (POST /tasks/orchestrate). On admin approval: notifies the
 * couple, contacts the top partners (WhatsApp + email-backup log + signed confirm
 * token/webhook), and either waits for partner accept (partner-webhook flow) or
 * legacy-auto-confirms and starts the booking_confirmed flows.
 */
import type { WorkerDeps } from "../deps.js";
import { assertTransition, assertOutboundAllowed, type BookingStatus } from "@novel/shared";
import { renderTemplate, type TemplateParams } from "../templates.js";
import { scheduleMessage } from "@novel/scheduling";
import { fetchWithTimeout, ALERT_TIMEOUT_MS } from "../http.js";
import { makePartnerToken, notifyPartnerSlack } from "./partner.js";
import { startBookingConfirmedFlows } from "./feedback.js";

/** Options for handleOrchestrate.
 *  `slotTypes` (J5) restricts partner contact to the given slot types so the
 *  escalation sweep can re-contact only the slot whose candidate was exhausted
 *  without duplicating outreach to the other slot's partner. Absent → all. */
export interface OrchestrateOpts {
  slotTypes?: ReadonlyArray<"activity" | "restaurant">;
}

export async function handleOrchestrate(
  bookingId: number,
  deps: WorkerDeps,
  opts: OrchestrateOpts = {},
): Promise<void> {
  const { dbQuery, dbWithTransaction } = deps;
  const hasPartnerFlow = !!deps.partnerWebhookSecret;
  const wantsSlot = (t: "activity" | "restaurant"): boolean =>
    !opts.slotTypes || opts.slotTypes.includes(t);

  // Collected inside the transaction; sent afterwards so DB is committed first.
  const pendingPartnerSends: Array<{ pmId: number; phone: string; body: string }> = [];
  // Set inside the transaction when the legacy path auto-confirms the booking.
  let legacyConfirmed = false;

  // Load booking (+ the couple's first name for the approved notification)
  const { rows: bookingRows } = await dbQuery<{
    booking_id: number;
    user_id: number;
    date: string;
    start_time_pref: string | null;
    group_size: number;
    language: string;
    status: string;
    first_name: string | null;
  }>(
    `SELECT b.booking_id, b.user_id, b.date::text AS date, b.start_time_pref,
            b.group_size, b.language, b.status, u.first_name
     FROM bookings b
     JOIN users u ON u.user_id = b.user_id
     WHERE b.booking_id = $1`,
    [bookingId]
  );
  const booking = bookingRows[0];
  if (!booking) throw new Error(`Booking ${bookingId} not found`);

  // Load top candidates per slot
  const { rows: candidates } = await dbQuery<{
    id: number;
    slot_type: "activity" | "restaurant";
    entity_id: number;
    score: number;
    rank: number;
  }>(
    `SELECT id, slot_type, entity_id, score, rank
     FROM match_candidates
     WHERE booking_id = $1 AND excluded_reason IS NULL
     ORDER BY slot_type, rank ASC`,
    [bookingId]
  );

  // Load slot info
  const { rows: slotRows } = await dbQuery<{
    slot_id: number;
    slot_type: "activity" | "restaurant";
  }>(
    `SELECT slot_id, slot_type FROM booking_slots WHERE booking_id = $1`,
    [bookingId]
  );

  // Resolve entity names and partner info for top candidates
  const topActivity = candidates.find((c) => c.slot_type === "activity");
  const topRestaurant = candidates.find((c) => c.slot_type === "restaurant");

  let activityName = "activiteit";
  let restaurantName = "restaurant";
  let activityPartnerId: number | null = null;
  let restaurantPartnerId: number | null = null;
  let activitySlotId: number | null = null;
  let restaurantSlotId: number | null = null;
  let activityWebhookUrl: string | null = null;
  let restaurantWebhookUrl: string | null = null;

  if (topActivity) {
    const { rows } = await dbQuery<{ name: string; partner_id: number }>(
      `SELECT name, partner_id FROM activities WHERE activity_id = $1`,
      [topActivity.entity_id]
    );
    activityName = rows[0]?.name ?? "activiteit";
    activityPartnerId = rows[0]?.partner_id ?? null;
    activitySlotId = slotRows.find((s) => s.slot_type === "activity")?.slot_id ?? null;
  }

  if (topRestaurant) {
    const { rows } = await dbQuery<{ name: string; partner_id: number }>(
      `SELECT name, partner_id FROM restaurants WHERE restaurant_id = $1`,
      [topRestaurant.entity_id]
    );
    restaurantName = rows[0]?.name ?? "restaurant";
    restaurantPartnerId = rows[0]?.partner_id ?? null;
    restaurantSlotId = slotRows.find((s) => s.slot_type === "restaurant")?.slot_id ?? null;
  }

  // NOVA-3865: load partner webhook_urls (needed only when partner flow is active).
  if (hasPartnerFlow) {
    const partnerIds = [activityPartnerId, restaurantPartnerId].filter(
      (id): id is number => id !== null
    );
    if (partnerIds.length > 0) {
      const { rows: pRows } = await dbQuery<{ partner_id: number; webhook_url: string | null }>(
        `SELECT partner_id, webhook_url FROM partners WHERE partner_id = ANY($1)`,
        [partnerIds]
      );
      const webhookByPartner = new Map(pRows.map((r) => [r.partner_id, r.webhook_url ?? null]));
      if (activityPartnerId !== null) activityWebhookUrl = webhookByPartner.get(activityPartnerId) ?? null;
      if (restaurantPartnerId !== null) restaurantWebhookUrl = webhookByPartner.get(restaurantPartnerId) ?? null;
    }
  }

  const language = (booking.language ?? "nl") as "nl" | "en";
  const startTime = booking.start_time_pref ?? "20:00";

  // Common template params
  const templateParams: TemplateParams = {
    bookingId,
    bookingDate: booking.date,
    groupSize: booking.group_size,
    startTime,
    activityName,
    restaurantName,
  };

  // Partner contacts list (deduped by partner_id)
  const partnerContacts: Array<{
    partnerId: number;
    slotId: number | null;
    webhookUrl: string | null;
  }> = [];
  if (activityPartnerId !== null && wantsSlot("activity")) {
    partnerContacts.push({
      partnerId: activityPartnerId,
      slotId: activitySlotId,
      webhookUrl: activityWebhookUrl,
    });
  }
  if (
    restaurantPartnerId !== null &&
    wantsSlot("restaurant") &&
    !partnerContacts.some((c) => c.partnerId === restaurantPartnerId)
  ) {
    partnerContacts.push({
      partnerId: restaurantPartnerId,
      slotId: restaurantSlotId,
      webhookUrl: restaurantWebhookUrl,
    });
  }

  // Tokens generated outside the transaction (stateless — no DB read needed).
  const tokensByPartner = new Map<number, { token: string; expiresAt: Date; tokenHash: string }>();
  if (hasPartnerFlow) {
    for (const { partnerId } of partnerContacts) {
      tokensByPartner.set(
        partnerId,
        makePartnerToken(bookingId, partnerId, deps.partnerWebhookSecret!)
      );
    }
  }

  await dbWithTransaction(async (client) => {
    // Lock and validate booking state.
    const { rows: lockRows } = await client.query<{ status: string }>(
      `SELECT status FROM bookings WHERE booking_id = $1 FOR UPDATE`,
      [bookingId]
    );
    const currentStatus = lockRows[0]?.status as BookingStatus | undefined;
    if (!currentStatus) throw new Error(`Booking ${bookingId} not found`);

    // Only operate on approved or contacting. Anything else (e.g. confirmed, called
    // from the legacy send-confirmation admin route) is a silent no-op for backward compat.
    if (currentStatus !== "approved" && currentStatus !== "contacting") return;

    if (currentStatus === "approved") {
      assertTransition("approved", "contacting");
      await client.query(
        `UPDATE bookings SET status = 'contacting' WHERE booking_id = $1`,
        [bookingId]
      );

      // Operator-approved (2026-07-08): the moment an admin approves, tell the
      // couple planning is underway. Template-only (policy allowlist row
      // booking_approved/whatsapp); the step_key guard makes re-runs of
      // orchestrate idempotent — exactly one message per booking.
      assertOutboundAllowed({
        trigger: "booking_approved",
        channel: "whatsapp",
        templateId: "user_booking_approved",
      });
      const approvedBody = renderTemplate("user_booking_approved", language, {
        ...templateParams,
        userName: booking.first_name ?? undefined,
      });
      const { rows: approvedRows } = await client.query<{ id: number }>(
        // C2: atomic idempotent enqueue (dedupe_key UNIQUE + ON CONFLICT) — the
        // natural key equals the old NOT EXISTS identity (booking_id, step_key).
        `INSERT INTO whatsapp_messages
           (booking_id, user_id, step_key, body, template_id, scheduled_for, dedupe_key)
         VALUES ($1, $2, 'booking_approved', $3, 'user_booking_approved', now(), 'wa:booking_approved:' || $1)
         ON CONFLICT (dedupe_key) DO NOTHING
         RETURNING id`,
        [bookingId, booking.user_id, approvedBody]
      );
      if (approvedRows[0]) {
        await scheduleMessage({ channel: "whatsapp", messageId: approvedRows[0].id, scheduledFor: new Date() });
      }
    }

    for (const { partnerId, slotId } of partnerContacts) {
      // Load partner name + WhatsApp phone (NOVA-295)
      const { rows: pRows } = await client.query<{ company_name: string; whatsapp: string | null }>(
        `SELECT company_name, whatsapp FROM partners WHERE partner_id = $1`,
        [partnerId]
      );
      const pName = pRows[0]?.company_name ?? "partner";
      const pPhone = pRows[0]?.whatsapp ?? null;
      const pParams = { ...templateParams, partnerName: pName };

      // Send WhatsApp outreach (template-only, assertOutboundAllowed guards hard rail §15)
      assertOutboundAllowed({ trigger: "partner_outreach", channel: "whatsapp", templateId: "partner_outreach_whatsapp" });
      const waBody = renderTemplate("partner_outreach_whatsapp", language, pParams);
      const { rows: waRows } = await client.query<{ id: number }>(
        // F5: idempotent partner outreach — a re-orchestrate on a 'contacting'
        // booking can't re-send. Natural key = (booking, slot, partner, channel).
        `INSERT INTO partner_messages
           (booking_id, slot_id, partner_id, direction, channel, body, template_id, dedupe_key)
         VALUES ($1, $2, $3, 'outbound', 'whatsapp', $4, 'partner_outreach_whatsapp',
                 'partner:' || $1 || ':' || $2 || ':' || $3 || ':whatsapp')
         ON CONFLICT (dedupe_key) DO NOTHING
         RETURNING id`,
        [bookingId, slotId, partnerId, waBody]
      );
      const waMessageDbId = waRows[0]?.id;
      if (waMessageDbId && pPhone) {
        pendingPartnerSends.push({ pmId: waMessageDbId, phone: pPhone, body: waBody });
      }

      // Log email backup (logged only — no actual sending per hard rail §24.2)
      assertOutboundAllowed({ trigger: "partner_outreach", channel: "email", templateId: "partner_outreach_email" });
      const emailBody = renderTemplate("partner_outreach_email", language, pParams);
      await client.query(
        // F5: idempotent partner outreach (email backup log) — same guard.
        `INSERT INTO partner_messages
           (booking_id, slot_id, partner_id, direction, channel, body, template_id, dedupe_key)
         VALUES ($1, $2, $3, 'outbound', 'email', $4, 'partner_outreach_email',
                 'partner:' || $1 || ':' || $2 || ':' || $3 || ':email')
         ON CONFLICT (dedupe_key) DO NOTHING`,
        [bookingId, slotId, partnerId, emailBody]
      );

      // NOVA-3865: store confirm token (idempotent — ON CONFLICT DO NOTHING).
      if (hasPartnerFlow) {
        const tok = tokensByPartner.get(partnerId)!;
        await client.query(
          `INSERT INTO partner_confirm_tokens
             (booking_id, partner_id, token_hash, expires_at)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (token_hash) DO NOTHING`,
          [bookingId, partnerId, tok.tokenHash, tok.expiresAt.toISOString()]
        );
      }
    }

    if (!hasPartnerFlow) {
      // Legacy mode (no partner webhook secret): auto-confirm as before.
      assertOutboundAllowed({ trigger: "day_of_reveal", channel: "whatsapp", templateId: "user_dayof_whatsapp" });
      const dayOfBody = renderTemplate("user_dayof_whatsapp", language, templateParams);
      const scheduledFor = `${booking.date} ${startTime}:00+02`;
      const { rows: revealRows } = await client.query<{ id: number }>(
        `INSERT INTO whatsapp_messages
           (booking_id, user_id, step_key, body, template_id, scheduled_for)
         VALUES ($1, $2, 'day_of_reveal', $3, 'user_dayof_whatsapp', $4)
         RETURNING id`,
        [bookingId, booking.user_id, dayOfBody, scheduledFor]
      );
      if (revealRows[0]) {
        await scheduleMessage({
          channel: "whatsapp",
          messageId: revealRows[0].id,
          scheduledFor: new Date(scheduledFor),
        });
      }

      assertTransition("contacting", "confirmed");
      await client.query(
        `UPDATE bookings SET status = 'confirmed' WHERE booking_id = $1`,
        [bookingId]
      );
      legacyConfirmed = true;
    }
  });

  // Legacy auto-confirm reached `confirmed` inside this call — start the
  // admin-authored booking_confirmed flows (couple challenge etc.) directly.
  // The partner-webhook path starts them via the API on the final accept;
  // without a partner secret there is no webhook, so the worker owns it.
  // Idempotent: whatsapp_flow_state is UNIQUE per (booking, flow).
  if (legacyConfirmed) {
    await startBookingConfirmedFlows(bookingId, booking.user_id, language, deps);
  }

  // NOVA-295: send partner WhatsApp messages now that the DB transaction is committed.
  // Keeps the Graph API call outside the transaction so a slow network doesn't hold locks.
  if (deps.sendWhatsApp && pendingPartnerSends.length > 0) {
    for (const send of pendingPartnerSends) {
      const msgId = await deps.sendWhatsApp(send.phone, send.body, undefined);
      const status = msgId ? "sent" : "failed";
      await deps.dbQuery(
        `UPDATE partner_messages
            SET provider_message_id = $1,
                delivery_status     = $2
          WHERE id = $3`,
        [msgId, status, send.pmId]
      );
      if (!msgId) {
        await notifyPartnerSlack(
          `Partner WA send failed for booking #${bookingId} partner_messages.id #${send.pmId} — manual follow-up needed`,
          deps
        );
      }
    }
  }

  // NOVA-3865: after the transaction, POST signed URLs to partner webhooks (or Slack fallback).
  if (hasPartnerFlow && deps.fetchImpl) {
    const apiBase = deps.apiBaseUrl ?? "http://localhost:8080";
    const confirmEndpoint = `${apiBase}/partner/confirm`;

    for (const { partnerId, webhookUrl } of partnerContacts) {
      const tok = tokensByPartner.get(partnerId)!;
      const payload = {
        booking_id: bookingId,
        token: tok.token,
        confirm_endpoint: confirmEndpoint,
        accept_instructions: `POST ${confirmEndpoint} with {"token":"<token>","action":"partner_accept"}`,
        decline_instructions: `POST ${confirmEndpoint} with {"token":"<token>","action":"partner_decline"}`,
        expires_at: tok.expiresAt.toISOString(),
      };

      if (webhookUrl) {
        try {
          const resp = await fetchWithTimeout(
            webhookUrl,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            },
            ALERT_TIMEOUT_MS,
            deps.fetchImpl,
          );
          if (!resp.ok) {
            await notifyPartnerSlack(
              `Partner webhook POST failed (status ${resp.status}) for booking #${bookingId} partner #${partnerId} — manual confirm needed`,
              deps
            );
          }
        } catch (err) {
          await notifyPartnerSlack(
            `Partner webhook POST threw for booking #${bookingId} partner #${partnerId}: ${String(err)} — manual confirm needed`,
            deps
          );
        }
      } else {
        // No webhook URL: Slack alert so admin can manually forward the confirm link.
        await notifyPartnerSlack(
          `Booking #${bookingId} partner #${partnerId} has no webhook_url — send confirm token manually: ${tok.token.slice(0, 20)}… (expires ${tok.expiresAt.toISOString()})`,
          deps
        );
      }
    }
  }
}
