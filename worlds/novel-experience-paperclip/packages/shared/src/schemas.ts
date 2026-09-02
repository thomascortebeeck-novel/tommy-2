/**
 * Zod schemas + inferred types for every API boundary (PRD §7.3, §12).
 * Imported by API, worker, and web so the contract is single-sourced.
 */
import { z } from "zod";
import {
  OCCASIONS,
  EXPERIENCE_THEMES,
  DAYOF_SEGMENTS,
  GAME_TIMING_TAGS,
  DAYOF_MAX_BLOCKS_PER_SEGMENT,
} from "./constants";
import { SUGGESTION_STATUSES } from "./suggestion-status";
import { PARTNERSHIP_STATUSES } from "./partnership-status";
import {
  EXPOSURE_TAGS,
  DIETARY_OPTIONS,
  ALLERGY_OPTIONS,
} from "./restriction-taxonomy";

/* ----------------------------- enums ----------------------------- */
/** NOVA-16 taxonomy — sourced from constants so DB seed + API agree. */
export const Occasion = z.enum(OCCASIONS);
export type Occasion = z.infer<typeof Occasion>;

export const ExperienceTheme = z.enum(EXPERIENCE_THEMES);
export type ExperienceTheme = z.infer<typeof ExperienceTheme>;

export const BookingType = z.enum(["single", "multi", "themed"]);
export type BookingType = z.infer<typeof BookingType>;

/** 30-min start windows, 14:00–22:00 (operator 2026-07-22 — was 19/20/21).
 *  DB start_time_pref is free TEXT and the worker parses any HH:MM, so this
 *  enum is the single source of truth for the allowed set. */
export const StartTimePref = z.enum([
  "14:00", "14:30", "15:00", "15:30", "16:00", "16:30", "17:00", "17:30",
  "18:00", "18:30", "19:00", "19:30", "20:00", "20:30", "21:00", "21:30",
  "22:00",
]);
export type StartTimePref = z.infer<typeof StartTimePref>;

/** Who the evening is for (operator 2026-07-22). Drives day-of comm-flow
 *  selection (couple = universal fallback set; see whatsapp_flows.audience_type). */
export const AudienceType = z.enum(["couple", "friends", "colleagues"]);
export type AudienceType = z.infer<typeof AudienceType>;

export const TravelMode = z.enum(["car", "public", "walk", "bike"]);
export type TravelMode = z.infer<typeof TravelMode>;

export const SlotType = z.enum(["activity", "restaurant"]);
export type SlotType = z.infer<typeof SlotType>;

export const MoreOrLess = z.enum(["more", "less", "same"]);
export type MoreOrLess = z.infer<typeof MoreOrLess>;

export const Language = z.enum(["nl", "en"]);
export type Language = z.infer<typeof Language>;

/* ------------------------- taste / quiz -------------------------- */
const axis = z.number().min(-1).max(1);

/** 5 preference axes in [-1,1] (PRD §FR-QUIZ-1). */
export const TasteAxes = z.object({
  active_calm: axis,
  handson_spectator: axis,
  novelty_comfort: axis,
  heady_sensory: axis,
  lively_intimate: axis
});
export type TasteAxes = z.infer<typeof TasteAxes>;

/** category → weight in [0,1] (PRD §FR-QUIZ-2). */
export const CategoryVector = z.record(z.string(), z.number().min(0).max(1));
export type CategoryVector = z.infer<typeof CategoryVector>;

export const QuizSubmission = z.object({
  axes: TasteAxes,
  categoryVector: CategoryVector,
  restrictions: z.array(z.string()).default([]),
  cuisineBlocklist: z.array(z.string()).default([]),
  /** Accessibility needs captured in the quiz (e.g. wheelchair, step_free).
   *  Stored on the user profile and fed as hard constraints into venue matching. */
  accessibilityNeeds: z.array(z.string()).default([]),
  /** Preferred occasion + themed-experience vibes (NOVA-16). Stored on the
   *  taste profile to pre-fill bookings; matching weights themes per booking. */
  occasion: Occasion.optional(),
  themePreferences: z.array(ExperienceTheme).default([])
});
export type QuizSubmission = z.infer<typeof QuizSubmission>;

/* --------------------------- browse ------------------------------ */
export const BrowseQuery = z.object({
  budgetTier: z.coerce.number().int().min(1).max(4).optional(),
  maxDistanceKm: z.coerce.number().positive().max(100).optional(),
  type: BookingType.optional(),
  /** UI locale — selects which description language is returned. Defaults to "nl". */
  locale: Language.default("nl"),
  /** Offset-based cursor for pagination (0 = first page). */
  cursor: z.coerce.number().int().min(0).default(0),
  /** Page size — max 200 items per request. */
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type BrowseQuery = z.infer<typeof BrowseQuery>;

/* --------------------------- booking ----------------------------- */
/** A custom-evening slot. `chosenCategory` narrows the pool (an activity
 *  category such as "adventure"/"art", or a restaurant food type such as
 *  "italian"); absent = "surprise me" — the full mystery pool. */
export const BookingSlotInput = z.object({
  slotType: SlotType,
  chosenCategory: z.string().min(1).max(100).optional()
});
export type BookingSlotInput = z.infer<typeof BookingSlotInput>;

/** J2 (spec D2): the visitor picked this exact venue on a public detail page
 *  before booking. The worker match task pins an ELIGIBLE preferred entity at
 *  rank 1 (breakdown.pinned=true, real score, no faked bonus); an ineligible
 *  one silently falls back to normal ranking. */
export const PreferredEntity = z.object({
  slotType: SlotType,
  entityId: z.number().int().positive()
});
export type PreferredEntity = z.infer<typeof PreferredEntity>;

/** YYYY-MM-DD. Lead-time (>=5 days) and Fri/Sat checks happen in the route
 *  where "now" is available; here we only validate shape. */
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD");

export const BookingCreate = z
  .object({
    type: BookingType,
    groupSize: z.number().int().min(2).max(6),
    budgetTier: z.number().int().min(1).max(4),
    date: isoDate,
    startTimePref: StartTimePref,
    /** Who the evening is for (operator 2026-07-22). Selects the day-of comm
     *  flow (audience × shape); couple is the default so older clients that
     *  omit it keep working and map onto the fallback flow set. */
    audienceType: AudienceType.default("couple"),
    occasionId: z.number().int().positive().optional(),
    /** NOVA-16: occasion slug persisted on the booking so matching can weight
     *  experiences toward fitting vibes. (The free-floating themed-vibes tags
     *  were removed 2026-07-08 — per-slot chosenCategory and theme presets are
     *  the steering mechanisms now.) */
    occasion: Occasion.optional(),
    language: Language.default("nl"),
    /** City scope (spec H2, 2026-07-23): Antwerp-only launch — the enum widens
     *  when city #2 arrives. Additive bookings.city column, default 'antwerp'. */
    city: z.enum(["antwerp"]).default("antwerp"),
    accessibilityNeeds: z.array(z.string()).default([]),
    notes: z.string().max(2000).optional(),
    maxDistanceKm: z.number().positive().max(100),
    travelMode: TravelMode,
    /** Theme evenings: the picked themed_experiences preset. The server derives
     *  both slots (activity + restaurant) from the preset — clients send no
     *  slots for type "themed". */
    themeId: z.number().int().positive().optional(),
    /** NOVA-301: explicit opt-in for playful WhatsApp engagement during the evening. */
    whatsappOptIn: z.boolean().default(false),
    /** J2 (spec D2): optional venue the user chose on a public detail page —
     *  persisted on the matching slot and pinned by the match task when eligible. */
    preferredEntity: PreferredEntity.optional(),
    slots: z.array(BookingSlotInput).max(2).default([])
  })
  .superRefine((b, ctx) => {
    // Custom evenings: 1 slot (single) or 2 slots (multi — one activity AND one
    // restaurant). Theme evenings: no client slots; the server derives both
    // from the themed_experiences preset.
    if (b.type === "single" && b.slots.length !== 1) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "single booking needs exactly 1 slot", path: ["slots"] });
    }
    if (b.type === "multi") {
      if (b.slots.length !== 2) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "multi booking needs exactly 2 slots", path: ["slots"] });
      } else if (!b.slots.some((s) => s.slotType === "activity") || !b.slots.some((s) => s.slotType === "restaurant")) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "multi booking needs one activity and one restaurant slot", path: ["slots"] });
      }
    }
    if (b.type === "themed") {
      if (b.themeId == null) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "themed booking needs a themeId", path: ["themeId"] });
      }
      if (b.slots.length !== 0) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "themed booking derives its slots from the preset — send none", path: ["slots"] });
      }
    }
    if (b.preferredEntity && !b.slots.some((s) => s.slotType === b.preferredEntity!.slotType)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "preferredEntity.slotType must match one of the slots",
        path: ["preferredEntity", "slotType"]
      });
    }
  });
export type BookingCreate = z.infer<typeof BookingCreate>;

/* --------------------------- review ------------------------------ */
export const ReviewSubmission = z.object({
  slotType: SlotType,
  overallScore: z.number().int().min(1).max(5),
  moreOrLess: MoreOrLess
});
export type ReviewSubmission = z.infer<typeof ReviewSubmission>;

/** NOVA-10 post-experience review (FR-REVIEW): a 1-5 rating + optional NL/EN
 *  free text. One per booking (DB UNIQUE); only accepted once the booking has
 *  reached the terminal `completed` state. */
export const ExperienceReviewSubmission = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().max(2000).optional(),
  language: Language.default("nl")
});
export type ExperienceReviewSubmission = z.infer<typeof ExperienceReviewSubmission>;

/* --------------------------- waitlist ---------------------------- */
/** NOVA-63 "coming soon" city waitlist capture. Demand from the landing Cities
 *  section: email + city + locale, validated at the API boundary. Stored
 *  append-only (UNIQUE email+city, never deleted — hard rail §24.2). NO email is
 *  ever sent from this flow; any outreach stays admin-triggered (hard rail §15).
 *  Email is trimmed + lower-cased so the UNIQUE constraint dedupes case variants. */
export const WaitlistSignup = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  city: z.string().trim().min(1).max(80),
  locale: Language.default("nl")
});
export type WaitlistSignup = z.infer<typeof WaitlistSignup>;

/* ---------------------------- admin ------------------------------ */
/** Body for POST /admin/bookings/:id/reject (NOVA-4).
 *  `cancel` uses the legal awaiting_approval → cancelled edge.
 *  `rematch` (awaiting_approval → matching) is pending a §5.2 sign-off and is
 *  gated in the route until that transition is added to the locked machine. */
export const AdminBookingReject = z.object({
  action: z.enum(["cancel", "rematch"]).default("cancel"),
  reason: z.string().max(500).optional()
});
export type AdminBookingReject = z.infer<typeof AdminBookingReject>;

/* ------------- J6 (spec D7): variable day-of sequencing plan ------------- */

/** Governance cap: at most this many interstitial messages may be scheduled per
 *  position (before/after a leg). Keeps the admin-editable plan inside the
 *  template-only, bounded messaging rails (docs/messaging-governance.md). */
export const DAYOF_MAX_INTERSTITIALS_PER_POSITION = 3;

/** Per-leg day-of plan. Legs are POSITIONAL: index 0 is the first leg of the
 *  evening as ordered by booking_slots.confirmed_time (restaurant-first and
 *  activity-first both work), index 1 the second.
 *   - `beforeFacts`: number of standalone venue fun-fact messages sent while the
 *     couple travels to this leg (after this leg's directions/handover message).
 *     Facts come from the venue's fun_fact field; capped at 3 per position.
 *   - `afterGameOffer`: send the dinner-game offer once this leg wraps up
 *     (when the couple is settled at the next leg, or after this leg's end when
 *     it is the last leg of the evening). */
export const DayofPlanLeg = z.object({
  beforeFacts: z.number().int().min(0).max(DAYOF_MAX_INTERSTITIALS_PER_POSITION),
  afterGameOffer: z.boolean(),
});
export type DayofPlanLeg = z.infer<typeof DayofPlanLeg>;

/** Admin-editable per-booking day-of message plan, stored as JSONB
 *  `bookings.dayof_plan`. Null / absent → DEFAULT_DAYOF_PLAN. */
export const DayofPlan = z.object({
  legs: z.array(DayofPlanLeg).min(1).max(2),
});
export type DayofPlan = z.infer<typeof DayofPlan>;

/** The default plan applied when bookings.dayof_plan is NULL: 1 fact before
 *  leg 1 and the dinner-game offer after leg 1 (i.e. once seated at leg 2). */
export const DEFAULT_DAYOF_PLAN: DayofPlan = {
  legs: [
    { beforeFacts: 1, afterGameOffer: true },
    { beforeFacts: 0, afterGameOffer: false },
  ],
};

/** Body for PUT /admin/bookings/:id/dayof-plan. `dayofPlan: null` clears the
 *  stored plan (booking falls back to DEFAULT_DAYOF_PLAN). */
export const AdminDayofPlanUpdate = z.object({
  dayofPlan: DayofPlan.nullable(),
});
export type AdminDayofPlanUpdate = z.infer<typeof AdminDayofPlanUpdate>;

/* ------------------------ worker tasks --------------------------- */
export const MatchTask = z.object({ bookingId: z.number().int().positive() });
export type MatchTask = z.infer<typeof MatchTask>;

export const OrchestrateTask = z.object({ bookingId: z.number().int().positive() });
export type OrchestrateTask = z.infer<typeof OrchestrateTask>;

/** Day-of sweep task (NOVA-11). No booking id — it scans all due bookings. The
 *  optional `asOf` ISO timestamp pins "now" so the sweep is deterministic in
 *  tests/replays; absent → the worker uses the wall clock. */
export const DayOfTask = z.object({ asOf: z.string().datetime().optional() });
export type DayOfTask = z.infer<typeof DayOfTask>;

/** Retention sweep task (NOVA-22, GDPR). Anonymizes booking/quiz PII past the
 *  retention window — UPDATE-only, never a row delete (hard rail §24.2).
 *  `asOf` pins "now" so the sweep is deterministic in tests/replays; absent →
 *  wall clock. `retentionDays` overrides the configured window (env/default)
 *  for that run. */
export const RetentionTask = z.object({
  asOf: z.string().datetime().optional(),
  retentionDays: z.number().int().positive().optional()
});
export type RetentionTask = z.infer<typeof RetentionTask>;

/** Weather-contingency sweep task (NOVA-17). No booking id — it scans confirmed/
 *  day-of bookings within the contingency window and re-checks their matched
 *  outdoor activity against the live forecast. `asOf` pins "now" so the sweep is
 *  deterministic in tests/replays; absent → the worker uses the wall clock. */
export const ContingencyTask = z.object({ asOf: z.string().datetime().optional() });
export type ContingencyTask = z.infer<typeof ContingencyTask>;

/** NOVA-299: Trigger a WhatsApp flow for a booking (worker task).
 *  The caller provides the flow template id, the customer's phone, and the
 *  booking language; the engine creates flow state and sends the first node. */
export const FlowTriggerTask = z.object({
  bookingId: z.number().int().positive(),
  flowId: z.string().uuid(),
  toPhone: z.string().min(5).max(20),
  lang: Language.default("nl"),
});
export type FlowTriggerTask = z.infer<typeof FlowTriggerTask>;

/** NOVA-299: Advance an active WhatsApp flow on inbound message (worker task).
 *  `flowId` is optional — when absent the engine picks the most recently active
 *  flow for the booking. Exactly one of inboundButtonId / inboundKeyword is
 *  typically set; both absent triggers only the 'default' branch. */
export const FlowAdvanceTask = z.object({
  bookingId: z.number().int().positive(),
  toPhone: z.string().min(5).max(20),
  lang: Language.default("nl"),
  flowId: z.string().uuid().optional(),
  inboundButtonId: z.string().optional(),
  inboundKeyword: z.string().max(200).optional(),
});
export type FlowAdvanceTask = z.infer<typeof FlowAdvanceTask>;

/** NOVA-295: Dispatch pending WhatsApp messages (sent_at IS NULL AND scheduled_for <= now).
 *  `asOf` pins "now" so dispatch is deterministic in tests/replays; absent → wall clock. */
export const DispatchTask = z.object({ asOf: z.string().datetime().optional() });
export type DispatchTask = z.infer<typeof DispatchTask>;

/** Flows v2 (2026-07-09): capture a bare 1–5 WhatsApp reply as the answer to
 *  the sender's oldest open post-experience feedback ask (worker task). */
export const FeedbackCaptureTask = z.object({
  fromPhone: z.string().min(5).max(20),
  rating: z.number().int().min(1).max(5),
});
export type FeedbackCaptureTask = z.infer<typeof FeedbackCaptureTask>;

/** J5 (spec D5): Partner-confirm escalation sweep. Scans bookings in
 *  `contacting` whose newest unused confirm token has timed out (or was
 *  consumed by a decline) and escalates to the next ranked candidate; when no
 *  candidates remain the booking moves to `no_availability`. `asOf` pins "now"
 *  so the sweep is deterministic in tests/replays; absent → wall clock.
 *  `bookingId` optionally scopes the sweep to one booking (used by the API's
 *  partner-decline path). */
export const EscalateTask = z.object({
  asOf: z.string().datetime().optional(),
  bookingId: z.number().int().positive().optional(),
});
export type EscalateTask = z.infer<typeof EscalateTask>;

/** Post-booking restriction revalidation (Wave 2, review A5/A6). Fired when a
 *  partner edits a venue's restriction attributes (`trigger:"venue"`) or a user
 *  edits their profile restrictions (`trigger:"user"`). The worker re-checks the
 *  affected future, still-honorable, matched bookings against the CURRENT
 *  attributes/restrictions and flags any that became non-compliant for ops. No
 *  booking state is mutated; no auto-rematch. */
export const RevalidateTask = z.discriminatedUnion("trigger", [
  z.object({
    trigger: z.literal("venue"),
    entityType: z.enum(["activity", "restaurant"]),
    entityId: z.number().int().positive(),
  }),
  z.object({
    trigger: z.literal("user"),
    userId: z.number().int().positive(),
  }),
]);
export type RevalidateTask = z.infer<typeof RevalidateTask>;

/* ------------- marketing automation (NOVA-303) -------------- */

/** Audience segment filter — allowlisted fields only; evaluated server-side
 *  into parameterized SQL so no injection surface exists. */
export const AudienceFilterExpr = z.object({
  language: z.enum(["nl", "en"]).optional(),
  city: z.string().max(100).optional(),
  createdAfter: z.string().datetime().optional(),
  createdBefore: z.string().datetime().optional(),
  // Task 5 (marketing-email-core): true = user has at least one booking row;
  // false = user has none. Evaluated as EXISTS/NOT EXISTS against bookings.
  hasBooked: z.boolean().optional(),
}).strict();
export type AudienceFilterExpr = z.infer<typeof AudienceFilterExpr>;

export const AudienceCreate = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(1000).optional(),
  filterExpr: AudienceFilterExpr.default({}),
});
export type AudienceCreate = z.infer<typeof AudienceCreate>;

export const AudienceUpdate = AudienceCreate.partial();
export type AudienceUpdate = z.infer<typeof AudienceUpdate>;

/** The three lifecycle triggers wired for marketing-email-core Phase 1 (NOVA-310).
 *  A triggered automation may only fire off one of these — mirrors the
 *  TriggerEvent union in services/api/src/lib/marketing-enqueue.ts. */
export const PHASE1_TRIGGERS = ["account_created", "payment_succeeded", "booking_confirmed"] as const;
export type Phase1Trigger = (typeof PHASE1_TRIGGERS)[number];

/** True when `v` is one of the three wired Phase 1 email triggers. Shared by
 *  AutomationCreate and AutomationUpdate so the triggerEvent allowlist check
 *  (governance: only wired lifecycle events may originate an automation) never
 *  diverges between the create and edit paths. */
export function isPhase1Trigger(v: string): v is Phase1Trigger {
  return (PHASE1_TRIGGERS as readonly string[]).includes(v);
}

/** Shared error message for a triggerEvent that is not on the Phase 1 allowlist. */
const TRIGGER_EVENT_NOT_ALLOWED = `triggerEvent must be one of: ${PHASE1_TRIGGERS.join(", ")}`;

export const AutomationCreate = z.object({
  name: z.string().min(1).max(200),
  kind: z.enum(["triggered", "adhoc"]),
  triggerEvent: z.string().max(100).optional(),
  audienceId: z.number().int().positive().optional(),
  // whatsapp = legacy fire-and-forget path; email + push run the real enqueue
  // pipeline. Anything else (e.g. "sms") is rejected 422 by the enum.
  channel: z.enum(["whatsapp", "email", "push"]),
  templateId: z.string().min(1).max(200),
}).superRefine((v, ctx) => {
  if (v.kind === "triggered" && !v.triggerEvent) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "triggerEvent required for triggered automations",
      path: ["triggerEvent"],
    });
  }
  // Phase 1 (NOVA-310): a triggered automation must hang off one of the three
  // supported lifecycle events; anything else has no enqueue path wired.
  if (v.kind === "triggered" && v.triggerEvent && !isPhase1Trigger(v.triggerEvent)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: TRIGGER_EVENT_NOT_ALLOWED,
      path: ["triggerEvent"],
    });
  }
  if (v.kind === "adhoc" && !v.audienceId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "audienceId required for adhoc automations",
      path: ["audienceId"],
    });
  }
});
export type AutomationCreate = z.infer<typeof AutomationCreate>;

export const AutomationUpdate = z.object({
  name: z.string().min(1).max(200).optional(),
  status: z.enum(["active", "paused", "archived"]).optional(),
  audienceId: z.number().int().positive().optional(),
  templateId: z.string().min(1).max(200).optional(),
  // A triggered automation's lifecycle event is editable (NOVA UX §4). The same
  // Phase 1 allowlist that guards create applies here; the route enforces that
  // it is only persisted when the (immutable) kind is "triggered".
  triggerEvent: z.string().max(100).optional(),
}).superRefine((v, ctx) => {
  if (v.triggerEvent !== undefined && !isPhase1Trigger(v.triggerEvent)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: TRIGGER_EVENT_NOT_ALLOWED,
      path: ["triggerEvent"],
    });
  }
});
export type AutomationUpdate = z.infer<typeof AutomationUpdate>;

/* ------------- marketing templates — admin CRUD (NOVA-310, Task 9) -------------
 * DB-backed marketing/transactional email templates. Field names are camelCase
 * at the API boundary; the route maps them to the snake_case columns in
 * marketing_templates. Subjects + bodies are required non-empty for BOTH
 * languages on create; cta_url (when present) must be a valid URL — this also
 * closes a Task 3 minor about unescaped cta_url quotes reaching the renderer. */

export const TEMPLATE_KEY_RE = /^[a-z0-9_]{3,60}$/;
export const MarketingTemplateKind = z.enum(["marketing", "transactional"]);
export const MarketingTemplateStatus = z.enum(["draft", "active", "archived"]);

/** Channels a marketing template / admin composer can target (NOVA-313 Phase 3).
 *  Email = subject/body markdown + CTA; push = title (subject) / body / deep-link
 *  (cta_url). The admin UI selector and the template create validate against this
 *  allowlist; an unknown channel (e.g. "sms") is rejected 422. Automations may
 *  additionally carry the legacy "whatsapp" channel (see AutomationCreate). */
export const MARKETING_CHANNELS = ["email", "push"] as const;
export const MarketingChannel = z.enum(MARKETING_CHANNELS);
export type MarketingChannel = z.infer<typeof MarketingChannel>;

/** Content fields shared by create / patch / preview (no key, status, or lang). */
const marketingTemplateContent = {
  name: z.string().min(1).max(200),
  kind: MarketingTemplateKind,
  subjectNl: z.string().min(1).max(300),
  subjectEn: z.string().min(1).max(300),
  bodyMdNl: z.string().min(1).max(20000),
  bodyMdEn: z.string().min(1).max(20000),
  ctaLabelNl: z.string().max(100).optional(),
  ctaLabelEn: z.string().max(100).optional(),
  ctaUrl: z.string().url().max(500).optional(),
  utmCampaign: z.string().max(100).optional(),
  goal: z.string().max(100).optional(),
} as const;

export const MarketingTemplateCreate = z.object({
  templateKey: z.string().regex(TEMPLATE_KEY_RE, "template_key must match ^[a-z0-9_]{3,60}$"),
  // Channel is fixed at create time (immutable afterwards, like template_key).
  // Defaults to email so existing create payloads stay backward compatible.
  channel: MarketingChannel.default("email"),
  ...marketingTemplateContent,
  status: MarketingTemplateStatus.default("draft"),
});
export type MarketingTemplateCreate = z.infer<typeof MarketingTemplateCreate>;

/** Partial update: template_key is immutable (UNIQUE + referenced by
 *  automations.template_id), so it is not patchable here. Every content field
 *  keeps its non-empty rule when supplied — you cannot patch a subject to "". */
export const MarketingTemplatePatch = z
  .object({
    ...marketingTemplateContent,
    status: MarketingTemplateStatus,
  })
  .partial();
export type MarketingTemplatePatch = z.infer<typeof MarketingTemplatePatch>;

/** Server-side preview of an UNSAVED template (no DB write). template_key is
 *  optional (defaults to a placeholder used only for the UTM fallback); name is
 *  irrelevant to rendering so it is optional here. */
export const MarketingTemplatePreview = z.object({
  templateKey: z.string().regex(TEMPLATE_KEY_RE).default("preview"),
  ...marketingTemplateContent,
  name: z.string().max(200).optional(),
  lang: Language.default("nl"),
});
export type MarketingTemplatePreview = z.infer<typeof MarketingTemplatePreview>;

/** Body for POST /admin/templates/:id/test-send. `to` overrides the default
 *  recipient (the admin's own users.email) with an explicit address. */
export const MarketingTemplateTestSend = z.object({
  nonce: z.string().min(1).max(200),
  to: z.string().email().optional(),
});
export type MarketingTemplateTestSend = z.infer<typeof MarketingTemplateTestSend>;

/* --------------- Partners CRM (NOVA-289) --------------- */

// Booking channel — how a venue is actually booked (2026-07-26 pipeline).
// Declared before PartnerCreate so the partner schema can reference it.
export const BOOKING_CHANNELS = ["api", "web_widget", "email", "phone", "walk_in"] as const;
export const BookingChannel = z.enum(BOOKING_CHANNELS);
export type BookingChannel = z.infer<typeof BookingChannel>;

// Not .strict(): this is ingested from LLM extraction, so tolerate + strip stray
// keys rather than 422 the whole venue. The loader normalizes common aliases
// (email→reservationEmail, note→notes) before sending.
export const BookingChannelDetails = z.object({
  provider: z.string().max(100).optional(),
  bookingUrl: z.string().url().max(500).optional(),
  apiBase: z.string().url().max(500).optional(),
  reservationEmail: z.string().email().max(200).optional(),
  phone: z.string().max(50).optional(),
  notes: z.string().max(1000).optional(),
});
export type BookingChannelDetails = z.infer<typeof BookingChannelDetails>;

export const PartnerCreate = z.object({
  companyName: z.string().min(1).max(200),
  contactFirst: z.string().max(100).optional(),
  contactLast: z.string().max(100).optional(),
  phone: z.string().max(50).optional(),
  whatsapp: z.string().max(50).optional(),
  email: z.string().email().max(200).optional(),
  website: z.string().url().max(500).optional(),
  description: z.string().max(2000).optional(),
  webhookUrl: z.string().url().max(500).optional(),
  imageAssetId: z.string().uuid().nullable().optional(),
  imageUrl: z.string().url().nullable().optional(),
  bookingChannel: BookingChannel.nullable().optional(),
  bookingChannelDetails: BookingChannelDetails.nullable().optional(),
});
export type PartnerCreate = z.infer<typeof PartnerCreate>;

export const PartnerUpdate = PartnerCreate.partial().extend({
  active: z.boolean().optional(),
});
export type PartnerUpdate = z.infer<typeof PartnerUpdate>;

const axisScoreValue = z.number().min(-1).max(1);
const categoryWeightValue = z.number().min(0).max(1);

export const ActivityCreate = z.object({
  partnerId: z.number().int().positive(),
  name: z.string().min(1).max(200),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  priceTier: z.number().int().min(1).max(4),
  durationMin: z.number().int().positive().optional(),
  capacityMin: z.number().int().min(1).default(1),
  capacityMax: z.number().int().min(1).default(99),
  indoorOutdoor: z.enum(["indoor", "outdoor", "both"]).optional(),
  weatherSensitive: z.boolean().default(false),
  language: z.string().max(10).optional(),
  accessibilityFlags: z.array(z.string()).default([]),
  // Restriction axis 1 (2026-07-24): hazards this activity CONTAINS — the
  // matcher hard-excludes it for a user who avoids one. Bounded to the shared
  // exposure vocabulary so a typo can't silently create an un-gateable tag.
  exposureTags: z.array(z.enum(EXPOSURE_TAGS)).default([]),
  axisScores: z.record(z.string(), axisScoreValue).default({}),
  categoryVector: z.record(z.string(), categoryWeightValue).default({}),
  themeTags: z.array(z.string()).default([]),
  categories: z.array(z.object({
    category: z.string().min(1).max(100),
    weight: z.number().min(0).max(1).default(0.5),
  })).default([]),
  address: z.string().max(500).optional(),
  descriptionNl: z.string().max(5000).optional(),
  descriptionEn: z.string().max(5000).optional(),
  /** Spec H4 (2026-07-23): partner-provided essentials for the T-24h send —
   *  surfaced venue-anonymously ("voor jullie eerste stop: …"). */
  dressCode: z.string().max(200).optional(),
  essentialsNl: z.string().max(2000).optional(),
  essentialsEn: z.string().max(2000).optional(),
  minAge: z.number().int().min(0).max(21).optional(),
  imageAssetId: z.string().uuid().nullable().optional(),
  imageUrl: z.string().url().nullable().optional(),
});
export type ActivityCreate = z.infer<typeof ActivityCreate>;

export const ActivityUpdate = ActivityCreate.partial().extend({
  active: z.boolean().optional(),
});
export type ActivityUpdate = z.infer<typeof ActivityUpdate>;

export const RestaurantCreate = z.object({
  partnerId: z.number().int().positive(),
  name: z.string().min(1).max(200),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  priceTier: z.number().int().min(1).max(4),
  capacityMax: z.number().int().min(1).default(99),
  // Full 5-axis feel profile (2026-07-08) — same five taste-quiz axes as
  // activities, so every partner experience scores on every axis.
  axisActiveCalm: axisScoreValue.default(0),
  axisHandsonSpectator: axisScoreValue.default(0),
  axisNoveltyComfort: axisScoreValue.default(0),
  axisHeadySensory: axisScoreValue.default(0),
  axisLivelyIntimate: axisScoreValue.default(0),
  accessibilityFlags: z.array(z.string()).default([]),
  // Restriction axis 3 (2026-07-24): diets this restaurant can accommodate —
  // hard-required when a user needs one. Axis 4: allergens the venue declares
  // it can safely cater to — soft-preferred, never excludes. Both bounded to
  // the shared vocabularies.
  dietaryOptions: z.array(z.enum(DIETARY_OPTIONS)).default([]),
  allergyAccommodations: z.array(z.enum(ALLERGY_OPTIONS)).default([]),
  themeTags: z.array(z.string()).default([]),
  foodTypes: z.array(z.string()).default([]),
  address: z.string().max(500).optional(),
  descriptionNl: z.string().max(5000).optional(),
  descriptionEn: z.string().max(5000).optional(),
  /** Spec H4 (2026-07-23): partner-provided essentials for the T-24h send. */
  dressCode: z.string().max(200).optional(),
  essentialsNl: z.string().max(2000).optional(),
  essentialsEn: z.string().max(2000).optional(),
  minAge: z.number().int().min(0).max(21).optional(),
  imageAssetId: z.string().uuid().nullable().optional(),
  imageUrl: z.string().url().nullable().optional(),
});
export type RestaurantCreate = z.infer<typeof RestaurantCreate>;

export const RestaurantUpdate = RestaurantCreate.partial().extend({
  active: z.boolean().optional(),
});
export type RestaurantUpdate = z.infer<typeof RestaurantUpdate>;

/* --------------- Venue discovery/extraction pipeline (2026-07-26) --------------- */

export const SUGGESTION_KINDS = ["restaurant", "activity"] as const;
export const SUGGESTION_SOURCE_TYPES =
  ["instagram", "blog", "press", "maps", "curator", "manual"] as const;

export const VenueSuggestionCreate = z.object({
  kind: z.enum(SUGGESTION_KINDS),
  name: z.string().min(1).max(200),
  city: z.string().max(100).default("Antwerp"),
  sourceType: z.enum(SUGGESTION_SOURCE_TYPES),
  sourceUrl: z.string().url().max(1000).nullable().optional(),
  bookableOnline: z.boolean().nullable().optional(),
  upfrontPayment: z.boolean().nullable().optional(),
  bookingChannel: BookingChannel.nullable().optional(),
  bookingChannelDetails: BookingChannelDetails.nullable().optional(),
  discoveryNotes: z.string().max(5000).nullable().optional(),
  // discovery inserts 'suggested'; manual-add enters 'approved'.
  status: z.enum(["suggested", "approved"]).default("suggested"),
});
export type VenueSuggestionCreate = z.infer<typeof VenueSuggestionCreate>;

export const AxisScoreEntry = z.object({
  value: z.number().min(-1).max(1),
  confidence: z.number().min(0).max(1),
  rationale: z.string().max(2000),
});
export type AxisScoreEntry = z.infer<typeof AxisScoreEntry>;

export const VenueSuggestionUpdate = z.object({
  status: z.enum(SUGGESTION_STATUSES).optional(),
  reviewerNotes: z.string().max(5000).nullable().optional(),
  bookableOnline: z.boolean().nullable().optional(),
  upfrontPayment: z.boolean().nullable().optional(),
  bookingChannel: BookingChannel.nullable().optional(),
  bookingChannelDetails: BookingChannelDetails.nullable().optional(),
  discoveryNotes: z.string().max(5000).nullable().optional(),
  extractedPayload: z.record(z.string(), z.unknown()).nullable().optional(),
  axisScores: z.record(z.string(), AxisScoreEntry).nullable().optional(),
  // 2026-08-07 outreach pipeline. `bookingProfile` is the funnel-probe result
  // (see @novel/shared/booking-profile); kept as a loose record here for the
  // same reason as extractedPayload — the contract evolves faster than the DB.
  bookingProfile: z.record(z.string(), z.unknown()).nullable().optional(),
  reservationEmail: z.string().email().max(320).nullable().optional(),
  partnershipStatus: z.enum(PARTNERSHIP_STATUSES).optional(),
});
export type VenueSuggestionUpdate = z.infer<typeof VenueSuggestionUpdate>;

export const VenueSuggestionPublish = z.object({
  partner: PartnerCreate,
  restaurant: RestaurantCreate.omit({ partnerId: true }).optional(),
  activity: ActivityCreate.omit({ partnerId: true }).optional(),
}).refine((d) => (d.restaurant ? 1 : 0) + (d.activity ? 1 : 0) === 1, {
  message: "provide exactly one of restaurant|activity",
});
export type VenueSuggestionPublish = z.infer<typeof VenueSuggestionPublish>;

/* --------------- Discovery automation jobs (Phase 6, 2026-07-27) ---------------
 * Admin "Discover 10 …" buttons + the weekly Monday cron both enqueue a
 * discovery_jobs row (pending). A scheduled Claude routine drains pending jobs:
 * runs the partner-discovery skill, POSTs the finds to /admin/suggestions, then
 * PATCHes the job done. The app never runs the skill in-process. */

export const DISCOVERY_JOB_KINDS = ["restaurant", "activity"] as const;
export const DISCOVERY_JOB_STATUSES = ["pending", "running", "done", "failed"] as const;
export const DISCOVERY_JOB_TRIGGERS = ["manual", "cron"] as const;
export type DiscoveryJobStatus = (typeof DISCOVERY_JOB_STATUSES)[number];

export const DiscoveryJobCreate = z.object({
  kind: z.enum(DISCOVERY_JOB_KINDS),
  count: z.number().int().min(1).max(25).default(10),
  city: z.string().max(100).default("Antwerp"),
  trigger: z.enum(DISCOVERY_JOB_TRIGGERS).default("manual"),
});
export type DiscoveryJobCreate = z.infer<typeof DiscoveryJobCreate>;

export const DiscoveryJobUpdate = z.object({
  status: z.enum(DISCOVERY_JOB_STATUSES),
  // { created, deduped, error? } — free-form so the routine can attach detail.
  result: z.record(z.string(), z.unknown()).nullable().optional(),
});
export type DiscoveryJobUpdate = z.infer<typeof DiscoveryJobUpdate>;

/* --------- WhatsApp flows / games — admin CRUD (NOVA-299 wiring) --------- */

export const FlowNextRuleInput = z.object({
  condition: z.enum(["default", "keyword", "button_id"]),
  /** Keyword or button id to match; null for 'default'. */
  match: z.string().min(1).max(100).nullable().default(null),
  /** stepOrder of the node to advance to; null = end of flow. */
  nextStepOrder: z.number().int().min(1).nullable(),
});
export type FlowNextRuleInput = z.infer<typeof FlowNextRuleInput>;

export const DayofSegmentEnum = z.enum(DAYOF_SEGMENTS);
export const GameTimingTagEnum = z.enum(GAME_TIMING_TAGS);

/** HH:MM 24-hour wall time (Brussels) for a flow's editable start/reveal. */
export const RevealTime = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "revealTime must be HH:MM (24h)");

/** Booking shape a custom day-of template serves (every non-themed booking is
 *  exactly one of these; the worker picks the matching template, strict). */
export const CUSTOM_SHAPES = [
  "activity",
  "restaurant",
  "activity_restaurant",
  "restaurant_activity",
] as const;
export type CustomShape = (typeof CUSTOM_SHAPES)[number];
export const CustomShapeEnum = z.enum(CUSTOM_SHAPES);

export const FlowNodeInput = z.object({
  stepOrder: z.number().int().min(1),
  type: z.enum(["message", "buttons", "delay", "branch", "game_slot", "directions"]),
  contentNl: z.string().max(2000).optional(),
  contentEn: z.string().max(2000).optional(),
  buttons: z
    .array(
      z.object({
        id: z.string().regex(/^[a-z0-9_]{1,50}$/),
        // WhatsApp Cloud API hard limit: button titles max 20 chars — a longer
        // title fails the whole interactive send with a non-retryable 400.
        titleNl: z.string().min(1).max(20),
        titleEn: z.string().min(1).max(20),
        /** Engagement signal: advancing via a 'positive' button marks the
         *  game accepted (feeds the game feedback score). */
        sentiment: z.enum(["positive", "negative"]).optional(),
      }),
    )
    .max(3)
    .optional(),
  nextRules: z.array(FlowNextRuleInput).max(6).default([]),
  delaySeconds: z.number().int().min(1).max(86_400).optional(),
  /** Day-of flows only: which segment of the evening this node anchors to. */
  segment: DayofSegmentEnum.optional(),
  /** Minutes relative to the segment's anchor instant (day-of flows only).
   *  Negative = before the anchor ("10 min before arrival at location 1"),
   *  floored at -120 (Phase 4). */
  offsetMin: z.number().int().min(-120).max(600).default(0),
  /** directions nodes: which venue the Maps deep link points at. */
  directionsTarget: z.enum(["first_venue", "second_venue", "next_venue"]).optional(),
  /** media_source nodes: which matched venue's image to show (twin of
   *  directionsTarget), resolved per booking in the day-of sweep. */
  mediaSource: z.enum(["first_venue", "second_venue", "next_venue"]).nullable().optional(),
  /** game_slot nodes: matched = matcher picks per couple; pinned = fixed game. */
  slotMode: z.enum(["matched", "pinned"]).optional(),
  /** game_slot+pinned: family id of the game to start (newest active version). */
  pinnedFlowFamilyId: z.string().uuid().optional(),
  /** Phase 3: media_assets id attached to this node (image/video/GIF-as-MP4). */
  mediaAssetId: z.string().uuid().optional(),
  /** Admin attestation that the media leaks no venue hints — required before
   *  media may go out pre-reveal (the text guardrail can't scan pixels). */
  mediaSpoilerSafe: z.boolean().default(false),
});
export type FlowNodeInput = z.infer<typeof FlowNodeInput>;

const FLOW_TRIGGERS = ["booking_confirmed", "time_offset", "inbound_keyword", "adhoc"] as const;
export const FLOW_KINDS = ["game", "dayof_custom", "dayof_theme"] as const;
export type FlowKind = (typeof FLOW_KINDS)[number];

/** Matching metadata for kind='game' flows — the same five axes partners
 *  score their experiences on, plus eligibility and priority. */
export const GameProfileInput = z.object({
  axisActiveCalm: z.number().min(-1).max(1).default(0),
  axisHandsonSpectator: z.number().min(-1).max(1).default(0),
  axisNoveltyComfort: z.number().min(-1).max(1).default(0),
  axisHeadySensory: z.number().min(-1).max(1).default(0),
  axisLivelyIntimate: z.number().min(-1).max(1).default(0),
  timingTags: z.array(GameTimingTagEnum).max(6).default([]),
  priority: z.number().int().min(0).max(10).default(5),
  attachedActivityId: z.coerce.number().int().positive().optional(),
  attachedRestaurantId: z.coerce.number().int().positive().optional(),
  gameType: z
    .enum([
      "quiz",
      "fun_fact",
      "location_suggestion",
      "photo_challenge",
      "prediction",
      "this_or_that",
      "two_truths",
      "menu_roulette",
      "memory_lane",
    ])
    .default("quiz"),
});
export type GameProfileInput = z.infer<typeof GameProfileInput>;

/** Cross-node validation shared by create + update: unique step orders, next
 *  rules reference existing steps, non-default rules carry a match value,
 *  game_slot shape (mode present, pinned carries a family id). */
function validateFlowNodes(nodes: FlowNodeInput[], ctx: z.RefinementCtx): void {
  const orders = new Set<number>();
  for (const n of nodes) {
    if (orders.has(n.stepOrder)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: `duplicate stepOrder ${n.stepOrder}` });
    }
    orders.add(n.stepOrder);
  }
  for (const n of nodes) {
    for (const r of n.nextRules) {
      if (r.nextStepOrder !== null && !orders.has(r.nextStepOrder)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `node ${n.stepOrder}: nextStepOrder ${r.nextStepOrder} does not exist`,
        });
      }
      if (r.condition !== "default" && (r.match === null || r.match === "")) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `node ${n.stepOrder}: rule condition "${r.condition}" requires a match value`,
        });
      }
    }
    if (n.type === "directions" && !n.directionsTarget) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `node ${n.stepOrder}: directions nodes require a directionsTarget`,
      });
    }
    if (n.type === "game_slot") {
      if (!n.slotMode) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `node ${n.stepOrder}: game_slot requires slotMode`,
        });
      }
      if (n.slotMode === "pinned" && !n.pinnedFlowFamilyId) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `node ${n.stepOrder}: pinned game_slot requires pinnedFlowFamilyId`,
        });
      }
    }
  }
}

/** Kind-specific node rules. Zod-level for create (kind known); the update
 *  route calls this after loading the existing flow's kind. Returns issues. */
export function flowNodesKindIssues(nodes: FlowNodeInput[], kind: FlowKind): string[] {
  const issues: string[] = [];
  const isDayof = kind === "dayof_custom" || kind === "dayof_theme";
  const perSegment = new Map<string, number>();
  for (const n of nodes) {
    if (isDayof) {
      if (!n.segment) issues.push(`node ${n.stepOrder}: day-of flows require a segment on every node`);
      else perSegment.set(n.segment, (perSegment.get(n.segment) ?? 0) + 1);
    } else {
      if (n.segment) issues.push(`node ${n.stepOrder}: segments are only valid on day-of flows`);
      if (n.type === "game_slot") issues.push(`node ${n.stepOrder}: game_slot nodes are only valid on day-of flows`);
    }
  }
  for (const [seg, count] of perSegment) {
    if (count > DAYOF_MAX_BLOCKS_PER_SEGMENT) {
      issues.push(`segment ${seg}: ${count} blocks exceeds the cap of ${DAYOF_MAX_BLOCKS_PER_SEGMENT}`);
    }
  }
  return issues;
}

export const FlowCreate = z
  .object({
    name: z.string().min(1).max(200),
    trigger: z.enum(FLOW_TRIGGERS),
    active: z.boolean().default(true),
    kind: z.enum(FLOW_KINDS).default("game"),
    themeId: z.coerce.number().int().positive().optional(),
    /** dayof_custom flows: which booking shape this template serves. */
    customShape: CustomShapeEnum.optional(),
    /** Day-of flows: who the evening is for; couple = the fallback set the
     *  dispatcher uses when the booking's audience has no authored flow. */
    audienceType: AudienceType.default("couple"),
    /** Optional occasion association (builder-only for now — stored, not yet
     *  a dispatch selector; see 2026-07-22 design spec). */
    occasionId: z.coerce.number().int().positive().nullable().optional(),
    /** Day-of flows: HH:MM (Brussels) the first message fires; NULL = default. */
    revealTime: RevealTime.optional(),
    gameProfile: GameProfileInput.optional(),
    nodes: z.array(FlowNodeInput).min(1).max(50),
  })
  .superRefine((v, ctx) => {
    validateFlowNodes(v.nodes, ctx);
    for (const issue of flowNodesKindIssues(v.nodes, v.kind)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: issue });
    }
    if (v.kind === "dayof_theme" && v.themeId === undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "dayof_theme flows require a themeId" });
    }
    if (v.kind === "dayof_custom" && v.customShape === undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "dayof_custom flows require a customShape" });
    }
  });
export type FlowCreate = z.infer<typeof FlowCreate>;

export const FlowUpdate = z
  .object({
    name: z.string().min(1).max(200).optional(),
    trigger: z.enum(FLOW_TRIGGERS).optional(),
    active: z.boolean().optional(),
    revealTime: RevealTime.optional(),
    /** Presence-based occasion association: absent preserves, null clears.
     *  Stored-only for now (not a dispatch selector — 2026-07-22 spec). */
    occasionId: z.coerce.number().int().positive().nullable().optional(),
    gameProfile: GameProfileInput.optional(),
    /** Present → node edit: a NEW flow version is created (append-only) and
     *  the old flow is deactivated; in-flight states keep their old nodes.
     *  Kind is immutable; the route validates kind-specific node rules via
     *  flowNodesKindIssues after loading the existing flow. */
    nodes: z.array(FlowNodeInput).min(1).max(50).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.nodes) validateFlowNodes(v.nodes, ctx);
  });
export type FlowUpdate = z.infer<typeof FlowUpdate>;

export const FlowStart = z.object({
  bookingId: z.coerce.number().int().positive(),
});
export type FlowStart = z.infer<typeof FlowStart>;

/* --------- Themed experiences — admin CRUD (2026-07-11) --------- */

/** Slug: lowercase kebab, used in /browse/theme/:slug and /browse/:kind/:slug URLs. */
const KebabSlug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug must be lowercase kebab-case")
  .max(120);

/** SEO + image fields shared by every editable taxon (category/food-type/theme). */
const taxonSeoFields = {
  imageAssetId: z.string().uuid().nullable().optional(),
  imageUrl: z.string().url().max(600).nullable().optional(),
  seoTitleNl: z.string().max(70).nullable().optional(),
  seoTitleEn: z.string().max(70).nullable().optional(),
  seoDescriptionNl: z.string().max(320).nullable().optional(),
  seoDescriptionEn: z.string().max(320).nullable().optional(),
  ogImageUrl: z.string().url().max(600).nullable().optional(),
  noindex: z.boolean().optional(),
};

export const ThemeCreate = z.object({
  name: z.string().min(1).max(200),
  nameEn: z.string().max(200).nullable().optional(),
  slug: KebabSlug,
  description: z.string().max(4000).optional(),
  descriptionEn: z.string().max(4000).nullable().optional(),
  activityId: z.coerce.number().int().positive().optional(),
  restaurantId: z.coerce.number().int().positive().optional(),
  themeTags: z.array(z.string().max(60)).max(20).default([]),
  ...taxonSeoFields,
});
export type ThemeCreate = z.infer<typeof ThemeCreate>;

/** Edit: every field optional; slug immutable (keeps the public URL stable). */
export const ThemeUpdate = z.object({
  name: z.string().min(1).max(200).optional(),
  nameEn: z.string().max(200).nullable().optional(),
  description: z.string().max(4000).nullable().optional(),
  descriptionEn: z.string().max(4000).nullable().optional(),
  activityId: z.coerce.number().int().positive().nullable().optional(),
  restaurantId: z.coerce.number().int().positive().nullable().optional(),
  themeTags: z.array(z.string().max(60)).max(20).optional(),
  ...taxonSeoFields,
  active: z.boolean().optional(),
});
export type ThemeUpdate = z.infer<typeof ThemeUpdate>;

/* --------- Taxonomy admin: categories & food-types (2026-07-11) --------- */

export const TaxonCreate = z.object({
  key: z.string().min(1).max(100),
  slug: KebabSlug,
  nameNl: z.string().min(1).max(200),
  nameEn: z.string().min(1).max(200),
  descriptionNl: z.string().max(4000).nullable().optional(),
  descriptionEn: z.string().max(4000).nullable().optional(),
  tags: z.array(z.string().max(60)).max(20).default([]),
  sortOrder: z.coerce.number().int().default(0),
  ...taxonSeoFields,
});
export type TaxonCreate = z.infer<typeof TaxonCreate>;

/** Edit: every field optional; key + slug immutable (keeps public URLs stable). */
export const TaxonUpdate = z.object({
  nameNl: z.string().min(1).max(200).optional(),
  nameEn: z.string().min(1).max(200).optional(),
  descriptionNl: z.string().max(4000).nullable().optional(),
  descriptionEn: z.string().max(4000).nullable().optional(),
  tags: z.array(z.string().max(60)).max(20).optional(),
  sortOrder: z.coerce.number().int().optional(),
  active: z.boolean().optional(),
  ...taxonSeoFields,
});
export type TaxonUpdate = z.infer<typeof TaxonUpdate>;

// Categories and food-types share one shape; explicit aliases keep call sites clear.
export const CategoryCreate = TaxonCreate;
export const CategoryUpdate = TaxonUpdate;
export const FoodTypeCreate = TaxonCreate;
export const FoodTypeUpdate = TaxonUpdate;
