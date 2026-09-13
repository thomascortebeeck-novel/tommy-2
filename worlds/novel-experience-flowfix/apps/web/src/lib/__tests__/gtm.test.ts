import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureGtmLoaded, pushDataLayer, __resetGtmForTests } from "../gtm";
import { setConsent, __resetConsentForTests } from "../consent";

/**
 * Consent-gated GTM loader (marketing-attribution-gtm, spec §5). GTM — and
 * anything it loads — is advertising telemetry, so both the script injection
 * and every dataLayer push must stay gated on `isAdvertisingAllowed()`
 * (GDPR/ePrivacy default-deny). `ensureGtmLoaded` must also be idempotent —
 * a second call must never inject a second script tag.
 */
function gtmScripts(): HTMLScriptElement[] {
  return Array.from(document.querySelectorAll('script[src*="googletagmanager.com/gtm.js"]'));
}

beforeEach(() => {
  localStorage.clear();
  __resetConsentForTests();
  __resetGtmForTests();
  delete (window as { dataLayer?: unknown[] }).dataLayer;
});

afterEach(() => {
  gtmScripts().forEach((el) => el.remove());
  vi.unstubAllEnvs();
});

describe("pushDataLayer", () => {
  it("pushes to window.dataLayer when advertising consent is granted", () => {
    setConsent(true, true);
    pushDataLayer({ event: "test_event", foo: "bar" });
    expect(window.dataLayer).toEqual([{ event: "test_event", foo: "bar" }]);
  });

  it("is a no-op and creates no dataLayer when advertising consent is absent", () => {
    setConsent(false, false);
    pushDataLayer({ event: "test_event" });
    expect(window.dataLayer).toBeUndefined();
  });

  it("is a no-op when consent is undecided (default deny)", () => {
    pushDataLayer({ event: "test_event" });
    expect(window.dataLayer).toBeUndefined();
  });

  it("lazily creates dataLayer and appends across multiple pushes", () => {
    setConsent(true, true);
    pushDataLayer({ event: "one" });
    pushDataLayer({ event: "two" });
    expect(window.dataLayer).toEqual([{ event: "one" }, { event: "two" }]);
  });
});

describe("ensureGtmLoaded", () => {
  it("injects exactly one GTM script when advertising consent is granted and VITE_GTM_ID is set", () => {
    vi.stubEnv("VITE_GTM_ID", "GTM-TEST123");
    setConsent(true, true);
    ensureGtmLoaded();
    const scripts = gtmScripts();
    expect(scripts).toHaveLength(1);
    expect(scripts[0]!.src).toContain("googletagmanager.com/gtm.js?id=GTM-TEST123");
  });

  it("seeds dataLayer with the standard gtm.start/gtm.js bootstrap event", () => {
    vi.stubEnv("VITE_GTM_ID", "GTM-TEST123");
    setConsent(true, true);
    ensureGtmLoaded();
    expect(window.dataLayer?.[0]).toMatchObject({ event: "gtm.js" });
  });

  it("is idempotent — a second call injects no additional script", () => {
    vi.stubEnv("VITE_GTM_ID", "GTM-TEST123");
    setConsent(true, true);
    ensureGtmLoaded();
    ensureGtmLoaded();
    expect(gtmScripts()).toHaveLength(1);
  });

  it("injects nothing when advertising consent is absent", () => {
    vi.stubEnv("VITE_GTM_ID", "GTM-TEST123");
    setConsent(false, false);
    ensureGtmLoaded();
    expect(gtmScripts()).toHaveLength(0);
    expect(window.dataLayer).toBeUndefined();
  });

  it("injects nothing when consent is undecided (default deny)", () => {
    vi.stubEnv("VITE_GTM_ID", "GTM-TEST123");
    ensureGtmLoaded();
    expect(gtmScripts()).toHaveLength(0);
  });

  it("injects nothing when VITE_GTM_ID is unset even with consent", () => {
    vi.stubEnv("VITE_GTM_ID", "");
    setConsent(true, true);
    ensureGtmLoaded();
    expect(gtmScripts()).toHaveLength(0);
  });
});
