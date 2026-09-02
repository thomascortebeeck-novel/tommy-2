import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  getConsent,
  hasDecided,
  isAnalyticsAllowed,
  isAdvertisingAllowed,
  acceptAll,
  rejectNonEssential,
  setConsent,
  hydrateAdvertisingFromAccount,
  subscribe,
  CONSENT_KEY,
  CONSENT_VERSION,
  __resetConsentForTests,
} from "../consent";

/**
 * Consent store coverage (NOVA-269, extended NOVA-311 for the advertising category).
 * The store is the single GDPR/ePrivacy gate: analytics and advertising both stay OFF
 * until an explicit opt-in. These specs pin the default-deny behaviour, the granular
 * accept/reject paths, versioned persistence + re-hydration (incl. the v1 -> v2 policy
 * bump re-prompting), subscriber notification, account-driven advertising hydration,
 * and that a blocked/corrupt store is reported (never silently swallowed) and degrades
 * to the safe "undecided" default.
 */
beforeEach(() => {
  localStorage.clear();
  __resetConsentForTests();
});

describe("consent store", () => {
  it("defaults to undecided with analytics and advertising off (GDPR opt-in)", () => {
    expect(hasDecided()).toBe(false);
    expect(getConsent().necessary).toBe(true);
    expect(getConsent().analytics).toBe(false);
    expect(getConsent().advertising).toBe(false);
    expect(isAnalyticsAllowed()).toBe(false);
    expect(isAdvertisingAllowed()).toBe(false);
  });

  it("acceptAll opts into analytics and advertising and records a decision", () => {
    acceptAll();
    expect(hasDecided()).toBe(true);
    expect(getConsent().analytics).toBe(true);
    expect(getConsent().advertising).toBe(true);
    expect(isAnalyticsAllowed()).toBe(true);
    expect(isAdvertisingAllowed()).toBe(true);
  });

  it("rejectNonEssential records a decision but keeps analytics and advertising off", () => {
    rejectNonEssential();
    expect(hasDecided()).toBe(true);
    expect(getConsent().analytics).toBe(false);
    expect(getConsent().advertising).toBe(false);
    expect(isAnalyticsAllowed()).toBe(false);
    expect(isAdvertisingAllowed()).toBe(false);
  });

  it("setConsent(true, true) opts into both and persists with v:2", () => {
    setConsent(true, true);
    expect(getConsent().analytics).toBe(true);
    expect(getConsent().advertising).toBe(true);
    expect(isAnalyticsAllowed()).toBe(true);
    expect(isAdvertisingAllowed()).toBe(true);

    const raw = JSON.parse(localStorage.getItem(CONSENT_KEY) as string);
    expect(raw.analytics).toBe(true);
    expect(raw.advertising).toBe(true);
    expect(raw.v).toBe(CONSENT_VERSION);
    expect(CONSENT_VERSION).toBe(2);
  });

  it("setConsent can grant analytics without advertising", () => {
    setConsent(true, false);
    expect(isAnalyticsAllowed()).toBe(true);
    expect(isAdvertisingAllowed()).toBe(false);
  });

  it("isAdvertisingAllowed is true only when decided AND advertising", () => {
    expect(isAdvertisingAllowed()).toBe(false); // undecided
    setConsent(false, true); // decided, but advertising true, analytics false
    expect(isAdvertisingAllowed()).toBe(true);
    expect(isAnalyticsAllowed()).toBe(false);
  });

  it("re-hydrates a stored decision on load", () => {
    localStorage.setItem(
      CONSENT_KEY,
      JSON.stringify({
        v: CONSENT_VERSION,
        analytics: true,
        advertising: true,
        ts: "2026-06-30T00:00:00.000Z",
      }),
    );
    __resetConsentForTests();
    expect(hasDecided()).toBe(true);
    expect(isAnalyticsAllowed()).toBe(true);
    expect(isAdvertisingAllowed()).toBe(true);
  });

  it("treats a stored v:1 entry as undecided (re-prompts after the v2 policy bump)", () => {
    localStorage.setItem(
      CONSENT_KEY,
      JSON.stringify({ v: 1, analytics: true, ts: "x" }),
    );
    __resetConsentForTests();
    expect(hasDecided()).toBe(false);
    expect(isAnalyticsAllowed()).toBe(false);
    expect(isAdvertisingAllowed()).toBe(false);
  });

  it("notifies subscribers on change and stops after unsubscribe", () => {
    const cb = vi.fn();
    const unsub = subscribe(cb);
    acceptAll();
    expect(cb).toHaveBeenCalledTimes(1);
    unsub();
    rejectNonEssential();
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("routes a corrupt stored value through the notifier and falls back to undecided", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    localStorage.setItem(CONSENT_KEY, "{not valid json");
    __resetConsentForTests();
    expect(hasDecided()).toBe(false);
    expect(isAnalyticsAllowed()).toBe(false);
    expect(isAdvertisingAllowed()).toBe(false);
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });

  describe("hydrateAdvertisingFromAccount", () => {
    it("flips advertising for an already-decided user without changing decided", () => {
      rejectNonEssential(); // decided, advertising false
      hydrateAdvertisingFromAccount(true);
      expect(hasDecided()).toBe(true);
      expect(getConsent().advertising).toBe(true);
      expect(isAdvertisingAllowed()).toBe(true);

      const raw = JSON.parse(localStorage.getItem(CONSENT_KEY) as string);
      expect(raw.advertising).toBe(true);
    });

    it("is a no-op for an undecided visitor (never silently decides cookie consent)", () => {
      hydrateAdvertisingFromAccount(true);
      expect(hasDecided()).toBe(false);
      expect(getConsent().advertising).toBe(false);
      expect(isAdvertisingAllowed()).toBe(false);
      expect(localStorage.getItem(CONSENT_KEY)).toBeNull();
    });
  });
});
