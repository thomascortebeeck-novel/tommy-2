import { describe, it, expect } from "vitest";
import { ALLERGY_ACCOMMODATION_BONUS } from "@novel/shared";
import { allergyBonus, scoreMatch, type MatchScoreInput } from "../matching/match-score.js";

describe("allergyBonus", () => {
  it("is 0 when the user has no allergies", () => {
    expect(allergyBonus([], ["nuts", "gluten"])).toBe(0);
    expect(allergyBonus(undefined, ["nuts"])).toBe(0);
  });

  it("is 0 when the venue declares no accommodations", () => {
    expect(allergyBonus(["nuts"], [])).toBe(0);
    expect(allergyBonus(["nuts"], undefined)).toBe(0);
  });

  it("adds one bonus per allergen the venue accommodates", () => {
    expect(allergyBonus(["nuts", "gluten"], ["nuts", "gluten", "soy"])).toBeCloseTo(
      2 * ALLERGY_ACCOMMODATION_BONUS
    );
    expect(allergyBonus(["nuts", "shellfish"], ["nuts"])).toBeCloseTo(
      1 * ALLERGY_ACCOMMODATION_BONUS
    );
  });

  it("caps the bonus at 4 matches", () => {
    const many = ["gluten", "lactose", "nuts", "shellfish", "fish", "egg"];
    expect(allergyBonus(many, many)).toBeCloseTo(4 * ALLERGY_ACCOMMODATION_BONUS);
  });
});

describe("scoreMatch — allergy integration (Gate G2 untouched without allergies)", () => {
  function baseInput(overrides: Partial<MatchScoreInput> = {}): MatchScoreInput {
    return {
      userCategoryVector: { food: 1 },
      entityCategoryVector: { food: 1 },
      userAxes: { active_calm: 0 },
      entityAxes: { active_calm: 0 },
      distanceKm: 1,
      maxDistanceKm: 50,
      partnerCreatedAt: new Date("2020-01-01"),
      ...overrides,
    };
  }

  it("adds allergyBonusVal to the total when the venue accommodates the allergy", () => {
    const without = scoreMatch(baseInput());
    const withAllergy = scoreMatch(
      baseInput({ userAllergies: ["nuts"], venueAllergyAccommodations: ["nuts"] })
    );
    expect(without.allergyBonusVal).toBe(0);
    expect(withAllergy.allergyBonusVal).toBeCloseTo(ALLERGY_ACCOMMODATION_BONUS);
    expect(withAllergy.total).toBeCloseTo(without.total + ALLERGY_ACCOMMODATION_BONUS);
  });

  it("leaves the total identical to the pre-allergy score when the user has no allergies", () => {
    const r = scoreMatch(baseInput());
    // total = core + occasion + rating + allergy; with no signals the last three are 0
    expect(r.total).toBeCloseTo(r.score + r.occasionBonusVal + r.ratingBonusVal);
    expect(r.allergyBonusVal).toBe(0);
  });
});
