/** Locked business constants (PRD §1.3, §1.4, §6.2). */

/** Service fee in EUR by booking type (PRD §15.8). */
export const SERVICE_FEE_EUR = {
  single: 3.99,
  multi: 4.99,
  // 5.90 → 5.99 (operator 2026-07-23, spec H5): the three fees are the ONLY
  // three Stripe products (lookup_keys novel_fee_*) — gift vouchers sell the
  // same trio (G4).
  themed: 5.99
} as const;

/** Minimum days between booking creation and the experience date (PRD §1.4). */
export const MIN_LEAD_DAYS = 5;

/** Group size bounds (PRD §1.4). */
export const GROUP_SIZE = { min: 2, max: 6 } as const;

/** Hours-before window for the auto-refund guarantee (PRD §FR-BILL-4). */
export const AUTO_REFUND_HOURS = 24;

/** History exclusion window in days (PRD §FR-BROWSE-2). */
export const HISTORY_WINDOW_DAYS = 90;

/** Scoring weights — must equal PRD §6.2 (as amended 2026-07-08) exactly
 *  (Gate G2 asserts this).
 *
 *  Operator amendment 2026-07-08: distance is a HARD GATE only (filters.ts
 *  excludes anything beyond max_distance_km) — closeness within the radius
 *  earns no points, so distanceFactor is 0. Its released 15% moved to couple
 *  FEEDBACK: RATING_MATCH_BONUS is now 0.15, scaled off the venue's mean
 *  post-experience rating (the 1–5 WhatsApp asks). */
export const SCORE_WEIGHTS = {
  tasteCosine: 0.4,
  axisAlignment: 0.3,
  distanceFactor: 0,
  categoryStrength: 0.15,
  freshnessBonus: 0.05
} as const;

/** Max ranked candidates persisted per match (PRD §FR-MATCH-3). */
export const MAX_CANDIDATES = 10;

/** New-partner freshness threshold in days (PRD §6.2). */
export const FRESHNESS_DAYS = 30;

/** Travel-time hard cap in minutes (PRD §6.1 geo filter). */
export const MAX_TRAVEL_MIN = 90;

/** Fri/Sat only — JS getUTCDay(): 5 = Friday, 6 = Saturday (PRD §1.4). */
export const ALLOWED_WEEKDAYS = [5, 6] as const;

/** NOVA-75 weekend slot inventory. Each Fri/Sat evening start window holds a
 *  finite number of couples; a booking reserves one unit of (date, start_time)
 *  capacity inside the booking-create transaction (conflict-safe — see the
 *  `slot_inventory` table). Windows mirror `StartTimePref` (30-min steps
 *  14:00–22:00, operator 2026-07-22); unseeded windows auto-create on first
 *  reserve, so the seed list and the enum only need to stay in sync here. */
export const EVENING_SLOT_WINDOWS = [
  "14:00", "14:30", "15:00", "15:30", "16:00", "16:30", "17:00", "17:30",
  "18:00", "18:30", "19:00", "19:30", "20:00", "20:30", "21:00", "21:30",
  "22:00",
] as const;

/** Default couples capacity per Fri/Sat evening window (NOVA-75). Mirrored by the
 *  `slot_inventory.capacity` column default; the seed pre-creates rows with it. */
export const DEFAULT_SLOT_CAPACITY = 8;

/** How many upcoming weekends the seed pre-creates slot inventory for (NOVA-75).
 *  Bookings further out auto-create their window row on first reserve. */
export const SLOT_SEED_WEEKENDS = 8;

/** Canonical occasion taxonomy for the quiz + booking (NOVA-16).
 *  Slugs are the stable keys persisted on bookings + the occasions table;
 *  labels are translated in the web app (`taxonomy.occasion_<slug>`). */
export const OCCASIONS = [
  "anniversary",
  "birthday",
  "first-date",
  "reconciliation",
  "just-because"
] as const;

/** Themed-experience tag set (NOVA-16). Tags an experience's vibe so the quiz +
 *  booking can express a theme preference and matching can weight accordingly.
 *  Inferred `Occasion`/`ExperienceTheme` types live in schemas.ts (single source). */
export const EXPERIENCE_THEMES = [
  "foodie",
  "adventurous",
  "artsy",
  "cozy",
  "nightlife"
] as const;

/** Max additive weight for a venue's post-experience feedback (NOVA-10 loop;
 *  the 1–5 WhatsApp asks: overall / activity / restaurant). Scaled by how far
 *  the venue's mean rating sits above the neutral midpoint (3 of 5); ratings
 *  at/below neutral add nothing, so unreviewed/new venues are never punished.
 *  Operator amendment 2026-07-08: raised 0.05 → 0.15, absorbing the released
 *  distanceFactor weight (distance is a hard gate, not a score component). */
export const RATING_MATCH_BONUS = 0.15;

/** Minimum collected reviews before a venue's aggregate rating nudges matching.
 *  Avoids letting a single rating swing rankings (NOVA-10). */
export const MIN_RATINGS_FOR_BONUS = 2;

/** Max additive nudge when a candidate's vibe fits the booking's occasion
 *  (NOVA-19). Like RATING_MATCH_BONUS this sits OUTSIDE the
 *  locked §6.2 SCORE_WEIGHTS so Gate G2 is untouched; only fires when an occasion
 *  is supplied and the candidate's theme_tags intersect that occasion's affinity. */
export const OCCASION_MATCH_BONUS = 0.05;

/** Occasion → theme-tag affinity (NOVA-19). Maps each occasion slug to the
 *  themed-experience vibes that suit it, so the scorer can reward candidates
 *  whose own `theme_tags` match the booking's occasion even when the couple did
 *  not explicitly pick those themes. Keys are OCCASIONS slugs; values are
 *  EXPERIENCE_THEMES tags. Tunable surface lives in the worker match config. */
export const OCCASION_THEME_AFFINITY: Record<string, string[]> = {
  anniversary: ["cozy", "foodie"],
  birthday: ["nightlife", "foodie"],
  "first-date": ["cozy", "artsy"],
  reconciliation: ["cozy"],
  "just-because": ["adventurous", "foodie"]
};

/** Default offline-eval acceptance thresholds (NOVA-19). The eval harness in the
 *  worker scores a labeled quiz→ideal-experience fixture set under a weight set
 *  and reports precision@1 / precision@k / coverage; the regression test asserts
 *  the shipped DEFAULT_MATCH_WEIGHTS clear these bars. Not part of §6.2. */
export const MATCH_EVAL_TARGETS = {
  /** Fraction of cases whose ideal experience ranks #1. */
  minPrecisionAt1: 0.6,
  /** Fraction of cases whose ideal experience appears in the top-K. */
  minPrecisionAtK: 0.8,
  /** Fraction of cases that yield at least one eligible candidate. */
  minCoverage: 1.0,
  /** K for precision@k. */
  k: 3
} as const;

/** NOVA-17 weather-aware contingency. A booking's matched *outdoor* &
 *  weather-sensitive activity is flagged "at risk" when the Fri/Sat-evening
 *  forecast crosses either threshold: rain probability ≥ this %, or windspeed ≥
 *  this km/h. Mirrors the §6.1 match-time filter so a candidate excluded at match
 *  and a confirmed match re-checked day-of use the same bar. */
export const WEATHER_POOR_RAIN_PCT = 60;
export const WEATHER_POOR_WIND_KMH = 40;

/** In-memory forecast cache TTL in ms (NOVA-655). 6 h per city+slot so a
 *  single Fri/Sat sweep stays well within Open-Meteo free-tier rate limits;
 *  short enough that a day-of re-run will see the latest forecast. */
export const WEATHER_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

/** Maximum daily temperature (°C) at which we consider an evening "cold"
 *  (NOVA-655). At or below this threshold the scorer biases toward indoor
 *  venues and shows a cosy-hint on the booking status page. */
export const WEATHER_COLD_MAX_TEMP_C = 10;

/** Day-of contingency look-ahead in days (NOVA-17). The worker re-checks the live
 *  forecast for confirmed/day-of bookings whose date is within this window of
 *  `now`, so a stored outdoor match is caught before the evening. */
export const CONTINGENCY_WINDOW_DAYS = 3;

// VOUCHER_AMOUNTS_EUR deleted (G4, 2026-07-23): gift vouchers are the three
// SERVICE_FEE_EUR products — one price source, no separate face-value map.

/** Down-weight applied when an outdoor venue is scored against a poor-weather
 *  forecast (NOVA-253). Additive, outside §6.2 SCORE_WEIGHTS so Gate G2 is
 *  untouched. Outdoor + clear forecast → no penalty. Indoor → no penalty. */
export const WEATHER_OUTDOOR_PENALTY = -0.10;

/** Per-repeat penalty applied once per colliding category and once per
 *  colliding cuisine type already in the booking chain (NOVA-253). Ensures the
 *  Activity→Restaurant pair stays varied. Additive, outside §6.2. */
export const DIVERSITY_REPEAT_PENALTY = -0.07;

/** Positive boost applied once per allergen a restaurant has DECLARED it can
 *  cater to that the user is allergic to (restriction-model 2026-07-24).
 *  Allergies are SOFT (operator decision) — they never exclude a venue, they
 *  only rank allergen-friendly venues higher. Additive, outside §6.2
 *  SCORE_WEIGHTS so Gate G2 is untouched. Capped in `allergyBonus()`. */
export const ALLERGY_ACCOMMODATION_BONUS = 0.03;

/** Minimum acceptable match total before the scorer fires a low-confidence
 *  alert via the shared notifier (NOVA-253). Below this the pool is thin or
 *  the profile is misaligned — still a valid candidate, just flagged. */
export const LOW_CONFIDENCE_MATCH_THRESHOLD = 0.40;

/** GDPR PII retention window in days (NOVA-22). Booking/quiz free-text PII and
 *  identifying user fields older than this are *anonymized* — never deleted
 *  (hard rail §24.2). Default ≈2 years; the worker retention sweep accepts an
 *  env (`PII_RETENTION_DAYS`) or per-task override. The append-only
 *  billing_ledger is exempt: financial records are retained under a separate
 *  legal-obligation basis (see docs/gdpr-data-map.md). */
export const PII_RETENTION_DAYS = 730;

/* ---------------- Flows v2: day-of segments + game matching ----------------
 * Spec: docs/superpowers/specs/2026-07-09-conversation-flows-and-games-design.md
 */

/** The five taste axes shared by the quiz, partner experiences and games. */
export const AXIS_KEYS = [
  "active_calm",
  "handson_spectator",
  "novelty_comfort",
  "heady_sensory",
  "lively_intimate",
] as const;
export type AxisKey = (typeof AXIS_KEYS)[number];

/** Typed segments of the evening a day-of flow node can anchor to. The
 *  resolver maps during_activity/during_restaurant to whichever leg has that
 *  slot type; segments that don't exist for a booking are silently skipped. */
export const DAYOF_SEGMENTS = [
  "reveal",
  "before_first",
  "during_first_leg",
  "during_activity",
  "during_restaurant",
  "between",
  "during_second_leg",
  "wrap_up",
] as const;
export type DayofSegment = (typeof DAYOF_SEGMENTS)[number];

/** Timing tags a game may declare (game_profiles.timing_tags): which slots of
 *  the evening it is eligible to fill. at_confirmation = the moment the
 *  booking confirms (days before the evening). */
export const GAME_TIMING_TAGS = [
  "at_confirmation",
  "before_first",
  "during_activity",
  "between",
  "during_restaurant",
  "after_last",
] as const;
export type GameTimingTag = (typeof GAME_TIMING_TAGS)[number];

/** Governance cap: max flow blocks per day-of segment (generalises the
 *  3-facts-per-position interstitial cap, which stays for the legacy path). */
export const DAYOF_MAX_BLOCKS_PER_SEGMENT = 5;

/** Game-matching blend (operator-approved 2026-07-09). Personalisation
 *  dominates; admin priority and feedback share the rest. Sums to 1. */
export const GAME_SCORE_WEIGHTS = {
  axisAlignment: 0.5,
  priority: 0.25,
  feedback: 0.25,
} as const;

/** Minimum samples (offers / evening ratings) before a game's feedback half
 *  counts; below the gate that half sits at the neutral baseline so new games
 *  are neither boosted nor buried. */
export const MIN_GAME_FEEDBACK_SAMPLES = 2;
export const GAME_FEEDBACK_NEUTRAL = 0.5;

/** Soft penalty when a candidate's game_type was already picked for another
 *  slot of the same evening (no two quizzes in one night). */
export const GAME_TYPE_REPEAT_PENALTY = -0.05;
