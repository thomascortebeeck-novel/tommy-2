/**
 * WhatsApp flow engine — NOVA-299.
 *
 * Data-driven: flows and nodes live in DB tables (`whatsapp_flows`,
 * `whatsapp_flow_nodes`). Per-booking flow state tracks progress in
 * `whatsapp_flow_state`. The engine advances state, sends the next node,
 * and enforces the surprise-safety guardrail.
 *
 * SURPRISE-SAFETY GUARDRAIL:
 *   reveal_step 0 → nothing revealed; neither activity nor restaurant name
 *                   may appear in a node's content.
 *   reveal_step 1 → activity revealed; restaurant name must not appear.
 *   reveal_step 2 → both revealed; no restriction.
 *
 * Hard rails (PRD §15/§24.2):
 *   - Only admin-authored node content is sent; no free-form AI text.
 *   - No autonomous marketing / re-engagement flows.
 *   - All sends are logged; actual delivery is gated on WhatsApp token presence.
 */
import type { DbQuery, DbWithTransaction } from "./app.js";
import { renderFlowNodeBody } from "./dayof/flow-sequence.js";
import { loadFlowBodyParams } from "./dayof/token-params.js";

// ── Types ─────────────────────────────────────────────────────────────────────

export type FlowNodeType = "message" | "buttons" | "delay" | "branch" | "directions";

export interface FlowButton {
  id: string;
  title_nl: string;
  title_en: string;
  /** Engagement signal: advancing via a 'positive' button marks the run
   *  accepted (feeds the flows v2 game feedback score). */
  sentiment?: "positive" | "negative";
}

export interface NextRule {
  condition: "default" | "keyword" | "button_id";
  /** Keyword or button_id to match; null for 'default'. */
  match: string | null;
  /** UUID of next node; null signals end of flow. */
  next_node_id: string | null;
}

export interface FlowNode {
  id: string;
  flow_id: string;
  step_order: number;
  type: FlowNodeType;
  content_nl: string | null;
  content_en: string | null;
  buttons: FlowButton[] | null;
  next_rules: NextRule[] | null;
  delay_seconds: number | null;
  /** Phase 3 media (joined from media_assets); spoiler_safe = admin attested
   *  the media leaks no venue hints (required before reveal_step 1). */
  media_url?: string | null;
  media_mime?: string | null;
  media_spoiler_safe?: boolean;
}

export interface FlowState {
  id: string;
  booking_id: number;
  flow_id: string;
  from_phone: string;
  current_node_id: string | null;
  status: "active" | "completed" | "paused";
  reveal_step: number;
}

export interface BookingVenues {
  activity_name: string | null;
  restaurant_name: string | null;
  /**
   * Slot type of the FIRST leg in confirmed order. reveal_step is positional
   * (1 = first leg revealed, 2 = second), so the guardrail must know which
   * venue unlocks first on restaurant-first evenings. When absent, single-leg
   * bookings infer it from the one venue present; two-leg bookings fall back
   * to the legacy activity-first assumption.
   */
  first_slot_type?: "activity" | "restaurant" | null;
}

// ── Surprise-safety ───────────────────────────────────────────────────────────

/**
 * Returns the leaked venue name if `content` contains a venue that has not
 * yet been revealed at `revealStep`, or null if safe.
 *
 * Case-insensitive substring check — simple and conservative. A false positive
 * (content happens to contain part of a venue name) is safe: the admin corrects
 * the node. A false negative would break the surprise promise.
 */
export function checkSurpriseSafe(
  content: string,
  venues: BookingVenues,
  revealStep: number
): string | null {
  const lower = content.toLowerCase();

  // reveal_step is positional (first leg unlocks at 1, second at 2), so map
  // each venue to its unlock step by leg order rather than by slot type.
  // Restaurant-first and restaurant-only evenings reveal the restaurant at
  // step 1; the legacy type-based rule blocked their morning reveal forever.
  const first =
    venues.first_slot_type ??
    (venues.activity_name && !venues.restaurant_name
      ? "activity"
      : venues.restaurant_name && !venues.activity_name
        ? "restaurant"
        : "activity");
  const activityUnlocksAt = first === "restaurant" ? 2 : 1;
  const restaurantUnlocksAt = first === "restaurant" ? 1 : 2;

  if (revealStep < activityUnlocksAt && venues.activity_name) {
    if (lower.includes(venues.activity_name.toLowerCase())) {
      return venues.activity_name;
    }
  }

  if (revealStep < restaurantUnlocksAt && venues.restaurant_name) {
    if (lower.includes(venues.restaurant_name.toLowerCase())) {
      return venues.restaurant_name;
    }
  }

  return null;
}

/**
 * Validates both NL and EN content of a node for surprise-safety.
 * Throws a descriptive error if the node would reveal a venue prematurely.
 * Called before every send — defense-in-depth.
 */
export function validateNodeSurpriseSafe(
  node: Pick<FlowNode, "id" | "content_nl" | "content_en">,
  venues: BookingVenues,
  revealStep: number
): void {
  for (const content of [node.content_nl, node.content_en]) {
    if (!content) continue;
    const leaked = checkSurpriseSafe(content, venues, revealStep);
    if (leaked) {
      throw new Error(
        `[flow-engine] Surprise-safety violation: node ${node.id} reveals` +
          ` "${leaked}" at reveal_step ${revealStep} — send blocked.`
      );
    }
  }
}

// ── Next-node resolution ──────────────────────────────────────────────────────

/**
 * Resolves which node to advance to.
 *   1. Tries button_id match (inbound interactive reply).
 *   2. Tries keyword match (inbound text message).
 *   3. Falls back to 'default'.
 *   Returns `undefined` when no rule matches (engine stays put).
 *   Returns `null` when the flow ends (next_node_id is null on matched rule).
 */
export function resolveNextNodeId(
  rules: NextRule[],
  inboundButtonId?: string | null,
  inboundKeyword?: string | null
): string | null | undefined {
  if (inboundButtonId) {
    const rule = rules.find(
      (r) => r.condition === "button_id" && r.match === inboundButtonId
    );
    if (rule) return rule.next_node_id;
  }

  if (inboundKeyword) {
    const kw = inboundKeyword.toLowerCase().trim();
    const rule = rules.find(
      (r) => r.condition === "keyword" && r.match?.toLowerCase() === kw
    );
    if (rule) return rule.next_node_id;
  }

  const defaultRule = rules.find((r) => r.condition === "default");
  if (defaultRule) return defaultRule.next_node_id;

  return undefined;
}

// ── Deps ──────────────────────────────────────────────────────────────────────

export interface FlowEngineDeps {
  dbQuery: DbQuery;
  dbWithTransaction: DbWithTransaction;
  sendWhatsApp: (
    toPhone: string,
    body: string,
    buttons?: FlowButton[],
    media?: { url: string; mime: string },
    lang?: "nl" | "en"
  ) => Promise<string | null>;
  notifySlack?: (message: string) => Promise<void>;
}

// ── Internal helpers ──────────────────────────────────────────────────────────

async function loadNode(
  dbQuery: DbQuery,
  nodeId: string
): Promise<FlowNode | undefined> {
  const { rows } = await dbQuery<Record<string, unknown>>(
    `SELECT n.id, n.flow_id, n.step_order, n.type, n.content_nl, n.content_en,
            n.buttons, n.next_rules, n.delay_seconds, n.media_spoiler_safe,
            m.url AS media_url, m.mime AS media_mime
     FROM whatsapp_flow_nodes n
     LEFT JOIN media_assets m ON m.id = n.media_asset_id
     WHERE n.id = $1`,
    [nodeId]
  );
  return rows[0] as FlowNode | undefined;
}

/**
 * Sends a node's content and logs the send.
 * Returns the node id on success, null when the node produces no send
 * (delay / branch types or missing content).
 */
async function executeNode(
  deps: FlowEngineDeps,
  node: FlowNode,
  state: FlowState,
  toPhone: string,
  lang: "nl" | "en",
  venues: BookingVenues
): Promise<string | null> {
  // Delay and branch nodes drive scheduling / routing — no message sent.
  // Directions nodes are a day-of concept (the sweep resolves their venue
  // link at materialise time); the reply-driven engine has no leg context,
  // so they are skipped here and the editor only offers them on day-of flows.
  if (node.type === "delay" || node.type === "branch" || node.type === "directions") return null;

  const content = lang === "nl" ? node.content_nl : node.content_en;
  if (!content) return null;

  // Surprise-safety check before every send.
  validateNodeSurpriseSafe(node, venues, state.reveal_step);

  // {{token}} substitution (Phase 2) — same vocabulary as the day-of sweep
  // (flow-tokens manifest). Loaded per send, only when the copy uses tokens.
  let body = content;
  if (content.includes("{{")) {
    const params = await loadFlowBodyParams(deps.dbQuery, state.booking_id, lang);
    body = renderFlowNodeBody(content, params).trim();
    if (!body) return null;
    // Tokens can inject venue names the raw check above can't see — run the
    // guardrail again on the rendered body.
    const leaked = checkSurpriseSafe(body, venues, state.reveal_step);
    if (leaked) {
      throw new Error(
        `[flow-engine] Surprise-safety violation: node ${node.id} renders` +
          ` "${leaked}" at reveal_step ${state.reveal_step} — send blocked.`
      );
    }
  }

  // Media spoiler gate (Phase 3): pixels can't be scanned — pre-reveal media
  // requires the admin's spoiler-safe attestation. Text still goes out.
  const media =
    node.media_url && node.media_mime && (state.reveal_step >= 1 || node.media_spoiler_safe)
      ? { url: node.media_url, mime: node.media_mime }
      : undefined;

  const sent = await deps.sendWhatsApp(
    toPhone,
    body,
    node.buttons ?? undefined,
    media,
    lang
  );
  if (sent === null && deps.notifySlack) {
    await deps.notifySlack(
      `[flow-engine] Send failed: node ${node.id} booking ${state.booking_id} phone ${toPhone}`
    );
  }

  // Log the send (append-only) so flow messages surface in the Ops console —
  // both the booking's WhatsApp preview panel and the Conversations tab read
  // whatsapp_messages. user_id + the flow name resolve in SQL; sent_at is set
  // here so the dispatch sweep never re-sends these rows.
  await deps.dbQuery(
    `INSERT INTO whatsapp_messages
       (booking_id, user_id, step_key, body, template_id,
        scheduled_for, sent_at, provider_message_id, delivery_status,
        media_url, media_mime)
     SELECT b.booking_id, b.user_id,
            'flow:' || COALESCE((SELECT f.name FROM whatsapp_flows f WHERE f.id = $2::uuid), 'unknown'),
            $3, $4, now(), now(), $5, $6, $7, $8
       FROM bookings b WHERE b.booking_id = $1`,
    [
      state.booking_id,
      state.flow_id,
      body,
      `flow_node:${node.id}`,
      sent,
      sent ? "sent" : "failed",
      media?.url ?? null,
      media?.mime ?? null,
    ]
  );

  return node.id;
}

// ── Public API ────────────────────────────────────────────────────────────────

export interface StartFlowResult {
  stateId: string;
  sentNodeId: string | null;
}

/**
 * Starts a flow for a booking. Creates a `whatsapp_flow_state` row (idempotent
 * via UNIQUE booking_id+flow_id) and immediately executes the first node.
 * Returns null when the flow has no nodes or a state row already exists.
 */
export async function startFlow(
  deps: FlowEngineDeps,
  params: {
    bookingId: number;
    flowId: string;
    toPhone: string;
    lang: "nl" | "en";
    venues: BookingVenues;
  }
): Promise<StartFlowResult | null> {
  const { dbQuery, dbWithTransaction } = deps;

  // Load first node by step_order.
  const { rows: nodeRows } = await dbQuery<Record<string, unknown>>(
    `SELECT n.id, n.flow_id, n.step_order, n.type, n.content_nl, n.content_en,
            n.buttons, n.next_rules, n.delay_seconds, n.media_spoiler_safe,
            m.url AS media_url, m.mime AS media_mime
     FROM whatsapp_flow_nodes n
     LEFT JOIN media_assets m ON m.id = n.media_asset_id
     WHERE n.flow_id = $1
     ORDER BY n.step_order ASC
     LIMIT 1`,
    [params.flowId]
  );
  const firstNode = nodeRows[0] as FlowNode | undefined;
  if (!firstNode) return null;

  let stateId = "";

  await dbWithTransaction(async (client) => {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO whatsapp_flow_state
         (booking_id, flow_id, from_phone, current_node_id, status, reveal_step)
       VALUES ($1, $2, $3, $4, 'active', 0)
       ON CONFLICT (booking_id, flow_id) DO NOTHING
       RETURNING id`,
      [params.bookingId, params.flowId, params.toPhone, firstNode.id]
    );
    stateId = rows[0]?.id ?? "";
  });

  if (!stateId) return null; // Already existed.

  const state: FlowState = {
    id: stateId,
    booking_id: params.bookingId,
    flow_id: params.flowId,
    from_phone: params.toPhone,
    current_node_id: firstNode.id,
    status: "active",
    reveal_step: 0,
  };

  const sentNodeId = await executeNode(
    deps,
    firstNode,
    state,
    params.toPhone,
    params.lang,
    params.venues
  );

  return { stateId, sentNodeId };
}

export interface AdvanceFlowResult {
  advanced: boolean;
  sentNodeId: string | null;
}

/**
 * Advances the active flow for a booking on receipt of an inbound message.
 * If `flowId` is provided, targets that specific flow; otherwise picks the
 * most recently started active flow for the booking.
 *
 * Resolves the next node via `next_rules`, enforces surprise-safety, sends,
 * and updates `current_node_id`. Marks the state completed when next_node_id
 * resolves to null (end-of-flow sentinel).
 */
export async function advanceFlow(
  deps: FlowEngineDeps,
  params: {
    bookingId: number;
    toPhone: string;
    lang: "nl" | "en";
    venues: BookingVenues;
    flowId?: string | null;
    inboundButtonId?: string | null;
    inboundKeyword?: string | null;
  }
): Promise<AdvanceFlowResult> {
  const { dbQuery, dbWithTransaction } = deps;

  let stateRows: Record<string, unknown>[];
  if (params.flowId) {
    const { rows } = await dbQuery<Record<string, unknown>>(
      `SELECT id, booking_id, flow_id, from_phone, current_node_id, status, reveal_step
       FROM whatsapp_flow_state
       WHERE booking_id = $1 AND status = 'active' AND flow_id = $2
       ORDER BY started_at DESC LIMIT 1`,
      [params.bookingId, params.flowId]
    );
    stateRows = rows;
  } else {
    const { rows } = await dbQuery<Record<string, unknown>>(
      `SELECT id, booking_id, flow_id, from_phone, current_node_id, status, reveal_step
       FROM whatsapp_flow_state
       WHERE booking_id = $1 AND status = 'active'
       ORDER BY started_at DESC LIMIT 1`,
      [params.bookingId]
    );
    stateRows = rows;
  }
  const state = stateRows[0] as FlowState | undefined;
  if (!state || !state.current_node_id) return { advanced: false, sentNodeId: null };

  const currentNode = await loadNode(dbQuery, state.current_node_id);
  if (!currentNode) return { advanced: false, sentNodeId: null };

  const rules = currentNode.next_rules ?? [];
  const nextNodeId = resolveNextNodeId(
    rules,
    params.inboundButtonId,
    params.inboundKeyword
  );

  // No rule matched — engine stays put.
  if (nextNodeId === undefined) return { advanced: false, sentNodeId: null };

  // Flows v2 engagement signals: every successful advance counts; advancing
  // via a button the admin marked sentiment=positive marks the run accepted.
  const acceptedNow =
    params.inboundButtonId != null &&
    (currentNode.buttons ?? []).some(
      (btn) => btn.id === params.inboundButtonId && btn.sentiment === "positive"
    );

  // null = end of flow.
  if (nextNodeId === null) {
    await dbWithTransaction(async (client) => {
      await client.query(
        `UPDATE whatsapp_flow_state
         SET status = 'completed', current_node_id = NULL, updated_at = NOW(),
             advanced_count = advanced_count + 1,
             accepted = accepted OR $2
         WHERE id = $1`,
        [state.id, acceptedNow]
      );
    });
    return { advanced: true, sentNodeId: null };
  }

  const nextNode = await loadNode(dbQuery, nextNodeId);
  if (!nextNode) return { advanced: false, sentNodeId: null };

  const sentNodeId = await executeNode(
    deps,
    nextNode,
    state,
    params.toPhone,
    params.lang,
    params.venues
  );

  await dbWithTransaction(async (client) => {
    await client.query(
      `UPDATE whatsapp_flow_state
       SET current_node_id = $1, updated_at = NOW(),
           advanced_count = advanced_count + 1,
           accepted = accepted OR $3
       WHERE id = $2`,
      [nextNode.id, state.id, acceptedNow]
    );
  });

  return { advanced: true, sentNodeId };
}

/**
 * Bumps the `reveal_step` for an active flow state.
 * Called by the day-of sequence orchestrator after each venue is revealed.
 *   step 1: activity revealed
 *   step 2: restaurant revealed
 */
export async function bumpRevealStep(
  deps: FlowEngineDeps,
  params: { bookingId: number; flowId?: string | null; toStep: 1 | 2 }
): Promise<void> {
  const { dbWithTransaction } = deps;

  await dbWithTransaction(async (client) => {
    if (params.flowId) {
      await client.query(
        `UPDATE whatsapp_flow_state
         SET reveal_step = $1, updated_at = NOW()
         WHERE booking_id = $2 AND status = 'active' AND flow_id = $3`,
        [params.toStep, params.bookingId, params.flowId]
      );
    } else {
      await client.query(
        `UPDATE whatsapp_flow_state
         SET reveal_step = $1, updated_at = NOW()
         WHERE booking_id = $2 AND status = 'active'`,
        [params.toStep, params.bookingId]
      );
    }
  });
}
