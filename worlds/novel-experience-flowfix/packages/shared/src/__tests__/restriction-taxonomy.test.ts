import { describe, it, expect } from "vitest";
import {
  classifyRestriction,
  splitUserRestrictions,
  EXPOSURE_TAGS,
  DIETARY_OPTIONS,
  ALLERGY_OPTIONS,
} from "../restriction-taxonomy";
import {
  PHOBIA_OPTIONS,
  PHYSICAL_OPTIONS,
  FOOD_RESTRICTION_OPTIONS,
  RESTRICTION_TO_VENUE_FLAG,
} from "../restrictions";

describe("classifyRestriction", () => {
  it("classes every phobia slug as a hard-exclude exposure keyed on itself", () => {
    for (const slug of PHOBIA_OPTIONS) {
      const c = classifyRestriction(slug);
      expect(c, slug).not.toBeNull();
      expect(c!.axis, slug).toBe("exposure");
      expect(c!.enforcement, slug).toBe("hard_exclude");
      expect(c!.venueRequirement, slug).toBe(slug);
    }
    // and the exported vocab equals the phobia vocab
    expect([...EXPOSURE_TAGS].sort()).toEqual([...PHOBIA_OPTIONS].sort());
  });

  it("classes every physical slug as a hard-require accessibility need mapped to its venue flag", () => {
    for (const slug of PHYSICAL_OPTIONS) {
      const c = classifyRestriction(slug);
      expect(c, slug).not.toBeNull();
      expect(c!.axis, slug).toBe("accessibility");
      expect(c!.enforcement, slug).toBe("hard_require");
      expect(c!.venueRequirement, slug).toBe(RESTRICTION_TO_VENUE_FLAG[slug]);
    }
  });

  it("classes diets as hard-require and allergies as soft-prefer, covering the full food vocab", () => {
    for (const slug of DIETARY_OPTIONS) {
      const c = classifyRestriction(slug);
      expect(c!.axis, slug).toBe("dietary");
      expect(c!.enforcement, slug).toBe("hard_require");
    }
    for (const slug of ALLERGY_OPTIONS) {
      const c = classifyRestriction(slug);
      expect(c!.axis, slug).toBe("allergy");
      expect(c!.enforcement, slug).toBe("soft_prefer");
    }
    // every stored food-restriction slug lands in exactly one of the two food axes
    for (const slug of FOOD_RESTRICTION_OPTIONS) {
      const c = classifyRestriction(slug);
      expect(c, slug).not.toBeNull();
      expect(["dietary", "allergy"], slug).toContain(c!.axis);
    }
  });

  it("vegetarian is a hard-require diet (regression: the old model excluded it)", () => {
    const c = classifyRestriction("vegetarian");
    expect(c).toEqual({ axis: "dietary", enforcement: "hard_require", venueRequirement: "vegetarian" });
  });

  it("returns null for an unmapped slug (e.g. a quiz-era a11y row)", () => {
    expect(classifyRestriction("a11y:something")).toBeNull();
    expect(classifyRestriction("")).toBeNull();
  });
});

describe("splitUserRestrictions", () => {
  it("routes a mixed set onto the four axes", () => {
    const split = splitUserRestrictions([
      "heights", // exposure
      "wheelchair", // accessibility → wheelchair
      "vegetarian", // dietary
      "nuts", // allergy
      "unknown_slug", // dropped
    ]);
    expect(split.avoidedExposures).toEqual(["heights"]);
    expect(split.accessibilityNeeds).toEqual(["wheelchair"]);
    expect(split.dietaryRequirements).toEqual(["vegetarian"]);
    expect(split.allergyPreferences).toEqual(["nuts"]);
  });

  it("maps accessibility slugs through to their venue flags and de-dupes collisions", () => {
    // long_walking and standing_long both map to seated_available → one entry
    const split = splitUserRestrictions(["long_walking", "standing_long", "stairs"]);
    expect(split.accessibilityNeeds.sort()).toEqual(["seated_available", "step_free"]);
  });

  it("de-duplicates repeated slugs and drops unknowns without throwing", () => {
    const split = splitUserRestrictions(["nuts", "nuts", "", "a11y:x"]);
    expect(split.allergyPreferences).toEqual(["nuts"]);
    expect(split.avoidedExposures).toEqual([]);
  });
});
