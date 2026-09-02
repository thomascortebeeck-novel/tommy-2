/**
 * Flow body param assembly (comm-flow plan 2026-07-11, Phase 2). The builder
 * is the single source both send paths (day-of sweep + flow engine) render
 * from — every token key here must stay aligned with the shared manifest.
 */
import { describe, it, expect } from "vitest";
import { FLOW_TOKENS } from "@novel/shared";
import { buildFlowBodyParams, formatClockTime, loadFlowBodyParams } from "../dayof/token-params.js";
import type { DayofLegInput } from "../dayof/sequence.js";
import type { DbQuery } from "../app.js";

const LEGS: DayofLegInput[] = [
  {
    slotType: "activity",
    name: "Atelier Klei en Zo",
    address: "Kloosterstraat 12, Antwerpen",
    funFact: null,
    confirmedTime: null,
    durationMin: 90,
    descriptionNl: "Knus keramiekatelier",
    descriptionEn: "Cosy ceramics studio",
  },
  {
    slotType: "restaurant",
    name: "Camino",
    address: "Nationalestraat 4, Antwerpen",
    funFact: null,
    confirmedTime: null,
    durationMin: null,
    descriptionNl: "Tapas in een oude drukkerij",
    descriptionEn: "Tapas in an old print shop",
  },
];

const BASE = {
  lang: "nl" as const,
  firstName: "Lena",
  date: "2026-07-10",
  startTimePref: "19:00",
  occasion: "birthday",
  groupSize: 2,
  weatherHint: "rain",
  themeName: "Verhalen in de stad",
  orderedLegs: LEGS,
};

describe("buildFlowBodyParams", () => {
  it("assembles every manifest token for a 2-leg booking", () => {
    const anchors = {
      legStart: [new Date("2026-07-10T17:00:00.000Z"), new Date("2026-07-10T18:45:00.000Z")],
    };
    const params = buildFlowBodyParams({ ...BASE, legIndex: 1, funFact: "Weetje!", anchors });

    expect(params.first_venue_name).toBe("Atelier Klei en Zo");
    expect(params.first_venue_description).toBe("Knus keramiekatelier");
    expect(params.second_venue_name).toBe("Camino");
    expect(params.second_venue_description).toBe("Tapas in een oude drukkerij");
    expect(params.next_venue_name).toBe("Camino");
    expect(params.next_venue_maps_url).toContain("google.com/maps");
    expect(params.fun_fact).toBe("Weetje!");
    expect(params.user_name).toBe("Lena");
    expect(params.start_time).toBe("19:00");
    expect(params.theme_name).toBe("Verhalen in de stad");
    expect(params.occasion).toBe("een verjaardag");
    expect(params.group_size).toBe("2");
    expect(params.weather_hint).toBe("regen");
    // 17:00Z = 19:00 CEST — customer copy is Europe/Brussels wall time.
    expect(params.arrival_time_leg1).toBe("19:00");
    expect(params.arrival_time_leg2).toBe("20:45");

    // Every manifest key resolves (or is deliberately undefined) — a key the
    // builder doesn't know silently renders as empty string in copy.
    const built = Object.keys(params);
    for (const t of FLOW_TOKENS) expect(built).toContain(t.key);
  });

  it("estimates travel tokens from coordinates and stays silent without them (Phase 4)", () => {
    const legsWithCoords = LEGS.map((l, i) => ({
      ...l,
      lat: 51.211 + i * 0.006,
      lng: 4.395 + i * 0.026,
    }));
    const params = buildFlowBodyParams({
      ...BASE,
      orderedLegs: legsWithCoords,
      homeLat: 51.2,
      homeLng: 4.38,
      travelMode: "bike",
      legIndex: 1,
    });
    expect(Number(params.travel_minutes)).toBeGreaterThan(0);
    expect(Number(params.next_venue_travel_minutes)).toBeGreaterThan(0);

    // No home coords → home-based token silent; leg 0 travel falls back to home too.
    const noHome = buildFlowBodyParams({ ...BASE, orderedLegs: legsWithCoords, legIndex: 0 });
    expect(noHome.travel_minutes).toBeUndefined();
    expect(noHome.next_venue_travel_minutes).toBeUndefined();

    // Venue coords missing → both silent even with home coords.
    const noCoords = buildFlowBodyParams({ ...BASE, homeLat: 51.2, homeLng: 4.38, legIndex: 1 });
    expect(noCoords.travel_minutes).toBeUndefined();
    expect(noCoords.next_venue_travel_minutes).toBeUndefined();
  });

  it("localizes occasion/weather in EN and falls back for unknown slugs", () => {
    const en = buildFlowBodyParams({ ...BASE, lang: "en" });
    expect(en.occasion).toBe("a birthday");
    expect(en.weather_hint).toBe("rain");
    expect(en.first_venue_description).toBe("Cosy ceramics studio");

    const odd = buildFlowBodyParams({ ...BASE, occasion: "made-up-slug", weatherHint: "hail" });
    expect(odd.occasion).toBe("made up slug");
    expect(odd.weather_hint).toBeUndefined();
  });

  it("handles 1-leg bookings and missing context without leaking undefineds into copy", () => {
    const params = buildFlowBodyParams({
      lang: "nl",
      firstName: null,
      date: "2026-07-10",
      startTimePref: null,
      occasion: null,
      groupSize: null,
      weatherHint: null,
      themeName: null,
      orderedLegs: [LEGS[0]!],
    });
    expect(params.second_venue_name).toBeUndefined();
    expect(params.arrival_time_leg1).toBeUndefined();
    expect(params.start_time).toBe("20:00");
    expect(params.next_venue_name).toBe("Atelier Klei en Zo");
  });
});

describe("formatClockTime", () => {
  it("renders Brussels wall time regardless of host timezone", () => {
    expect(formatClockTime(new Date("2026-07-10T17:00:00.000Z"), "nl")).toBe("19:00");
    expect(formatClockTime(new Date("2026-01-10T17:00:00.000Z"), "en")).toBe("18:00");
  });
});

describe("loadFlowBodyParams", () => {
  it("returns empty params when the booking does not exist", async () => {
    const dbQuery = (async () => ({ rows: [] })) as unknown as DbQuery;
    expect(await loadFlowBodyParams(dbQuery, 999, "nl")).toEqual({});
  });

  it("builds params from booking + slot rows", async () => {
    const dbQuery = (async (sql: string) => {
      if (sql.includes("FROM bookings")) {
        return {
          rows: [
            {
              date: "2026-07-10",
              start_time_pref: "19:00",
              occasion: "birthday",
              group_size: 2,
              weather_hint: null,
              first_name: "Lena",
              theme_name: null,
            },
          ],
        };
      }
      return {
        rows: [
          {
            slot_type: "restaurant",
            confirmed_time: null,
            name: "Camino",
            address: "Nationalestraat 4, Antwerpen",
            duration_min: null,
            description_nl: "Tapas",
            description_en: "Tapas",
          },
        ],
      };
    }) as unknown as DbQuery;

    const params = await loadFlowBodyParams(dbQuery, 81, "nl");
    expect(params.user_name).toBe("Lena");
    expect(params.first_venue_name).toBe("Camino");
    expect(params.occasion).toBe("een verjaardag");
    expect(params.arrival_time_leg1).toBe("19:00");
  });
});
