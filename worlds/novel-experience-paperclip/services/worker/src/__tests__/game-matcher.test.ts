/**
 * Flows v2: game matcher — pure unit tests (spec 2026-07-09 §4).
 */
import { describe, it, expect } from "vitest";
import {
  GAME_SCORE_WEIGHTS,
  GAME_FEEDBACK_NEUTRAL,
  MIN_GAME_FEEDBACK_SAMPLES,
} from "@novel/shared";
import {
  gameEngagement,
  gameEveningRating,
  scoreGame,
  pickGame,
  type GameCandidate,
} from "../game-matcher.js";

const NEUTRAL_AXES = {
  active_calm: 0,
  handson_spectator: 0,
  novelty_comfort: 0,
  heady_sensory: 0,
  lively_intimate: 0,
};

let n = 0;
function game(over: Partial<GameCandidate> = {}): GameCandidate {
  n += 1;
  return {
    family_id: `fa000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    flow_id: `f1000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    axes: { ...NEUTRAL_AXES },
    timing_tags: ["during_restaurant"],
    priority: 5,
    game_type: "quiz",
    attached_activity_id: null,
    attached_restaurant_id: null,
    offered: 0,
    accepted: 0,
    completed: 0,
    rating_count: 0,
    rating_mean: null,
    total_plays: 0,
    ...over,
  };
}

const basePick = {
  userAxes: NEUTRAL_AXES,
  segmentTag: "during_restaurant",
  playedFamilies: new Set<string>(),
  pickedThisEvening: { families: new Set<string>(), types: new Set<string>() },
  legVenue: { activityId: null as number | null, restaurantId: null as number | null },
};

describe("feedback components — gates and neutral baselines", () => {
  it("engagement sits at the neutral 0.5 below the sample gate", () => {
    expect(gameEngagement({ offered: MIN_GAME_FEEDBACK_SAMPLES - 1, accepted: 1, completed: 1 })).toBe(
      GAME_FEEDBACK_NEUTRAL,
    );
  });

  it("engagement blends accept + completion rates above the gate", () => {
    // 4 offered, 3 accepted, 2 completed → 0.5·0.75 + 0.5·0.5 = 0.625
    expect(gameEngagement({ offered: 4, accepted: 3, completed: 2 })).toBeCloseTo(0.625, 10);
  });

  it("evening rating is gated and rescaled from 1–5 to 0–1", () => {
    expect(gameEveningRating({ rating_count: 1, rating_mean: 5 })).toBe(GAME_FEEDBACK_NEUTRAL);
    expect(gameEveningRating({ rating_count: 3, rating_mean: 5 })).toBe(1);
    expect(gameEveningRating({ rating_count: 3, rating_mean: 1 })).toBe(0);
    expect(gameEveningRating({ rating_count: 3, rating_mean: 3 })).toBe(0.5);
  });

  it("scoreGame applies the approved 0.50/0.25/0.25 blend", () => {
    // Perfect axis match, priority 10, all-neutral feedback (no samples).
    const g = game({ priority: 10 });
    const expected =
      GAME_SCORE_WEIGHTS.axisAlignment * 1 +
      GAME_SCORE_WEIGHTS.priority * 1 +
      GAME_SCORE_WEIGHTS.feedback * GAME_FEEDBACK_NEUTRAL;
    expect(scoreGame(NEUTRAL_AXES, g)).toBeCloseTo(expected, 10);
  });
});

describe("pickGame — hard filters", () => {
  it("filters by timing tag", () => {
    const g = game({ timing_tags: ["before_first"] });
    expect(pickGame({ ...basePick, candidates: [g] })).toEqual({ pick: null, reason: "no_candidate" });
  });

  it("never repeats a game the couple played — family level", () => {
    const g = game();
    const res = pickGame({ ...basePick, candidates: [g], playedFamilies: new Set([g.family_id]) });
    expect(res.pick).toBeNull();
  });

  it("never picks the same family twice in one evening", () => {
    const g = game();
    const res = pickGame({
      ...basePick,
      candidates: [g],
      pickedThisEvening: { families: new Set([g.family_id]), types: new Set() },
    });
    expect(res.pick).toBeNull();
  });

  it("venue-attached games are only eligible at their venue", () => {
    const g = game({ attached_restaurant_id: 12 });
    expect(pickGame({ ...basePick, candidates: [g] }).pick).toBeNull();
    expect(
      pickGame({ ...basePick, candidates: [g], legVenue: { activityId: null, restaurantId: 12 } }).pick,
    ).toBe(g);
  });
});

describe("pickGame — selection", () => {
  it("a venue-attached game wins outright over a better-scored generic one", () => {
    const attached = game({ attached_restaurant_id: 12, priority: 0 });
    const generic = game({ priority: 10, offered: 5, accepted: 5, completed: 5 });
    const res = pickGame({
      ...basePick,
      candidates: [generic, attached],
      legVenue: { activityId: null, restaurantId: 12 },
    });
    expect(res.pick).toBe(attached);
  });

  it("otherwise the highest blend wins — personalisation dominates", () => {
    const aligned = game({ axes: { ...NEUTRAL_AXES, active_calm: 0.8 } });
    const misaligned = game({ axes: { ...NEUTRAL_AXES, active_calm: -0.8 } });
    const res = pickGame({
      ...basePick,
      userAxes: { ...NEUTRAL_AXES, active_calm: 0.8 },
      candidates: [misaligned, aligned],
    });
    expect(res.pick).toBe(aligned);
  });

  it("soft-penalises a game_type already picked this evening", () => {
    const quiz = game({ game_type: "quiz" });
    const fact = game({ game_type: "fun_fact" });
    // Identical otherwise; a quiz was already picked tonight → fact wins.
    const res = pickGame({
      ...basePick,
      candidates: [quiz, fact],
      pickedThisEvening: { families: new Set(), types: new Set(["quiz"]) },
    });
    expect(res.pick).toBe(fact);
  });

  it("ties break toward the least-played game, then deterministic id order", () => {
    const veteran = game({ total_plays: 10 });
    const fresh = game({ total_plays: 1 });
    const res = pickGame({ ...basePick, candidates: [veteran, fresh] });
    expect(res.pick).toBe(fresh);

    n = 0; // reset so ids are deterministic for the equal-plays case
    const a = game(); // ...0001
    const b = game(); // ...0002
    expect(pickGame({ ...basePick, candidates: [b, a] }).pick).toBe(a);
  });
});
