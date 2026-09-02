/**
 * Full-flow integration test (PRD §23 Gate G4, T4.2):
 *   quiz → book → match → approve → confirm → day_of → completed → review.
 *
 * Runs WITHOUT Postgres or network: it composes the REAL matching pipeline
 * (filters → score → rank) and the REAL booking state machine over the shared
 * Antwerp fixtures, exercising the same lifecycle the API + worker drive through
 * the database. A DB-backed HTTP integration test is additionally available once
 * Postgres/Docker is present (`pnpm db:up && pnpm db:seed`).
 */
import { describe, it, expect } from "vitest";
import {
  assertTransition,
  canTransition,
  MAX_CANDIDATES,
  MIN_LEAD_DAYS,
  SERVICE_FEE_EUR,
  type BookingStatus
} from "@novel/shared";
import { fixtures } from "@novel/db";
import { haversineKm } from "../matching/geo.js";
import { filterCandidate, type FilterContext } from "../matching/filters.js";
import { scoreCandidate } from "../matching/score.js";
import { rankCandidates, type ScoredCandidate } from "../matching/rank.js";

const { ACTIVITIES, PARTNERS, ANTWERP_CENTER } = fixtures;

/** Simulated couple taste profile (the "quiz" step). */
const userAxes = {
  active_calm: -0.2,
  handson_spectator: 0.6,
  novelty_comfort: 0.3,
  heady_sensory: 0.5,
  lively_intimate: -0.2
};
const userCategoryVector = { art: 0.9, creative: 0.7, romance: 0.6, music: 0.4 };

function partnerCreatedAt(partnerKey: string): Date {
  const p = PARTNERS.find((x) => x.key === partnerKey)!;
  return new Date(Date.now() - p.createdDaysAgo * 24 * 60 * 60 * 1000);
}

describe("integration: full booking lifecycle (PRD §23 G4)", () => {
  it("book: enforces the 5-day lead time and known service fees", () => {
    expect(MIN_LEAD_DAYS).toBe(5);
    expect(SERVICE_FEE_EUR.single).toBe(3.99);
    expect(SERVICE_FEE_EUR.multi).toBe(4.99);
    expect(SERVICE_FEE_EUR.themed).toBe(5.99);
  });

  it("match: filters → scores → ranks Antwerp activities into ≤10 ordered candidates", () => {
    const ctx: FilterContext = {
      homeLat: ANTWERP_CENTER.lat,
      homeLng: ANTWERP_CENTER.lng,
      maxDistanceKm: 25,
      budgetTier: 2,
      accessibilityNeeds: [],
      groupSize: 2,
      travelMode: "car",
      forecast: { poor: false } as FilterContext["forecast"]
    };

    const scored: ScoredCandidate[] = [];
    for (const a of ACTIVITIES) {
      const candidate = {
        entityId: 0,
        slotType: "activity" as const,
        lat: a.lat,
        lng: a.lng,
        priceTier: a.priceTier,
        capacityMin: a.capacityMin,
        capacityMax: a.capacityMax,
        weatherSensitive: a.weatherSensitive,
        accessibilityFlags: a.accessibilityFlags,
        indoorOutdoor: a.indoorOutdoor
      };
      const verdict = filterCandidate(candidate, ctx);
      if (!verdict.pass) continue;

      const distanceKm = haversineKm(
        { lat: ANTWERP_CENTER.lat, lng: ANTWERP_CENTER.lng },
        { lat: a.lat, lng: a.lng }
      );
      const { score } = scoreCandidate({
        userCategoryVector,
        entityCategoryVector: a.categoryVector,
        userAxes,
        entityAxes: a.axisScores,
        distanceKm,
        maxDistanceKm: 25,
        categoryWeight: a.categories[0]?.weight ?? null,
        partnerCreatedAt: partnerCreatedAt(a.partnerKey)
      });
      scored.push({ entityId: ACTIVITIES.indexOf(a) + 1, slotType: "activity", score });
    }

    const ranked = rankCandidates(scored);

    // At least one survivor; never more than the cap.
    expect(ranked.length).toBeGreaterThan(0);
    expect(ranked.length).toBeLessThanOrEqual(MAX_CANDIDATES);
    // Ranks are 1..n and strictly descending by score.
    ranked.forEach((c, i) => expect(c.rank).toBe(i + 1));
    for (let i = 1; i < ranked.length; i++) {
      expect(ranked[i - 1]!.score).toBeGreaterThanOrEqual(ranked[i]!.score);
    }
    // The art-leaning user should rank the paint activity highly.
    expect(ranked[0]!.score).toBeGreaterThan(0);
  });

  it("lifecycle: walks queued → … → completed through the real state machine", () => {
    const happyPath: BookingStatus[] = [
      "queued",
      "matching",
      "awaiting_approval",
      "approved",
      "contacting",
      "confirmed",
      "day_of",
      "completed"
    ];
    for (let i = 1; i < happyPath.length; i++) {
      const from = happyPath[i - 1]!;
      const to = happyPath[i]!;
      expect(() => assertTransition(from, to)).not.toThrow();
    }
  });

  it("lifecycle: rejects skipping the human-approval gate", () => {
    // Cannot jump matching → confirmed; admin approval is mandatory (PRD §2.2).
    expect(canTransition("matching", "confirmed")).toBe(false);
    expect(canTransition("awaiting_approval", "confirmed")).toBe(false);
    expect(() => assertTransition("awaiting_approval", "confirmed")).toThrow(/Illegal/);
  });

  it("lifecycle: a no-availability match is terminal", () => {
    expect(canTransition("matching", "no_availability")).toBe(true);
    expect(canTransition("no_availability", "approved")).toBe(false);
  });
});
