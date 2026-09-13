/**
 * Vitest setup for the web component/a11y unit suite (NOVA-64).
 *
 * - Wires `@testing-library/jest-dom` matchers (`toBeInTheDocument`, etc.).
 * - Registers `jest-axe`'s `toHaveNoViolations` so specs can assert accessible
 *   names / contrast-affecting attributes on rendered output.
 * - Provides a deterministic, overridable `window.matchMedia` (jsdom ships none),
 *   so the `prefers-reduced-motion` render path can be exercised.
 * - Auto-cleans the DOM and resets the matchMedia preference between tests.
 */
import "@testing-library/jest-dom/vitest";
import { afterEach, expect, vi } from "vitest";
import { cleanup } from "@testing-library/react";
import { toHaveNoViolations } from "jest-axe";

expect.extend(toHaveNoViolations);

/** The media query string components use to gate motion (Tailwind `motion-safe:`). */
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** Test-controlled flag: when true, `matchMedia` reports reduced motion is preferred. */
let prefersReducedMotion = false;

/** Flip the simulated `prefers-reduced-motion` preference for a single test. */
export function setPrefersReducedMotion(value: boolean): void {
  prefersReducedMotion = value;
}

// jsdom has no matchMedia; provide a minimal, deterministic stub. Components read it
// indirectly (CSS media queries), but jest-axe and any JS consumers need it defined.
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: vi.fn((query: string) => ({
    matches: query === REDUCED_MOTION_QUERY ? prefersReducedMotion : false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

// jsdom has no ResizeObserver; Lane (swim-lane arrows) constructs one on
// mount. A no-op stub keeps those renders working — arrow visibility isn't
// meaningful in jsdom anyway (no real layout).
class ResizeObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}
if (!("ResizeObserver" in globalThis)) {
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = ResizeObserverStub;
}

afterEach(() => {
  cleanup();
  prefersReducedMotion = false;
});
