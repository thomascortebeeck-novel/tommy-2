import { describe, it, expect } from "vitest";
import { rankCandidates, rankCandidatesWithPin } from "../matching/rank.js";
import { MAX_CANDIDATES } from "@novel/shared";

function makeScoredList(n: number) {
  return Array.from({ length: n }, (_, i) => ({
    entityId: i + 1,
    slotType: "activity" as const,
    // score random but deterministic: highest = first item
    score: (n - i) / n,
  }));
}

describe("rankCandidates", () => {
  it(`caps output at MAX_CANDIDATES (${MAX_CANDIDATES}) when given more`, () => {
    const input = makeScoredList(15);
    const ranked = rankCandidates(input);
    expect(ranked.length).toBe(MAX_CANDIDATES);
  });

  it("returns all items when fewer than MAX_CANDIDATES", () => {
    const input = makeScoredList(5);
    const ranked = rankCandidates(input);
    expect(ranked.length).toBe(5);
  });

  it("assigns rank 1..n in order", () => {
    const ranked = rankCandidates(makeScoredList(5));
    ranked.forEach((r, i) => expect(r.rank).toBe(i + 1));
  });

  it("sorts descending by score (rank 1 = highest score)", () => {
    const input = [
      { entityId: 1, slotType: "activity" as const, score: 0.3 },
      { entityId: 2, slotType: "activity" as const, score: 0.9 },
      { entityId: 3, slotType: "activity" as const, score: 0.6 },
    ];
    const ranked = rankCandidates(input);
    expect(ranked[0]!.entityId).toBe(2); // score 0.9
    expect(ranked[0]!.rank).toBe(1);
    expect(ranked[1]!.entityId).toBe(3); // score 0.6
    expect(ranked[2]!.entityId).toBe(1); // score 0.3
  });

  it("does not mutate the input array", () => {
    const input = makeScoredList(3);
    const origOrder = input.map((c) => c.entityId);
    rankCandidates(input);
    expect(input.map((c) => c.entityId)).toEqual(origOrder);
  });
});

// ── J2 (spec D2): preferred-entity pin ────────────────────────────────────────

describe("rankCandidatesWithPin", () => {
  it("pins an eligible preferred entity at rank 1 with its REAL score", () => {
    const input = [
      { entityId: 1, slotType: "activity" as const, score: 0.3 },
      { entityId: 2, slotType: "activity" as const, score: 0.9 },
      { entityId: 3, slotType: "activity" as const, score: 0.6 },
    ];
    const { ranked, pinnedEntityId } = rankCandidatesWithPin(input, 1);
    expect(pinnedEntityId).toBe(1);
    expect(ranked[0]!.entityId).toBe(1);
    expect(ranked[0]!.rank).toBe(1);
    expect(ranked[0]!.score).toBe(0.3); // no faked bonus
    // The rest shift down but keep score order.
    expect(ranked.map((r) => r.entityId)).toEqual([1, 2, 3]);
    ranked.forEach((r, i) => expect(r.rank).toBe(i + 1));
  });

  it("ignores a preferred entity that did not pass the filter (absent from scored)", () => {
    const input = makeScoredList(5);
    const { ranked, pinnedEntityId } = rankCandidatesWithPin(input, 999);
    expect(pinnedEntityId).toBeNull();
    expect(ranked).toEqual(rankCandidates(input));
  });

  it("ranks normally when no preferred entity is set", () => {
    const input = makeScoredList(5);
    expect(rankCandidatesWithPin(input, null).ranked).toEqual(rankCandidates(input));
    expect(rankCandidatesWithPin(input, undefined).ranked).toEqual(rankCandidates(input));
  });

  it("still caps output at MAX_CANDIDATES with the pin included", () => {
    const input = makeScoredList(15);
    // entityId 15 has the lowest score and would normally fall outside the cap.
    const { ranked, pinnedEntityId } = rankCandidatesWithPin(input, 15);
    expect(pinnedEntityId).toBe(15);
    expect(ranked.length).toBe(MAX_CANDIDATES);
    expect(ranked[0]!.entityId).toBe(15);
    ranked.forEach((r, i) => expect(r.rank).toBe(i + 1));
  });
});
