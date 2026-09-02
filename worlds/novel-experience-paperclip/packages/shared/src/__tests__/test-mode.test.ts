/**
 * E2E test mode helper (J7, spec D8).
 *
 * ONE flag, ONE place: isE2ETestMode() must be on only with E2E_TEST_MODE=1,
 * off otherwise, and HARD-REFUSED (false + console.warn) when
 * NODE_ENV=production regardless of the flag.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { isE2ETestMode, E2E_PARTNER_CONFIRM_TIMEOUT_MS } from "../test-mode";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("isE2ETestMode", () => {
  it("is off by default (empty env)", () => {
    expect(isE2ETestMode({})).toBe(false);
  });

  it("is off for any value other than '1'", () => {
    expect(isE2ETestMode({ E2E_TEST_MODE: "" })).toBe(false);
    expect(isE2ETestMode({ E2E_TEST_MODE: "0" })).toBe(false);
    expect(isE2ETestMode({ E2E_TEST_MODE: "true" })).toBe(false);
    expect(isE2ETestMode({ E2E_TEST_MODE: "yes" })).toBe(false);
  });

  it("is on with E2E_TEST_MODE=1 outside production", () => {
    expect(isE2ETestMode({ E2E_TEST_MODE: "1" })).toBe(true);
    expect(isE2ETestMode({ E2E_TEST_MODE: "1", NODE_ENV: "test" })).toBe(true);
    expect(isE2ETestMode({ E2E_TEST_MODE: "1", NODE_ENV: "development" })).toBe(true);
  });

  it("HARD-REFUSES in production: returns false and warns even with the flag set", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(isE2ETestMode({ E2E_TEST_MODE: "1", NODE_ENV: "production" })).toBe(false);

    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain("NODE_ENV=production");
  });

  it("does not warn in production when the flag is simply absent", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    expect(isE2ETestMode({ NODE_ENV: "production" })).toBe(false);

    expect(warn).not.toHaveBeenCalled();
  });

  it("reads process.env by default", () => {
    const saved = process.env["E2E_TEST_MODE"];
    const savedNodeEnv = process.env["NODE_ENV"];
    try {
      delete process.env["E2E_TEST_MODE"];
      expect(isE2ETestMode()).toBe(false);
      process.env["E2E_TEST_MODE"] = "1";
      process.env["NODE_ENV"] = "test";
      expect(isE2ETestMode()).toBe(true);
    } finally {
      if (saved === undefined) delete process.env["E2E_TEST_MODE"];
      else process.env["E2E_TEST_MODE"] = saved;
      if (savedNodeEnv === undefined) delete process.env["NODE_ENV"];
      else process.env["NODE_ENV"] = savedNodeEnv;
    }
  });
});

describe("E2E_PARTNER_CONFIRM_TIMEOUT_MS", () => {
  it("is 30 seconds (spec D8: 24h → 30s in test mode)", () => {
    expect(E2E_PARTNER_CONFIRM_TIMEOUT_MS).toBe(30_000);
  });
});
