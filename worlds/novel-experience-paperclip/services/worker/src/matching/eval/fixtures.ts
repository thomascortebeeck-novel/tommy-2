/**
 * Labeled eval fixtures (NOVA-19): quiz→ideal-experience pairs over the curated
 * Antwerp activity set. The candidate POOL is derived directly from the shared
 * fixtures so it never drifts from seed/matching data; each labeled CASE encodes
 * a couple's quiz profile and the experience(s) a human would consider the right
 * surprise for them. Used by the eval harness + its regression test, and the
 * `run-eval` CLI report.
 */
import { ACTIVITIES, PARTNERS, ANTWERP_CENTER } from "@novel/db/fixtures/antwerp";
import type { EvalCandidate, LabeledCase } from "./harness.js";

function partnerCreatedAt(partnerKey: string): Date {
  const p = PARTNERS.find((x) => x.key === partnerKey);
  const days = p?.createdDaysAgo ?? 365;
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

/** Candidate pool: every Antwerp activity fixture as an `EvalCandidate`. */
export const EVAL_POOL: EvalCandidate[] = ACTIVITIES.map((a) => ({
  key: a.key,
  slotType: "activity" as const,
  lat: a.lat,
  lng: a.lng,
  priceTier: a.priceTier,
  capacityMin: a.capacityMin,
  capacityMax: a.capacityMax,
  weatherSensitive: a.weatherSensitive,
  indoorOutdoor: a.indoorOutdoor,
  accessibilityFlags: a.accessibilityFlags,
  axisScores: a.axisScores,
  categoryVector: a.categoryVector,
  themeTags: a.themeTags,
  categoryWeight: null,
  partnerCreatedAt: partnerCreatedAt(a.partnerKey)
}));

const act = (key: string) => ACTIVITIES.find((a) => a.key === key)!;

/** Common gate context shared by the cases (home = centre, generous radius). */
const baseQuiz = {
  homeLat: ANTWERP_CENTER.lat,
  homeLng: ANTWERP_CENTER.lng,
  maxDistanceKm: 25,
  accessibilityNeeds: [] as string[],
  groupSize: 2,
  travelMode: "car" as const
};

/**
 * Labeled cases. Each quiz's axes are anchored to the ideal experience's own
 * axis signature (an explicit, defensible "ideal taste"), with a category vector
 * and theme/occasion signals that a real couple with that taste would express.
 */
export const EVAL_CASES: LabeledCase[] = [
  {
    id: "artsy-handson-couple",
    description: "Loves making art by hand, cozy candlelit evening, anniversary",
    quiz: {
      ...baseQuiz,
      axes: { ...act("a_paint").axisScores },
      categoryVector: { art: 1.0, creative: 0.8, romance: 0.6 },
      themePreferences: ["artsy"],
      occasion: "anniversary",
      budgetTier: 2
    },
    idealKeys: ["a_paint"]
  },
  {
    id: "hands-on-makers",
    description: "Very hands-on makers who want to craft something together",
    quiz: {
      ...baseQuiz,
      axes: { ...act("a_pottery").axisScores },
      categoryVector: { creative: 1.0, art: 0.7, romance: 0.5 },
      themePreferences: ["artsy"],
      occasion: "first-date",
      budgetTier: 2
    },
    idealKeys: ["a_pottery"]
  },
  {
    id: "active-adventurers",
    description: "Active outdoorsy couple chasing a sunset adventure",
    quiz: {
      ...baseQuiz,
      axes: { ...act("a_kayak").axisScores },
      categoryVector: { adventure: 1.0, outdoor: 0.9, active: 0.8 },
      themePreferences: ["adventurous"],
      occasion: "just-because",
      budgetTier: 3
    },
    idealKeys: ["a_kayak"]
  },
  {
    id: "puzzle-solvers",
    description: "Playful problem-solvers who want a novel hands-on challenge",
    quiz: {
      ...baseQuiz,
      axes: { ...act("a_escape").axisScores },
      categoryVector: { adventure: 0.8, creative: 0.5, active: 0.4 },
      themePreferences: ["adventurous"],
      occasion: "birthday",
      budgetTier: 2
    },
    idealKeys: ["a_escape"]
  },
  {
    id: "intimate-music-lovers",
    description: "Quiet, sensory couple who love live music in an intimate room",
    quiz: {
      ...baseQuiz,
      axes: { ...act("a_jazz").axisScores },
      categoryVector: { music: 1.0, romance: 0.7, culture: 0.6 },
      themePreferences: ["nightlife"],
      occasion: "anniversary",
      budgetTier: 3
    },
    idealKeys: ["a_jazz"]
  },
  {
    id: "sensory-foodies",
    description: "Sensory foodies who want a tasting-led experience",
    quiz: {
      ...baseQuiz,
      axes: { ...act("a_choc").axisScores },
      categoryVector: { food: 1.0, culture: 0.5, romance: 0.3 },
      themePreferences: ["foodie"],
      occasion: "just-because",
      budgetTier: 2
    },
    idealKeys: ["a_choc"]
  }
];
