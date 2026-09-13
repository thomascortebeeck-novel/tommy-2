import { describe, it, expect } from "vitest";
import { voiceLint } from "../voiceLint";

/**
 * voiceLint TDD (Task 10, Part A). Flags off-brand chrome text: em/en dashes
 * (the brand voice never uses them — write it out instead) and raw ISO dates
 * (admin-authored copy should read as a date, not a machine timestamp).
 * Returns i18n keys, not literal strings, so the warning renders in the
 * admin's current language.
 */
describe("voiceLint", () => {
  it("flags an em dash", () => {
    expect(voiceLint("Book tonight—we'll handle the rest.")).toEqual([
      "admin.marketing.lint.dash",
    ]);
  });

  it("flags an en dash", () => {
    expect(voiceLint("Open 9am–5pm")).toEqual(["admin.marketing.lint.dash"]);
  });

  it("flags a raw ISO date", () => {
    expect(voiceLint("Your booking is set for 2026-07-11.")).toEqual([
      "admin.marketing.lint.isoDate",
    ]);
  });

  it("flags both a dash and an ISO date in the same string", () => {
    expect(voiceLint("Confirmed for 2026-07-11—see you there.")).toEqual([
      "admin.marketing.lint.dash",
      "admin.marketing.lint.isoDate",
    ]);
  });

  it("returns an empty array for clean, on-voice copy", () => {
    expect(voiceLint("Book tonight, we'll handle the rest.")).toEqual([]);
  });

  it("returns an empty array for an empty string", () => {
    expect(voiceLint("")).toEqual([]);
  });
});
