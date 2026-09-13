/**
 * Admin WhatsApp flows / games CRUD (NOVA-299 wiring — operator 2026-07-08).
 *
 * GET   /admin/flows            — list flows + node/run counts
 * GET   /admin/flows/:id        — one flow + its nodes (rules mapped to stepOrders)
 * POST  /admin/flows            — create flow + nodes
 * PATCH /admin/flows/:id        — metadata in place; node edits create a NEW
 *                                 version and deactivate the old (append-only —
 *                                 §24.2: zero DELETE SQL; in-flight flow states
 *                                 keep their original nodes)
 * POST  /admin/flows/:id/start  — admin-triggered adhoc start on a booking
 *                                 (governance action "start_flow"; the worker's
 *                                 flow engine sends the first node)
 *
 * Flow node content is admin-authored copy — never AI free-form text. The
 * engine enforces the surprise-safety guardrail on every send.
 */
import { Router, type IRouter } from "express";
import { randomUUID } from "node:crypto";
import { query, withTransaction } from "@novel/db";
import {
  FlowCreate,
  FlowUpdate,
  FlowStart,
  assertAdminActionAllowed,
  assertOutboundAllowed,
  flowNodesKindIssues,
  type FlowNodeInput,
  type FlowKind,
  type GameProfileInput,
} from "@novel/shared";
import type { AppDeps } from "../app.js";
import { requireAuth, requireAdmin } from "./middleware.js";
import { notifySlack } from "../lib/notifySlack.js";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type TxClient = {
  query: <T extends Record<string, unknown>>(
    text: string,
    params?: ReadonlyArray<unknown>,
  ) => Promise<{ rows: T[]; rowCount?: number | null }>;
};

/** Insert a flow + its nodes (+ game profile for kind='game'). stepOrder-based
 *  next rules are mapped onto generated node UUIDs so authors never handle raw
 *  ids. `familyId` groups append-only versions: pass the old flow's family on
 *  re-version; absent → the new flow starts its own family. */
async function insertFlowWithNodes(
  client: TxClient,
  d: {
    name: string;
    trigger: string;
    active: boolean;
    kind: FlowKind;
    themeId?: number | null;
    customShape?: string | null;
    /** Audience axis (operator 2026-07-22): couple = fallback set. */
    audienceType?: string | null;
    /** Stored-only occasion association (not a dispatch selector yet). */
    occasionId?: number | null;
    revealTime?: string | null;
    familyId?: string | null;
    gameProfile?: GameProfileInput | null;
    nodes: FlowNodeInput[];
  },
): Promise<string> {
  const flowId = randomUUID();
  await client.query(
    `INSERT INTO whatsapp_flows (id, name, trigger, active, kind, theme_id, family_id, reveal_time, custom_shape, audience_type, occasion_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [flowId, d.name, d.trigger, d.active, d.kind, d.themeId ?? null, d.familyId ?? flowId, d.revealTime ?? null, d.customShape ?? null, d.audienceType ?? "couple", d.occasionId ?? null],
  );

  if (d.kind === "game" && d.gameProfile) {
    const p = d.gameProfile;
    await client.query(
      `INSERT INTO game_profiles
         (flow_id, axis_active_calm, axis_handson_spectator, axis_novelty_comfort,
          axis_heady_sensory, axis_lively_intimate, timing_tags, priority,
          attached_activity_id, attached_restaurant_id, game_type)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [
        flowId,
        p.axisActiveCalm,
        p.axisHandsonSpectator,
        p.axisNoveltyComfort,
        p.axisHeadySensory,
        p.axisLivelyIntimate,
        p.timingTags,
        p.priority,
        p.attachedActivityId ?? null,
        p.attachedRestaurantId ?? null,
        p.gameType,
      ],
    );
  }

  const idByStep = new Map<number, string>(d.nodes.map((n) => [n.stepOrder, randomUUID()]));
  for (const n of [...d.nodes].sort((a, b) => a.stepOrder - b.stepOrder)) {
    const nextRules = n.nextRules.map((r) => ({
      condition: r.condition,
      match: r.match ?? null,
      next_node_id: r.nextStepOrder === null ? null : idByStep.get(r.nextStepOrder)!,
    }));
    const buttons = n.buttons
      ? n.buttons.map((b) => ({
          id: b.id,
          title_nl: b.titleNl,
          title_en: b.titleEn,
          ...(b.sentiment ? { sentiment: b.sentiment } : {}),
        }))
      : null;
    await client.query(
      `INSERT INTO whatsapp_flow_nodes
         (id, flow_id, step_order, type, content_nl, content_en, buttons, next_rules,
          delay_seconds, segment, offset_min, slot_mode, pinned_flow_family_id,
          media_asset_id, media_spoiler_safe, directions_target, media_source)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
      [
        idByStep.get(n.stepOrder)!,
        flowId,
        n.stepOrder,
        n.type,
        n.contentNl ?? null,
        n.contentEn ?? null,
        buttons ? JSON.stringify(buttons) : null,
        JSON.stringify(nextRules),
        n.delaySeconds ?? null,
        n.segment ?? null,
        n.offsetMin ?? 0,
        n.slotMode ?? null,
        n.pinnedFlowFamilyId ?? null,
        n.mediaAssetId ?? null,
        n.mediaSpoilerSafe ?? false,
        n.directionsTarget ?? null,
        n.mediaSource ?? null,
      ],
    );
  }
  return flowId;
}

/** Load a flow's game profile (DB shape → API camelCase), null when absent. */
async function loadGameProfile(flowId: string): Promise<GameProfileInput | null> {
  const { rows } = await query<Record<string, unknown>>(
    `SELECT axis_active_calm, axis_handson_spectator, axis_novelty_comfort,
            axis_heady_sensory, axis_lively_intimate, timing_tags, priority,
            attached_activity_id, attached_restaurant_id, game_type
       FROM game_profiles WHERE flow_id = $1`,
    [flowId],
  );
  const r = rows[0];
  if (!r) return null;
  return {
    axisActiveCalm: Number(r["axis_active_calm"]),
    axisHandsonSpectator: Number(r["axis_handson_spectator"]),
    axisNoveltyComfort: Number(r["axis_novelty_comfort"]),
    axisHeadySensory: Number(r["axis_heady_sensory"]),
    axisLivelyIntimate: Number(r["axis_lively_intimate"]),
    timingTags: (r["timing_tags"] as GameProfileInput["timingTags"] | null) ?? [],
    priority: Number(r["priority"] ?? 5),
    ...(r["attached_activity_id"] != null ? { attachedActivityId: Number(r["attached_activity_id"]) } : {}),
    ...(r["attached_restaurant_id"] != null ? { attachedRestaurantId: Number(r["attached_restaurant_id"]) } : {}),
    gameType: String(r["game_type"] ?? "quiz") as GameProfileInput["gameType"],
  };
}

/**
 * Fire the active `booking_confirmed` flows for a just-confirmed booking via
 * the worker's flow engine. Shared by BOTH confirm paths (partner accept +
 * admin send-confirmation). Fire-and-forget at the call sites; errors bubble
 * to the caller's .catch (Slack). No-ops without a phone, flows, or worker.
 */
export async function startConfirmedFlows(
  bookingId: number,
  callWorkerTask: AppDeps["callWorkerTask"],
): Promise<void> {
  if (!callWorkerTask) return;

  const { rows: flows } = await query<{ id: string }>(
    `SELECT id FROM whatsapp_flows WHERE trigger = 'booking_confirmed' AND active = true`,
    [],
  );
  if (flows.length === 0) return;

  const { rows: bk } = await query<{ language: string; phone: string | null }>(
    `SELECT b.language, u.phone
       FROM bookings b JOIN users u ON u.user_id = b.user_id
      WHERE b.booking_id = $1`,
    [bookingId],
  );
  const phone = bk[0]?.phone;
  if (!phone) return;
  const lang = bk[0]!.language === "en" ? "en" : "nl";

  // Governance: automated start rides the allowlisted flow_booking_confirmed
  // trigger; node content is admin-authored, progression is reply-gated.
  assertOutboundAllowed({
    trigger: "flow_booking_confirmed",
    channel: "whatsapp",
    templateId: "whatsapp_flow_node",
  });

  for (const f of flows) {
    await callWorkerTask("flow/trigger", {
      bookingId: Number(bookingId),
      flowId: f.id,
      toPhone: phone,
      lang,
    });
  }
}

export function flowsRouter(deps: AppDeps): IRouter {
  const router = Router();
  router.use(requireAuth(deps));
  router.use(requireAdmin(deps));

  // GET /admin/flows
  router.get("/flows", async (_req, res, next) => {
    try {
      const { rows } = await query<{
        id: string;
        name: string;
        trigger: string;
        active: boolean;
        kind: string;
        theme_id: number | null;
        family_id: string;
        custom_shape: string | null;
        audience_type: string;
        occasion_id: number | null;
        game_type: string | null;
        priority: number | null;
        created_at: string;
        node_count: number;
        active_runs: number;
        completed_runs: number;
      }>(
        `SELECT f.id, f.name, f.trigger, f.active, f.kind, f.theme_id, f.family_id, f.custom_shape,
                f.audience_type, f.occasion_id,
                gp.game_type, gp.priority, f.created_at,
                (SELECT count(*)::int FROM whatsapp_flow_nodes n WHERE n.flow_id = f.id) AS node_count,
                (SELECT count(*)::int FROM whatsapp_flow_state s
                  WHERE s.flow_id = f.id AND s.status = 'active')    AS active_runs,
                (SELECT count(*)::int FROM whatsapp_flow_state s
                  WHERE s.flow_id = f.id AND s.status = 'completed') AS completed_runs
           FROM whatsapp_flows f
           LEFT JOIN game_profiles gp ON gp.flow_id = f.id
          ORDER BY f.active DESC, f.created_at DESC
          LIMIT 100`,
        [],
      );
      res.json({
        flows: rows.map((r) => ({
          ...r,
          theme_id: r.theme_id === null ? null : Number(r.theme_id),
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // GET /admin/flows/:id
  router.get("/flows/:id", async (req, res, next) => {
    const flowId = req.params["id"] ?? "";
    if (!UUID_RE.test(flowId)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }
    try {
      const flowRow = await query<{
        id: string;
        name: string;
        trigger: string;
        active: boolean;
        kind: string;
        theme_id: number | null;
        family_id: string;
        reveal_time: string | null;
        custom_shape: string | null;
        audience_type: string;
        occasion_id: number | null;
        created_at: string;
      }>(
        `SELECT id, name, trigger, active, kind, theme_id, family_id, reveal_time, custom_shape,
                audience_type, occasion_id, created_at
           FROM whatsapp_flows WHERE id = $1`,
        [flowId],
      );
      if ((flowRow.rowCount ?? 0) === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }

      const nodeRows = await query<{
        id: string;
        step_order: number;
        type: string;
        content_nl: string | null;
        content_en: string | null;
        buttons: Array<{ id: string; title_nl: string; title_en: string; sentiment?: "positive" | "negative" }> | null;
        next_rules: Array<{ condition: string; match: string | null; next_node_id: string | null }> | null;
        delay_seconds: number | null;
        segment: string | null;
        offset_min: number;
        slot_mode: string | null;
        pinned_flow_family_id: string | null;
        media_asset_id: string | null;
        media_spoiler_safe: boolean;
        media_url: string | null;
        media_mime: string | null;
        directions_target: string | null;
        media_source: string | null;
      }>(
        `SELECT n.id, n.step_order, n.type, n.content_nl, n.content_en, n.buttons, n.next_rules,
                n.delay_seconds, n.segment, n.offset_min, n.slot_mode, n.pinned_flow_family_id,
                n.media_asset_id, n.media_spoiler_safe, n.directions_target, n.media_source,
                m.url AS media_url, m.mime AS media_mime
           FROM whatsapp_flow_nodes n
           LEFT JOIN media_assets m ON m.id = n.media_asset_id
          WHERE n.flow_id = $1 ORDER BY n.step_order ASC`,
        [flowId],
      );

      // Editors think in step numbers, not node UUIDs — map rules back.
      const stepById = new Map(nodeRows.rows.map((n) => [n.id, n.step_order]));
      const nodes = nodeRows.rows.map((n) => ({
        stepOrder: n.step_order,
        type: n.type,
        contentNl: n.content_nl,
        contentEn: n.content_en,
        buttons: (n.buttons ?? []).map((b) => ({
          id: b.id,
          titleNl: b.title_nl,
          titleEn: b.title_en,
          ...(b.sentiment ? { sentiment: b.sentiment } : {}),
        })),
        nextRules: (n.next_rules ?? []).map((r) => ({
          condition: r.condition,
          match: r.match,
          nextStepOrder: r.next_node_id === null ? null : (stepById.get(r.next_node_id) ?? null),
        })),
        delaySeconds: n.delay_seconds,
        segment: n.segment,
        offsetMin: n.offset_min,
        slotMode: n.slot_mode,
        pinnedFlowFamilyId: n.pinned_flow_family_id,
        mediaAssetId: n.media_asset_id,
        mediaSpoilerSafe: n.media_spoiler_safe,
        mediaUrl: n.media_url,
        mediaMime: n.media_mime,
        directionsTarget: n.directions_target,
        mediaSource: n.media_source,
      }));

      const base = flowRow.rows[0]!;
      const gameProfile = base.kind === "game" ? await loadGameProfile(flowId) : null;
      res.json({
        flow: {
          ...base,
          theme_id: base.theme_id === null ? null : Number(base.theme_id),
          // The editor consumes camelCase revealTime; the snake-case spread
          // alone left it undefined, so every edit of a day-of flow silently
          // re-versioned it back to the 09:00 default start time.
          revealTime: base.reveal_time,
          gameProfile,
          nodes,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /admin/flows
  router.post("/flows", async (req, res, next) => {
    const parsed = FlowCreate.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    try {
      const flowId = await withTransaction((client) => insertFlowWithNodes(client, parsed.data));
      void notifySlack("admin/flows", "flow created", { flowId, name: parsed.data.name, kind: parsed.data.kind });
      res.status(201).json({
        flow: {
          id: flowId,
          name: parsed.data.name,
          trigger: parsed.data.trigger,
          active: parsed.data.active,
          kind: parsed.data.kind,
        },
      });
    } catch (err) {
      // One ACTIVE day-of template per (audience, shape) / (audience, theme)
      // (partial unique indexes) — surface as a conflict, not a 500.
      const constraint = (err as { constraint?: string }).constraint;
      if (
        constraint === "uq_one_active_dayof_custom_audience_shape" ||
        constraint === "uq_one_active_dayof_theme_audience" ||
        constraint === "uq_one_active_dayof_custom_shape" // pre-migration name
      ) {
        res.status(409).json({ error: "custom_template_already_active" });
        return;
      }
      next(err);
    }
  });

  // PATCH /admin/flows/:id
  router.patch("/flows/:id", async (req, res, next) => {
    const flowId = req.params["id"] ?? "";
    if (!UUID_RE.test(flowId)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }
    const parsed = FlowUpdate.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const d = parsed.data;
    if (d.name === undefined && d.trigger === undefined && d.active === undefined && d.nodes === undefined && d.gameProfile === undefined) {
      res.status(422).json({ error: "no_fields_to_update" });
      return;
    }

    try {
      const existing = await query<{
        id: string;
        name: string;
        trigger: string;
        active: boolean;
        kind: FlowKind;
        theme_id: number | null;
        family_id: string;
        reveal_time: string | null;
        custom_shape: string | null;
        audience_type: string;
        occasion_id: number | null;
      }>(
        `SELECT id, name, trigger, active, kind, theme_id, family_id, reveal_time, custom_shape,
                audience_type, occasion_id
           FROM whatsapp_flows WHERE id = $1`,
        [flowId],
      );
      const old = existing.rows[0];
      if (!old) {
        res.status(404).json({ error: "not_found" });
        return;
      }

      if (d.nodes) {
        // Kind is immutable across versions — kind-specific node rules
        // (segments on day-of flows, game_slot placement, per-segment cap)
        // validate against the EXISTING flow's kind.
        const kindIssues = flowNodesKindIssues(d.nodes, old.kind);
        if (kindIssues.length > 0) {
          res.status(422).json({ error: "validation", issues: kindIssues });
          return;
        }

        // Node edit → new version (append-only, §24.2): old flow deactivates,
        // in-flight whatsapp_flow_state rows keep their original nodes. The
        // family id carries over so "played before", analytics and media stay
        // attached; the game profile is copied unless the payload replaces it.
        const profile = d.gameProfile ?? (old.kind === "game" ? await loadGameProfile(flowId) : null);
        const newId = await withTransaction(async (client) => {
          // Deactivate FIRST so the one-active-custom-template partial index
          // never sees two active dayof_custom rows mid-transaction.
          await client.query(`UPDATE whatsapp_flows SET active = false WHERE id = $1`, [flowId]);
          return insertFlowWithNodes(client, {
            name: d.name ?? old.name,
            trigger: d.trigger ?? old.trigger,
            active: d.active ?? old.active,
            kind: old.kind,
            themeId: old.theme_id === null ? null : Number(old.theme_id),
            customShape: old.custom_shape,
            // Audience is immutable across versions (like kind); occasion
            // association carries over unless the payload replaces it.
            audienceType: old.audience_type,
            occasionId: d.occasionId !== undefined ? d.occasionId : (old.occasion_id === null ? null : Number(old.occasion_id)),
            revealTime: d.revealTime ?? old.reveal_time,
            familyId: old.family_id,
            gameProfile: profile,
            nodes: d.nodes!,
          });
        });
        void notifySlack("admin/flows", "flow re-versioned", { oldId: flowId, newId });
        res.json({ ok: true, flowId: newId, versioned: true });
        return;
      }

      await query(
        `UPDATE whatsapp_flows
            SET name = COALESCE($1, name),
                trigger = COALESCE($2, trigger),
                active = COALESCE($3, active),
                reveal_time = COALESCE($4, reveal_time),
                occasion_id = CASE WHEN $5 THEN $6::bigint ELSE occasion_id END
          WHERE id = $7`,
        [d.name ?? null, d.trigger ?? null, d.active ?? null, d.revealTime ?? null,
         d.occasionId !== undefined, d.occasionId ?? null, flowId],
      );
      if (d.gameProfile && old.kind === "game") {
        const p = d.gameProfile;
        await query(
          `INSERT INTO game_profiles
             (flow_id, axis_active_calm, axis_handson_spectator, axis_novelty_comfort,
              axis_heady_sensory, axis_lively_intimate, timing_tags, priority,
              attached_activity_id, attached_restaurant_id, game_type)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           ON CONFLICT (flow_id) DO UPDATE SET
             axis_active_calm = EXCLUDED.axis_active_calm,
             axis_handson_spectator = EXCLUDED.axis_handson_spectator,
             axis_novelty_comfort = EXCLUDED.axis_novelty_comfort,
             axis_heady_sensory = EXCLUDED.axis_heady_sensory,
             axis_lively_intimate = EXCLUDED.axis_lively_intimate,
             timing_tags = EXCLUDED.timing_tags,
             priority = EXCLUDED.priority,
             attached_activity_id = EXCLUDED.attached_activity_id,
             attached_restaurant_id = EXCLUDED.attached_restaurant_id,
             game_type = EXCLUDED.game_type`,
          [
            flowId,
            p.axisActiveCalm,
            p.axisHandsonSpectator,
            p.axisNoveltyComfort,
            p.axisHeadySensory,
            p.axisLivelyIntimate,
            p.timingTags,
            p.priority,
            p.attachedActivityId ?? null,
            p.attachedRestaurantId ?? null,
            p.gameType,
          ],
        );
      }
      res.json({ ok: true, flowId, versioned: false });
    } catch (err) {
      next(err);
    }
  });

  // POST /admin/flows/:id/start — adhoc start on a booking (admin action).
  router.post("/flows/:id/start", async (req, res, next) => {
    const flowId = req.params["id"] ?? "";
    if (!UUID_RE.test(flowId)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }
    const parsed = FlowStart.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const { bookingId } = parsed.data;

    try {
      // Governance rail: human-admin action, codified in the policy.
      assertAdminActionAllowed("start_flow");

      const flowRow = await query<{ id: string; active: boolean }>(
        `SELECT id, active FROM whatsapp_flows WHERE id = $1`,
        [flowId],
      );
      if ((flowRow.rowCount ?? 0) === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      if (!flowRow.rows[0]!.active) {
        res.status(409).json({ error: "flow_inactive" });
        return;
      }

      const bk = await query<{ language: string; phone: string | null }>(
        `SELECT b.language, u.phone
           FROM bookings b JOIN users u ON u.user_id = b.user_id
          WHERE b.booking_id = $1`,
        [bookingId],
      );
      if ((bk.rowCount ?? 0) === 0) {
        res.status(404).json({ error: "booking_not_found" });
        return;
      }
      const phone = bk.rows[0]!.phone;
      if (!phone) {
        res.status(422).json({ error: "user_has_no_phone" });
        return;
      }

      if (!deps.callWorkerTask) {
        res.status(503).json({ error: "worker_unavailable" });
        return;
      }

      const result = await deps.callWorkerTask("flow/trigger", {
        bookingId: Number(bookingId),
        flowId,
        toPhone: phone,
        lang: bk.rows[0]!.language === "en" ? "en" : "nl",
      });
      const started = result.ok && (result.body as { started?: boolean } | null)?.started === true;

      void notifySlack("admin/flows", "flow started on booking", { flowId, bookingId, started });
      res.json({ ok: result.ok, bookingId, flowId, started });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
