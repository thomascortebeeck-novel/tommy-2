import { useEffect, useState } from "react";

/** The media query Tailwind's `motion-safe:`/`motion-reduce:` variants gate on. */
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/**
 * Tracks the visitor's `prefers-reduced-motion` setting for JS-driven motion that
 * CSS `motion-safe:` utilities can't gate on their own — e.g. the staged, timer-
 * driven hero timeline reveal (NOVA-62). When `true`, callers should skip the
 * animation and render the final static state instead.
 *
 * Safe when `window.matchMedia` is missing (SSR / older jsdom): defaults to
 * "allow motion" and subscribes to live changes so the preference stays current.
 */
export function usePrefersReducedMotion(): boolean {
  const [prefersReduced, setPrefersReduced] = useState<boolean>(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia(REDUCED_MOTION_QUERY).matches
      : false
  );

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mq = window.matchMedia(REDUCED_MOTION_QUERY);
    const onChange = () => setPrefersReduced(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  return prefersReduced;
}
