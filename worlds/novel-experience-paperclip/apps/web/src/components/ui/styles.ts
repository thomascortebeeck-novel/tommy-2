/**
 * Shared class fragments for the Mystery design system. Centralised here so focus
 * rings and motion behaviour stay identical across Button/Pill/Chip/Card/Badge and
 * are never re-typed (or subtly diverged) per call site.
 */

/** Focus-visible ring — keeps every interactive control keyboard-legible (AA). */
export const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle focus-visible:ring-offset-2 focus-visible:ring-offset-cream";

/**
 * Reduced-motion-safe press + lift. The transform/scale only animate when the user
 * has NOT requested reduced motion (`prefers-reduced-motion`); colour and shadow
 * changes still apply for everyone, so the affordance never disappears.
 */
export const motionSafePress =
  "motion-safe:transition-all motion-safe:active:scale-95";

/** Reduced-motion-safe hover lift (translate + deeper shadow). */
export const motionSafeLift =
  "transition-shadow hover:shadow-novel-lift motion-safe:hover:-translate-y-0.5";
