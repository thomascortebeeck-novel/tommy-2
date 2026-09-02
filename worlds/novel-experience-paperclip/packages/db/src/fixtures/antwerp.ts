/**
 * Antwerp seed/test fixtures (PRD §6.3) — curated dataset of REAL Antwerp venues.
 *
 * NOVA-18: each activity/restaurant now carries a stable `key` (the upsert venue
 * key), a street `address`, weekly `openingHours`, a `priceBand`, and NL/EN
 * descriptions, on top of the matching signals. Coordinates are real Antwerp
 * locations clustered around the centre (~51.2194, 4.4025). Used by the seed
 * script, the data-quality validator (`data-quality.ts`), and matching tests.
 *
 * Existing keys and matching numerics (axisScores / categoryVector / priceTier /
 * partner freshness) are LOCKED — score/filter/integration tests assert on them.
 * New venues are additive.
 */

/** Day-keyed opening hours, e.g. `{ fri: "18:00–23:00" }`. Closed days omitted. */
export type OpeningHours = Record<string, string>;

export interface PartnerFixture {
  key: string;
  companyName: string;
  whatsapp: string;
  email: string;
  createdDaysAgo: number; // for freshness bonus (PRD §6.2)
}

export interface ActivityFixture {
  key: string; // stable venue key — upsert target (venue_key)
  partnerKey: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  priceTier: number;
  priceBand: string; // "€".."€€€€" — human-facing band derived from price tier
  openingHours: OpeningHours;
  descriptionNl: string;
  descriptionEn: string;
  durationMin: number;
  capacityMin: number;
  capacityMax: number;
  indoorOutdoor: "indoor" | "outdoor";
  weatherSensitive: boolean;
  accessibilityFlags: string[];
  axisScores: Record<string, number>;
  categoryVector: Record<string, number>;
  categories: Array<{ category: string; weight: number }>;
  themeTags: string[]; // NOVA-16 themed-experience tags
}

export interface RestaurantFixture {
  key: string; // stable venue key — upsert target (venue_key)
  partnerKey: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  priceTier: number;
  priceBand: string;
  openingHours: OpeningHours;
  descriptionNl: string;
  descriptionEn: string;
  capacityMax: number;
  axisLivelyIntimate: number;
  axisNoveltyComfort: number;
  accessibilityFlags: string[];
  foodTypes: string[];
  themeTags: string[]; // NOVA-16 themed-experience tags
}

export const PARTNERS: PartnerFixture[] = [
  { key: "p_atelier", companyName: "Atelier Lumière", whatsapp: "+32470000001", email: "hello@atelierlumiere.be", createdDaysAgo: 400 },
  { key: "p_kayak", companyName: "Schelde Kayak Co", whatsapp: "+32470000002", email: "boek@scheldekayak.be", createdDaysAgo: 12 },
  { key: "p_pottery", companyName: "Klei & Co", whatsapp: "+32470000003", email: "info@kleienco.be", createdDaysAgo: 250 },
  { key: "p_jazz", companyName: "Jazzcafé De Muze", whatsapp: "+32470000004", email: "tickets@demuze.be", createdDaysAgo: 600 },
  { key: "p_bistro", companyName: "Bistro Het Zuid", whatsapp: "+32470000010", email: "reserveer@bistrohetzuid.be", createdDaysAgo: 800 },
  { key: "p_ramen", companyName: "Tatsu Ramen", whatsapp: "+32470000011", email: "hi@tatsuramen.be", createdDaysAgo: 20 },
  { key: "p_veg", companyName: "Groen Bord", whatsapp: "+32470000012", email: "tafel@groenbord.be", createdDaysAgo: 300 },
  // NOVA-18 additions — real Antwerp venues.
  { key: "p_zoo", companyName: "ZOO Antwerpen", whatsapp: "+32470000020", email: "events@zooantwerpen.be", createdDaysAgo: 1200 },
  { key: "p_choc", companyName: "Chocolate Nation", whatsapp: "+32470000021", email: "hello@chocolatenation.be", createdDaysAgo: 90 },
  { key: "p_escape", companyName: "Sherlocked Antwerp", whatsapp: "+32470000022", email: "boek@sherlocked.be", createdDaysAgo: 45 },
  { key: "p_pomphuis", companyName: "Het Pomphuis", whatsapp: "+32470000030", email: "info@hetpomphuis.be", createdDaysAgo: 700 },
  { key: "p_bun", companyName: "Bún", whatsapp: "+32470000031", email: "hallo@bun-antwerpen.be", createdDaysAgo: 60 },
  { key: "p_camino", companyName: "Camino", whatsapp: "+32470000032", email: "reserveren@camino.be", createdDaysAgo: 500 }
];

export const ACTIVITIES: ActivityFixture[] = [
  {
    key: "a_paint", partnerKey: "p_atelier", name: "Candlelight Paint & Sip",
    address: "Kloosterstraat 31, 2000 Antwerpen",
    lat: 51.2105, lng: 4.3989, priceTier: 2, priceBand: "€€",
    openingHours: { wed: "18:00–22:00", thu: "18:00–22:00", fri: "19:00–23:00", sat: "15:00–23:00", sun: "14:00–18:00" },
    descriptionNl: "Schilder samen op canvas bij kaarslicht met een glas natuurwijn in een sfeervol atelier in het Kloosterstraat-kwartier.",
    descriptionEn: "Paint together on canvas by candlelight with a glass of natural wine in an atmospheric studio in the Kloosterstraat quarter.",
    durationMin: 120, capacityMin: 2, capacityMax: 20,
    indoorOutdoor: "indoor", weatherSensitive: false, accessibilityFlags: ["wheelchair"],
    axisScores: { active_calm: -0.4, handson_spectator: 0.7, novelty_comfort: 0.3, heady_sensory: 0.5, lively_intimate: -0.3 },
    categoryVector: { art: 0.9, creative: 0.8, romance: 0.6 },
    categories: [ { category: "art", weight: 0.9 }, { category: "creative", weight: 0.8 } ],
    themeTags: ["artsy", "cozy"]
  },
  {
    key: "a_kayak", partnerKey: "p_kayak", name: "Sunset Schelde Kayak Tour",
    address: "Scheldekaaien, Steenplein, 2000 Antwerpen",
    lat: 51.2220, lng: 4.3960, priceTier: 3, priceBand: "€€€",
    openingHours: { fri: "18:00–21:00", sat: "10:00–21:00", sun: "10:00–18:00" },
    descriptionNl: "Peddel bij zonsondergang over de Schelde met uitzicht op de skyline van Antwerpen, inclusief uitrusting en gids.",
    descriptionEn: "Paddle across the Scheldt at sunset with skyline views of Antwerp, equipment and guide included.",
    durationMin: 90, capacityMin: 2, capacityMax: 8,
    indoorOutdoor: "outdoor", weatherSensitive: true, accessibilityFlags: [],
    axisScores: { active_calm: 0.8, handson_spectator: 0.8, novelty_comfort: 0.6, heady_sensory: 0.4, lively_intimate: 0.1 },
    categoryVector: { adventure: 0.9, outdoor: 0.9, active: 0.8 },
    categories: [ { category: "adventure", weight: 0.9 }, { category: "outdoor", weight: 0.85 } ],
    themeTags: ["adventurous"]
  },
  {
    key: "a_pottery", partnerKey: "p_pottery", name: "Couples Pottery Wheel",
    address: "Lange Koepoortstraat 12, 2000 Antwerpen",
    lat: 51.2160, lng: 4.4180, priceTier: 2, priceBand: "€€",
    openingHours: { tue: "10:00–18:00", wed: "10:00–18:00", thu: "10:00–21:00", fri: "10:00–21:00", sat: "10:00–17:00" },
    descriptionNl: "Draai samen een kom of vaas op de pottenbakkersschijf onder begeleiding; jullie creaties worden gebakken en opgestuurd.",
    descriptionEn: "Throw a bowl or vase together on the pottery wheel with guidance; your creations are fired and shipped to you.",
    durationMin: 105, capacityMin: 2, capacityMax: 12,
    indoorOutdoor: "indoor", weatherSensitive: false, accessibilityFlags: ["wheelchair", "step_free"],
    axisScores: { active_calm: 0.1, handson_spectator: 0.9, novelty_comfort: 0.4, heady_sensory: 0.6, lively_intimate: -0.4 },
    categoryVector: { art: 0.7, creative: 0.9, romance: 0.5 },
    categories: [ { category: "creative", weight: 0.9 }, { category: "art", weight: 0.7 } ],
    themeTags: ["artsy", "cozy"]
  },
  {
    key: "a_jazz", partnerKey: "p_jazz", name: "Intimate Jazz Cellar Night",
    address: "Melkmarkt 15, 2000 Antwerpen",
    lat: 51.2179, lng: 4.4020, priceTier: 3, priceBand: "€€€",
    openingHours: { wed: "20:00–01:00", thu: "20:00–01:00", fri: "21:00–02:00", sat: "21:00–02:00", sun: "20:00–00:00" },
    descriptionNl: "Live jazz in de historische kelder van Jazzcafé De Muze, met lokale bieren en een intieme sfeer.",
    descriptionEn: "Live jazz in the historic cellar of Jazzcafé De Muze, with local beers and an intimate atmosphere.",
    durationMin: 150, capacityMin: 2, capacityMax: 40,
    indoorOutdoor: "indoor", weatherSensitive: false, accessibilityFlags: [],
    axisScores: { active_calm: -0.7, handson_spectator: -0.8, novelty_comfort: -0.1, heady_sensory: 0.7, lively_intimate: -0.5 },
    categoryVector: { music: 0.95, romance: 0.7, culture: 0.6 },
    categories: [ { category: "music", weight: 0.95 }, { category: "culture", weight: 0.6 } ],
    themeTags: ["nightlife", "cozy"]
  },
  // ── NOVA-18 additions — real Antwerp venues ────────────────────────────────
  {
    key: "a_zoo", partnerKey: "p_zoo", name: "ZOO by Night Stroll",
    address: "Koningin Astridplein 20-26, 2018 Antwerpen",
    lat: 51.2173, lng: 4.4214, priceTier: 2, priceBand: "€€",
    openingHours: { fri: "18:00–22:00", sat: "18:00–22:00" },
    descriptionNl: "Een avondwandeling door de historische dierentuin van Antwerpen, naast Centraal Station, met verlichte paviljoenen.",
    descriptionEn: "An evening stroll through Antwerp's historic zoo beside Central Station, with illuminated pavilions.",
    durationMin: 120, capacityMin: 2, capacityMax: 30,
    indoorOutdoor: "outdoor", weatherSensitive: false, accessibilityFlags: ["wheelchair", "step_free"],
    axisScores: { active_calm: 0.2, handson_spectator: -0.6, novelty_comfort: -0.2, heady_sensory: 0.4, lively_intimate: -0.2 },
    categoryVector: { culture: 0.6, outdoor: 0.5, romance: 0.4 },
    categories: [ { category: "culture", weight: 0.6 }, { category: "outdoor", weight: 0.5 } ],
    themeTags: ["cozy"]
  },
  {
    key: "a_choc", partnerKey: "p_choc", name: "Chocolate Nation Tasting Tour",
    address: "Koningin Astridplein 7, 2018 Antwerpen",
    lat: 51.2169, lng: 4.4209, priceTier: 2, priceBand: "€€",
    openingHours: { thu: "10:00–18:00", fri: "10:00–18:00", sat: "10:00–18:00", sun: "10:00–18:00" },
    descriptionNl: "Een interactieve belevingstour over Belgische chocolade met proeverijen, in het grootste chocolademuseum ter wereld.",
    descriptionEn: "An interactive experience tour about Belgian chocolate with tastings, in the world's largest chocolate museum.",
    durationMin: 75, capacityMin: 2, capacityMax: 25,
    indoorOutdoor: "indoor", weatherSensitive: false, accessibilityFlags: ["wheelchair", "step_free"],
    axisScores: { active_calm: -0.2, handson_spectator: -0.3, novelty_comfort: 0.2, heady_sensory: 0.8, lively_intimate: 0.0 },
    categoryVector: { food: 0.8, culture: 0.5, romance: 0.3 },
    categories: [ { category: "food", weight: 0.8 }, { category: "culture", weight: 0.5 } ],
    themeTags: ["foodie", "cozy"]
  },
  {
    key: "a_escape", partnerKey: "p_escape", name: "Mystery Escape Room",
    address: "Quellinstraat 49, 2018 Antwerpen",
    lat: 51.2152, lng: 4.4147, priceTier: 2, priceBand: "€€",
    openingHours: { wed: "16:00–23:00", thu: "16:00–23:00", fri: "14:00–00:00", sat: "11:00–00:00", sun: "11:00–22:00" },
    descriptionNl: "Kraak samen de raadsels van een filmische escape room en ontsnap binnen het uur — teamwork gegarandeerd.",
    descriptionEn: "Crack the puzzles of a cinematic escape room together and break out within the hour — teamwork guaranteed.",
    durationMin: 90, capacityMin: 2, capacityMax: 6,
    indoorOutdoor: "indoor", weatherSensitive: false, accessibilityFlags: [],
    axisScores: { active_calm: 0.5, handson_spectator: 0.9, novelty_comfort: 0.7, heady_sensory: 0.6, lively_intimate: 0.3 },
    categoryVector: { adventure: 0.7, creative: 0.5, active: 0.4 },
    categories: [ { category: "adventure", weight: 0.7 }, { category: "creative", weight: 0.5 } ],
    themeTags: ["adventurous", "nightlife"]
  }
];

export const RESTAURANTS: RestaurantFixture[] = [
  {
    key: "r_bistro", partnerKey: "p_bistro", name: "Bistro Het Zuid",
    address: "Marnixplaats 14, 2000 Antwerpen",
    lat: 51.2090, lng: 4.3950, priceTier: 3, priceBand: "€€€",
    openingHours: { wed: "18:00–23:00", thu: "18:00–23:00", fri: "18:00–00:00", sat: "18:00–00:00", sun: "12:00–22:00" },
    descriptionNl: "Klassieke Belgisch-Franse bistrokeuken met seizoensgebonden gerechten op het sfeervolle Zuid van Antwerpen.",
    descriptionEn: "Classic Belgian-French bistro cuisine with seasonal dishes in Antwerp's atmospheric Zuid district.",
    capacityMax: 60,
    axisLivelyIntimate: -0.4, axisNoveltyComfort: -0.3, accessibilityFlags: ["wheelchair"],
    foodTypes: ["belgian", "french"], themeTags: ["foodie", "cozy"]
  },
  {
    key: "r_ramen", partnerKey: "p_ramen", name: "Tatsu Ramen",
    address: "Nationalestraat 88, 2000 Antwerpen",
    lat: 51.2200, lng: 4.4090, priceTier: 2, priceBand: "€€",
    openingHours: { tue: "17:00–22:00", wed: "17:00–22:00", thu: "17:00–22:00", fri: "17:00–23:00", sat: "17:00–23:00" },
    descriptionNl: "Authentieke Japanse ramen met huisgetrokken bouillon en een levendige, gezellige sfeer in het modekwartier.",
    descriptionEn: "Authentic Japanese ramen with house-pulled broth and a lively, buzzing vibe in the fashion district.",
    capacityMax: 30,
    axisLivelyIntimate: 0.6, axisNoveltyComfort: 0.5, accessibilityFlags: [],
    foodTypes: ["japanese", "ramen"], themeTags: ["foodie", "nightlife"]
  },
  {
    key: "r_veg", partnerKey: "p_veg", name: "Groen Bord",
    address: "Volkstraat 30, 2000 Antwerpen",
    lat: 51.2150, lng: 4.4150, priceTier: 2, priceBand: "€€",
    openingHours: { wed: "18:00–22:00", thu: "18:00–22:00", fri: "18:00–23:00", sat: "18:00–23:00", sun: "12:00–21:00" },
    descriptionNl: "Een groentegedreven menu, volledig vegetarisch en veganistisch, met lokale en seizoensgebonden producten.",
    descriptionEn: "A vegetable-forward menu, fully vegetarian and vegan, built on local and seasonal produce.",
    capacityMax: 40,
    axisLivelyIntimate: 0.1, axisNoveltyComfort: 0.4, accessibilityFlags: ["wheelchair", "step_free"],
    foodTypes: ["vegetarian", "vegan"], themeTags: ["foodie"]
  },
  // ── NOVA-18 additions — real Antwerp venues ────────────────────────────────
  {
    key: "r_pomphuis", partnerKey: "p_pomphuis", name: "Het Pomphuis",
    address: "Siberiastraat z/n, 2030 Antwerpen",
    lat: 51.2370, lng: 4.4090, priceTier: 4, priceBand: "€€€€",
    openingHours: { thu: "18:00–23:00", fri: "12:00–23:00", sat: "18:00–00:00", sun: "12:00–22:00" },
    descriptionNl: "Verfijnde keuken in een spectaculair gerestaureerd droogdok-pomphuis aan het Eilandje, met grandeur en uitzicht.",
    descriptionEn: "Refined cuisine in a spectacularly restored dry-dock pump house on the Eilandje, full of grandeur and views.",
    capacityMax: 120,
    axisLivelyIntimate: -0.5, axisNoveltyComfort: -0.4, accessibilityFlags: ["wheelchair", "step_free"],
    foodTypes: ["belgian", "seafood", "fine_dining"], themeTags: ["foodie", "cozy"]
  },
  {
    key: "r_bun", partnerKey: "p_bun", name: "Bún",
    address: "Volkstraat 25, 2000 Antwerpen",
    lat: 51.2078, lng: 4.3958, priceTier: 2, priceBand: "€€",
    openingHours: { tue: "18:00–22:00", wed: "18:00–22:00", thu: "18:00–22:00", fri: "18:00–23:00", sat: "18:00–23:00" },
    descriptionNl: "Moderne Vietnamese keuken met frisse kruiden en streetfood-klassiekers in een hippe setting op het Zuid.",
    descriptionEn: "Modern Vietnamese cooking with fresh herbs and street-food classics in a hip setting in the Zuid.",
    capacityMax: 45,
    axisLivelyIntimate: 0.5, axisNoveltyComfort: 0.6, accessibilityFlags: ["wheelchair"],
    foodTypes: ["vietnamese", "asian"], themeTags: ["foodie", "nightlife"]
  },
  {
    key: "r_camino", partnerKey: "p_camino", name: "Camino",
    address: "Vlaamsekaai 40, 2000 Antwerpen",
    lat: 51.2065, lng: 4.3930, priceTier: 3, priceBand: "€€€",
    openingHours: { wed: "18:00–23:00", thu: "18:00–23:00", fri: "18:00–00:00", sat: "12:00–00:00", sun: "12:00–22:00" },
    descriptionNl: "Spaanse tapas en sharing plates om te delen, met een levendige sfeer aan de Vlaamsekaai.",
    descriptionEn: "Spanish tapas and sharing plates to pass around, with a lively atmosphere on the Vlaamsekaai.",
    capacityMax: 70,
    axisLivelyIntimate: 0.7, axisNoveltyComfort: 0.3, accessibilityFlags: ["wheelchair"],
    foodTypes: ["spanish", "tapas"], themeTags: ["foodie", "nightlife"]
  }
];

/** Canonical occasion taxonomy (NOVA-16). Slugs match @novel/shared OCCASIONS. */
export const OCCASIONS: Array<{ name: string; slug: string }> = [
  { name: "Anniversary", slug: "anniversary" },
  { name: "Birthday", slug: "birthday" },
  { name: "First date", slug: "first-date" },
  { name: "Reconciliation", slug: "reconciliation" },
  { name: "Just because", slug: "just-because" }
];

export const THEMED = [
  { name: "Artist's Evening", slug: "artists-evening", activityKey: "a_paint", restaurantKey: "r_veg", storyRef: "theme/artists-evening", themeTags: ["artsy", "cozy", "foodie"] },
  { name: "Riverside Adventure", slug: "riverside-adventure", activityKey: "a_kayak", restaurantKey: "r_ramen", storyRef: "theme/riverside-adventure", themeTags: ["adventurous", "foodie", "nightlife"] }
];

/** Antwerp city centre — default home point for tests/seed users. */
export const ANTWERP_CENTER = { lat: 51.2194, lng: 4.4025 };
