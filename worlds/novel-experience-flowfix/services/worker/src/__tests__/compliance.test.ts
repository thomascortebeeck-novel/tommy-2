import { describe, it, expect } from "vitest";
import { checkEntityCompliance, type ComplianceEntity } from "../matching/compliance.js";
import { splitUserRestrictions } from "@novel/shared";

const noRestrictions = splitUserRestrictions([]);

describe("checkEntityCompliance", () => {
  it("returns [] when the venue still satisfies every restriction", () => {
    const entity: ComplianceEntity = { slotType: "activity", accessibilityFlags: ["wheelchair"], exposureTags: [] };
    expect(checkEntityCompliance(entity, splitUserRestrictions(["wheelchair"]), null)).toEqual([]);
  });

  it("flags a venue that lost the accessibility flag the user needs", () => {
    const entity: ComplianceEntity = { slotType: "restaurant", accessibilityFlags: [], dietaryOptions: ["vegetarian"] };
    const reasons = checkEntityCompliance(entity, splitUserRestrictions(["wheelchair"]), null);
    expect(reasons).toContain("missing accessibility flag: wheelchair");
  });

  it("flags an activity that now contains an avoided exposure", () => {
    const entity: ComplianceEntity = { slotType: "activity", accessibilityFlags: [], exposureTags: ["heights"] };
    const reasons = checkEntityCompliance(entity, splitUserRestrictions(["heights"]), null);
    expect(reasons).toEqual(["exposure heights avoided"]);
  });

  it("flags a restaurant that no longer offers a required diet", () => {
    const entity: ComplianceEntity = { slotType: "restaurant", accessibilityFlags: [], dietaryOptions: [] };
    const reasons = checkEntityCompliance(entity, splitUserRestrictions(["vegetarian"]), null);
    expect(reasons).toContain("missing dietary option: vegetarian");
  });

  it("flags min_age only when the user's age is known and below it", () => {
    const entity: ComplianceEntity = { slotType: "activity", accessibilityFlags: [], exposureTags: [], minAge: 21 };
    expect(checkEntityCompliance(entity, noRestrictions, 18)).toContain("min age 21 > user age 18");
    expect(checkEntityCompliance(entity, noRestrictions, 30)).toEqual([]);
    expect(checkEntityCompliance(entity, noRestrictions, null)).toEqual([]); // unknown age never flags
  });

  it("NEVER flags on an allergy (allergy is soft — score only, not compliance)", () => {
    // nuts classifies to allergyPreferences, which checkEntityCompliance ignores.
    const entity: ComplianceEntity = { slotType: "restaurant", accessibilityFlags: [], dietaryOptions: [] };
    expect(checkEntityCompliance(entity, splitUserRestrictions(["nuts"]), null)).toEqual([]);
  });

  it("collects MULTIPLE reasons at once", () => {
    const entity: ComplianceEntity = { slotType: "restaurant", accessibilityFlags: [], dietaryOptions: [], minAge: 25 };
    const reasons = checkEntityCompliance(entity, splitUserRestrictions(["wheelchair", "vegetarian"]), 20);
    expect(reasons).toEqual(
      expect.arrayContaining([
        "missing accessibility flag: wheelchair",
        "missing dietary option: vegetarian",
        "min age 25 > user age 20",
      ])
    );
    expect(reasons).toHaveLength(3);
  });

  it("does not apply exposure to restaurants or dietary to activities", () => {
    const restaurant: ComplianceEntity = { slotType: "restaurant", accessibilityFlags: [], dietaryOptions: ["vegetarian"] };
    expect(checkEntityCompliance(restaurant, splitUserRestrictions(["heights"]), null)).toEqual([]);
    const activity: ComplianceEntity = { slotType: "activity", accessibilityFlags: [], exposureTags: [] };
    expect(checkEntityCompliance(activity, splitUserRestrictions(["vegetarian"]), null)).toEqual([]);
  });
});
