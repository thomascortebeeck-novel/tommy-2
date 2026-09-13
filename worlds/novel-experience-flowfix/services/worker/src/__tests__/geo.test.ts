import { describe, it, expect } from "vitest";
import { haversineKm, travelMinutes } from "../matching/geo.js";

describe("haversineKm", () => {
  it("two identical points → 0 km", () => {
    const p = { lat: 51.2194, lng: 4.4025 };
    expect(haversineKm(p, p)).toBeCloseTo(0, 5);
  });

  it("Antwerp centre to kayak venue → small distance (< 5 km)", () => {
    const center = { lat: 51.2194, lng: 4.4025 };
    const kayak = { lat: 51.222, lng: 4.396 };
    const km = haversineKm(center, kayak);
    expect(km).toBeGreaterThan(0);
    expect(km).toBeLessThan(5);
  });

  it("Antwerp → Brussels ≈ 45 km", () => {
    const antwerp = { lat: 51.2194, lng: 4.4025 };
    const brussels = { lat: 50.8503, lng: 4.3517 };
    const km = haversineKm(antwerp, brussels);
    expect(km).toBeGreaterThan(40);
    expect(km).toBeLessThan(55);
  });
});

describe("travelMinutes", () => {
  it("40 km by car → 60 min", () => {
    expect(travelMinutes(40, "car")).toBeCloseTo(60, 1);
  });

  it("20 km by public → 60 min", () => {
    expect(travelMinutes(20, "public")).toBeCloseTo(60, 1);
  });

  it("5 km walking → 60 min", () => {
    expect(travelMinutes(5, "walk")).toBeCloseTo(60, 1);
  });
});
