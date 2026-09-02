/**
 * Contract for venue_suggestions.extracted_payload (2026-07-26 pipeline).
 * The extraction skill (Phase 3) produces this; the admin review screen
 * (Phase 2) reads it to pre-fill the publish forms. Kept as a plain TS type
 * (not strict Zod) because it evolves faster than the DB columns; only the
 * subset that maps to RestaurantCreate/ActivityCreate is persisted at publish.
 */
export interface ExtractedPartner {
  companyName?: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  website?: string;
  description?: string;
  bookingChannel?: "api" | "web_widget" | "email" | "phone" | "walk_in";
  bookingChannelDetails?: Record<string, unknown>;
}

export interface ExtractedRestaurant {
  name?: string;
  lat?: number;
  lng?: number;
  priceTier?: number;      // 1..5
  capacityMax?: number;
  address?: string;
  descriptionNl?: string;
  descriptionEn?: string;
  foodTypes?: string[];
  accessibilityFlags?: string[];
  themeTags?: string[];
}

export interface ExtractedActivity {
  name?: string;
  lat?: number;
  lng?: number;
  priceTier?: number;
  durationMin?: number;
  capacityMin?: number;
  capacityMax?: number;
  indoorOutdoor?: "indoor" | "outdoor" | "both";
  weatherSensitive?: boolean;
  language?: string;
  address?: string;
  descriptionNl?: string;
  descriptionEn?: string;
  accessibilityFlags?: string[];
  themeTags?: string[];
  categories?: { category: string; weight: number }[];
}

/** Course-grouped dish candidates for the menu_roulette game (persist deferred). */
export interface ExtractedGameMenu {
  starter?: { name: string; description?: string; dietary?: string[] }[];
  main?: { name: string; description?: string; dietary?: string[] }[];
  dessert?: { name: string; description?: string; dietary?: string[] }[];
}

/**
 * Booking feasibility for the app's core audience (couples / small groups) —
 * REQUIRED for activities. A venue that can't take 2 people, or needs booking
 * weeks ahead, is operationally unusable and must be flagged.
 */
export interface GroupSize {
  min?: number;          // smallest bookable party. >2 fails the couples audience.
  max?: number;          // largest bookable party
  couplesOk?: boolean;   // can a party of 2 book the base experience?
  note?: string;         // e.g. "min 8 for chocolate workshop; open sessions take 2"
}

export interface BookingLeadTime {
  minNoticeHours?: number;  // how far ahead you MUST book (0 = same-day/walk-in)
  maxAdvanceDays?: number;  // how far ahead booking opens
  shortNoticeOk?: boolean;  // bookable within ~48h? false = operationally hard
  note?: string;            // e.g. "requires 4 weeks notice"
}

export interface AvailabilitySession {
  start: string;          // ISO datetime of a concrete upcoming session
  end?: string;
  spotsOpen?: boolean;
}

/**
 * When the venue/activity actually runs — essential so matching only offers it
 * inside a participant's booking window.
 * - on_demand: bookable any time within opening hours (e.g. climbing gym)
 * - opening_hours: restaurant-style service windows
 * - fixed_timeslots: recurring slots on set days/times (e.g. dance class Tue 19:00)
 * - scheduled_sessions: discrete dated events (workshops with a calendar)
 */
export interface Availability {
  type: "on_demand" | "opening_hours" | "fixed_timeslots" | "scheduled_sessions" | "unknown";
  days?: string[];                       // e.g. ["tue","wed","thu","fri","sat"]
  timeslots?: string[];                  // e.g. ["19:00","20:30"]
  openHours?: Record<string, string>;    // { mon: "10:00-22:00", ... }
  sessionCalendarUrl?: string;           // where upcoming sessions are listed
  upcomingSessions?: AvailabilitySession[];
  note?: string;
}

export interface VenueExtraction {
  partner?: ExtractedPartner;
  restaurant?: ExtractedRestaurant;
  activity?: ExtractedActivity;
  imageSourceUrls?: string[];
  funFact?: string;              // persist deferred (restaurants.fun_fact)
  openingHours?: Record<string, unknown>; // persist deferred
  priceBand?: string;            // "€".."€€€€"; persist deferred
  gameMenu?: ExtractedGameMenu;  // persist deferred
  googleRating?: { value: number; count: number };
  phobiaAttributes?: string[];   // activity-relevant; advisory
  groupSize?: GroupSize;         // REQUIRED for activities — must accept a party of 2
  bookingLeadTime?: BookingLeadTime; // REQUIRED for activities — short-notice feasible?
  availability?: Availability;   // REQUIRED — when it runs (fits booking window)
  notes?: string;                // free-text for the human reviewer
}

/** The confidence-annotated axis map stored in venue_suggestions.axis_scores. */
export type AxisScoreMap = Record<string, { value: number; confidence: number; rationale: string }>;
