/**
 * Scheduled day-of sweep (NOVA-11). Drives the confirmed→day_of→completed
 * timeline, logs the pre-start reminder, auto-refunds no-shows/cancellations,
 * materialises the day-of WhatsApp sequence (legacy builder OR flows-v2 admin
 * flow), resolves game slots, and enqueues the T-24h essentials.
 */
import type { WorkerDeps } from "../deps.js";
import {
  assertTransition,
  canTransition,
  assertOutboundAllowed,
  notifyCritical,
  DayofPlan,
  type BookingStatus,
} from "@novel/shared";
import { loadDayofOffsets } from "../dayof/offsets.js";
import {
  startInstant,
  endInstant,
  autoRefundDeadline,
  dueStatusTransition,
  isReminderDue,
  refundDecision,
  refundProviderRef,
  refundableAmount,
  type LedgerEntry,
} from "../dayof/schedule.js";
import {
  buildDayofSequence,
  computeAnchors,
  customShapeForLegs,
  orderLegsByConfirmedTime,
  splitFunFacts,
  type DayofAnchors,
  type DayofLegInput,
  type DayofSequenceStep,
} from "../dayof/sequence.js";
import { buildFlowBodyParams } from "../dayof/token-params.js";
import {
  resolveFlowSequence,
  renderFlowNodeBody,
  type ResolvedFlowStep,
  type DayofFlowNode,
  type FlowBodyParams,
} from "../dayof/flow-sequence.js";
import { renderTemplate, mapsDirectionsUrl, type TemplateParams } from "../templates.js";
import { checkSurpriseSafe, type BookingVenues } from "../flow-engine.js";
import { scheduleMessage } from "@novel/scheduling";
import { enqueueFeedbackAsks } from "./feedback.js";
import { enqueueEssentials24h, resolveGameSlots } from "./essentials.js";

export interface DayOfSummary {
  /** Bookings inspected this sweep. */
  processed: number;
  /** confirmed → day_of advances. */
  started: number;
  /** day_of → completed advances. */
  completed: number;
  /** day-of reminders logged. */
  reminders: number;
  /** refund ledger rows newly appended. */
  refunds: number;
  /** day-of sequence WhatsApp messages newly enqueued (steps 1-3, idempotent). */
  sequenceMessages: number;
  /** flows v2: day-of flow nodes newly materialised (idempotent). */
  flowMessages: number;
  /** flows v2: nodes blocked by the surprise-safety guardrail this sweep. */
  guardrailBlocked: number;
  /** flows v2: game slots resolved to a started game this sweep. */
  gameSlotsStarted: number;
  /** flows v2: game slots resolved to a skip (no candidate / no phone). */
  gameSlotsSkipped: number;
  /** T-24h essentials (spec H4): bookings whose essentials send was enqueued this sweep. */
  essentials24h: number;
}

/**
 * Scheduled day-of sweep. For every booking near `now`:
 *   1. drives the locked timeline `confirmed → day_of → completed` on its
 *      Fri/Sat-evening timers (PRD §FR-DAYOF-1/2);
 *   2. logs the pre-start reminder once (idempotent);
 *   3. auto-refunds the service fee — appending a UNIQUE `provider_ref` ledger
 *      row so re-runs are idempotent — when nothing is confirmed 24h before the
 *      date (no-show, PRD §FR-BILL-4) or the booking was cancelled. Each booking
 *      is processed under its own row lock + transaction.
 */
export async function handleDayOf(now: Date, deps: WorkerDeps): Promise<DayOfSummary> {
  const { dbQuery, dbWithTransaction } = deps;
  const summary: DayOfSummary = { processed: 0, started: 0, completed: 0, reminders: 0, refunds: 0, sequenceMessages: 0, flowMessages: 0, guardrailBlocked: 0, gameSlotsStarted: 0, gameSlotsSkipped: 0, essentials24h: 0 };
  // J6 (spec D7): every scheduled_for gap comes from ONE config object so test
  // mode can compress the timeline (DAYOF_OFFSETS_COMPRESSED=1 → seconds-scale).
  const offsets = deps.dayofOffsets ?? loadDayofOffsets();

  // Bound the scan to bookings whose timers/deadlines are in play around `now`
  // and that are not already in a terminal state irrelevant to the sweep.
  const { rows: due } = await dbQuery<{
    booking_id: number;
    user_id: number;
    date: string;
    start_time_pref: string | null;
    status: string;
    language: string;
    dayof_plan: unknown;
    theme_id: number | null;
    occasion: string | null;
    group_size: number | null;
    weather_hint: string | null;
    home_lat: number | null;
    home_lng: number | null;
    travel_mode: "car" | "public" | "walk" | "bike" | null;
    audience_type: "couple" | "friends" | "colleagues" | null;
    theme_name: string | null;
    first_name: string | null;
    phone: string | null;
    email: string | null;
  }>(
    `SELECT b.booking_id, b.user_id, b.date::text AS date, b.start_time_pref,
            b.status, b.language, b.dayof_plan, b.theme_id,
            b.occasion, b.group_size, b.weather_hint, b.audience_type,
            b.home_lat, b.home_lng, b.travel_mode, t.name AS theme_name,
            u.first_name, u.phone, u.email
       FROM bookings b
       JOIN users u ON u.user_id = b.user_id
       LEFT JOIN themed_experiences t ON t.theme_id = b.theme_id
      WHERE b.status IN ('queued','matching','awaiting_approval','approved',
                       'contacting','confirmed','day_of','cancelled')
        AND b.date >= ($1::timestamptz::date - 3)
        AND b.date <= ($1::timestamptz::date + 1)`,
    [now.toISOString()]
  );

  // UTC calendar date used for same-day sequence scheduling comparisons.
  const today = now.toISOString().slice(0, 10);

  for (const b of due) {
    summary.processed++;
    const start = startInstant(b.date, b.start_time_pref);
    const end = endInstant(b.date, b.start_time_pref);
    const deadline = autoRefundDeadline(b.date, b.start_time_pref);

    // Post-experience feedback asks (NOVA-10; operator 2026-07-08 — feedback
    // now carries 15% of matching, so the asks MUST actually go out). Once
    // the evening has ended, enqueue the 1–5 quick-reply asks: activity /
    // restaurant only when that slot existed, overall always. step_key
    // guards make re-sweeps idempotent.
    if (now >= end && (b.status === "day_of" || b.status === "completed")) {
      await enqueueFeedbackAsks(b, deps);
    }

    // ── Pre-load sequence data on booking day (read-only, outside transaction) ──
    // Loaded only for today's bookings to avoid unnecessary queries on stale rows.
    let seqSteps: DayofSequenceStep[] = [];
    let flowSteps: ResolvedFlowStep[] = [];
    let dayofFlow: { id: string; family_id: string; reveal_time: string | null } | null = null;
    let orderedLegs: DayofLegInput[] = [];
    let dayofAnchors: DayofAnchors | null = null;
    const dueGameSlots: ResolvedFlowStep[] = [];
    let seqParams: TemplateParams = {
      bookingId: b.booking_id,
      bookingDate: b.date,
      startTime: b.start_time_pref ?? "20:00",
    };

    if (b.date === today) {
      type SeqSlotRow = {
        slot_type: string;
        confirmed_time: string | null;
        name: string | null;
        address: string | null;
        duration_min: number | null;
        fun_fact: string | null;
        matched_entity_id: number | string | null;
        description_nl: string | null;
        description_en: string | null;
        lat: number | null;
        lng: number | null;
        image_url: string | null;
      };
      const { rows: seqSlotRows } = await dbQuery<SeqSlotRow>(
        `SELECT bs.slot_type, bs.confirmed_time, bs.matched_entity_id,
                CASE WHEN bs.slot_type = 'activity' THEN a.name ELSE r.name END AS name,
                CASE WHEN bs.slot_type = 'activity' THEN a.address ELSE r.address END AS address,
                a.duration_min,
                CASE WHEN bs.slot_type = 'activity' THEN a.fun_fact ELSE r.fun_fact END AS fun_fact,
                CASE WHEN bs.slot_type = 'activity' THEN a.description_nl ELSE r.description_nl END AS description_nl,
                CASE WHEN bs.slot_type = 'activity' THEN a.description_en ELSE r.description_en END AS description_en,
                CASE WHEN bs.slot_type = 'activity' THEN a.lat ELSE r.lat END AS lat,
                CASE WHEN bs.slot_type = 'activity' THEN a.lng ELSE r.lng END AS lng,
                CASE WHEN bs.slot_type = 'activity' THEN a.image_url ELSE r.image_url END AS image_url
           FROM booking_slots bs
           LEFT JOIN activities a
             ON a.activity_id = bs.matched_entity_id AND bs.slot_type = 'activity'
           LEFT JOIN restaurants r
             ON r.restaurant_id = bs.matched_entity_id AND bs.slot_type = 'restaurant'
          WHERE bs.booking_id = $1 AND bs.matched_entity_id IS NOT NULL`,
        [b.booking_id],
      );

      const actRow = seqSlotRows.find((r) => r.slot_type === "activity");
      const restRow = seqSlotRows.find((r) => r.slot_type === "restaurant");

      // Booking-level base params (leg-specific params come from the builder).
      seqParams = {
        ...seqParams,
        activityName: actRow?.name ?? undefined,
        restaurantName: restRow?.name ?? undefined,
        activityAddress: actRow?.address ?? undefined,
        restaurantAddress: restRow?.address ?? undefined,
      };

      // J6 (spec D7): legs ordered by confirmed_time — restaurant-first and
      // activity-first both sequence naturally. The admin-editable dayof_plan
      // (JSONB, validated against the shared Zod schema) varies the number of
      // fun-fact interstitials per leg and where the game offer lands; an
      // invalid/absent plan falls back to the default (1 fact before leg 1,
      // game offer after leg 1).
      const legs: DayofLegInput[] = seqSlotRows
        .filter((r): r is SeqSlotRow & { slot_type: "activity" | "restaurant" } =>
          r.slot_type === "activity" || r.slot_type === "restaurant")
        .map((r) => ({
          slotType: r.slot_type,
          name: r.name,
          address: r.address,
          funFact: r.fun_fact,
          confirmedTime: r.confirmed_time ? new Date(r.confirmed_time) : null,
          durationMin: r.duration_min,
          entityId: r.matched_entity_id === null ? null : Number(r.matched_entity_id),
          descriptionNl: r.description_nl,
          descriptionEn: r.description_en,
          lat: r.lat,
          lng: r.lng,
          imageUrl: r.image_url,
        }));
      const parsedPlan = DayofPlan.safeParse(b.dayof_plan);
      seqSteps = buildDayofSequence({
        date: b.date,
        startTimePref: b.start_time_pref,
        legs,
        plan: parsedPlan.success ? parsedPlan.data : null,
        offsets,
      });

      // ── Flows v2: an active admin-authored day-of flow supersedes the
      // legacy hardcoded builder. Themed bookings prefer their theme's flow;
      // everything falls back to the single active custom template; no flow
      // at all → legacy path (never a silent evening).
      // Custom templates are split by booking shape (2026-07-11): compute the
      // shape from the ordered legs and pick the matching custom template
      // (strict — no fallback). Themed bookings prefer their theme flow.
      const shapeLegs = orderLegsByConfirmedTime(legs, startInstant(b.date, b.start_time_pref));
      const customShape = customShapeForLegs(shapeLegs);
      // Audience axis (operator 2026-07-22): prefer the booking's exact
      // audience (couple/friends/colleagues), fall back to the couple set —
      // every booking always dispatches while non-couple variants are
      // authored incrementally. Theme still beats custom for themed bookings.
      const audience = b.audience_type ?? "couple";
      const { rows: flowRows } = await dbQuery<{ id: string; family_id: string; reveal_time: string | null }>(
        `SELECT id, family_id, reveal_time FROM whatsapp_flows
          WHERE active AND audience_type IN ($3, 'couple') AND (
                (kind = 'dayof_theme' AND theme_id = $1)
             OR (kind = 'dayof_custom' AND custom_shape = $2))
          ORDER BY (kind = 'dayof_theme') DESC, (audience_type = $3) DESC
          LIMIT 1`,
        [b.theme_id, customShape, audience],
      );
      if (flowRows[0]) {
        dayofFlow = flowRows[0];
        const { rows: nodeRows } = await dbQuery<Record<string, unknown>>(
          `SELECT n.id, n.step_order, n.type, n.segment, n.offset_min, n.content_nl, n.content_en,
                  n.buttons, n.next_rules, n.slot_mode, n.pinned_flow_family_id, n.directions_target,
                  n.media_source, n.media_spoiler_safe, m.url AS media_url, m.mime AS media_mime
             FROM whatsapp_flow_nodes n
             LEFT JOIN media_assets m ON m.id = n.media_asset_id
            WHERE n.flow_id = $1
            ORDER BY n.step_order ASC`,
          [dayofFlow.id],
        );
        flowSteps = resolveFlowSequence({
          date: b.date,
          startTimePref: b.start_time_pref,
          legs,
          nodes: nodeRows as unknown as DayofFlowNode[],
          offsets,
          travelMode: b.travel_mode,
          revealTime: dayofFlow.reveal_time,
        });
        orderedLegs = orderLegsByConfirmedTime(legs, startInstant(b.date, b.start_time_pref));
        if (orderedLegs.length > 0) {
          dayofAnchors = computeAnchors(
            orderedLegs, b.date, b.start_time_pref, offsets, b.travel_mode, dayofFlow.reveal_time,
          );
        }
      }
    }

    await dbWithTransaction(async (client) => {
      const { rows: lockRows } = await client.query<{ status: string }>(
        `SELECT status FROM bookings WHERE booking_id = $1 FOR UPDATE`,
        [b.booking_id]
      );
      const status = lockRows[0]?.status as BookingStatus | undefined;
      if (!status) return;

      // (1) timeline transition (confirmed → day_of → completed)
      const next = dueStatusTransition(now, status, start, end);
      if (next) {
        assertTransition(status, next);
        await client.query(`UPDATE bookings SET status = $1 WHERE booking_id = $2`, [
          next,
          b.booking_id,
        ]);
        if (next === "day_of") summary.started++;
        if (next === "completed") summary.completed++;
      }

      // (2) pre-start reminder — logged once, never sent (hard rail §24.2).
      if (isReminderDue(now, status, start)) {
        const { rows: existing } = await client.query<{ count: string }>(
          `SELECT count(*)::int AS count FROM whatsapp_messages
            WHERE booking_id = $1 AND step_key = 'day_of_reminder'`,
          [b.booking_id]
        );
        if (Number(existing[0]?.count ?? 0) === 0) {
          assertOutboundAllowed({ trigger: "day_of_reminder", channel: "whatsapp", templateId: "user_dayof_reminder" });
          const { rows: reminderRows } = await client.query<{ id: number }>(
            `INSERT INTO whatsapp_messages (booking_id, user_id, step_key, template_id, scheduled_for)
             VALUES ($1, $2, 'day_of_reminder', 'user_dayof_reminder', $3)
             RETURNING id`,
            [b.booking_id, b.user_id, start.toISOString()]
          );
          if (reminderRows[0]) {
            await scheduleMessage({ channel: "whatsapp", messageId: reminderRows[0].id, scheduledFor: start });
          }
          summary.reminders++;
        }
      }

      // (3) auto-refund (no-show / cancellation). Append-only + idempotent.
      const decision = refundDecision(now, status, deadline);
      if (decision) {
        const { rows: ledger } = await client.query<LedgerEntry>(
          `SELECT type, amount_eur FROM billing_ledger WHERE booking_id = $1`,
          [b.booking_id]
        );
        const amount = refundableAmount(ledger);
        if (amount > 0) {
          // UNIQUE provider_ref → ON CONFLICT no-op makes re-runs idempotent.
          const { rows: inserted } = await client.query<{ id: number }>(
            `INSERT INTO billing_ledger (user_id, booking_id, type, amount_eur, provider_ref)
             VALUES ($1, $2, 'refund', $3, $4)
             ON CONFLICT (provider_ref) DO NOTHING
             RETURNING id`,
            [b.user_id, b.booking_id, amount, refundProviderRef(b.booking_id)]
          );
          if (inserted.length > 0) summary.refunds++;
        }
        // Cancel only when still legal (pre-confirmed states); already-cancelled
        // bookings just get the refund row.
        if (decision.shouldCancel && canTransition(status, "cancelled")) {
          assertTransition(status, "cancelled");
          await client.query(`UPDATE bookings SET status = 'cancelled' WHERE booking_id = $1`, [
            b.booking_id,
          ]);
        }
      }

      // (4) Day-of WhatsApp sequence — enqueue the plan-derived steps on the
      // booking day (J6, spec D7): a directions/handover message per leg in
      // confirmed_time order, plus capped fun-fact interstitials and the game
      // offer per the booking's dayof_plan. Transactional — always sent
      // (operator 2026-07-23), no channel-pref gate; idempotent via step_key
      // check; governed by assertOutboundAllowed (template-only, hard rail §24.2).
      if (b.date === today && (status === "confirmed" || status === "day_of")) {
        const lang = ((b.language ?? "nl") as "nl" | "en");

        // One query for the booking's already-materialised step keys instead of
        // one existence check per node/step per sweep (idx_wa_messages_booking_step).
        const { rows: stepRows } = await client.query<{ step_key: string }>(
          `SELECT step_key FROM whatsapp_messages WHERE booking_id = $1`,
          [b.booking_id],
        );
        const existingSteps = new Set(stepRows.map((r) => r.step_key));

        if (dayofFlow && flowSteps.length > 0) {
          // ── Flows v2 path: materialise the admin-authored day-of flow. ──
          const venues: BookingVenues = {
            activity_name: (seqParams.activityName as string | undefined) ?? null,
            restaurant_name: (seqParams.restaurantName as string | undefined) ?? null,
            // reveal_step is positional: the guardrail needs the first leg's
            // slot type or restaurant-first reveals block forever.
            first_slot_type: orderedLegs[0]?.slotType ?? null,
          };
          // Per-leg fun-fact lines, consumed in node order.
          const factLines = orderedLegs.map((l) => splitFunFacts(l.funFact, 3));
          const factUsed = orderedLegs.map(() => 0);

          for (const step of flowSteps) {
            const node = step.node;
            // Game slots resolve AFTER this transaction commits (lazy, at
            // their anchored time); delay/branch nodes drive routing only —
            // neither materialises a message here.
            if (node.type === "game_slot") {
              if (now >= step.scheduledFor) dueGameSlots.push(step);
              continue;
            }
            if (node.type === "delay" || node.type === "branch") continue;

            const content = lang === "nl" ? node.content_nl : node.content_en;
            // NOVA-315: a media_source node may carry no body text at all
            // (image-only message) — only bail early when there's neither
            // text nor a dynamic image to resolve.
            if (!content && !node.media_source) continue;

            const stepKey = `flow:${dayofFlow.family_id}:${node.id}`;
            if (existingSteps.has(stepKey)) continue;

            const legIdx = step.legIndex ?? 0;
            const leg = orderedLegs[legIdx];
            let funFact: string | undefined;
            if (content && content.includes("{{fun_fact")) {
              funFact = leg ? factLines[legIdx]?.[factUsed[legIdx] ?? 0] : undefined;
              factUsed[legIdx] = (factUsed[legIdx] ?? 0) + 1;
              // A fact block with no facts left for its leg is skipped whole
              // (legacy parity) — never a message with an empty middle.
              if (!funFact) continue;
            }
            const params: FlowBodyParams = buildFlowBodyParams({
              lang,
              firstName: b.first_name,
              date: b.date,
              startTimePref: b.start_time_pref,
              occasion: b.occasion,
              groupSize: b.group_size,
              weatherHint: b.weather_hint,
              themeName: b.theme_name,
              orderedLegs,
              homeLat: b.home_lat,
              homeLng: b.home_lng,
              travelMode: b.travel_mode,
              legIndex: legIdx,
              funFact,
              anchors: dayofAnchors,
            });
            const body = content ? renderFlowNodeBody(content, params).trim() : "";
            // NOVA-315: a media_source node with no body text is still valid
            // (image-only) — the final skip/insert decision waits until the
            // image itself is resolved below.
            if (!body && !node.media_source) continue; // e.g. a fact block with no facts left

            // Surprise-safety: a node scheduled before a venue's reveal must
            // not name it. Blocked nodes are skipped, never crash the sweep.
            const leaked = checkSurpriseSafe(body, venues, step.revealStepAt);
            if (leaked) {
              summary.guardrailBlocked++;
              continue;
            }

            // Phase 5: directions nodes resolve their Maps deep link at
            // materialise time — the dispatch sweep turns cta_url rows into
            // interactive cta_url sends. A target the booking shape doesn't
            // have (second venue on a 1-leg evening) skips the node whole.
            let ctaUrl: string | null = null;
            if (node.type === "directions") {
              const targetLeg =
                node.directions_target === "first_venue"
                  ? orderedLegs[0]
                  : node.directions_target === "second_venue"
                    ? orderedLegs[1]
                    : leg;
              ctaUrl = targetLeg?.address ? mapsDirectionsUrl(targetLeg.address) : null;
              if (!ctaUrl) continue;
            }

            // NOVA-315: a media_source node shows the matched venue's image (twin of the
            // directions_target resolution above). Resolve the target leg the same way.
            let dynamicImageUrl: string | null = null;
            if (node.media_source) {
              const targetLeg =
                node.media_source === "first_venue"
                  ? orderedLegs[0]
                  : node.media_source === "second_venue"
                    ? orderedLegs[1]
                    : leg;
              dynamicImageUrl = targetLeg?.imageUrl ?? null; // leg field added in Step 1c
            }

            // Media rides along as-is: every day-of segment anchors AT or
            // after the morning reveal (revealStepAt >= 1), so the pre-reveal
            // media spoiler gate only exists on the flow-engine path
            // (confirmation-time games start at reveal_step 0).
            // A dynamic image (media_source) wins over any static node media.
            const mediaUrl = dynamicImageUrl ?? node.media_url ?? null;
            const mediaMime = dynamicImageUrl ? "image/jpeg" : (node.media_mime ?? null);

            // Empty-image fallback: a media_source node whose matched venue has
            // no image AND has no body text would insert an empty row — skip
            // it whole instead (never an empty image-only send). Check the
            // final mediaUrl (not dynamicImageUrl) so a node that also carries
            // a static media_asset still sends via that static fallback.
            if (node.media_source && !mediaUrl && !body) continue;

            assertOutboundAllowed({ trigger: "dayof_flow", channel: "whatsapp", templateId: "whatsapp_flow_node" });
            const { rows: mediaStepRows } = await client.query<{ id: number }>(
              `INSERT INTO whatsapp_messages (booking_id, user_id, step_key, body, template_id, scheduled_for, media_url, media_mime, cta_url)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
               RETURNING id`,
              [b.booking_id, b.user_id, stepKey, body, "whatsapp_flow_node", step.scheduledFor.toISOString(), mediaUrl, mediaMime, ctaUrl],
            );
            if (mediaStepRows[0]) {
              await scheduleMessage({
                channel: "whatsapp",
                messageId: mediaStepRows[0].id,
                scheduledFor: step.scheduledFor,
              });
            }
            existingSteps.add(stepKey);
            summary.flowMessages++;
          }
        } else {
          for (const step of seqSteps) {
            if (existingSteps.has(step.stepKey)) continue;

            assertOutboundAllowed({ trigger: step.trigger, channel: "whatsapp", templateId: step.templateId });
            const body = renderTemplate(step.templateId, lang, { ...seqParams, ...step.params });
            const { rows: seqStepRows } = await client.query<{ id: number }>(
              `INSERT INTO whatsapp_messages (booking_id, user_id, step_key, body, template_id, scheduled_for)
               VALUES ($1, $2, $3, $4, $5, $6)
               RETURNING id`,
              [b.booking_id, b.user_id, step.stepKey, body, step.templateId, step.scheduledFor.toISOString()],
            );
            if (seqStepRows[0]) {
              await scheduleMessage({ channel: "whatsapp", messageId: seqStepRows[0].id, scheduledFor: step.scheduledFor });
            }
            existingSteps.add(step.stepKey);
            summary.sequenceMessages++;
          }
        }
      }
    });

    // Flows v2: resolve due game slots AFTER the transaction commits —
    // startFlow sends immediately, so nothing may go out for a rolled-back
    // sweep. Idempotent via game_slot_picks UNIQUE (booking_id, node_id).
    if (dueGameSlots.length > 0) {
      try {
        const r = await resolveGameSlots(b, dueGameSlots, orderedLegs, deps);
        summary.gameSlotsStarted += r.started;
        summary.gameSlotsSkipped += r.skipped;
      } catch (err) {
        // A matcher failure never crashes the sweep (spec §9 error stance).
        await notifyCritical("critical", `[dayof] game slot resolution failed: ${String(err)}`, {
          service: "worker",
          bookingId: b.booking_id,
        });
      }
    }

    // (5) T-24h essentials (spec H4, 2026-07-23): ONE venue-anonymous message
    // per confirmed booking — dress code + practical must-knows — via push,
    // the system email rail, and WhatsApp (Meta `essentials_24h` utility
    // template, approved 2026-07-24 — its button tap opens the 24h service
    // window for the experience day). Transactional per the H1 rule;
    // fire-once via dedupe_key/step_key guards; `now < start` stops post-start
    // sends after long sweep downtime; failures never crash the sweep (spec §9).
    if (b.status === "confirmed" && now >= new Date(start.getTime() - 24 * 60 * 60 * 1000) && now < start) {
      try {
        summary.essentials24h += await enqueueEssentials24h(b, now, deps);
      } catch (err) {
        await notifyCritical("critical", `[dayof] essentials-24h enqueue failed: ${String(err)}`, {
          service: "worker",
          bookingId: b.booking_id,
        });
      }
    }
  }

  return summary;
}
