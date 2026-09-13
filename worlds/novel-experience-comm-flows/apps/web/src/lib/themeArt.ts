/**
 * Authored vibe art per canonical experience theme (assets in
 * apps/web/public/vibes/). Mystery-safe by design: these scenes market the
 * vibe, never a venue. Shared by the discovery ThemeCard and the booking
 * flow's theme-preset picker so a vibe looks the same everywhere.
 */
export const THEME_ART: Record<string, string> = {
  foodie: "/vibes/theme-foodie.svg",
  adventurous: "/vibes/theme-adventurous.svg",
  artsy: "/vibes/theme-artsy.svg",
  cozy: "/vibes/theme-cozy.svg",
  nightlife: "/vibes/theme-nightlife.svg",
};

/** Art for a themed_experiences preset: first canonical tag that has a scene. */
export function artForThemeTags(tags: string[] | null | undefined): string | undefined {
  for (const tag of tags ?? []) {
    const art = THEME_ART[tag];
    if (art) return art;
  }
  return undefined;
}
