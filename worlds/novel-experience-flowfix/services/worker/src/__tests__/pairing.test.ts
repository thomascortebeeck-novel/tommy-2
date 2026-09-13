import { describe, it, expect } from "vitest";
import { buildPairing } from "../matching/pairing.js";

function makeCandidate(entityId: number, score: number) {
  return { entityId, slotType: "activity" as const, score, rank: 1 };
}

describe("buildPairing", () => {
  it("returns null when the activities list is empty", () => {
    expect(buildPairing([], [makeCandidate(1, 0.8)])).toBeNull();
  });

  it("returns null when the restaurants list is empty", () => {
    expect(buildPairing([makeCandidate(1, 0.8)], [])).toBeNull();
  });

  it("returns null when both lists are empty", () => {
    expect(buildPairing([], [])).toBeNull();
  });

  it("picks the top (first) activity and restaurant", () => {
    const activities = [makeCandidate(10, 0.9), makeCandidate(11, 0.5)];
    const restaurants = [makeCandidate(20, 0.7), makeCandidate(21, 0.3)];
    const result = buildPairing(activities, restaurants);
    expect(result).not.toBeNull();
    expect(result!.activity.entityId).toBe(10);
    expect(result!.restaurant.entityId).toBe(20);
  });

  it("combinedScore is the average of the two top scores", () => {
    const result = buildPairing(
      [makeCandidate(1, 0.8)],
      [makeCandidate(2, 0.6)]
    );
    expect(result!.combinedScore).toBeCloseTo(0.7, 5);
  });

  it("combinedScore of two identical scores equals that score", () => {
    const result = buildPairing(
      [makeCandidate(1, 0.5)],
      [makeCandidate(2, 0.5)]
    );
    expect(result!.combinedScore).toBeCloseTo(0.5, 5);
  });
});
