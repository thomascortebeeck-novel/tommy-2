import { describe, it, expect } from "vitest";
import {
  classifyEnv,
  assessContingency,
  pickIndoorAlternative,
  buildContingencyNote,
  type AltActivity,
} from "../matching/contingency.js";
import type { ForecastResult } from "../matching/weather.js";

const POOR: ForecastResult = {
  poor: true,
  cold: false,
  rainProbabilityMax: 85,
  windspeedMax: 22,
  temperatureMax: 15,
  description: "poor",
};
const FINE: ForecastResult = {
  poor: false,
  cold: false,
  rainProbabilityMax: 10,
  windspeedMax: 8,
  temperatureMax: 20,
  description: "ok",
};

describe("classifyEnv", () => {
  it("maps 'outdoor' to outdoor and everything else to indoor", () => {
    expect(classifyEnv("outdoor")).toBe("outdoor");
    expect(classifyEnv("indoor")).toBe("indoor");
    expect(classifyEnv(null)).toBe("indoor");
  });
});

describe("assessContingency", () => {
  it("flags an outdoor, weather-sensitive match under poor weather", () => {
    const a = assessContingency({ indoorOutdoor: "outdoor", weatherSensitive: true }, POOR);
    expect(a).toMatchObject({ env: "outdoor", atRisk: true, rainRisk: true });
  });

  it("does NOT flag the same match when the forecast is fine", () => {
    const a = assessContingency({ indoorOutdoor: "outdoor", weatherSensitive: true }, FINE);
    expect(a.atRisk).toBe(false);
    expect(a.rainRisk).toBe(false);
  });

  it("never flags an indoor match, even in a storm", () => {
    const a = assessContingency({ indoorOutdoor: "indoor", weatherSensitive: true }, POOR);
    expect(a).toMatchObject({ env: "indoor", atRisk: false });
  });

  it("never flags a weather-proof outdoor match", () => {
    const a = assessContingency({ indoorOutdoor: "outdoor", weatherSensitive: false }, POOR);
    expect(a.atRisk).toBe(false);
  });

  it("treats a missing forecast as no risk (graceful degradation)", () => {
    const a = assessContingency({ indoorOutdoor: "outdoor", weatherSensitive: true }, null);
    expect(a.atRisk).toBe(false);
    expect(a.rainRisk).toBe(false);
  });
});

describe("pickIndoorAlternative", () => {
  const alts: AltActivity[] = [
    { entityId: 10, rank: 1, indoorOutdoor: "outdoor", weatherSensitive: true }, // matched
    { entityId: 11, rank: 2, indoorOutdoor: "outdoor", weatherSensitive: false }, // weatherproof → ok
    { entityId: 12, rank: 3, indoorOutdoor: "indoor", weatherSensitive: true }, // indoor → ok
  ];

  it("picks the best-ranked weather-safe candidate that isn't the matched entity", () => {
    const pick = pickIndoorAlternative(10, alts);
    expect(pick?.entityId).toBe(11); // rank 2 weatherproof beats rank 3 indoor
  });

  it("skips the currently-matched entity even if it would otherwise qualify", () => {
    const pick = pickIndoorAlternative(11, alts);
    expect(pick?.entityId).toBe(12); // 11 excluded → next safe is the indoor #12
  });

  it("returns null when every alternative is outdoor + weather-sensitive", () => {
    const onlyRisky: AltActivity[] = [
      { entityId: 20, rank: 1, indoorOutdoor: "outdoor", weatherSensitive: true },
      { entityId: 21, rank: 2, indoorOutdoor: "outdoor", weatherSensitive: true },
    ];
    expect(pickIndoorAlternative(20, onlyRisky)).toBeNull();
  });
});

describe("buildContingencyNote", () => {
  it("names the recommended alternative when present", () => {
    const note = buildContingencyNote(POOR, { entityId: 12, rank: 3, indoorOutdoor: "indoor", weatherSensitive: true });
    expect(note).toMatch(/activity #12/);
    expect(note).toMatch(/rain 85%/);
  });

  it("asks for manual handling when no alternative exists", () => {
    const note = buildContingencyNote(POOR, null);
    expect(note).toMatch(/manual admin handling/i);
  });
});
