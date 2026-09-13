import type { DoodleAxisKey } from "./doodleScenes";

/**
 * gifScenes — the GIF-variant onboarding stage content (comparison prototype
 * vs the crayon-doodle scenes; reach it via /onboarding?variant=gif).
 *
 * INTERNAL PROTOTYPE ONLY — do not ship to production as-is:
 * - Hotlinks GIPHY's US CDN → GDPR consent-gating required if ever public
 *   (Google-Fonts-ruling situation), and "Powered by GIPHY" logo attribution
 *   is mandatory under the GIPHY API terms (text credit rendered in GifScale).
 * - Famous meme clips are unlicensed studio content; production would swap in
 *   licensed stock loops or the doodle scenes. See spec §8 follow-up notes.
 *
 * Every media ID below was verified live against the GIPHY API (2026-07-04),
 * chosen for icon status (KnowYourMeme entries, GIPHY all-time most-viewed).
 * Rendition: giphy.webp (animated WebP, far lighter than .gif); only the
 * active question's five GIFs are in the DOM, lazily loaded.
 */

export interface GifScene {
  /** GIPHY media id — embeds as https://media.giphy.com/media/<id>/giphy.webp */
  id: string;
  /** What it is, for maintainers (not shown to users). */
  name: string;
}

export const gifSrc = (id: string) => `https://media.giphy.com/media/${id}/giphy.webp`;

export const GIF_SCENES: Record<DoodleAxisKey, GifScene[]> = {
  active_calm: [
    { id: "jtom7hfbbYVtEgHqZ5", name: "Beach drink lounging (BBC)" },
    { id: "3o6MblrO4tnPypI4UM", name: "Homer asleep on the couch" },
    { id: "byccSCWztDM2c", name: "Travolta strut — Saturday Night Fever" },
    { id: "nU1c9k6n5p6UM", name: "LOTR fellowship trekking" },
    { id: "126zLyY8WlTNIY", name: "Bungee jump scream" },
  ],
  handson_spectator: [
    { id: "UrsOTbx6xh20IXChwR", name: "Michael Jackson eating popcorn" },
    { id: "l3q2K5jinAlChoCLS", name: "Blinking White Guy (GIPHY all-time #1)" },
    { id: "rgq4Sar77s85W", name: "Snoopy happy dance" },
    { id: "xT0GqgJ4EapuPA3AUo", name: "Ghost pottery scene" },
    { id: "j3gsT2RsH9K0w", name: "Napoleon Dynamite dance" },
  ],
  novelty_comfort: [
    { id: "XBRFAzaelJo0jaOsvR", name: "Joey & Chandler recliners (Friends)" },
    { id: "3oKHWp1kTRo9wAbPoY", name: "SpongeBob driving happily" },
    { id: "H5C8CevNMbpBqNqFjl", name: "Awkward Look Monkey Puppet" },
    { id: "bQYD9mVOlAfB1L8HGS", name: "Indiana Jones running" },
    { id: "8P8u3gh2OJqog", name: "Jack Sparrow running" },
  ],
  heady_sensory: [
    { id: "uYcuStWfBtHnW", name: "Karen Walker wine (Will & Grace)" },
    { id: "3o7P4F86TAI9Kz7XYk", name: "Salt Bae" },
    { id: "ZNtYSatSd8Xx6", name: "Willy Wonka 'tell me more'" },
    { id: "BmmfETghGOPrW", name: "Hangover math equations" },
    { id: "Q81NcsY6YxK7jxnr4v", name: "Success Kid" },
  ],
  lively_intimate: [
    { id: "nPUKkFPBXjNPG", name: "Lady and the Tramp spaghetti" },
    { id: "MDs5sQsX9LjscxOl8y", name: "Grogu sipping soup" },
    { id: "DfLwM9kttDFEQ", name: "DiCaprio Gatsby toast" },
    { id: "MJL5ae814FDTW", name: "The Office Café Disco" },
    { id: "zfYpmAfrcVOAE", name: "Kermit flailing YAAAY" },
  ],
};
