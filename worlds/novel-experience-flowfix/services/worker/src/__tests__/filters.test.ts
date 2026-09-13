import { describe, it, expect } from "vitest";
import { filterCandidate } from "../matching/filters.js";
import type { EntityCandidate, FilterContext } from "../matching/filters.js";
import { ACTIVITIES } from "@novel/db/fixtures/antwerp";

const CENTER = { lat: 51.2194, lng: 4.4025 };

/** Build a minimal passing activity candidate near Antwerp center. */
function makeActivity(overrides: Partial<EntityCandidate> = {}): EntityCandidate {
  return {
    entityId: 1,
    slotType: "activity",
    lat: CENTER.lat + 0.005,
    lng: CENTER.lng + 0.005,
    priceTier: 2,
    capacityMin: 2,
    capacityMax: 20,
    weatherSensitive: false,
    indoorOutdoor: "indoor",
    accessibilityFlags: [],
    ...overrides,
  };
}

/** Base context that should pass most candidates. */
function makeCtx(overrides: Partial<FilterContext> = {}): FilterContext {
  return {
    homeLat: CENTER.lat,
    homeLng: CENTER.lng,
    maxDistanceKm: 50,
    budgetTier: 2,
    accessibilityNeeds: [],
    groupSize: 2,
    travelMode: "car",
    ...overrides,
  };
}

describe("filterCandidate — geo", () => {
  it("passes candidate within max distance", () => {
    expect(filterCandidate(makeActivity(), makeCtx())).toMatchObject({ pass: true });
  });

  it("rejects candidate beyond max_distance_km", () => {
    // ~200 km away (Brussels → Liege area)
    const result = filterCandidate(
      makeActivity({ lat: 50.6, lng: 5.5 }),
      makeCtx({ maxDistanceKm: 10 })
    );
    expect(result.pass).toBe(false);
    expect((result as { pass: false; reason: string }).reason).toMatch(/distance/);
  });
});

describe("filterCandidate — budget", () => {
  it("rejects when price tier differs by more than 1", () => {
    const result = filterCandidate(
      makeActivity({ priceTier: 5 }),
      makeCtx({ budgetTier: 1 })
    );
    expect(result.pass).toBe(false);
    expect((result as { pass: false; reason: string }).reason).toMatch(/price tier/);
  });

  it("accepts when price tier differs by 1", () => {
    expect(filterCandidate(makeActivity({ priceTier: 3 }), makeCtx({ budgetTier: 2 }))).toMatchObject({ pass: true });
  });
});

describe("filterCandidate — accessibility", () => {
  it("rejects when required flag is missing", () => {
    const result = filterCandidate(
      makeActivity({ accessibilityFlags: [] }),
      makeCtx({ accessibilityNeeds: ["wheelchair"] })
    );
    expect(result.pass).toBe(false);
    expect((result as { pass: false; reason: string }).reason).toMatch(/wheelchair/);
  });

  it("passes when all required flags present", () => {
    expect(
      filterCandidate(
        makeActivity({ accessibilityFlags: ["wheelchair"] }),
        makeCtx({ accessibilityNeeds: ["wheelchair"] })
      )
    ).toMatchObject({ pass: true });
  });
});

describe("filterCandidate — group size", () => {
  it("rejects when group size > capacity max", () => {
    const result = filterCandidate(
      makeActivity({ capacityMax: 4 }),
      makeCtx({ groupSize: 6 })
    );
    expect(result.pass).toBe(false);
    expect((result as { pass: false; reason: string }).reason).toMatch(/capacity/);
  });

  it("rejects when group size < capacity min", () => {
    const result = filterCandidate(
      makeActivity({ capacityMin: 4, capacityMax: 10 }),
      makeCtx({ groupSize: 2 })
    );
    expect(result.pass).toBe(false);
  });
});

describe("filterCandidate — weather", () => {
  const kayakActivity = ACTIVITIES.find((a) => a.key === "a_kayak")!;

  it("EXCLUDES weather_sensitive outdoor activity when forecast.poor = true", () => {
    const candidate: EntityCandidate = {
      entityId: 99,
      slotType: "activity",
      lat: kayakActivity.lat,
      lng: kayakActivity.lng,
      priceTier: kayakActivity.priceTier,
      capacityMin: kayakActivity.capacityMin,
      capacityMax: kayakActivity.capacityMax,
      weatherSensitive: true,
      indoorOutdoor: "outdoor",
      accessibilityFlags: [],
    };

    const result = filterCandidate(candidate, makeCtx({ forecast: { poor: true, cold: false, rainProbabilityMax: 80, windspeedMax: 10, temperatureMax: 15, description: "poor" } }));
    expect(result.pass).toBe(false);
    expect((result as { pass: false; reason: string }).reason).toMatch(/weather/);
  });

  it("INCLUDES weather_sensitive outdoor activity when forecast.poor = false", () => {
    const candidate: EntityCandidate = {
      entityId: 99,
      slotType: "activity",
      lat: kayakActivity.lat,
      lng: kayakActivity.lng,
      priceTier: kayakActivity.priceTier,
      capacityMin: kayakActivity.capacityMin,
      capacityMax: kayakActivity.capacityMax,
      weatherSensitive: true,
      indoorOutdoor: "outdoor",
      accessibilityFlags: [],
    };

    const result = filterCandidate(candidate, makeCtx({ forecast: { poor: false, cold: false, rainProbabilityMax: 10, windspeedMax: 5, temperatureMax: 20, description: "ok" } }));
    expect(result.pass).toBe(true);
  });

  it("INCLUDES weather_sensitive INDOOR activity regardless of forecast", () => {
    const candidate: EntityCandidate = {
      entityId: 100,
      slotType: "activity",
      lat: CENTER.lat,
      lng: CENTER.lng,
      priceTier: 2,
      capacityMin: 2,
      capacityMax: 20,
      weatherSensitive: true,
      indoorOutdoor: "indoor",
      accessibilityFlags: [],
    };
    expect(filterCandidate(candidate, makeCtx({ forecast: { poor: true, cold: false, rainProbabilityMax: 90, windspeedMax: 60, temperatureMax: 12, description: "storm" } }))).toMatchObject({ pass: true });
  });
});

describe("filterCandidate — dietary (Axis 3, hard require)", () => {
  function makeRestaurant(overrides: Partial<EntityCandidate> = {}): EntityCandidate {
    return {
      entityId: 10,
      slotType: "restaurant",
      lat: CENTER.lat + 0.005,
      lng: CENTER.lng + 0.005,
      priceTier: 2,
      capacityMax: 30,
      accessibilityFlags: [],
      ...overrides,
    };
  }

  // A2 REGRESSION: the old model stored "vegetarian" in a blocklist and EXCLUDED
  // restaurants whose food_type contained it — sending vegetarians to steakhouses.
  // The correct direction: KEEP a venue that OFFERS the required diet.
  it("KEEPS a vegetarian-capable restaurant for a vegetarian user", () => {
    expect(
      filterCandidate(
        makeRestaurant({ dietaryOptions: ["vegetarian", "vegan"] }),
        makeCtx({ dietaryRequirements: ["vegetarian"] })
      )
    ).toMatchObject({ pass: true });
  });

  it("EXCLUDES a restaurant that does not offer the required diet", () => {
    const result = filterCandidate(
      makeRestaurant({ dietaryOptions: [] }), // e.g. a pure steakhouse
      makeCtx({ dietaryRequirements: ["vegetarian"] })
    );
    expect(result.pass).toBe(false);
    expect((result as { pass: false; reason: string }).reason).toMatch(/vegetarian/);
  });

  it("requires ALL diets — missing any one excludes the venue", () => {
    const result = filterCandidate(
      makeRestaurant({ dietaryOptions: ["vegetarian"] }), // has veg but not halal
      makeCtx({ dietaryRequirements: ["vegetarian", "halal"] })
    );
    expect(result.pass).toBe(false);
    expect((result as { pass: false; reason: string }).reason).toMatch(/halal/);
  });

  it("passes when the venue offers every required diet", () => {
    expect(
      filterCandidate(
        makeRestaurant({ dietaryOptions: ["vegetarian", "halal", "vegan"] }),
        makeCtx({ dietaryRequirements: ["vegetarian", "halal"] })
      )
    ).toMatchObject({ pass: true });
  });

  it("an activity is never excluded by a dietary requirement", () => {
    expect(
      filterCandidate(
        makeActivity(),
        makeCtx({ dietaryRequirements: ["vegetarian"] })
      )
    ).toMatchObject({ pass: true });
  });
});

describe("filterCandidate — exposure (Axis 1, hard exclude)", () => {
  it("EXCLUDES a heights activity for a user who avoids heights", () => {
    const result = filterCandidate(
      makeActivity({ exposureTags: ["heights"] }),
      makeCtx({ avoidedExposures: ["heights"] })
    );
    expect(result.pass).toBe(false);
    expect((result as { pass: false; reason: string }).reason).toMatch(/heights/);
  });

  it("keeps an activity whose exposures the user does not avoid", () => {
    expect(
      filterCandidate(
        makeActivity({ exposureTags: ["water"] }),
        makeCtx({ avoidedExposures: ["heights"] })
      )
    ).toMatchObject({ pass: true });
  });

  it("keeps an untagged activity (no known exposure → not excluded)", () => {
    expect(
      filterCandidate(
        makeActivity({ exposureTags: [] }),
        makeCtx({ avoidedExposures: ["heights"] })
      )
    ).toMatchObject({ pass: true });
  });

  it("a restaurant is never excluded by an exposure", () => {
    const restaurant: EntityCandidate = {
      entityId: 5,
      slotType: "restaurant",
      lat: CENTER.lat,
      lng: CENTER.lng,
      priceTier: 2,
      capacityMax: 30,
      accessibilityFlags: [],
    };
    expect(
      filterCandidate(restaurant, makeCtx({ avoidedExposures: ["heights"] }))
    ).toMatchObject({ pass: true });
  });
});

describe("filterCandidate — age eligibility (min_age)", () => {
  it("EXCLUDES a venue whose min_age exceeds the user's age", () => {
    const result = filterCandidate(
      makeActivity({ minAge: 21 }),
      makeCtx({ userAge: 18 })
    );
    expect(result.pass).toBe(false);
    expect((result as { pass: false; reason: string }).reason).toMatch(/min age/);
  });

  it("passes when the user meets the minimum age", () => {
    expect(
      filterCandidate(makeActivity({ minAge: 18 }), makeCtx({ userAge: 30 }))
    ).toMatchObject({ pass: true });
  });

  it("does not gate when the user's age is unknown", () => {
    expect(
      filterCandidate(makeActivity({ minAge: 21 }), makeCtx({ userAge: null }))
    ).toMatchObject({ pass: true });
  });

  it("does not gate when the venue has no minimum age", () => {
    expect(
      filterCandidate(makeActivity({ minAge: null }), makeCtx({ userAge: 12 }))
    ).toMatchObject({ pass: true });
  });
});

describe("filterCandidate — accessibility needs (profile-level hard gate)", () => {
  it("excludes venue missing wheelchair access when user needs it", () => {
    const result = filterCandidate(
      makeActivity({ accessibilityFlags: ["step_free"] }),
      makeCtx({ accessibilityNeeds: ["wheelchair"] })
    );
    expect(result.pass).toBe(false);
    expect((result as { pass: false; reason: string }).reason).toMatch(/wheelchair/);
  });

  it("excludes venue missing step-free access when user needs it", () => {
    const result = filterCandidate(
      makeActivity({ accessibilityFlags: ["wheelchair"] }),
      makeCtx({ accessibilityNeeds: ["wheelchair", "step_free"] })
    );
    expect(result.pass).toBe(false);
    expect((result as { pass: false; reason: string }).reason).toMatch(/step_free/);
  });

  it("passes venue that satisfies all required accessibility flags", () => {
    expect(
      filterCandidate(
        makeActivity({ accessibilityFlags: ["wheelchair", "step_free", "hearing_loop"] }),
        makeCtx({ accessibilityNeeds: ["wheelchair", "step_free"] })
      )
    ).toMatchObject({ pass: true });
  });

  it("excludes venue when hearing loop required but absent", () => {
    const result = filterCandidate(
      makeActivity({ accessibilityFlags: ["wheelchair"] }),
      makeCtx({ accessibilityNeeds: ["hearing_loop"] })
    );
    expect(result.pass).toBe(false);
    expect((result as { pass: false; reason: string }).reason).toMatch(/hearing_loop/);
  });

  it("passes venue when no accessibility needs are requested", () => {
    expect(
      filterCandidate(
        makeActivity({ accessibilityFlags: [] }),
        makeCtx({ accessibilityNeeds: [] })
      )
    ).toMatchObject({ pass: true });
  });
});
