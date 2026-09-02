/**
 * Landing-page taste presets (NOVA-28). These are the four mood chips on the
 * landing page — a friendly, low-commitment teaser ahead of sign-up. The real
 * taste capture is the mandatory onboarding quiz (/onboarding) right after
 * account creation, so the chips hand off to /signup.
 *
 * "surprise" is the couple telling us to choose — the matcher does the rest.
 */
export type TastePreset = "adventurous" | "foodie" | "romantic" | "surprise";

/** Display order of the landing chips. */
export const TASTE_PRESETS: readonly TastePreset[] = [
  "adventurous",
  "foodie",
  "romantic",
  "surprise",
] as const;

/** Chips that start toggled-on (gradient fill) — the most common date vibe. */
export const DEFAULT_TASTE_PRESETS: readonly TastePreset[] = ["foodie", "romantic"] as const;

/** Emoji glyph per preset (decorative — labels carry the meaning for a11y). */
export const TASTE_PRESET_EMOJI: Record<TastePreset, string> = {
  adventurous: "🧗",
  foodie: "🍜",
  romantic: "🌹",
  surprise: "🎁",
};
