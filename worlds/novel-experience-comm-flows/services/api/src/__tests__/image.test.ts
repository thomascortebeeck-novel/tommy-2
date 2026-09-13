/**
 * Unit tests for the image resize / blurhash utilities.
 * sharp and blurhash are mocked — no native binaries required.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

// ── mock setup (must precede any import of the module under test) ──────────

const mockToBuffer = vi.fn();
const sharpInstance = {
  resize: vi.fn().mockReturnThis(),
  webp: vi.fn().mockReturnThis(),
  raw: vi.fn().mockReturnThis(),
  ensureAlpha: vi.fn().mockReturnThis(),
  toBuffer: mockToBuffer,
};
const mockSharp = vi.fn().mockReturnValue(sharpInstance);

vi.mock("sharp", () => ({ default: mockSharp }));
vi.mock("blurhash", () => ({
  encode: vi.fn().mockReturnValue("LEHV6nWB2yk8pyo0adR*.7kCMdnj"),
}));

import { resizeToWebP, computeBlurhash, IMAGE_SIZES } from "../lib/image.js";

// ── helpers ───────────────────────────────────────────────────────────────

function setToBufferDefault() {
  mockToBuffer.mockImplementation((opts?: { resolveWithObject?: boolean }) => {
    if (opts?.resolveWithObject) {
      return Promise.resolve({
        data: Buffer.alloc(32 * 32 * 4, 128),
        info: { width: 32, height: 32, channels: 4 },
      });
    }
    return Promise.resolve(Buffer.from("mock-webp-data"));
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  setToBufferDefault();
});

// ── IMAGE_SIZES constant ───────────────────────────────────────────────────

describe("IMAGE_SIZES", () => {
  it("is [400, 800, 1200]", () => {
    expect([...IMAGE_SIZES]).toEqual([400, 800, 1200]);
  });
});

// ── resizeToWebP ───────────────────────────────────────────────────────────

describe("resizeToWebP", () => {
  it("returns exactly 3 ResizedImage entries", async () => {
    const results = await resizeToWebP(Buffer.from("fake-input"));
    expect(results).toHaveLength(3);
  });

  it("returns sizes 400, 800, 1200 in order", async () => {
    const results = await resizeToWebP(Buffer.from("fake-input"));
    expect(results.map((r) => r.size)).toEqual([400, 800, 1200]);
  });

  it("each entry carries a Buffer", async () => {
    const results = await resizeToWebP(Buffer.from("fake-input"));
    for (const r of results) {
      expect(Buffer.isBuffer(r.buffer)).toBe(true);
    }
  });

  it("calls sharp with correct resize widths", async () => {
    await resizeToWebP(Buffer.from("fake-input"));
    const resizeCalls = sharpInstance.resize.mock.calls;
    const widths = resizeCalls.map((c: unknown[]) => c[0]);
    expect(widths).toEqual([400, 800, 1200]);
  });

  it("uses WebP quality 85", async () => {
    await resizeToWebP(Buffer.from("fake-input"));
    expect(sharpInstance.webp).toHaveBeenCalledWith({ quality: 85 });
  });
});

// ── computeBlurhash ────────────────────────────────────────────────────────

describe("computeBlurhash", () => {
  it("returns the mocked blurhash string", async () => {
    const hash = await computeBlurhash(Buffer.from("fake-image"));
    expect(hash).toBe("LEHV6nWB2yk8pyo0adR*.7kCMdnj");
  });

  it("calls sharp with ensureAlpha for RGBA output", async () => {
    await computeBlurhash(Buffer.from("fake-image"));
    expect(sharpInstance.ensureAlpha).toHaveBeenCalled();
    expect(sharpInstance.raw).toHaveBeenCalled();
  });

  it("calls sharp resize at most 32×32", async () => {
    await computeBlurhash(Buffer.from("fake-image"));
    const [w, h] = sharpInstance.resize.mock.calls[0] as [number, number];
    expect(w).toBeLessThanOrEqual(32);
    expect(h).toBeLessThanOrEqual(32);
  });
});
