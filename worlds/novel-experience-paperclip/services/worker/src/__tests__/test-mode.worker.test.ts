/**
 * E2E test mode — worker cascades (J7, spec D8).
 *
 * With E2E_TEST_MODE=1 (and no individual vars set):
 *   - partner confirm timeout defaults to 30s
 *     (injected dep and explicit PARTNER_CONFIRM_TIMEOUT_MS still win),
 *   - day-of offsets are compressed as if DAYOF_OFFSETS_COMPRESSED=1
 *     (an explicitly set var still wins),
 *   - the WhatsApp transport resolves to capture (non-capture explicit
 *     values are forced back with a loud warning — no real sends, ever).
 * NODE_ENV=production hard-refuses the flag for all three.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// app.ts import chain touches @novel/db at module load — mock it out
// (same idiom as escalate.test.ts / app.test.ts).
// Stub only the POOL surface — a real getPool() would try to connect. The C1
// repositories are pure (they act on the executor passed in, never the pool),
// so keep the real ones: handlers then exercise the real SQL against the fake
// db injected via WorkerDeps.
vi.mock("@novel/db", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@novel/db")>()),
  query: vi.fn(),
  withTransaction: vi.fn(),
  closePool: vi.fn(),
}));

import { resolvePartnerConfirmTimeoutMs } from "../app.js";
import {
  loadDayofOffsets,
  PROD_DAYOF_OFFSETS,
  COMPRESSED_DAYOF_OFFSETS,
} from "../dayof/offsets.js";
import { resolveWhatsAppTransportMode } from "../whatsapp.js";
import { E2E_PARTNER_CONFIRM_TIMEOUT_MS } from "@novel/shared";

const ENV_KEYS = ["E2E_TEST_MODE", "PARTNER_CONFIRM_TIMEOUT_MS", "NODE_ENV"] as const;
const savedEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const k of ENV_KEYS) savedEnv[k] = process.env[k];
  delete process.env["E2E_TEST_MODE"];
  delete process.env["PARTNER_CONFIRM_TIMEOUT_MS"];
});

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
  vi.restoreAllMocks();
});

describe("resolvePartnerConfirmTimeoutMs — cascade (dep → env → test mode → 24h)", () => {
  it("defaults to 24h with nothing set", () => {
    expect(resolvePartnerConfirmTimeoutMs({})).toBe(24 * 60 * 60 * 1000);
  });

  it("defaults to 30s in test mode without the individual var", () => {
    process.env["E2E_TEST_MODE"] = "1";
    expect(resolvePartnerConfirmTimeoutMs({})).toBe(E2E_PARTNER_CONFIRM_TIMEOUT_MS);
    expect(resolvePartnerConfirmTimeoutMs({})).toBe(30_000);
  });

  it("explicit PARTNER_CONFIRM_TIMEOUT_MS still wins over test mode", () => {
    process.env["E2E_TEST_MODE"] = "1";
    process.env["PARTNER_CONFIRM_TIMEOUT_MS"] = "120000";
    expect(resolvePartnerConfirmTimeoutMs({})).toBe(120_000);
  });

  it("an injected dep wins over everything", () => {
    process.env["E2E_TEST_MODE"] = "1";
    process.env["PARTNER_CONFIRM_TIMEOUT_MS"] = "120000";
    expect(resolvePartnerConfirmTimeoutMs({ partnerConfirmTimeoutMs: 5_000 })).toBe(5_000);
  });

  it("hard refusal: NODE_ENV=production keeps the 24h default despite the flag", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    process.env["E2E_TEST_MODE"] = "1";
    process.env["NODE_ENV"] = "production";
    expect(resolvePartnerConfirmTimeoutMs({})).toBe(24 * 60 * 60 * 1000);
    expect(warn).toHaveBeenCalled();
  });
});

describe("loadDayofOffsets — test-mode compression (as if DAYOF_OFFSETS_COMPRESSED=1)", () => {
  it("compresses when E2E_TEST_MODE=1 without the individual var", () => {
    expect(loadDayofOffsets({ E2E_TEST_MODE: "1" })).toBe(COMPRESSED_DAYOF_OFFSETS);
  });

  it("an explicitly set DAYOF_OFFSETS_COMPRESSED still wins either way", () => {
    expect(
      loadDayofOffsets({ E2E_TEST_MODE: "1", DAYOF_OFFSETS_COMPRESSED: "0" }),
    ).toBe(PROD_DAYOF_OFFSETS);
    expect(loadDayofOffsets({ DAYOF_OFFSETS_COMPRESSED: "1" })).toBe(COMPRESSED_DAYOF_OFFSETS);
  });

  it("stays on prod timings without the flag", () => {
    expect(loadDayofOffsets({})).toBe(PROD_DAYOF_OFFSETS);
  });

  it("hard refusal: NODE_ENV=production keeps prod timings despite the flag", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(
      loadDayofOffsets({ E2E_TEST_MODE: "1", NODE_ENV: "production" }),
    ).toBe(PROD_DAYOF_OFFSETS);
    expect(warn).toHaveBeenCalled();
  });
});

describe("resolveWhatsAppTransportMode — test-mode capture default", () => {
  it("defaults to capture in test mode without WHATSAPP_TRANSPORT", () => {
    expect(resolveWhatsAppTransportMode({ E2E_TEST_MODE: "1" })).toBe("capture");
  });

  it("ignores real credentials in test mode (capture wins)", () => {
    expect(
      resolveWhatsAppTransportMode({
        E2E_TEST_MODE: "1",
        WHATSAPP_API_TOKEN: "tok",
        WHATSAPP_PHONE_ID: "123",
      }),
    ).toBe("capture");
  });

  it("forces a non-capture explicit value back to capture with a loud warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(
      resolveWhatsAppTransportMode({ E2E_TEST_MODE: "1", WHATSAPP_TRANSPORT: "real" }),
    ).toBe("capture");
    const warned = warn.mock.calls.map((c) => String(c[0])).join("\n");
    expect(warned).toContain("forcing capture");
  });

  it("keeps legacy behavior with the flag off: capture / real / stub", () => {
    expect(resolveWhatsAppTransportMode({ WHATSAPP_TRANSPORT: "capture" })).toBe("capture");
    expect(
      resolveWhatsAppTransportMode({ WHATSAPP_API_TOKEN: "tok", WHATSAPP_PHONE_ID: "123" }),
    ).toBe("real");
    expect(resolveWhatsAppTransportMode({})).toBe("stub");
  });

  it("hard refusal: NODE_ENV=production falls back to legacy resolution", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(
      resolveWhatsAppTransportMode({ E2E_TEST_MODE: "1", NODE_ENV: "production" }),
    ).toBe("stub");
    expect(warn).toHaveBeenCalled();
  });
});
