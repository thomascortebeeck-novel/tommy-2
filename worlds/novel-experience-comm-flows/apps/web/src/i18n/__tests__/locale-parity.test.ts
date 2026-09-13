import { describe, it, expect } from "vitest";
import en from "../locales/en.json";
import nl from "../locales/nl.json";

/**
 * Locale parity (NOVA-13 / NOVA-2920). The full audit (incl. orphaned/undefined keys)
 * lives in `scripts/check-i18n.mjs` and runs in CI + `pnpm verify`; this test guards
 * the most costly drift — a key present in one language but not the other, or a blank
 * value that renders as nothing — directly in the unit suite so it can never merge silently.
 */
type LocaleObj = Record<string, unknown>;

function flattenKeys(obj: LocaleObj, prefix = "", out: string[] = []): string[] {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      flattenKeys(v as LocaleObj, key, out);
    } else {
      out.push(key);
    }
  }
  return out;
}

function flattenEntries(obj: LocaleObj, prefix = "", out: Array<[string, unknown]> = []): Array<[string, unknown]> {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      flattenEntries(v as LocaleObj, key, out);
    } else {
      out.push([key, v]);
    }
  }
  return out;
}

const REQUIRED_KEYS = [
  "landing.eyebrow",
  "landing.headline",
  "landing.subheadline",
  "landing.ctaPrimary",
  "landing.footerTagline",
  "landing.citiesTitle",
  "landing.howItWorksTitle",
  "landing.finalCtaTitle",
  "home.noUpcoming",
  "home.noPast",
  // The standalone /quiz page was removed 2026-07-07 — the onboarding flow is
  // the only quiz, and the profile scale editor uses profile.* keys.
  "onboarding.finish",
  "onboarding.error",
  "profile.tasteSection",
  "profile.saveTaste",
  "errorBoundary.title",
  "errorBoundary.body",
  "errorBoundary.reload",
  "common.error",
  "common.loading",
  "signin.title",
  "signin.submit",
  "book.submit",
  "bookingStatus.beingPlanned",
  "payment.cancelled",
  "payment.confirmedTitle",
  "payment.confirmedFee",
  "payment.confirmedNext",
  "payment.cancelledTitle",
  "payment.cancelledBody",
  "payment.retryCta",
];

describe("i18n locale parity", () => {
  const enKeys = flattenKeys(en).sort();
  const nlKeys = flattenKeys(nl).sort();

  it("EN has no keys missing from NL", () => {
    expect(enKeys.filter((k) => !nlKeys.includes(k))).toEqual([]);
  });

  it("NL has no keys orphaned from EN", () => {
    expect(nlKeys.filter((k) => !enKeys.includes(k))).toEqual([]);
  });

  it("EN has no blank values", () => {
    const blank = flattenEntries(en).filter(([, v]) => v === "").map(([k]) => k);
    expect(blank).toEqual([]);
  });

  it("NL has no blank values", () => {
    const blank = flattenEntries(nl).filter(([, v]) => v === "").map(([k]) => k);
    expect(blank).toEqual([]);
  });

  it("required keys are present and non-empty in EN", () => {
    const enEntries = new Map(flattenEntries(en) as Array<[string, unknown]>);
    const missing = REQUIRED_KEYS.filter((k) => !enEntries.has(k) || enEntries.get(k) === "");
    expect(missing).toEqual([]);
  });

  it("required keys are present and non-empty in NL", () => {
    const nlEntries = new Map(flattenEntries(nl) as Array<[string, unknown]>);
    const missing = REQUIRED_KEYS.filter((k) => !nlEntries.has(k) || nlEntries.get(k) === "");
    expect(missing).toEqual([]);
  });

  it("EN hero copy contains no forbidden brand-voice words", () => {
    const heroKeys = ["landing.ctaPrimary", "landing.footerTagline", "landing.citiesTitle", "landing.eyebrow"];
    const enEntries = new Map(flattenEntries(en) as Array<[string, unknown]>);
    const FORBIDDEN = /\b(magical journey|unforgettable|curated|elevate)\b/i;
    for (const key of heroKeys) {
      const val = String(enEntries.get(key) ?? "");
      expect(val, `EN key "${key}" contains a forbidden brand-voice word`).not.toMatch(FORBIDDEN);
    }
  });
});
