/**
 * T-24h essentials composer (spec H4, 2026-07-23).
 *
 * Builds the ONE venue-anonymous message a couple receives 24 hours before
 * their booking starts: per-stop dress codes, the partners' practical
 * must-knows (language-matched, falling back to the other language when one
 * side is missing), the strictest minimum age across the route, and — when
 * the whole route covers every accessibility need from the profile — a short
 * reassurance line (soft signal, mirrors the G3 accessibility-matched
 * rationale rule).
 *
 * MYSTERY RULE: venue names never enter this module. Stops are addressed by
 * ordinal only ("voor jullie eerste stop: …"). When no partner provided any
 * data yet, a friendly generic fallback keeps the T-24h promise (landing §H3)
 * honest without pretending to know specifics.
 */

export interface EssentialsVenueInput {
  slotType: "activity" | "restaurant";
  dressCode: string | null;
  essentialsNl: string | null;
  essentialsEn: string | null;
  minAge: number | null;
  accessibilityFlags: string[];
}

export interface EssentialsInput {
  lang: "nl" | "en";
  firstName: string | null;
  /** "19:00" — derived from start_time_pref upstream. */
  startTimeLabel: string;
  /** Matched venues in confirmed_time order. */
  venues: EssentialsVenueInput[];
  /** RESTRICTION_TO_VENUE_FLAG-mapped needs from the user's profile. */
  profileNeedFlags: string[];
}

export interface EssentialsMessage {
  title: string;
  body: string;
  /** The content lines ONLY (no greeting/intro/outro), joined with " • " on a
   *  single line — the Meta `essentials_24h` template's {{3}} parameter.
   *  Template parameter values may not contain newlines (Cloud API rejects
   *  them), and the template body already carries greeting + sign-off. */
  waParamLine: string;
}

const COPY = {
  nl: {
    title: (time: string) => `Morgen om ${time} — de essentials`,
    greeting: (name: string | null) => (name ? `Hoi ${name}!` : "Hoi!"),
    intro: "Nog 24 uur — hier is alles wat jullie moeten weten (de rest blijft een verrassing):",
    stop: ["jullie eerste stop", "jullie tweede stop", "jullie derde stop"],
    single: "jullie avond",
    dress: (label: string, code: string) => `Dresscode voor ${label}: ${code}.`,
    minAge: (age: number) => `Let op: minimumleeftijd ${age} jaar.`,
    reassurance: "We hebben rekening gehouden met jullie voorkeuren — alles op de route is erop afgestemd.",
    fallback: (time: string) =>
      `Comfortabel en weerbestendig gekleed komen is altijd goed. Tot morgen om ${time}!`,
    outro: (time: string) => `Tot morgen om ${time}! 🎉`,
  },
  en: {
    title: (time: string) => `Tomorrow at ${time} — the essentials`,
    greeting: (name: string | null) => (name ? `Hi ${name}!` : "Hi!"),
    intro: "24 hours to go — here is everything you need to know (the rest stays a surprise):",
    stop: ["your first stop", "your second stop", "your third stop"],
    single: "your evening",
    dress: (label: string, code: string) => `Dress code for ${label}: ${code}.`,
    minAge: (age: number) => `Please note: minimum age ${age} years old.`,
    reassurance: "We took your preferences into account — everything on the route is matched to them.",
    fallback: (time: string) =>
      `Comfortabel, weather-proof clothing is always a good idea. See you tomorrow at ${time}!`,
    outro: (time: string) => `See you tomorrow at ${time}! 🎉`,
  },
} as const;

export function buildEssentialsMessage(input: EssentialsInput): EssentialsMessage {
  const c = COPY[input.lang];
  // Content lines are tracked separately from the framing (greeting/intro/
  // outro): push/email get the full framed body, WhatsApp gets ONLY the
  // content as the template's {{3}} parameter (the template body carries its
  // own greeting + sign-off).
  const content: string[] = [];

  const multi = input.venues.length > 1;

  input.venues.forEach((v, i) => {
    const label = multi ? (c.stop[i] ?? c.stop[c.stop.length - 1]!) : c.single;
    if (v.dressCode) {
      content.push(c.dress(label, v.dressCode));
    }
    const essentials =
      input.lang === "nl" ? (v.essentialsNl ?? v.essentialsEn) : (v.essentialsEn ?? v.essentialsNl);
    if (essentials) {
      // Prefix multi-stop essentials with the ordinal so the line stays
      // attributable without naming the venue.
      content.push(multi ? `${capitalize(label)}: ${essentials}` : essentials);
    }
  });

  // Strictest minimum age across the route — a 16+ activity and an 18+ bar
  // means the evening is 18+.
  const ages = input.venues.map((v) => v.minAge).filter((a): a is number => a !== null);
  if (ages.length > 0) {
    content.push(c.minAge(Math.max(...ages)));
  }

  // Reassurance only on FULL coverage — a partial match would over-promise.
  if (input.profileNeedFlags.length > 0) {
    const union = new Set(input.venues.flatMap((v) => v.accessibilityFlags));
    if (input.profileNeedFlags.every((f) => union.has(f))) {
      content.push(c.reassurance);
    }
  }

  const hasAnyContent = content.length > 0;
  if (!hasAnyContent) {
    // Friendly generic fallback while the catalog fields are still empty.
    content.push(c.fallback(input.startTimeLabel));
  }

  const lines: string[] = [c.greeting(input.firstName), c.intro, "", ...content];
  if (hasAnyContent) {
    lines.push("", c.outro(input.startTimeLabel));
  }

  return {
    title: c.title(input.startTimeLabel),
    body: lines.join("\n").replace(/\n{3,}/g, "\n\n").trim(),
    waParamLine: content.join(" • ").replace(/\s*\n\s*/g, " "),
  };
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
