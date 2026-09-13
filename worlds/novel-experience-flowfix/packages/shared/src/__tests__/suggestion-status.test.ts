import { describe, it, expect } from "vitest";
import {
  assertSuggestionTransition,
  suggestionDedupeKey,
} from "../suggestion-status";

describe("assertSuggestionTransition", () => {
  it("allows suggested -> approved", () => {
    expect(() => assertSuggestionTransition("suggested", "approved")).not.toThrow();
  });
  it("allows approved -> needs_review (extraction writeback)", () => {
    expect(() => assertSuggestionTransition("approved", "needs_review")).not.toThrow();
  });
  it("allows needs_review -> published", () => {
    expect(() => assertSuggestionTransition("needs_review", "published")).not.toThrow();
  });
  it("rejects suggested -> published (must be reviewed)", () => {
    expect(() => assertSuggestionTransition("suggested", "published")).toThrow();
  });
  it("rejects published -> approved", () => {
    expect(() => assertSuggestionTransition("published", "approved")).toThrow();
  });
});

describe("suggestionDedupeKey", () => {
  it("normalizes case, spaces and diacritics with city", () => {
    expect(suggestionDedupeKey("  Péti'do ", "Antwerp"))
      .toBe(suggestionDedupeKey("peti'do", "antwerp"));
  });
  it("differs across cities", () => {
    expect(suggestionDedupeKey("Camino", "Antwerp"))
      .not.toBe(suggestionDedupeKey("Camino", "Ghent"));
  });
});
