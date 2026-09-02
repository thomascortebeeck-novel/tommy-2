import type { DoodleAxisKey } from "./doodleScenes";

/**
 * gifScenes — the motion-variant onboarding stage content (the site default).
 *
 * Two scene sets, both SELF-HOSTED in our public assets bucket (no third-party
 * CDN request at runtime — no GDPR consent surface, no external dependency):
 *
 * - GIF_SCENES (default): the iconic meme set, restored per operator decision
 *   2026-07-18 (operator reviewed the 2026-07-18 content-rights research and
 *   accepted the risk; see that day's session notes). Files were re-encoded to
 *   short 480px/12fps loops and live under prod/onboarding/memes/.
 * - STOCK_SCENES (?variant=stock): the Pexels-licensed lookalike set
 *   (free commercial license, no attribution) under prod/onboarding/ — kept
 *   as the instant fallback: repointing GIF_SCENES at these files (or flipping
 *   the variant default) swaps the whole experience in minutes.
 *
 * Each axis has 5 scenes matching the 5 slider positions and their captions
 * (see i18n onboarding.<axis>.copy) — intensity ramps left pole → right pole.
 */

export interface GifScene {
  /** File path under the onboarding assets folder — also the stable React key. */
  id: string;
  /** What it shows, for maintainers (not shown to users). */
  name: string;
  /** Provenance: GIPHY media id (meme set) or Pexels slug-id (stock set). */
  source: string;
}

const BASE = "https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/onboarding";

export const gifSrc = (id: string) => `${BASE}/${id}`;

export const GIF_SCENES: Record<DoodleAxisKey, GifScene[]> = {
  active_calm: [
    { id: "memes/active_calm-1.webp", name: "Beach drink lounging (BBC)", source: "giphy:jtom7hfbbYVtEgHqZ5" },
    { id: "memes/active_calm-2.webp", name: "Homer asleep on the couch", source: "giphy:3o6MblrO4tnPypI4UM" },
    { id: "memes/active_calm-3.webp", name: "Travolta strut (Saturday Night Fever)", source: "giphy:byccSCWztDM2c" },
    { id: "memes/active_calm-4.webp", name: "LOTR fellowship trekking", source: "giphy:nU1c9k6n5p6UM" },
    { id: "memes/active_calm-5.webp", name: "Bungee jump scream", source: "giphy:126zLyY8WlTNIY" },
  ],
  handson_spectator: [
    { id: "memes/handson_spectator-1.webp", name: "Michael Jackson eating popcorn", source: "giphy:UrsOTbx6xh20IXChwR" },
    { id: "memes/handson_spectator-2.webp", name: "Blinking White Guy", source: "giphy:l3q2K5jinAlChoCLS" },
    { id: "memes/handson_spectator-3.webp", name: "Snoopy happy dance", source: "giphy:rgq4Sar77s85W" },
    { id: "memes/handson_spectator-4.webp", name: "Ghost pottery scene", source: "giphy:xT0GqgJ4EapuPA3AUo" },
    { id: "memes/handson_spectator-5.webp", name: "Napoleon Dynamite dance", source: "giphy:j3gsT2RsH9K0w" },
  ],
  novelty_comfort: [
    { id: "memes/novelty_comfort-1.webp", name: "Joey & Chandler recliners (Friends)", source: "giphy:XBRFAzaelJo0jaOsvR" },
    { id: "memes/novelty_comfort-2.webp", name: "SpongeBob driving happily", source: "giphy:3oKHWp1kTRo9wAbPoY" },
    { id: "memes/novelty_comfort-3.webp", name: "Awkward Look Monkey Puppet", source: "giphy:H5C8CevNMbpBqNqFjl" },
    { id: "memes/novelty_comfort-4.webp", name: "Indiana Jones running", source: "giphy:bQYD9mVOlAfB1L8HGS" },
    { id: "memes/novelty_comfort-5.webp", name: "Jack Sparrow running", source: "giphy:8P8u3gh2OJqog" },
  ],
  heady_sensory: [
    { id: "memes/heady_sensory-1.webp", name: "Karen Walker wine (Will & Grace)", source: "giphy:uYcuStWfBtHnW" },
    { id: "memes/heady_sensory-2.webp", name: "Salt Bae", source: "giphy:3o7P4F86TAI9Kz7XYk" },
    { id: "memes/heady_sensory-3.webp", name: "Willy Wonka 'tell me more'", source: "giphy:ZNtYSatSd8Xx6" },
    { id: "memes/heady_sensory-4.webp", name: "Hangover math equations", source: "giphy:BmmfETghGOPrW" },
    { id: "memes/heady_sensory-5.webp", name: "Success Kid", source: "giphy:Q81NcsY6YxK7jxnr4v" },
  ],
  lively_intimate: [
    { id: "memes/lively_intimate-1.webp", name: "Lady and the Tramp spaghetti", source: "giphy:nPUKkFPBXjNPG" },
    { id: "memes/lively_intimate-2.webp", name: "Grogu sipping soup", source: "giphy:MDs5sQsX9LjscxOl8y" },
    { id: "memes/lively_intimate-3.webp", name: "DiCaprio Gatsby toast", source: "giphy:DfLwM9kttDFEQ" },
    { id: "memes/lively_intimate-4.webp", name: "The Office Café Disco", source: "giphy:MJL5ae814FDTW" },
    { id: "memes/lively_intimate-5.webp", name: "Kermit flailing YAAAY", source: "giphy:zfYpmAfrcVOAE" },
  ],
};

/** Licensed Pexels lookalike set — the ?variant=stock fallback. */
export const STOCK_SCENES: Record<DoodleAxisKey, GifScene[]> = {
  active_calm: [
    { id: "active_calm-1.webp", name: "Cocktail on beach sand", source: "pexels:a-cocktail-glass-on-the-beach-sand-8456441" },
    { id: "active_calm-2.webp", name: "Feet up, lounging", source: "pexels:a-legs-in-elevated-position-8116540" },
    { id: "active_calm-3.webp", name: "Evening stroll on a bridge", source: "pexels:couple-enjoying-evening-stroll-on-berlin-bridge-32201482" },
    { id: "active_calm-4.webp", name: "Hiking a mountain trail", source: "pexels:hiking-adventure-on-teton-crest-trail-34173483" },
    { id: "active_calm-5.webp", name: "Surfing, drone shot", source: "pexels:drone-footage-of-a-man-surfing-on-the-ocean-4961617" },
  ],
  handson_spectator: [
    { id: "handson_spectator-1.webp", name: "Popcorn and 3D glasses", source: "pexels:3d-cinema-glasses-on-top-of-popcorn-box-7988640" },
    { id: "handson_spectator-2.webp", name: "Crowd watching a band", source: "pexels:people-watching-a-band-854054" },
    { id: "handson_spectator-3.webp", name: "Drummer's foot tapping", source: "pexels:focus-shot-of-a-drummer-s-foot-8117171" },
    { id: "handson_spectator-4.webp", name: "Hands on the pottery wheel", source: "pexels:hands-working-with-clay-on-potters-wheel-5321931" },
    { id: "handson_spectator-5.webp", name: "Breakdance on the court", source: "pexels:man-breakdancing-at-the-court-6548150" },
  ],
  novelty_comfort: [
    { id: "novelty_comfort-1.webp", name: "GPS navigation in traffic", source: "pexels:driving-with-gps-navigation-in-city-traffic-36306516" },
    { id: "novelty_comfort-2.webp", name: "Tram ride through the city", source: "pexels:commuters-on-tram-in-summer-milan-city-36831322" },
    { id: "novelty_comfort-3.webp", name: "Cobblestone street walk", source: "pexels:charming-european-cobblestone-street-walk-31819755" },
    { id: "novelty_comfort-4.webp", name: "Forest path, tall trees", source: "pexels:person-hiking-in-forest-with-high-trees-10768162" },
    { id: "novelty_comfort-5.webp", name: "Map and compass close-up", source: "pexels:close-up-of-a-map-and-a-compass-7235862" },
  ],
  heady_sensory: [
    { id: "heady_sensory-1.webp", name: "Swirling a wine glass", source: "pexels:a-person-shaking-a-wine-in-the-glass-4083533" },
    { id: "heady_sensory-2.webp", name: "Coffee pour, slow motion", source: "pexels:fresh-coffee-being-poured-in-slow-motion-in-mug-19157857" },
    { id: "heady_sensory-3.webp", name: "Magnifying glass, curious", source: "pexels:a-person-using-a-magnifying-glass-6132959" },
    { id: "heady_sensory-4.webp", name: "Glass chess pieces", source: "pexels:a-chess-game-pieces-made-of-glass-3239505" },
    { id: "heady_sensory-5.webp", name: "High five, cracked it", source: "pexels:people-slapping-hands-with-each-other-8136235" },
  ],
  lively_intimate: [
    { id: "lively_intimate-1.webp", name: "Single candle in the dark", source: "pexels:candle-in-the-dark-5767251" },
    { id: "lively_intimate-2.webp", name: "Fireplace, cosy evening", source: "pexels:man-and-woman-in-front-of-fireplace-6616300" },
    { id: "lively_intimate-3.webp", name: "Champagne toast", source: "pexels:toast-with-champagne-19550864" },
    { id: "lively_intimate-4.webp", name: "String lights glow", source: "pexels:string-lights-inside-a-glass-container-4218124" },
    { id: "lively_intimate-5.webp", name: "Night party, festival lights", source: "pexels:vibrant-nighttime-outdoor-party-festival-33512869" },
  ],
};
