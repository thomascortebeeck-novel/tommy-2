/**
 * NOVA-18: Unit tests for the venue data-quality validator.
 * No DB, no network — pure function tests against the fixture arrays.
 */
import { describe, it, expect } from "vitest";
import { validateFixtures } from "../data-quality.js";
import { ACTIVITIES, RESTAURANTS } from "../fixtures/antwerp.js";

describe("validateFixtures — canonical Antwerp fixtures", () => {
  it("has no critical issues", () => {
    const issues = validateFixtures(ACTIVITIES, RESTAURANTS);
    const criticals = issues.filter(i => i.severity === "critical");
    expect(criticals).toHaveLength(0);
  });

  it("covers all activities and restaurants without errors", () => {
    expect(() => validateFixtures(ACTIVITIES, RESTAURANTS)).not.toThrow();
  });
});

describe("validateFixtures — missing required fields", () => {
  it("flags missing address as critical", () => {
    const bad = { ...ACTIVITIES[0]!, address: "" };
    const issues = validateFixtures([bad], []);
    expect(issues.some(i => i.field === "address" && i.severity === "critical")).toBe(true);
  });

  it("flags empty opening hours as critical for activity", () => {
    const bad = { ...ACTIVITIES[0]!, openingHours: {} };
    const issues = validateFixtures([bad], []);
    expect(issues.some(i => i.field === "opening_hours" && i.severity === "critical")).toBe(true);
  });

  it("flags missing Dutch description as critical", () => {
    const bad = { ...ACTIVITIES[0]!, descriptionNl: "" };
    const issues = validateFixtures([bad], []);
    expect(issues.some(i => i.field === "description_nl" && i.severity === "critical")).toBe(true);
  });

  it("flags missing English description as critical", () => {
    const bad = { ...RESTAURANTS[0]!, descriptionEn: "" };
    const issues = validateFixtures([], [bad]);
    expect(issues.some(i => i.field === "description_en" && i.severity === "critical")).toBe(true);
  });

  it("flags missing price band as critical", () => {
    const bad = { ...ACTIVITIES[0]!, priceBand: "" };
    const issues = validateFixtures([bad], []);
    expect(issues.some(i => i.field === "price_band" && i.severity === "critical")).toBe(true);
  });
});

describe("validateFixtures — coordinate checks", () => {
  it("flags coordinates outside Antwerp bounding box as critical", () => {
    const bad = { ...RESTAURANTS[0]!, lat: 52.5, lng: 6.0 };
    const issues = validateFixtures([], [bad]);
    expect(issues.some(i => i.field === "coordinates" && i.severity === "critical")).toBe(true);
  });

  it("accepts all fixture coordinates as within Antwerp bounding box", () => {
    const issues = validateFixtures(ACTIVITIES, RESTAURANTS);
    const coordIssues = issues.filter(i => i.field === "coordinates");
    expect(coordIssues).toHaveLength(0);
  });
});

describe("validateFixtures — warnings", () => {
  it("warns for outdoor activity with weatherSensitive=false", () => {
    const outdoorNoWeather = { ...ACTIVITIES[0]!, indoorOutdoor: "outdoor" as const, weatherSensitive: false };
    const issues = validateFixtures([outdoorNoWeather], []);
    expect(issues.some(i => i.field === "weather_sensitive" && i.severity === "warning")).toBe(true);
  });

  it("does not warn for outdoor+weatherSensitive=true", () => {
    const outdoorWeather = { ...ACTIVITIES[0]!, indoorOutdoor: "outdoor" as const, weatherSensitive: true };
    const issues = validateFixtures([outdoorWeather], []);
    expect(issues.some(i => i.field === "weather_sensitive")).toBe(false);
  });
});
