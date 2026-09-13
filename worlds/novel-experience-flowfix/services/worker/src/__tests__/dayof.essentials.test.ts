/**
 * T-24h essentials composer (spec H4, 2026-07-23).
 *
 * One venue-anonymous message per booking: dress code + practical must-knows
 * (language-matched), the strictest min age, and a reassurance line when the
 * whole route covers the profile's accessibility needs. Venue NAMES must never
 * appear — the mystery holds until day-of.
 */
import { describe, expect, it } from "vitest";
import { buildEssentialsMessage, type EssentialsVenueInput } from "../dayof/essentials";

const ESCAPE: EssentialsVenueInput = {
  slotType: "activity",
  dressCode: "sportief, dichte schoenen",
  essentialsNl: "Kom 10 minuten vroeger; parking om de hoek.",
  essentialsEn: "Arrive 10 minutes early; parking around the corner.",
  minAge: 16,
  accessibilityFlags: ["step_free", "no_animals"],
};
const BISTRO: EssentialsVenueInput = {
  slotType: "restaurant",
  dressCode: "smart casual",
  essentialsNl: "De reservatie staat op 'Novel'.",
  essentialsEn: "The reservation is under 'Novel'.",
  minAge: null,
  accessibilityFlags: ["step_free"],
};
const EMPTY: EssentialsVenueInput = {
  slotType: "activity",
  dressCode: null,
  essentialsNl: null,
  essentialsEn: null,
  minAge: null,
  accessibilityFlags: [],
};

function build(over: Partial<Parameters<typeof buildEssentialsMessage>[0]> = {}) {
  return buildEssentialsMessage({
    lang: "nl",
    firstName: "Sam",
    startTimeLabel: "19:00",
    venues: [ESCAPE, BISTRO],
    profileNeedFlags: [],
    ...over,
  });
}

describe("buildEssentialsMessage — venue-anonymous T-24h essentials", () => {
  it("NL: two stops get ordinal labels, dress codes and NL essentials", () => {
    const m = build();
    expect(m.title).toContain("19:00");
    expect(m.body).toContain("eerste stop");
    expect(m.body).toContain("tweede stop");
    expect(m.body).toContain("sportief, dichte schoenen");
    expect(m.body).toContain("smart casual");
    expect(m.body).toContain("Kom 10 minuten vroeger");
    expect(m.body).toContain("De reservatie staat op 'Novel'.");
  });

  it("EN: english labels + EN essentials", () => {
    const m = build({ lang: "en" });
    expect(m.title).toContain("19:00");
    expect(m.body).toContain("first stop");
    expect(m.body).toContain("second stop");
    expect(m.body).toContain("Arrive 10 minutes early");
  });

  it("single venue → no ordinal label", () => {
    const m = build({ venues: [ESCAPE] });
    expect(m.body).not.toContain("eerste stop");
    expect(m.body).toContain("sportief, dichte schoenen");
  });

  it("venue names never appear (mystery rule)", () => {
    const m = build();
    expect(m.body).not.toMatch(/Escape|Bistro|Burbure/i);
    expect(m.title).not.toMatch(/Escape|Bistro/i);
  });

  it("min age line uses the strictest (max) value across venues, only when set", () => {
    const withAges = build({ venues: [{ ...ESCAPE, minAge: 16 }, { ...BISTRO, minAge: 18 }] });
    expect(withAges.body).toContain("18");
    const without = build({ venues: [{ ...ESCAPE, minAge: null }, { ...BISTRO, minAge: null }] });
    expect(without.body).not.toMatch(/leeftijd|years old/i);
  });

  it("missing language falls back to the other essentials text", () => {
    const m = build({
      lang: "en",
      venues: [{ ...ESCAPE, essentialsEn: null }],
    });
    expect(m.body).toContain("Kom 10 minuten vroeger");
  });

  it("reassurance line only when EVERY profile need is covered by the route union", () => {
    const covered = build({ profileNeedFlags: ["step_free"] });
    expect(covered.body).toContain("afgestemd");
    const partial = build({ profileNeedFlags: ["step_free", "wheelchair"] });
    expect(partial.body).not.toContain("afgestemd");
    const none = build({ profileNeedFlags: [] });
    expect(none.body).not.toContain("afgestemd");
  });

  it("all fields empty → friendly generic fallback, still time-anchored", () => {
    const m = build({ venues: [EMPTY] });
    expect(m.body).toContain("Comfortabel");
    expect(m.body).toContain("19:00");
  });

  describe("waParamLine — the Meta template's {{3}} content parameter", () => {
    it("carries ONLY the content lines, bullet-joined on a single line", () => {
      const m = build();
      expect(m.waParamLine).toContain("sportief, dichte schoenen");
      expect(m.waParamLine).toContain("smart casual");
      expect(m.waParamLine).toContain(" • ");
      // Framing lives in the Meta template body, never in the parameter; and
      // the Cloud API rejects newlines in parameter values.
      expect(m.waParamLine).not.toMatch(/\n|Hoi|Nog 24 uur|Tot morgen/);
    });

    it("falls back to the generic line when the catalog fields are empty", () => {
      const m = build({ venues: [EMPTY] });
      expect(m.waParamLine).toContain("Comfortabel");
      expect(m.waParamLine).not.toMatch(/\n/);
    });
  });
});
