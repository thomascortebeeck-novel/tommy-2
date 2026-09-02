/**
 * Content / story engine — the SELECTION LOGIC for admin-authored day-of content
 * (operator directive 2026-07-01, part 3).
 *
 * Admins author reusable interactive elements (facts / games / instructions /
 * prompts) once, and attach multi-parameter TARGETING (occasion, category, venue,
 * weather, geo, taste axes, …). When a booking reaches an allowlisted day-of step,
 * the worker builds a context and this module decides WHICH pre-approved element(s)
 * to send. It does NOT add a send and does NOT author copy — it only ranks + picks
 * among admin-approved items, on the four existing day-of triggers
 * (see messaging-policy.ts). Governance rails are unchanged.
 *
 * The four operator rules this module enforces:
 *   (a) At most MAX_CONTENT_PER_WINDOW extras land between activity and restaurant.
 *       → `planWindowContent` caps + diversifies the selected set.
 *   (b) Only send elements that fit the couple best.
 *       → `coupleFit` nudges items whose targeting matches the couple's taste /
 *         category / theme / occasion above generically-matched ones.
 *   (d) Start with the elements that scored best on feedback.
 *       → `contentFeedbackScore` adds a quality prior from aggregate feedback.
 *   (e) Never repeat an element the couple already experienced (every experience
 *       must be unique).
 *       → selection excludes any content_id in `ctx.seenContentIds` (the
 *         content_delivery ledger for this user across all prior bookings).
 *
 * Pure + dependency-free (only zod, like schemas.ts) so it is unit-testable and
 * importable from worker (selection at send time) and API (admin preview) alike.
 * Mirrors the locked-contract style of messaging-policy.ts / booking-status.ts.
 */
import { z } from "zod";

/* -------------------------------- enums ---------------------------------- */

/** The kind of interactive element an admin authors. */
export const CONTENT_KINDS = ["fact", "game", "instruction", "prompt"] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];

/**
 * The day-of sequence steps a content item may serve. A hard subset of
 * OUTBOUND_TRIGGERS (messaging-policy.ts) — content can ONLY ride these four
 * existing, allowlisted triggers. Adding a value here is a §15 governance change.
 */
export const CONTENT_SEQUENCE_TRIGGERS = [
  "day_of_reveal",
  "dayof_post_activity",
  "dayof_dinner_game_offer",
  "dayof_dinner_game",
] as const;
export type ContentSequenceTrigger = (typeof CONTENT_SEQUENCE_TRIGGERS)[number];

/** WhatsApp component an item renders into (mirrors WHATSAPP_INTERACTIVE_KINDS + text). */
export const CONTENT_WA_COMPONENTS = ["text", "cta_url", "reply_buttons", "list", "location"] as const;
export type ContentWaComponent = (typeof CONTENT_WA_COMPONENTS)[number];

export const CONTENT_STATUSES = ["draft", "approved", "archived"] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

/** Targeting parameters. New parameter = new enum value, no schema migration. */
export const PREDICATE_PARAMS = [
  "activity_id",
  "restaurant_id",
  "category",
  "theme_tag",
  "occasion",
  "slot_type",
  "city",
  "geo_radius",
  "weather",
  "temp_band",
  "indoor_outdoor",
  "time_of_day",
  "taste_axis",
  "group_size",
  "language",
] as const;
export type PredicateParam = (typeof PREDICATE_PARAMS)[number];

export const PREDICATE_OPERATORS = [
  "eq",
  "in",
  "contains",
  "within_km",
  "gte",
  "lte",
  "between",
  "is_true",
] as const;
export type PredicateOperator = (typeof PREDICATE_OPERATORS)[number];

/** Params that carry a COUPLE signal — matches on these drive the rule-(b) fit nudge. */
const COUPLE_SIGNAL_PARAMS: ReadonlySet<PredicateParam> = new Set([
  "taste_axis",
  "category",
  "theme_tag",
  "occasion",
]);

/* ---------------------------- tuning constants --------------------------- */

/**
 * Rule (a): per-POSITION budget for how many admin content extras land in one
 * booking's day-of sequence (operator directive 2026-07-01):
 *   - 1 BEFORE the first activity (`day_of_reveal`),
 *   - 2 IN BETWEEN activity & restaurant (`dayof_post_activity` — only fires when
 *     the evening has both slots),
 *   - 1 AFTERWARDS at dinner (`dayof_dinner_game_offer` → its game).
 * So a single-slot booking gets at most 2 extras; an activity+restaurant booking
 * at most 4. `dayOfContentBudget` derives the per-booking totals; `planWindowContent`
 * enforces the per-step cap.
 */
export const CONTENT_STEP_BUDGET: Record<ContentSequenceTrigger, number> = {
  day_of_reveal: 1,
  dayof_post_activity: 2,
  dayof_dinner_game_offer: 1,
  dayof_dinner_game: 1,
};

/** Back-compat alias: the richest window (in-between) cap. */
export const MAX_CONTENT_PER_WINDOW = CONTENT_STEP_BUDGET.dayof_post_activity;

/** Rule (b): max couple-fit nudge (sub-weight-step, so admin targeting leads and
 *  fit refines ties). Split across the couple-signal predicate kinds below. */
export const CONTENT_FIT_BONUS = 6;
const CAT_FIT_UNIT = 6; // scaled by the couple's affinity to the matched category
const AXIS_FIT_UNIT = 4; // scaled by how close the couple sits to the axis threshold
const SIGNAL_FIT_UNIT = 2; // flat, for a matched theme/occasion signal

/** Rule (d): max feedback quality-prior nudge, scaled by mean score above neutral
 *  (3/5); gated by MIN_CONTENT_FEEDBACK so one rating can't swing ranking. Mirrors
 *  match-score.ts::ratingBonus. Near a full weight step, so proven crowd-pleasers
 *  lead ties — "start with the best-scored by feedback". */
export const CONTENT_FEEDBACK_BONUS = 8;
export const MIN_CONTENT_FEEDBACK = 2;

/* -------------------------------- types ---------------------------------- */

/** One predicate as loaded from `content_predicate` (camelCase). */
export interface ContentPredicate {
  param: PredicateParam;
  operator: PredicateOperator;
  value: unknown; // JSON: 42 | ["romance"] | {lat,lng,km} | {axis,value} | [min,max]
  isGate: boolean;
}

/** One AND-group of predicates (`content_rule_set` + its `content_predicate` rows). */
export interface ContentRuleSet {
  weight: number;
  predicates: ContentPredicate[];
  label?: string | null;
}

/** Aggregate feedback for a content item (from `content_feedback_aggregate`). */
export interface ContentFeedbackAggregate {
  avgScore: number;
  count: number;
}

/** A content item as loaded for selection (`content_item` + its rule-sets + feedback). */
export interface ContentItem {
  contentId: number;
  kind: ContentKind;
  sequenceTrigger: ContentSequenceTrigger;
  waComponent?: ContentWaComponent | null;
  bodyNl: string;
  bodyEn: string;
  payload: Record<string, unknown>;
  /** Admin EDITORIAL WEIGHT — how good/important the admin thinks this element is.
   *  Added directly to the score so an admin can deliberately push a favourite
   *  above others (and, at a large enough value, above a better-targeted rival). */
  priority: number;
  isDefault: boolean;
  status: ContentStatus;
  ruleSets: ContentRuleSet[];
  feedback?: ContentFeedbackAggregate | null;
}

/**
 * Everything the worker resolves per booking + sequence step to evaluate targeting.
 * All already loaded in the day-of path (booking, slots, taste, forecast, history).
 */
export interface ContentSelectionContext {
  trigger: ContentSequenceTrigger;
  language: "nl" | "en";
  slotType?: "activity" | "restaurant" | null;
  activityId?: number | null;
  restaurantId?: number | null;
  /** chosen_category ∪ activity_has_category for the matched entity. */
  categories: string[];
  /** entity theme_tags ∪ booking theme_tags. */
  themeTags: string[];
  occasion?: string | null;
  groupSize?: number | null;
  city?: string | null;
  indoorOutdoor?: string | null;
  /** null = forecast unknown → weather/temp predicates fail CLOSED. */
  weather?: "rain" | "clear" | null;
  tempC?: number | null;
  /** minutes since midnight for the step's fire time. */
  timeOfDayMin?: number | null;
  entityLat?: number | null;
  entityLng?: number | null;
  userAxes: Record<string, number>;
  userCategoryVector: Record<string, number>;
  /** Rule (e): content_ids already delivered to this user in ANY prior booking. */
  seenContentIds: ReadonlySet<number>;
}

/* --------------------------- value coercion ------------------------------ */

function asNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) return Number(v);
  return null;
}

function asStrings(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => String(x));
  if (v === null || v === undefined) return [];
  return [String(v)];
}

function asNumberPair(v: unknown): [number, number] | null {
  if (Array.isArray(v) && v.length === 2) {
    const a = asNumber(v[0]);
    const b = asNumber(v[1]);
    if (a !== null && b !== null) return [a, b];
  }
  return null;
}

/** Great-circle distance in km (pure; mirrors worker geo.ts::haversineKm). */
export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.sin(dLng / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/* --------------------------- predicate eval ------------------------------ */

function numCompare(op: PredicateOperator, actual: number, value: unknown): boolean {
  if (op === "between") {
    const pair = asNumberPair(value);
    return pair !== null && actual >= pair[0] && actual <= pair[1];
  }
  const target = asNumber(value);
  if (target === null) return false;
  switch (op) {
    case "eq":
      return actual === target;
    case "gte":
      return actual >= target;
    case "lte":
      return actual <= target;
    default:
      return false;
  }
}

function intersects(a: string[], b: string[]): boolean {
  if (a.length === 0 || b.length === 0) return false;
  const set = new Set(a);
  return b.some((x) => set.has(x));
}

/**
 * Evaluate one predicate against the context. Defensive: missing context or an
 * unrecognised shape → `false` (fail closed), so a mis-authored predicate can
 * never widen a send.
 */
export function evaluatePredicate(p: ContentPredicate, ctx: ContentSelectionContext): boolean {
  switch (p.param) {
    case "activity_id":
      return ctx.activityId != null && numCompare("eq", ctx.activityId, p.value);
    case "restaurant_id":
      return ctx.restaurantId != null && numCompare("eq", ctx.restaurantId, p.value);
    case "slot_type":
      return ctx.slotType != null && asStrings(p.value).includes(ctx.slotType);
    case "language":
      return asStrings(p.value).includes(ctx.language);
    case "city":
      return ctx.city != null && asStrings(p.value).includes(ctx.city);
    case "indoor_outdoor":
      return ctx.indoorOutdoor != null && asStrings(p.value).includes(ctx.indoorOutdoor);
    case "category":
      return intersects(ctx.categories, asStrings(p.value));
    case "theme_tag":
      return intersects(ctx.themeTags, asStrings(p.value));
    case "occasion":
      return ctx.occasion != null && asStrings(p.value).includes(ctx.occasion);
    case "group_size":
      return ctx.groupSize != null && numCompare(p.operator, ctx.groupSize, p.value);
    case "weather":
      // fail closed: unknown forecast never matches a weather-scoped item.
      return ctx.weather != null && asStrings(p.value).includes(ctx.weather);
    case "temp_band":
      return ctx.tempC != null && numCompare("between", ctx.tempC, p.value);
    case "time_of_day":
      return ctx.timeOfDayMin != null && numCompare("between", ctx.timeOfDayMin, p.value);
    case "taste_axis": {
      const v = p.value as { axis?: string; value?: unknown } | null;
      if (!v || typeof v.axis !== "string") return false;
      const actual = ctx.userAxes[v.axis];
      if (actual === undefined) return false;
      return numCompare(p.operator, actual, v.value);
    }
    case "geo_radius": {
      const v = p.value as { lat?: unknown; lng?: unknown; km?: unknown } | null;
      const lat = asNumber(v?.lat);
      const lng = asNumber(v?.lng);
      const km = asNumber(v?.km);
      if (lat === null || lng === null || km === null) return false;
      if (ctx.entityLat == null || ctx.entityLng == null) return false; // fail closed
      return haversineKm({ lat, lng }, { lat: ctx.entityLat, lng: ctx.entityLng }) <= km;
    }
    default:
      return false;
  }
}

/* ------------------------- rule-set + item scoring ----------------------- */

/**
 * Rule (b) couple-fit nudge for a matched rule-set: rewards sets that matched on
 * COUPLE signals (taste axes, category, theme, occasion) — and scales by how
 * strongly this couple actually fits — over sets matched only on generic context
 * (language, city, slot_type). Clamped to CONTENT_FIT_BONUS so it refines ties
 * rather than overriding the admin's targeting weight.
 */
export function coupleFit(rs: ContentRuleSet, ctx: ContentSelectionContext): number {
  let fit = 0;
  for (const p of rs.predicates) {
    if (!COUPLE_SIGNAL_PARAMS.has(p.param)) continue;
    if (p.param === "category") {
      const cats = asStrings(p.value);
      const strengths = cats.map((c) => ctx.userCategoryVector[c] ?? 0);
      fit += Math.max(0, ...strengths, 0) * CAT_FIT_UNIT;
    } else if (p.param === "taste_axis") {
      const v = p.value as { axis?: string } | null;
      const actual = v && typeof v.axis === "string" ? ctx.userAxes[v.axis] : undefined;
      // closeness of the couple's axis to its [-1,1] extreme (stronger signal = better fit)
      fit += actual === undefined ? 0 : Math.min(1, Math.abs(actual)) * AXIS_FIT_UNIT;
    } else {
      // theme_tag / occasion: flat signal reward
      fit += SIGNAL_FIT_UNIT;
    }
  }
  return Math.min(CONTENT_FIT_BONUS, fit);
}

/**
 * Score one rule-set for the context, or `null` if it does not apply.
 * Gates (is_gate) MUST all pass or the set is ineligible; then every soft
 * predicate must match too. A matched set is worth its weight + the couple-fit
 * nudge. A set with NO predicates matches unconditionally (a wildcard set).
 */
export function scoreRuleSet(rs: ContentRuleSet, ctx: ContentSelectionContext): number | null {
  for (const p of rs.predicates) {
    if (p.isGate && !evaluatePredicate(p, ctx)) return null; // gate failed → ineligible
  }
  for (const p of rs.predicates) {
    if (!p.isGate && !evaluatePredicate(p, ctx)) return null; // soft miss → no match
  }
  return rs.weight + coupleFit(rs, ctx);
}

/**
 * Rule (d): feedback quality prior for an item — scaled by mean score above the
 * neutral midpoint, gated by MIN_CONTENT_FEEDBACK. Never lowers a score.
 */
export function contentFeedbackScore(item: ContentItem): number {
  const fb = item.feedback;
  if (!fb || fb.count < MIN_CONTENT_FEEDBACK) return 0;
  const aboveNeutral = (fb.avgScore - 3) / 2; // 3→0, 5→1
  if (aboveNeutral <= 0) return 0;
  return CONTENT_FEEDBACK_BONUS * aboveNeutral;
}

/**
 * Total score for an item in the context, or `null` if no rule-set matches.
 * total = best matching rule-set (weight + couple-fit) + priority + feedback prior.
 * An item with no rule-sets scores only via `is_default` (handled in the fallback
 * ladder), so it never wins over a genuinely targeted item.
 */
export function scoreContentItem(item: ContentItem, ctx: ContentSelectionContext): number | null {
  if (item.ruleSets.length === 0) return null;
  let best: number | null = null;
  for (const rs of item.ruleSets) {
    const s = scoreRuleSet(rs, ctx);
    if (s !== null) best = best === null ? s : Math.max(best, s);
  }
  if (best === null) return null;
  return best + item.priority + contentFeedbackScore(item);
}

/* ------------------------------ selection -------------------------------- */

export interface ScoredContent {
  item: ContentItem;
  score: number;
}

/**
 * Rank the eligible, approved, UNSEEN items for this step, best first.
 * Applies rule (e) suppression (already-experienced items dropped) before scoring.
 * Deterministic tie-break: score → priority → contentId.
 */
export function selectContentForStep(items: ContentItem[], ctx: ContentSelectionContext): ScoredContent[] {
  const scored: ScoredContent[] = [];
  for (const item of items) {
    if (item.status !== "approved") continue;
    if (item.sequenceTrigger !== ctx.trigger) continue;
    if (ctx.seenContentIds.has(item.contentId)) continue; // rule (e)
    const score = scoreContentItem(item, ctx);
    if (score !== null) scored.push({ item, score });
  }
  scored.sort(
    (a, b) =>
      b.score - a.score ||
      b.item.priority - a.item.priority ||
      a.item.contentId - b.item.contentId,
  );
  return scored;
}

/**
 * Rule (a) + variety: from the ranked candidates, take at most `max` items,
 * preferring distinct `kind`s so a window never gets two of the same flavour
 * (e.g. two facts). Falls back to same-kind only if it must fill the budget.
 */
export function planWindowContent(
  scored: ScoredContent[],
  opts: { max?: number; diverseKinds?: boolean } = {},
): ContentItem[] {
  const max = opts.max ?? MAX_CONTENT_PER_WINDOW;
  const diverse = opts.diverseKinds ?? true;
  const picked: ContentItem[] = [];
  const usedKinds = new Set<ContentKind>();
  // First pass: distinct kinds.
  for (const { item } of scored) {
    if (picked.length >= max) break;
    if (diverse && usedKinds.has(item.kind)) continue;
    picked.push(item);
    usedKinds.add(item.kind);
  }
  // Second pass: fill remaining budget regardless of kind.
  if (diverse && picked.length < max) {
    const pickedIds = new Set(picked.map((i) => i.contentId));
    for (const { item } of scored) {
      if (picked.length >= max) break;
      if (pickedIds.has(item.contentId)) continue;
      picked.push(item);
    }
  }
  return picked;
}

export interface StepPick {
  item: ContentItem | null;
  /** true when we fell through targeting to an admin-set default item. */
  fellBackToDefault: boolean;
}

/**
 * Pick the single best item for a step, with the fallback ladder:
 *   1. best-scoring targeted, approved, unseen item; else
 *   2. an approved `is_default` item for the step (unseen preferred); else
 *   3. null → the caller renders TODAY's static template (zero regression).
 */
export function pickContentForStep(items: ContentItem[], ctx: ContentSelectionContext): StepPick {
  const ranked = selectContentForStep(items, ctx);
  if (ranked.length > 0) return { item: ranked[0]!.item, fellBackToDefault: false };

  const forStep = items.filter(
    (i) => i.status === "approved" && i.sequenceTrigger === ctx.trigger && i.isDefault,
  );
  const unseenDefault = forStep.find((i) => !ctx.seenContentIds.has(i.contentId));
  const anyDefault = unseenDefault ?? forStep[0];
  return { item: anyDefault ?? null, fellBackToDefault: anyDefault != null };
}

/** Render an item's body in the booking's language (EN fallback if NL is blank). */
export function renderContentBody(item: ContentItem, language: "nl" | "en"): string {
  if (language === "nl") return item.bodyNl || item.bodyEn;
  return item.bodyEn || item.bodyNl;
}

/**
 * Belt-and-suspenders governance guard: throw if a non-approved item is about to
 * be sent. Selection already filters to `approved`, but call this immediately
 * before an outbound write so a draft can never leak — a red build, not a review
 * miss (mirrors assertOutboundAllowed).
 */
export function assertContentSendable(item: ContentItem): ContentItem {
  if (item.status !== "approved") {
    throw new Error(
      `Content policy violation: content_item ${item.contentId} is "${item.status}", not "approved". ` +
        `Only admin-approved content may be sent (see docs/messaging-governance.md).`,
    );
  }
  return item;
}

/* ----------------- day-of budget + feedback attribution ------------------ */

/** The per-step content cap (rule a) for a given trigger. */
export function contentBudgetForStep(trigger: ContentSequenceTrigger): number {
  return CONTENT_STEP_BUDGET[trigger];
}

export interface DayOfBudget {
  perStep: Partial<Record<ContentSequenceTrigger, number>>;
  total: number;
}

/**
 * The content budget for a whole booking given which slots it has (rule a):
 * 1 before + (2 in-between iff BOTH slots) + 1 afterwards → 2 extras for a
 * single-slot booking, 4 for an activity+restaurant booking.
 */
export function dayOfContentBudget(opts: { hadActivity: boolean; hadRestaurant: boolean }): DayOfBudget {
  const anySlot = opts.hadActivity || opts.hadRestaurant;
  const perStep: Partial<Record<ContentSequenceTrigger, number>> = {};
  if (anySlot) perStep.day_of_reveal = CONTENT_STEP_BUDGET.day_of_reveal; // before the first activity
  if (opts.hadActivity && opts.hadRestaurant) {
    perStep.dayof_post_activity = CONTENT_STEP_BUDGET.dayof_post_activity; // in between (both slots only)
  }
  if (anySlot) perStep.dayof_dinner_game_offer = CONTENT_STEP_BUDGET.dayof_dinner_game_offer; // afterwards
  const total = Object.values(perStep).reduce<number>((sum, n) => sum + (n ?? 0), 0);
  return { perStep, total };
}

export interface AttributedFeedback {
  contentId: number;
  score: number;
}

/**
 * Rule (d) source. The overall NOVEL EXPERIENCE score (1–5) captured after the
 * evening reflects how good the engagement was, so it is attributed to EVERY
 * content item the couple actually received in that booking. These rows land in
 * `content_feedback`, aggregate into each item's quality prior
 * (`contentFeedbackScore`), and lift the best-loved items in future picks.
 */
export function attributeExperienceScoreToContent(
  overallScore: number,
  deliveredContentIds: readonly number[],
): AttributedFeedback[] {
  if (!Number.isFinite(overallScore) || overallScore < 1 || overallScore > 5) {
    throw new Error(`attributeExperienceScoreToContent: overallScore must be 1–5, got ${overallScore}`);
  }
  const unique = [...new Set(deliveredContentIds)];
  return unique.map((contentId) => ({ contentId, score: overallScore }));
}

/* --------------------------- authoring schemas --------------------------- */
/* Zod contracts for the admin CRUD API (thin layer over these). Validated before
 * any insert so payload/predicate shapes are governed, never free-form. */

export const contentPredicateInput = z.object({
  param: z.enum(PREDICATE_PARAMS),
  operator: z.enum(PREDICATE_OPERATORS),
  value: z.unknown(),
  isGate: z.boolean().default(false),
});
export type ContentPredicateInput = z.infer<typeof contentPredicateInput>;

export const contentRuleSetInput = z.object({
  label: z.string().max(120).optional().nullable(),
  weight: z.number().int().min(0).max(1000).default(10),
  predicates: z.array(contentPredicateInput).max(20),
});
export type ContentRuleSetInput = z.infer<typeof contentRuleSetInput>;

export const contentItemInput = z.object({
  kind: z.enum(CONTENT_KINDS),
  sequenceTrigger: z.enum(CONTENT_SEQUENCE_TRIGGERS),
  waComponent: z.enum(CONTENT_WA_COMPONENTS).optional().nullable(),
  bodyNl: z.string().min(1).max(2000),
  bodyEn: z.string().min(1).max(2000),
  payload: z.record(z.string(), z.unknown()).default({}),
  /** Admin editorial weight (how important the admin thinks this element is). */
  priority: z.number().int().min(-100).max(100).default(0),
  isDefault: z.boolean().default(false),
  ruleSets: z.array(contentRuleSetInput).max(10).default([]),
});
export type ContentItemInput = z.infer<typeof contentItemInput>;

/** One-paragraph statement of the engine's contract, for agents/tooling. */
export const CONTENT_ENGINE_SUMMARY =
  "Admins author reusable day-of content (facts/games/instructions/prompts) with " +
  "multi-parameter targeting + an editorial weight; the system only SELECTS + SENDS " +
  "pre-approved items on the four existing day-of triggers. Selection: drop items the " +
  "couple already saw (unique), keep those whose gates+soft predicates match, rank by " +
  "targeting weight + couple-fit + feedback prior + editorial weight, then budget the " +
  "sequence 1-before / 2-between / 1-after (2 extras single-slot, 4 both). Feedback comes " +
  "from a post-experience 1–5 WhatsApp ask; the overall Novel Experience score is " +
  "attributed to the delivered items. No new sends, no AI-authored copy — ever.";
