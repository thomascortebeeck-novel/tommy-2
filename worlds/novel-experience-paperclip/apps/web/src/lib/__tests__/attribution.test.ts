import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  ATTRIBUTION_KEY,
  getAttribution,
  captureAttribution,
  clearAttribution,
} from "../attribution";
import { setConsent, __resetConsentForTests } from "../consent";

/**
 * UTM attribution capture (marketing-attribution-gtm) — last-touch model,
 * gated behind analytics consent (Phase 1 consent store, NOVA-269). Pins:
 * capture only fires with consent + at least one utm_* present, a fresh
 * utm-bearing landing overwrites the prior value, a utm-less URL never
 * touches an existing value, and a blocked/corrupt store degrades to
 * null/no-op without throwing (mirrors consent.ts error handling).
 */
beforeEach(() => {
  localStorage.clear();
  __resetConsentForTests();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("captureAttribution", () => {
  it("stores utm params when analytics consent is granted", () => {
    setConsent(true, false);
    captureAttribution("?utm_source=news&utm_campaign=welcome");

    const attribution = getAttribution();
    expect(attribution).toMatchObject({ utm_source: "news", utm_campaign: "welcome" });
    expect(attribution?.utm_medium).toBeUndefined();
    expect(Number.isNaN(Date.parse(attribution!.ts))).toBe(false);
  });

  it("is a no-op when analytics consent is absent", () => {
    setConsent(false, false);
    captureAttribution("?utm_source=news&utm_campaign=welcome");
    expect(getAttribution()).toBeNull();
  });

  it("is a no-op when consent is undecided (default deny)", () => {
    captureAttribution("?utm_source=news&utm_campaign=welcome");
    expect(getAttribution()).toBeNull();
  });

  it("last-touch: a second capture with a new campaign overwrites the first", () => {
    setConsent(true, false);
    captureAttribution("?utm_source=news&utm_campaign=welcome");
    captureAttribution("?utm_source=partner&utm_medium=email&utm_campaign=summer-sale");

    expect(getAttribution()).toMatchObject({
      utm_source: "partner",
      utm_medium: "email",
      utm_campaign: "summer-sale",
    });
  });

  it("leaves an existing value untouched when the URL has no utm params", () => {
    setConsent(true, false);
    captureAttribution("?utm_source=news&utm_campaign=welcome");
    const before = getAttribution();

    captureAttribution("?foo=bar");

    expect(getAttribution()).toEqual(before);
  });

  it("does not store anything when the URL has no utm params and nothing existed", () => {
    setConsent(true, false);
    captureAttribution("?foo=bar");
    expect(getAttribution()).toBeNull();
  });

  it("persists under the novel_attribution storage key", () => {
    setConsent(true, false);
    captureAttribution("?utm_source=news");
    expect(ATTRIBUTION_KEY).toBe("novel_attribution");
    expect(localStorage.getItem(ATTRIBUTION_KEY)).not.toBeNull();
  });

  it("degrades gracefully (no throw) when storage write is blocked", () => {
    setConsent(true, false);
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota exceeded");
    });

    expect(() => captureAttribution("?utm_source=news")).not.toThrow();
    expect(consoleError).toHaveBeenCalled();
  });
});

describe("getAttribution", () => {
  it("returns null when nothing is stored", () => {
    expect(getAttribution()).toBeNull();
  });

  it("returns null and does not throw on corrupt stored JSON", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    localStorage.setItem(ATTRIBUTION_KEY, "{not valid json");

    expect(() => getAttribution()).not.toThrow();
    expect(getAttribution()).toBeNull();
    expect(consoleError).toHaveBeenCalled();
  });

  it("returns null and does not throw when storage read is blocked", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage blocked");
    });

    expect(() => getAttribution()).not.toThrow();
    expect(getAttribution()).toBeNull();
    expect(consoleError).toHaveBeenCalled();
  });
});

describe("clearAttribution", () => {
  it("removes the stored attribution", () => {
    setConsent(true, false);
    captureAttribution("?utm_source=news");
    expect(getAttribution()).not.toBeNull();

    clearAttribution();
    expect(getAttribution()).toBeNull();
    expect(localStorage.getItem(ATTRIBUTION_KEY)).toBeNull();
  });

  it("does not throw when storage removal is blocked", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("storage blocked");
    });

    expect(() => clearAttribution()).not.toThrow();
    expect(consoleError).toHaveBeenCalled();
  });
});
