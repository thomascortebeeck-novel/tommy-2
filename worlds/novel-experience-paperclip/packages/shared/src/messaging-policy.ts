/**
 * Messaging governance policy — the SINGLE SOURCE OF TRUTH for when Novel
 * Experience is allowed to originate an outbound customer/partner message
 * (email · WhatsApp · SMS · push).
 *
 * WHY THIS EXISTS (operator directive 2026-07-01):
 *   The app and the autonomous build agents must NEVER decide, on their own, to
 *   send an email, a push notification, or start a WhatsApp conversation. A
 *   message may leave the system in only two ways:
 *
 *     1. SYSTEM_EVENT  — a specific, pre-approved lifecycle event fires a
 *                        template-only message (the allowlist below). No agent,
 *                        cron, or model may invent a new one.
 *     2. ADMIN         — a human admin explicitly triggers it (e.g. "email
 *                        audience X", an ad-hoc customer-service reply). Never
 *                        automated, never AI-initiated.
 *
 * TWO CATEGORIES (operator directive 2026-07-01, part 2):
 *   - TRANSACTIONAL / operational: part of the service the user asked for
 *     (welcome, booking confirmation, the whole day-of experience sequence).
 *     ALWAYS allowed — no marketing opt-in required. A user may still mute a
 *     *channel* (e.g. turn WhatsApp off) but not opt out of the service itself.
 *   - MARKETING: broadcasts / promos an admin targets at an audience. Sent ONLY
 *     to users who explicitly opted in (`marketingOptIn === true`), captured at
 *     account creation and editable in the profile.
 *
 * Anything else — re-engagement / win-back / nurture / drip, AI-authored
 * free-form customer text, autonomous push — is FORBIDDEN. This is a hard rail
 * (see docs/messaging-governance.md and the root CLAUDE.md rules). Enforced in
 * code via `assertOutboundAllowed` / `assertAudienceSendAllowed` and guarded by
 * a unit test, so a violation is a red build, not a review miss.
 *
 * Pure + dependency-free so it is unit-testable and importable from API, worker,
 * and tooling alike. Mirrors the locked-contract style of booking-status.ts.
 */

/* ------------------------------- channels -------------------------------- */

/** Every channel a message could go out on. `push` is listed so the policy can
 *  explicitly govern (and currently forbid autonomous) push — not because one
 *  is wired up. */
export const MESSAGE_CHANNELS = ["email", "whatsapp", "sms", "push"] as const;
export type MessageChannel = (typeof MESSAGE_CHANNELS)[number];

/* ------------------------------ categories ------------------------------- */

/**
 * The consent/legal class of a message.
 *  - `transactional`: service/operational message tied to something the user
 *    did (signed up, booked). No marketing opt-in required.
 *  - `marketing`: promotional broadcast to an audience. Requires explicit opt-in.
 */
export const MESSAGE_CATEGORIES = ["transactional", "marketing"] as const;
export type MessageCategory = (typeof MESSAGE_CATEGORIES)[number];

/* ------------------------------ initiators ------------------------------- */

/**
 * WHO is allowed to cause a send.
 *  - `system_event`: an automated, pre-approved lifecycle trigger below. The
 *    system may enqueue it without a human, but ONLY template-only and ONLY for
 *    a trigger on the allowlist.
 *  - `admin`: a human admin, acting in the ops console, explicitly triggers it.
 *
 * There is deliberately NO `agent` / `ai` / `autonomous` initiator: the build
 * agents (CEO, builders, worker code) may never originate a message outside the
 * `system_event` allowlist, and may never author free-form customer text.
 */
export const MESSAGE_INITIATORS = ["system_event", "admin"] as const;
export type MessageInitiator = (typeof MESSAGE_INITIATORS)[number];

/** Who the message goes to — governs which templates/rails apply. */
export type MessageAudience = "customer" | "partner";

/* --------------------------- WhatsApp components -------------------------- */

/** WhatsApp Cloud API message shapes we may enqueue. */
export const WHATSAPP_MESSAGE_TYPES = ["text", "template", "interactive"] as const;
export type WhatsAppMessageType = (typeof WHATSAPP_MESSAGE_TYPES)[number];

/**
 * Interactive component kinds used in the day-of experience sequence.
 *  - `reply_buttons`: quick-reply buttons, e.g. "Play a game? Yes / No".
 *  - `list`: a picker list.
 *  - `cta_url`: a call-to-action URL button, e.g. "Open directions" (a maps link).
 *  - `location`: a shared location pin (map directions to the next stop).
 */
export const WHATSAPP_INTERACTIVE_KINDS = [
  "reply_buttons",
  "list",
  "cta_url",
  "location",
] as const;
export type WhatsAppInteractiveKind = (typeof WHATSAPP_INTERACTIVE_KINDS)[number];

export interface WhatsAppComponentHint {
  readonly type: WhatsAppMessageType;
  /** Present when `type === "interactive"`. */
  readonly interactive?: WhatsAppInteractiveKind;
}

/* ------------------- automated (system_event) triggers ------------------- */

/**
 * The COMPLETE set of lifecycle events that may originate an automated,
 * template-only message. Adding a value here is a governance change: it needs
 * the same operator sign-off as any §15 locked decision.
 *
 * The `day_of_*` block is the day-of EXPERIENCE SEQUENCE — an ordered series of
 * messages fired against each booking's activity/restaurant schedule (not one
 * blast). See AUTOMATED_MESSAGE_ALLOWLIST for the ordering (`sequenceStep`).
 */
export const OUTBOUND_TRIGGERS = [
  /** New account created → welcome email. */
  "account_created",
  /** Signup needs its address confirmed → branded verification email.
   *  Operator-approved 2026-07-16 (NOVA-316). Transactional, email only:
   *  it carries no marketing content and must reach the user regardless of
   *  marketing_opt_in. Not admin-authored — the body is a seeded template and
   *  the CTA link is minted per-user by Firebase Admin. */
  "email_verification",
  /** Booking placed (enters `queued`) → "we've got your request" email. */
  "booking_created",
  /** Admin approves the booking (approved → planning underway) → WhatsApp.
   *  Operator-approved 2026-07-08: "a text should be sent once approved". */
  "booking_approved",
  /** Booking reaches `confirmed` (all activity/restaurant slots confirmed) → email. */
  "booking_confirmed",
  /** Booking reaches `confirmed` → FIRST WhatsApp message to the couple. */
  "booking_confirmed_whatsapp",
  /** Payment completed via Stripe checkout → receipt/confirmation email.
   *  Operator-approved 2026-07-10 (marketing email core spec §3.5). Fires
   *  from the Stripe webhook handler; template-only, email only. */
  "payment_succeeded",
  /** Booking reaches `confirmed` → start admin-authored `booking_confirmed`
   *  WhatsApp flows (e.g. the couple-challenge game offer). Operator-approved
   *  2026-07-08: node content is admin-authored (NOVA-299 flow engine), the
   *  first node is typically a Yes/No offer — nothing continues without the
   *  couple's explicit button reply. */
  "flow_booking_confirmed",
  /** Flows v2: a node of the booking's admin-authored day-of flow (custom
   *  template or theme flow), anchored to a segment of the evening's computed
   *  timeline. Node content only — never free-form. */
  "dayof_flow",
  /** Flows v2: a matched/pinned game starting for a booking's game slot
   *  (day-of sweep) — first node of a kind='game' flow. */
  "flow_game_start",
  /** A slot could not be confirmed → apologetic notice (already template-only). */
  "booking_declined",
  /** Pre-start reminder in the lead window before the evening (day-of ± lead). */
  "day_of_reminder",
  /** T-24h essentials (spec H4, 2026-07-23): ONE venue-anonymous message with
   *  dress code / practical must-knows / min age, 24h before start. Push +
   *  email + WhatsApp (the Meta `essentials_24h` utility template was approved
   *  2026-07-24; its quick-reply button opens the 24h service window). */
  "essentials_24h",
  // ── Day-of experience sequence (ordered; scheduled off booking_slots) ──
  /** Start of the day → reveal + day plan + directions to the FIRST location. */
  "day_of_reveal",
  /** After the activity → restaurant instructions + directions + a local
   *  fun/historical fact for where they are. */
  "dayof_post_activity",
  /** Interstitial venue fun/historical fact per the booking's dayof_plan
   *  (J6, spec D7). Capped at 3 per position; template-only. */
  "dayof_fun_fact",
  /** At dinner → interactive "want to play a game? Yes / No" offer. */
  "dayof_dinner_game_offer",
  /** On a "Yes" button reply → the interactive game itself. */
  "dayof_dinner_game",
  /** On a "No" button reply → close the game offer politely. */
  "dayof_dinner_game_decline",
  // ── Post-experience feedback (ordered 1–5 quick-reply asks) ─────────────
  /** After the evening → rate the ACTIVITY (only asked if the booking had one). */
  "dayof_feedback_activity",
  /** After the evening → rate the RESTAURANT (only asked if the booking had one). */
  "dayof_feedback_restaurant",
  /** After the evening → rate the overall NOVEL EXPERIENCE (always asked). This
   *  score measures how good the engagement was and is attributed to the content
   *  items the couple received (content-engine rule d). */
  "dayof_feedback_overall",
  /** Ops: availability request to a partner venue. Admin-initiated. */
  "partner_outreach",
  // ── NOVA-300: opt-in engagement tracks (WhatsApp interactive) ─────────────
  /** Couples game — first message: branch selection (new flame / long-time pair). */
  "engagement_game_branch",
  /** Couples game — each of the 21 questions, sent on button reply. */
  "engagement_game_question",
  /** On-the-way route tip — sent proactively during the route to the activity. */
  "engagement_route_tip",
  /** 'Did you pass…' Antwerp landmark fact — sent proactively during the evening. */
  "engagement_landmark_fact",
] as const;
export type OutboundTrigger = (typeof OUTBOUND_TRIGGERS)[number];

/* ------------------------------ allowlist -------------------------------- */

export interface AllowedOutbound {
  readonly trigger: OutboundTrigger;
  readonly channel: MessageChannel;
  readonly category: MessageCategory;
  readonly initiator: MessageInitiator;
  readonly audience: MessageAudience;
  /** Canonical template id (customer/partner sends are ALWAYS template-only). */
  readonly templateId: string;
  /** Human-readable "what fires this". */
  readonly when: string;
  /** For WhatsApp sends: the component shape (buttons / map / plain). */
  readonly whatsapp?: WhatsAppComponentHint;
  /** For the ordered day-of experience sequence: 1-based step index. */
  readonly sequenceStep?: number;
  /** True when the message only fires in response to a user's inbound reply
   *  (e.g. the game after a "Yes" button) rather than on a schedule. */
  readonly replyGated?: boolean;
}

/**
 * THE ALLOWLIST. Every automated outbound the system may originate lives here,
 * one row per (trigger, channel). Nothing else is permitted. EVERY row is
 * `transactional` — there is no automated marketing send; marketing exists ONLY
 * as the admin `audience_broadcast` action, gated on per-user opt-in.
 */
export const AUTOMATED_MESSAGE_ALLOWLIST: readonly AllowedOutbound[] = [
  // ── Customer lifecycle (operator-approved, 2026-07-01) ──────────────────
  {
    trigger: "account_created",
    channel: "email",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "user_welcome_email",
    when: "A new account is created.",
  },
  {
    trigger: "booking_created",
    channel: "email",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "user_booking_received_email",
    when: "A booking is placed (booking enters `queued`).",
  },
  {
    // Operator-approved 2026-07-08. Fires exactly once per booking (step_key
    // guard in the worker) when an admin approves it in the Ops console.
    trigger: "booking_approved",
    channel: "whatsapp",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "user_booking_approved",
    when: "An admin approves the booking — tell the couple planning is underway.",
    whatsapp: { type: "template" },
  },
  {
    trigger: "booking_confirmed",
    channel: "email",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "user_booking_confirmed_email",
    when: "Booking reaches `confirmed` — every slot confirmed by its partner.",
  },
  {
    trigger: "booking_confirmed_whatsapp",
    channel: "whatsapp",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "user_booking_confirmed",
    when: "Booking reaches `confirmed` — the first WhatsApp message to the couple.",
    whatsapp: { type: "template" },
  },
  {
    // Operator-approved 2026-07-10 (marketing email core design spec,
    // docs/superpowers/specs/2026-07-10-marketing-email-core-design.md §3.5).
    // Fires from the Stripe webhook handler after a successful checkout payment.
    trigger: "payment_succeeded",
    channel: "email",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "user_payment_succeeded_email",
    when: "Payment completed via Stripe checkout — receipt/confirmation email.",
  },
  // ── Web push Phase 3 (NOVA-313): the four lifecycle triggers mirrored onto
  //    the `push` channel, one row per email sibling above. Transactional,
  //    template-only, opt-in gated at send time on user_channel_prefs.push_enabled. ─
  {
    trigger: "account_created",
    channel: "push",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "user_welcome_push",
    when: "A new account is created (mirrors the email trigger; operator-approved 2026-07-12, web push Phase 3).",
  },
  {
    trigger: "booking_created",
    channel: "push",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "user_booking_received_push",
    when: "A booking is placed (booking enters `queued`) (mirrors the email trigger; operator-approved 2026-07-12, web push Phase 3).",
  },
  {
    trigger: "booking_confirmed",
    channel: "push",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "user_booking_confirmed_push",
    when: "Booking reaches `confirmed` — every slot confirmed by its partner (mirrors the email trigger; operator-approved 2026-07-12, web push Phase 3).",
  },
  {
    trigger: "payment_succeeded",
    channel: "push",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "user_payment_succeeded_push",
    when: "Payment completed via Stripe checkout — receipt/confirmation (mirrors the email trigger; operator-approved 2026-07-12, web push Phase 3).",
  },
  // ── T-24h essentials (spec H4, 2026-07-23): transactional per the H1 rule
  //    (always sent, no pref gate). Venue-anonymous. Fired by the first dayof
  //    sweep at/after start-24h; idempotent via dedupe_key (push/email) and a
  //    step_key existence guard (whatsapp). The whatsapp row landed 2026-07-24
  //    when Meta approved the `essentials_24h` utility template (nl + en_US) —
  //    a business-initiated send outside the 24h service window MUST be a
  //    template, and its quick-reply button tap opens the window that then
  //    covers the whole experience day. ──
  {
    trigger: "essentials_24h",
    channel: "push",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "user_essentials_24h_push",
    when: "First dayof sweep at/after T-24h for a confirmed booking (spec H4).",
  },
  {
    trigger: "essentials_24h",
    channel: "email",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "user_essentials_24h_email",
    when: "Same instant as the push row — one essentials send per booking per channel (spec H4).",
  },
  {
    trigger: "essentials_24h",
    channel: "whatsapp",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "essentials_24h",
    when: "Same sweep instant — Meta utility template `essentials_24h` (approved 2026-07-24); the button tap opens the 24h service window for the experience day.",
    whatsapp: { type: "template" },
  },
  {
    // Operator-approved 2026-07-08. The "template" here is an admin-authored
    // flow node (NOVA-299 engine, surprise-safety guarded); progression past
    // the first node is reply-gated on the couple's button press.
    trigger: "flow_booking_confirmed",
    channel: "whatsapp",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "whatsapp_flow_node",
    when: "Booking reaches `confirmed` — start active admin-authored booking_confirmed flows (e.g. the couple challenge offer).",
    whatsapp: { type: "interactive", interactive: "reply_buttons" },
    replyGated: false,
  },
  // ── Flows v2 (2026-07-09): admin-authored day-of flows + game starts ────
  {
    trigger: "dayof_flow",
    channel: "whatsapp",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "whatsapp_flow_node",
    when: "Day-of sweep materialises a node of the booking's day-of flow (custom template or theme flow) at its segment-anchored time.",
    whatsapp: { type: "text" },
    replyGated: false,
  },
  {
    trigger: "flow_game_start",
    channel: "whatsapp",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "whatsapp_flow_node",
    when: "A game slot of the booking's day-of flow resolves (matched or pinned) — the game flow's first node is sent.",
    whatsapp: { type: "interactive", interactive: "reply_buttons" },
    replyGated: false,
  },
  // ── Day-of experience sequence (ordered, transactional, WhatsApp) ───────
  {
    trigger: "day_of_reveal",
    channel: "whatsapp",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "user_dayof_whatsapp",
    when: "Start of the day — reveal + the day's plan + directions to the first location.",
    whatsapp: { type: "interactive", interactive: "cta_url" },
    sequenceStep: 1,
  },
  {
    trigger: "dayof_post_activity",
    channel: "whatsapp",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "user_dayof_post_activity",
    when: "After the activity — restaurant instructions + directions + a local fun/historical fact.",
    whatsapp: { type: "interactive", interactive: "cta_url" },
    sequenceStep: 2,
  },
  {
    // J6 (spec D7): standalone venue fun-fact interstitial, scheduled per the
    // booking's admin-editable dayof_plan. Deliberately has NO sequenceStep —
    // its position varies per plan; the fixed 4-step spine stays authoritative
    // in dayOfSequence(). Capped at DAYOF_MAX_INTERSTITIALS_PER_POSITION (3).
    trigger: "dayof_fun_fact",
    channel: "whatsapp",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "user_dayof_fun_fact",
    when: "Day-of interstitial: a venue fun/historical fact per the booking's dayof_plan (max 3 per position).",
    whatsapp: { type: "text" },
  },
  {
    trigger: "dayof_dinner_game_offer",
    channel: "whatsapp",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "user_dayof_game_offer",
    when: "At dinner — offer an interactive game with Yes/No quick-reply buttons.",
    whatsapp: { type: "interactive", interactive: "reply_buttons" },
    sequenceStep: 3,
  },
  {
    trigger: "dayof_dinner_game",
    channel: "whatsapp",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "user_dayof_game",
    when: 'On a "Yes" button reply at dinner — send the interactive game.',
    whatsapp: { type: "interactive", interactive: "reply_buttons" },
    sequenceStep: 4,
    replyGated: true,
  },
  {
    trigger: "dayof_dinner_game_decline",
    channel: "whatsapp",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "user_dayof_game_decline",
    when: 'On a "No" button reply at dinner — close the game offer politely.',
    whatsapp: { type: "text" },
    replyGated: true,
  },
  // ── Post-experience feedback (transactional, WhatsApp 1–5 quick-reply) ──
  {
    trigger: "dayof_feedback_activity",
    channel: "whatsapp",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "user_feedback_activity",
    when: "After the evening — 1–5 score for the activity (only if the booking had an activity).",
    whatsapp: { type: "interactive", interactive: "reply_buttons" },
  },
  {
    trigger: "dayof_feedback_restaurant",
    channel: "whatsapp",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "user_feedback_restaurant",
    when: "After the evening — 1–5 score for the restaurant (only if the booking had a restaurant).",
    whatsapp: { type: "interactive", interactive: "reply_buttons" },
  },
  {
    trigger: "dayof_feedback_overall",
    channel: "whatsapp",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "user_feedback_overall",
    when: "After the evening — 1–5 score for the overall Novel Experience (always). Attributed to the content items the couple received.",
    whatsapp: { type: "interactive", interactive: "reply_buttons" },
  },
  // ── Operational (pre-existing, equally event-bound + template-only) ─────
  {
    trigger: "day_of_reminder",
    channel: "whatsapp",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "user_dayof_reminder",
    when: "Lead window before the evening (pre-start reminder, logged once).",
    whatsapp: { type: "template" },
  },
  {
    trigger: "booking_declined",
    channel: "whatsapp",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "user_booking_declined",
    when: "A venue could not be confirmed for the booking.",
    whatsapp: { type: "template" },
  },
  {
    trigger: "partner_outreach",
    channel: "whatsapp",
    category: "transactional",
    initiator: "admin",
    audience: "partner",
    templateId: "partner_outreach_whatsapp",
    when: "Admin advances an approved booking to request availability.",
    whatsapp: { type: "template" },
  },
  {
    trigger: "partner_outreach",
    channel: "email",
    category: "transactional",
    initiator: "admin",
    audience: "partner",
    templateId: "partner_outreach_email",
    when: "Admin advances an approved booking to request availability (email backup).",
  },
  // ── NOVA-300: opt-in engagement tracks (WhatsApp interactive, transactional) ─
  {
    trigger: "engagement_game_branch",
    channel: "whatsapp",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "engagement_game_branch",
    when: "Couples game — opening message asking whether they are a new flame or long-time pair. Sent once, respects whatsapp_enabled + couples_game category pref.",
    whatsapp: { type: "interactive", interactive: "reply_buttons" },
  },
  {
    trigger: "engagement_game_question",
    channel: "whatsapp",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "engagement_game_question",
    when: "Couples game — each of the 21 questions, sent on button reply after branch selection or previous question. Reply-gated.",
    whatsapp: { type: "interactive", interactive: "reply_buttons" },
    replyGated: true,
  },
  {
    trigger: "engagement_route_tip",
    channel: "whatsapp",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "engagement_route_tip",
    when: "On-the-way route tip — sent proactively while the couple travels to the first location. Includes [Mute]/[Keep] toggle.",
    whatsapp: { type: "interactive", interactive: "reply_buttons" },
  },
  {
    trigger: "engagement_landmark_fact",
    channel: "whatsapp",
    category: "transactional",
    initiator: "system_event",
    audience: "customer",
    templateId: "engagement_landmark_fact",
    when: "'Did you pass…' — a local Antwerp landmark fact sent during the evening. Includes [Mute]/[Keep] toggle.",
    whatsapp: { type: "interactive", interactive: "reply_buttons" },
  },
] as const;

/* ------------------------- admin-only, never auto ------------------------ */

export interface AdminAction {
  readonly action: string;
  readonly category: MessageCategory;
  /** True → send only to recipients with an explicit marketing opt-in. */
  readonly requiresMarketingConsent: boolean;
  readonly note: string;
}

/**
 * Actions a HUMAN ADMIN may trigger by hand. Never automated, never AI-initiated.
 */
export const ADMIN_ONLY_ACTIONS: readonly AdminAction[] = [
  {
    action: "audience_broadcast",
    category: "marketing",
    requiresMarketingConsent: true,
    note:
      "Email/message an audience segment. The admin composes and triggers it; " +
      "recipients are filtered to marketingOptIn === true. The AI must not author, " +
      "schedule, or fire it.",
  },
  {
    // Operator 2026-08-07. Categorised MARKETING because the recipient is not a
    // partner yet: this is unsolicited B2B promotion, not service mail. It lives
    // HERE and not in AUTOMATED_MESSAGE_ALLOWLIST because that list is
    // transactional-only by a guarded invariant — automated marketing stays
    // forbidden, and this is a human pressing send, one venue at a time.
    //
    // requiresMarketingConsent is FALSE because a venue is not a user and has no
    // marketingOptIn flag to check. The opt-out obligation that marketing
    // carries is met by `outreach_suppressions` instead: a decline, bounce or
    // complaint permanently blocks that address, the copy always carries an
    // explicit opt-out line, and drafting re-checks the list so a suppressed
    // address never reaches the queue.
    action: "partner_pitch",
    category: "marketing",
    requiresMarketingConsent: false,
    note:
      "Partnership pitch to a DISCOVERED venue, before it is published. The admin " +
      "reviews each draft and presses send (or sends it from their own mailbox); " +
      "the AI drafts from a fixed template but never dispatches. Suppression list " +
      "is the opt-out gate. Max 25 per dispatch.",
  },
  {
    action: "cs_reply",
    category: "transactional",
    requiresMarketingConsent: false,
    note:
      "Ad-hoc customer-service reply on an open thread. Free-form only inside the " +
      "24h WhatsApp service window and only when a human admin sends it; outside the " +
      "window it is template-only.",
  },
  {
    // Operator-approved 2026-07-08: an admin manually starts an admin-authored
    // WhatsApp flow (game/conversation) on a specific booking from the Ops
    // console. Content is flow-node copy (never free-form AI text); the flow
    // engine's surprise-safety guardrail checks every node before send.
    action: "start_flow",
    category: "transactional",
    requiresMarketingConsent: false,
    note:
      "Start an admin-authored WhatsApp flow (e.g. a couple-challenge game) on a " +
      "chosen booking. Admin-triggered only; node content is admin-authored and " +
      "surprise-safety guarded by the flow engine.",
  },
] as const;
export type AdminOnlyAction = (typeof ADMIN_ONLY_ACTIONS)[number]["action"];

/* ------------------------------ consent ---------------------------------- */

/** The consent Novel Experience holds for a user (captured at signup, editable
 *  in the profile). `termsAcceptedAt` is required to hold an account. */
export interface UserConsent {
  /** T&C acceptance timestamp (ISO or Date). Null = not yet accepted. */
  termsAcceptedAt: Date | string | null;
  /** Version of the T&C the user accepted (for re-consent when terms change). */
  termsVersion?: string | null;
  /** Explicit opt-in for MARKETING communication. Defaults to false. */
  marketingOptIn: boolean;
  /** When `marketingOptIn` was last changed. Null = never explicitly set. */
  marketingOptInAt?: Date | string | null;
}

/** True once the user has accepted the current Terms & Conditions. */
export function hasAcceptedTerms(consent: Pick<UserConsent, "termsAcceptedAt">): boolean {
  return consent.termsAcceptedAt != null && consent.termsAcceptedAt !== "";
}

/**
 * May we send a message of `category` to a user with this consent?
 *  - transactional: always yes (it's the service they asked for).
 *  - marketing: only if they explicitly opted in.
 * (Channel availability — e.g. WhatsApp muted — is a SEPARATE gate; see
 *  user_channel_prefs. This function governs consent, not channel reachability.)
 */
export function canSendCategoryToUser(
  category: MessageCategory,
  consent: Pick<UserConsent, "marketingOptIn">,
): boolean {
  if (category === "transactional") return true;
  return consent.marketingOptIn === true;
}

/* ------------------------------ predicates ------------------------------- */

/** The allowed row for a (trigger, channel), or undefined if not allowlisted. */
export function findAllowedOutbound(
  trigger: string,
  channel: string,
): AllowedOutbound | undefined {
  return AUTOMATED_MESSAGE_ALLOWLIST.find(
    (a) => a.trigger === trigger && a.channel === channel,
  );
}

/** True iff an automated message on (trigger, channel) is permitted at all. */
export function isOutboundAllowed(trigger: string, channel: string): boolean {
  return findAllowedOutbound(trigger, channel) !== undefined;
}

/** The ordered day-of experience sequence (steps sorted). */
export function dayOfSequence(): readonly AllowedOutbound[] {
  return AUTOMATED_MESSAGE_ALLOWLIST.filter((a) => a.sequenceStep != null).slice().sort(
    (a, b) => (a.sequenceStep ?? 0) - (b.sequenceStep ?? 0),
  );
}

/** The post-experience feedback asks (each a WhatsApp 1–5 quick-reply), in order. */
export const FEEDBACK_TRIGGERS = [
  "dayof_feedback_activity",
  "dayof_feedback_restaurant",
  "dayof_feedback_overall",
] as const satisfies readonly OutboundTrigger[];

/**
 * Which feedback asks fire for a booking (operator directive 2026-07-01). The
 * overall Novel Experience score is ALWAYS asked; the activity/restaurant scores
 * are asked only when the booking actually included that slot ("only ask both if
 * both were there"). The overall score is the engagement signal attributed to the
 * booking's delivered content items (see content-engine `attributeExperienceScoreToContent`).
 */
export function feedbackAsksForBooking(opts: {
  hadActivity: boolean;
  hadRestaurant: boolean;
}): OutboundTrigger[] {
  const asks: OutboundTrigger[] = [];
  if (opts.hadActivity) asks.push("dayof_feedback_activity");
  if (opts.hadRestaurant) asks.push("dayof_feedback_restaurant");
  asks.push("dayof_feedback_overall");
  return asks;
}

export interface AssertOutboundInput {
  trigger: string;
  channel: string;
  /** Optional: the template being used — checked against the allowlisted one. */
  templateId?: string;
  /** Optional: whether the body is free-form (non-template). Customer/partner
   *  automated sends must always be template-only, so `true` here is rejected. */
  freeform?: boolean;
}

/**
 * Enforce the policy at an enqueue/send site. Throws when the message is not on
 * the allowlist, when a mismatched template is used, or when a system_event
 * send is free-form. Call this immediately before writing any outbound row so an
 * un-governed send can never be persisted. Returns the allowlist row so callers
 * can read its category / whatsapp component hint.
 */
export function assertOutboundAllowed(input: AssertOutboundInput): AllowedOutbound {
  const allowed = findAllowedOutbound(input.trigger, input.channel);
  if (!allowed) {
    throw new Error(
      `Messaging policy violation: no automated ${input.channel} send is permitted for ` +
        `trigger "${input.trigger}". Only the AUTOMATED_MESSAGE_ALLOWLIST triggers may ` +
        `originate a message; anything else is admin-only (see docs/messaging-governance.md).`,
    );
  }
  if (input.freeform) {
    throw new Error(
      `Messaging policy violation: automated ${input.channel} send for "${input.trigger}" ` +
        `must be template-only (template "${allowed.templateId}"), never free-form.`,
    );
  }
  if (input.templateId && input.templateId !== allowed.templateId) {
    throw new Error(
      `Messaging policy violation: trigger "${input.trigger}" on ${input.channel} must use ` +
        `template "${allowed.templateId}", got "${input.templateId}".`,
    );
  }
  return allowed;
}

/**
 * Enforce the marketing-consent gate at an audience/broadcast send site. Throws
 * when a marketing message would go to a recipient who has not opted in. Call it
 * per-recipient (or filter the audience by it) before any broadcast.
 */
export function assertAudienceSendAllowed(
  category: MessageCategory,
  recipient: Pick<UserConsent, "marketingOptIn">,
): void {
  if (!canSendCategoryToUser(category, recipient)) {
    throw new Error(
      `Messaging policy violation: ${category} audience send to a user without marketing ` +
        `opt-in. Marketing goes only to marketingOptIn === true (see docs/messaging-governance.md).`,
    );
  }
}

/* ----------- transactional category enforcement (NOVA-3866) ------------- */

/**
 * Channel-category keys (stored in user_channel_category_prefs.category) that
 * correspond to TRANSACTIONAL service messages. Users may mute the WhatsApp
 * channel at the top level (user_channel_prefs.whatsapp_enabled) but must never
 * be able to opt out of individual transactional categories — that would silently
 * block booking confirmations and day-of instructions (the service they paid for).
 *
 * Enforce at write time with assertCategoryOptInAllowed(); query at check time
 * with isTransactionalCategory().
 */
export const TRANSACTIONAL_CATEGORY_KEYS = [
  "booking_confirmation",
  "day_of_reminder",
  "day_of_reveal",
  "dayof_post_activity",
  "dayof_dinner_game_offer",
  "dayof_dinner_game",
] as const;
export type TransactionalCategoryKey = (typeof TRANSACTIONAL_CATEGORY_KEYS)[number];

/** True when `category` is a transactional, non-opt-out-able service message category. */
export function isTransactionalCategory(category: string): boolean {
  return (TRANSACTIONAL_CATEGORY_KEYS as readonly string[]).includes(category);
}

/**
 * Enforce at any write site that sets user_channel_category_prefs.opted_in.
 * Throws when a caller attempts to opt a user OUT of a transactional category.
 * Transactional messages are the core service — they are not opt-out-able on a
 * per-category basis. The only legitimate opt-out surfaces are the top-level
 * whatsapp_enabled channel gate and the marketing_opt_in flag.
 */
export function assertCategoryOptInAllowed(category: string, optedIn: boolean): void {
  if (!optedIn && isTransactionalCategory(category)) {
    throw new Error(
      `Consent policy violation: cannot opt out of transactional category "${category}". ` +
        `Transactional service messages (booking_confirmation, day_of_*) are not opt-out-able ` +
        `on a per-category basis. Only the top-level whatsapp_enabled channel gate and ` +
        `marketing_opt_in are user-controllable (see docs/messaging-governance.md).`,
    );
  }
}

/**
 * Enforce the admin-only action rail at a human-admin send site. Throws if `action`
 * is not an ADMIN_ONLY_ACTION. For `cs_reply`, free-form content is permitted ONLY
 * inside the 24-hour WhatsApp service window; outside it the reply must be template-only.
 * Codifies in the policy (not just the route) the one legitimately-free-form customer
 * send path, so it is guarded by a test rather than living only in a handler.
 */
export function assertAdminActionAllowed(
  action: string,
  opts?: { freeform?: boolean; withinServiceWindow?: boolean },
): AdminAction {
  const found = ADMIN_ONLY_ACTIONS.find((a) => a.action === action);
  if (!found) {
    throw new Error(
      `Messaging policy violation: "${action}" is not an admin-only action. Only ` +
        `${ADMIN_ONLY_ACTIONS.map((a) => a.action).join(", ")} may be admin-triggered ` +
        `(see docs/messaging-governance.md).`,
    );
  }
  if (action === "cs_reply" && opts?.freeform === true && opts?.withinServiceWindow === false) {
    throw new Error(
      `Messaging policy violation: free-form cs_reply outside the 24h WhatsApp service ` +
        `window — outside the window a reply must be template-only.`,
    );
  }
  return found;
}

/** A one-paragraph statement of the rule, for surfacing to agents/tooling. */
export const MESSAGING_GOVERNANCE_SUMMARY =
  "Novel Experience never autonomously decides to send email, push, or start a " +
  "WhatsApp conversation. Outbound originates ONLY from (1) a pre-approved lifecycle " +
  "event in AUTOMATED_MESSAGE_ALLOWLIST (all TRANSACTIONAL, template-only) or (2) an " +
  "explicit human-admin action. Transactional/service messages (welcome, booking " +
  "confirmation, the day-of experience sequence) need no opt-in; MARKETING broadcasts " +
  "go only to users who opted in (captured at signup, editable in profile). No nurture / " +
  "re-engagement / drip and no AI-authored free-form customer text — ever.";
