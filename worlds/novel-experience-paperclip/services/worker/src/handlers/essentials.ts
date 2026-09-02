/**
 * Day-of helpers: the T-24h essentials enqueue (push/email/WhatsApp) and the
 * flows-v2 game-slot resolver. Both are driven by the day-of sweep.
 */
import type { WorkerDeps } from "../deps.js";
import { pushSubscriptions } from "@novel/db";
import { assertOutboundAllowed, RESTRICTION_TO_VENUE_FLAG } from "@novel/shared";
import { scheduleMessage } from "@novel/scheduling";
import { buildEssentialsMessage } from "../dayof/essentials.js";
import type { DayofLegInput } from "../dayof/sequence.js";
import type { ResolvedFlowStep } from "../dayof/flow-sequence.js";
import { pickGame, type GameCandidate } from "../game-matcher.js";
import { startFlow, type FlowEngineDeps } from "../flow-engine.js";
import { loadBookingVenues } from "./venues.js";

/**
 * Enqueue the T-24h essentials send for one booking (spec H4). Writes directly
 * into the email/push outboxes the API's marketing-enqueue path uses — same
 * column shapes, same `dedupe_key UNIQUE + ON CONFLICT DO NOTHING` idempotency
 * (a re-sweep can never double-queue a device or inbox). Returns 1 when this
 * sweep enqueued anything for the booking, 0 when it was already queued.
 */
export async function enqueueEssentials24h(
  b: {
    booking_id: number;
    user_id: number;
    start_time_pref: string | null;
    language: string;
    first_name: string | null;
    email: string | null;
  },
  now: Date,
  deps: WorkerDeps,
): Promise<number> {
  const { dbQuery } = deps;

  // Fire-once pre-check: when all three channels are already queued the pass
  // is a no-op WITHOUT recomposing (cheap indexed lookups; the dedupe_key
  // UNIQUE (push/email) and step_key existence guard (whatsapp) still guard
  // the race underneath).
  const [{ rows: pushDone }, { rows: emailDone }, { rows: waDone }] = await Promise.all([
    dbQuery<{ ok: number }>(
      `SELECT 1 AS ok FROM push_messages
        WHERE booking_id = $1 AND template_key = 'user_essentials_24h_push' LIMIT 1`,
      [b.booking_id],
    ),
    dbQuery<{ ok: number }>(
      `SELECT 1 AS ok FROM email_messages WHERE dedupe_key = $1 LIMIT 1`,
      [`essentials24:email:${b.booking_id}`],
    ),
    dbQuery<{ ok: number }>(
      `SELECT 1 AS ok FROM whatsapp_messages
        WHERE booking_id = $1 AND step_key = 'essentials_24h' LIMIT 1`,
      [b.booking_id],
    ),
  ]);
  if (pushDone.length > 0 && emailDone.length > 0 && waDone.length > 0) return 0;

  // Matched venues' essentials, confirmed_time order (venue names deliberately
  // NOT selected — the composer is venue-anonymous by construction).
  const { rows: venueRows } = await dbQuery<{
    slot_type: "activity" | "restaurant";
    dress_code: string | null;
    essentials_nl: string | null;
    essentials_en: string | null;
    min_age: number | null;
    accessibility_flags: string[] | null;
  }>(
    `SELECT bs.slot_type,
            CASE WHEN bs.slot_type = 'activity' THEN a.dress_code ELSE r.dress_code END AS dress_code,
            CASE WHEN bs.slot_type = 'activity' THEN a.essentials_nl ELSE r.essentials_nl END AS essentials_nl,
            CASE WHEN bs.slot_type = 'activity' THEN a.essentials_en ELSE r.essentials_en END AS essentials_en,
            CASE WHEN bs.slot_type = 'activity' THEN a.min_age ELSE r.min_age END AS min_age,
            CASE WHEN bs.slot_type = 'activity' THEN a.accessibility_flags ELSE r.accessibility_flags END AS accessibility_flags
       FROM booking_slots bs
       LEFT JOIN activities a
         ON a.activity_id = bs.matched_entity_id AND bs.slot_type = 'activity'
       LEFT JOIN restaurants r
         ON r.restaurant_id = bs.matched_entity_id AND bs.slot_type = 'restaurant'
      WHERE bs.booking_id = $1 AND bs.matched_entity_id IS NOT NULL
      ORDER BY bs.confirmed_time ASC NULLS LAST`,
    [b.booking_id],
  );

  // Profile fears/physical → venue-flag needs (same soft-signal mapping as the
  // G3 accessibility-matched rationale).
  const { rows: restrRows } = await dbQuery<{ restriction: string }>(
    `SELECT restriction FROM user_restrictions WHERE user_id = $1`,
    [b.user_id],
  );
  const profileNeedFlags = restrRows
    .map((r) => RESTRICTION_TO_VENUE_FLAG[r.restriction])
    .filter((f): f is string => Boolean(f));

  const lang = (b.language === "en" ? "en" : "nl") as "nl" | "en";
  const msg = buildEssentialsMessage({
    lang,
    firstName: b.first_name,
    startTimeLabel: b.start_time_pref ?? "20:00",
    venues: venueRows.map((v) => ({
      slotType: v.slot_type,
      dressCode: v.dress_code,
      essentialsNl: v.essentials_nl,
      essentialsEn: v.essentials_en,
      minAge: v.min_age,
      accessibilityFlags: v.accessibility_flags ?? [],
    })),
    profileNeedFlags,
  });

  const nowIso = now.toISOString();
  let enqueued = 0;

  if (pushDone.length === 0) {
    assertOutboundAllowed({ trigger: "essentials_24h", channel: "push", templateId: "user_essentials_24h_push" });
    const subIds = await pushSubscriptions.listActiveIds({ query: dbQuery }, b.user_id);
    for (const subId of subIds) {
      const { rows } = await dbQuery<{ id: number }>(
        `INSERT INTO push_messages
           (user_id, subscription_id, title, body, deep_link, template_key, kind,
            booking_id, dedupe_key, scheduled_for, delivery_status)
         VALUES ($1, $2, $3, $4, $5, 'user_essentials_24h_push', 'transactional', $6, $7, $8, 'pending')
         ON CONFLICT (dedupe_key) DO NOTHING
         RETURNING id`,
        [b.user_id, subId, msg.title, msg.body, `/bookings/${b.booking_id}`,
         b.booking_id, `essentials24:push:${b.booking_id}:${subId}`, nowIso],
      );
      if (rows[0]) {
        await scheduleMessage({ channel: "push", messageId: rows[0].id, scheduledFor: now });
        enqueued++;
      }
    }
  }

  if (emailDone.length === 0 && b.email) {
    assertOutboundAllowed({ trigger: "essentials_24h", channel: "email", templateId: "user_essentials_24h_email" });
    const html = `<p>${escapeEssentialsHtml(msg.body).replace(/\n/g, "<br>")}</p>`;
    const { rows } = await dbQuery<{ id: number }>(
      `INSERT INTO email_messages
         (user_id, to_email, subject, html, headers, template_key, kind,
          booking_id, dedupe_key, scheduled_for, delivery_status)
       VALUES ($1, $2, $3, $4, '{}'::jsonb, 'user_essentials_24h_email', 'transactional', $5, $6, $7, 'pending')
       ON CONFLICT (dedupe_key) DO NOTHING
       RETURNING id`,
      [b.user_id, b.email, msg.title, html, b.booking_id,
       `essentials24:email:${b.booking_id}`, nowIso],
    );
    if (rows[0]) {
      await scheduleMessage({ channel: "email", messageId: rows[0].id, scheduledFor: now });
      enqueued++;
    }
  }

  if (waDone.length === 0) {
    // WhatsApp variant (2026-07-24): the Meta `essentials_24h` utility template
    // is approved, so the send works outside the service window; its button tap
    // opens the window for the experience day. body = the {{3}} content
    // parameter (single line — Cloud API rejects newlines in params); dispatch
    // recognises step_key 'essentials_24h' and sends the template shape.
    assertOutboundAllowed({ trigger: "essentials_24h", channel: "whatsapp", templateId: "essentials_24h" });
    const { rows } = await dbQuery<{ id: number }>(
      // C2: atomic idempotent enqueue — key equals the old (booking_id, step_key).
      `INSERT INTO whatsapp_messages
         (booking_id, user_id, step_key, body, template_id, scheduled_for, dedupe_key)
       VALUES ($1, $2, 'essentials_24h', $3, 'essentials_24h', $4, 'wa:essentials_24h:' || $1)
       ON CONFLICT (dedupe_key) DO NOTHING
       RETURNING id`,
      [b.booking_id, b.user_id, msg.waParamLine, nowIso],
    );
    if (rows[0]) {
      await scheduleMessage({ channel: "whatsapp", messageId: rows[0].id, scheduledFor: now });
      enqueued++;
    }
  }

  return enqueued > 0 ? 1 : 0;
}

/** Minimal HTML escape for the essentials email body (plain-text source). */
function escapeEssentialsHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Map a day-of segment to the game timing-tag taxonomy (game_profiles). */
function slotTimingTag(
  segment: string | null,
  legs: ReadonlyArray<DayofLegInput>,
  legIndex: number | null,
): string {
  switch (segment) {
    case "during_activity":
    case "during_restaurant":
    case "between":
      return segment;
    case "wrap_up":
      return "after_last";
    case "during_first_leg":
    case "during_second_leg": {
      const slotType = legIndex !== null ? legs[legIndex]?.slotType : undefined;
      return slotType === "restaurant" ? "during_restaurant" : "during_activity";
    }
    default:
      return "before_first"; // reveal / before_first / unknown
  }
}

/** Flows v2 (spec §4): resolve each due matched/pinned game slot for a booking
 *  — run the matcher, start the winning game flow, and record the pick (or the
 *  skip reason) in game_slot_picks. Exactly once per (booking, node). */
export async function resolveGameSlots(
  b: { booking_id: number; user_id: number; language: string; phone: string | null },
  slots: ReadonlyArray<ResolvedFlowStep>,
  orderedLegs: ReadonlyArray<DayofLegInput>,
  deps: WorkerDeps,
): Promise<{ started: number; skipped: number }> {
  const { dbQuery } = deps;
  const lang = (b.language === "en" ? "en" : "nl") as "nl" | "en";
  let started = 0;
  let skipped = 0;

  const recordPick = async (nodeId: string, family: string | null, reason: string | null) => {
    await dbQuery(
      `INSERT INTO game_slot_picks (booking_id, node_id, picked_family, skipped_reason)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (booking_id, node_id) DO NOTHING`,
      [b.booking_id, nodeId, family, reason],
    );
  };

  // Booking-level context, loaded once.
  const { rows: pickRows } = await dbQuery<{ node_id: string; picked_family: string | null; game_type: string | null }>(
    `SELECT p.node_id, p.picked_family, gp.game_type
       FROM game_slot_picks p
       LEFT JOIN whatsapp_flows f ON f.family_id = p.picked_family AND f.active
       LEFT JOIN game_profiles gp ON gp.flow_id = f.id
      WHERE p.booking_id = $1`,
    [b.booking_id],
  );
  const resolvedNodes = new Set(pickRows.map((r) => r.node_id));
  const pickedFamilies = new Set(pickRows.map((r) => r.picked_family).filter((f): f is string => f !== null));
  const pickedTypes = new Set(pickRows.map((r) => r.game_type).filter((t): t is string => t !== null));

  const due = slots.filter((s) => !resolvedNodes.has(s.node.id));
  if (due.length === 0) return { started, skipped };

  if (!b.phone) {
    for (const s of due) await recordPick(s.node.id, null, "no_phone");
    return { started, skipped: skipped + due.length };
  }

  const { rows: tasteRows } = await dbQuery<Record<string, number>>(
    `SELECT axis_active_calm, axis_handson_spectator, axis_novelty_comfort,
            axis_heady_sensory, axis_lively_intimate
       FROM user_taste_profile WHERE user_id = $1`,
    [b.user_id],
  );
  const t = tasteRows[0];
  const userAxes: Record<string, number> = t
    ? {
        active_calm: Number(t["axis_active_calm"] ?? 0),
        handson_spectator: Number(t["axis_handson_spectator"] ?? 0),
        novelty_comfort: Number(t["axis_novelty_comfort"] ?? 0),
        heady_sensory: Number(t["axis_heady_sensory"] ?? 0),
        lively_intimate: Number(t["axis_lively_intimate"] ?? 0),
      }
    : {};

  const { rows: playedRows } = await dbQuery<{ family_id: string }>(
    `SELECT DISTINCT f.family_id
       FROM whatsapp_flow_state ws
       JOIN whatsapp_flows f ON f.id = ws.flow_id
       JOIN bookings bb ON bb.booking_id = ws.booking_id
      WHERE bb.user_id = $1`,
    [b.user_id],
  );
  const playedFamilies = new Set(playedRows.map((r) => r.family_id));

  // Candidates: the newest active version per game family, with its profile,
  // family-level engagement aggregates and inherited evening ratings. Only
  // games whose first nodes carry content in the booking's language qualify.
  const { rows: candRows } = await dbQuery<Record<string, unknown>>(
    `SELECT f.id AS flow_id, f.family_id,
            gp.axis_active_calm, gp.axis_handson_spectator, gp.axis_novelty_comfort,
            gp.axis_heady_sensory, gp.axis_lively_intimate,
            gp.timing_tags, gp.priority, gp.game_type,
            gp.attached_activity_id, gp.attached_restaurant_id,
            COALESCE(agg.offered, 0)   AS offered,
            COALESCE(agg.accepted, 0)  AS accepted,
            COALESCE(agg.completed, 0) AS completed,
            COALESCE(agg.offered, 0)   AS total_plays,
            COALESCE(r.rating_count, 0) AS rating_count,
            r.rating_mean
       FROM whatsapp_flows f
       JOIN game_profiles gp ON gp.flow_id = f.id
       LEFT JOIN LATERAL (
         SELECT count(*)::int AS offered,
                count(*) FILTER (WHERE ws.accepted)::int AS accepted,
                count(*) FILTER (WHERE ws.status = 'completed')::int AS completed
           FROM whatsapp_flow_state ws
           JOIN whatsapp_flows fv ON fv.id = ws.flow_id
          WHERE fv.family_id = f.family_id
       ) agg ON true
       LEFT JOIN LATERAL (
         SELECT count(er.review_id)::int AS rating_count,
                avg(er.rating)::float    AS rating_mean
           FROM whatsapp_flow_state ws
           JOIN whatsapp_flows fv ON fv.id = ws.flow_id
           JOIN experience_review er ON er.booking_id = ws.booking_id
          WHERE fv.family_id = f.family_id
       ) r ON true
      WHERE f.kind = 'game' AND f.active
        AND f.id = (SELECT f2.id FROM whatsapp_flows f2
                     WHERE f2.family_id = f.family_id AND f2.active
                     ORDER BY f2.created_at DESC LIMIT 1)
        AND EXISTS (SELECT 1 FROM whatsapp_flow_nodes n
                     WHERE n.flow_id = f.id
                       AND (CASE WHEN $1 = 'nl' THEN n.content_nl ELSE n.content_en END) IS NOT NULL)`,
    [lang],
  );
  const candidates: GameCandidate[] = candRows.map((r) => ({
    family_id: String(r["family_id"]),
    flow_id: String(r["flow_id"]),
    axes: {
      active_calm: Number(r["axis_active_calm"] ?? 0),
      handson_spectator: Number(r["axis_handson_spectator"] ?? 0),
      novelty_comfort: Number(r["axis_novelty_comfort"] ?? 0),
      heady_sensory: Number(r["axis_heady_sensory"] ?? 0),
      lively_intimate: Number(r["axis_lively_intimate"] ?? 0),
    },
    timing_tags: (r["timing_tags"] as string[] | null) ?? [],
    priority: Number(r["priority"] ?? 5),
    game_type: String(r["game_type"] ?? "quiz"),
    attached_activity_id: r["attached_activity_id"] === null ? null : Number(r["attached_activity_id"]),
    attached_restaurant_id: r["attached_restaurant_id"] === null ? null : Number(r["attached_restaurant_id"]),
    offered: Number(r["offered"] ?? 0),
    accepted: Number(r["accepted"] ?? 0),
    completed: Number(r["completed"] ?? 0),
    rating_count: Number(r["rating_count"] ?? 0),
    rating_mean: r["rating_mean"] === null || r["rating_mean"] === undefined ? null : Number(r["rating_mean"]),
    total_plays: Number(r["total_plays"] ?? 0),
  }));

  const venues = await loadBookingVenues(b.booking_id, dbQuery);
  const flowDeps: FlowEngineDeps = {
    dbQuery: deps.dbQuery,
    dbWithTransaction: deps.dbWithTransaction,
    sendWhatsApp: deps.sendWhatsApp ?? (() => Promise.resolve(null)),
  };

  for (const slot of due) {
    const legIndex = slot.legIndex;
    const leg = legIndex !== null ? orderedLegs[legIndex] : undefined;
    const legVenue = {
      activityId: leg?.slotType === "activity" ? (leg.entityId ?? null) : null,
      restaurantId: leg?.slotType === "restaurant" ? (leg.entityId ?? null) : null,
    };

    let picked: { flow_id: string; family_id: string } | null = null;
    if (slot.node.slot_mode === "pinned" && slot.node.pinned_flow_family_id) {
      // Admin's explicit choice (themed flows): newest active version wins;
      // the never-played filter is intentionally skipped.
      const { rows } = await dbQuery<{ id: string; family_id: string }>(
        `SELECT id, family_id FROM whatsapp_flows
          WHERE family_id = $1 AND active AND kind = 'game'
          ORDER BY created_at DESC LIMIT 1`,
        [slot.node.pinned_flow_family_id],
      );
      picked = rows[0] ? { flow_id: rows[0].id, family_id: rows[0].family_id } : null;
    } else {
      const result = pickGame({
        userAxes,
        candidates,
        segmentTag: slotTimingTag(slot.node.segment, orderedLegs, legIndex),
        playedFamilies,
        pickedThisEvening: { families: pickedFamilies, types: pickedTypes },
        legVenue,
      });
      picked = result.pick ? { flow_id: result.pick.flow_id, family_id: result.pick.family_id } : null;
      if (result.pick) pickedTypes.add(result.pick.game_type);
    }

    if (!picked) {
      await recordPick(slot.node.id, null, "no_candidate");
      skipped++;
      continue;
    }

    assertOutboundAllowed({ trigger: "flow_game_start", channel: "whatsapp", templateId: "whatsapp_flow_node" });
    await startFlow(flowDeps, {
      bookingId: b.booking_id,
      flowId: picked.flow_id,
      toPhone: b.phone,
      lang,
      venues,
    });
    await recordPick(slot.node.id, picked.family_id, null);
    pickedFamilies.add(picked.family_id);
    started++;
  }

  return { started, skipped };
}
