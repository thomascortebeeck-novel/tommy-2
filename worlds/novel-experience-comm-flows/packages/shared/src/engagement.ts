/**
 * NOVA-300: Interactive engagement content — couples question game, route tips,
 * landmark facts. Three opt-in tracks delivered via WhatsApp during the experience
 * day. Each track carries an inline [Mute]/[Keep] toggle that writes
 * user_channel_category_prefs; preferences are checked before any send.
 * STOP (platform-level) is always honored by the carrier.
 *
 * This module is pure + dependency-free (no DB, no network) so it can be unit-tested
 * and imported from the worker, API, and tooling alike.
 */

/* ───────────────────────────── tracks ────────────────────────────────────── */

export const ENGAGEMENT_TRACK_IDS = [
  "couples_game",
  "route_tips",
  "landmark_facts",
] as const;
export type EngagementTrackId = (typeof ENGAGEMENT_TRACK_IDS)[number];

export const GAME_BRANCHES = ["new_flame", "long_term"] as const;
export type GameBranch = (typeof GAME_BRANCHES)[number];

/** The user_channel_category_prefs category name for each track. */
export const ENGAGEMENT_TRACK_CATEGORY: Record<EngagementTrackId, string> = {
  couples_game: "engagement_couples_game",
  route_tips: "engagement_route_tips",
  landmark_facts: "engagement_landmark_facts",
};

/* ─────────────────────────── bilingual type ───────────────────────────────── */

export interface Bilingual {
  nl: string;
  en: string;
}

export interface EngagementQuestion extends Bilingual {
  /** 1-based index for display purposes. */
  index: number;
}

/* ──────────────────────── question sets (21 per branch) ───────────────────── */

/** Icebreakers + first impressions for new couples and crushes. */
export const NEW_FLAME_QUESTIONS: EngagementQuestion[] = [
  { index: 1,  nl: "Wat is het eerste wat je merkte aan mij toen we elkaar ontmoetten?",    en: "What's the first thing you noticed about me when we met?" },
  { index: 2,  nl: "Wat is jouw ideale zondagochtend?",                                     en: "Walk me through your ideal Sunday morning." },
  { index: 3,  nl: "Avontuurlijke vakantie of totale ontspanning — wat trekt jou meer aan?", en: "Adventure holiday or total relaxation — which pulls you more?" },
  { index: 4,  nl: "Wat is iets dat maar weinig mensen over jou weten?",                    en: "What's something very few people know about you?" },
  { index: 5,  nl: "Welk gerecht zou je elke verjaardagsavond kunnen eten?",               en: "What's your desert-island dish — the one you could eat on any birthday?" },
  { index: 6,  nl: "Hoe ziet een perfecte dag in Antwerpen eruit, in jouw hoofd?",         en: "What does a perfect day in Antwerp look like, in your head?" },
  { index: 7,  nl: "Thuis koken of een restauranttafel — welk van de twee ben jij?",       en: "Home-cooked dinner or a restaurant table — which is more you?" },
  { index: 8,  nl: "Wat is de meest memorabele eerste indruk die iemand ooit op jou maakte?", en: "What's the most memorable first impression someone ever made on you?" },
  { index: 9,  nl: "Ben jij echt een ochtendmens of toch een nachtmens?",                  en: "Morning person or night owl — which are you really?" },
  { index: 10, nl: "Waar gooi jij je volledig voor als je er echt in gelooft?",            en: "What's something you put everything into when you actually care?" },
  { index: 11, nl: "Wat is jouw guilty pleasure als het gaat om entertainment?",           en: "What's your guilty-pleasure entertainment — no judgment here." },
  { index: 12, nl: "Waar droom je stiekem van als je je gedachten laat gaan?",             en: "What do you secretly dream about when you let yourself think about the future?" },
  { index: 13, nl: "Beschrijf een perfecte afspraak in exact drie woorden.",               en: "Describe a perfect date in exactly three words." },
  { index: 14, nl: "Wat is het mooiste cadeau dat je ooit kreeg — niet in geld, maar in betekenis?", en: "What's the best gift you've ever received — measured in meaning, not money?" },
  { index: 15, nl: "Welke muziek zet jij op als je een avond echt wil genieten?",         en: "What music goes on when you want to really enjoy an evening?" },
  { index: 16, nl: "Ben jij de plannenmaker of de blij verraste genieter?",               en: "Are you the planner or the happily surprised one?" },
  { index: 17, nl: "Wat zijn voor jou absolute dealbreakers op een eerste afspraak?",      en: "What are your non-negotiables on a first date?" },
  { index: 18, nl: "Welk Antwerps plekje wil jij iemand die je leuk vindt absoluut laten zien?", en: "Which Antwerp spot would you absolutely want to show someone you like?" },
  { index: 19, nl: "Als je één dag iets totaal anders kon doen, wat zou dat zijn?",       en: "If you could spend one day doing something completely different, what would it be?" },
  { index: 20, nl: "Hoe wil je je voelen aan het einde van een perfecte avond?",          en: "How do you want to feel by the end of a perfect evening?" },
  { index: 21, nl: "Wat is het simpelste dat iemand kan doen om jou echt blij te maken?", en: "What's the simplest thing someone can do to genuinely make you happy?" },
];

/** Deeper connection questions for established couples. */
export const LONG_TERM_QUESTIONS: EngagementQuestion[] = [
  { index: 1,  nl: "Welk moment van ons samen zou je altijd willen kunnen herbeleven?",   en: "Which moment from our time together would you want to relive?" },
  { index: 2,  nl: "Wat heb je me nooit verteld, maar wat eigenlijk best mooi is?",       en: "What's something you've never told me — but that's actually kind of beautiful?" },
  { index: 3,  nl: "Hoe heeft de ander jou veranderd, op een manier die je graag hebt?", en: "How has this person changed you, in a way you're glad about?" },
  { index: 4,  nl: "Wat is jouw voorkeur als het om liefde gaat — aanraking, woorden, daden of attenties?", en: "What's your love language — touch, words, acts of service, or small gestures?" },
  { index: 5,  nl: "Wat is het grappigste of vreemdste ritueel dat wij als koppel hebben?", en: "What's the funniest or strangest little ritual we have as a couple?" },
  { index: 6,  nl: "Als je één droom mocht najagen zonder enige beperking, welke zou het zijn?", en: "If you could chase one dream without any limits, what would it be?" },
  { index: 7,  nl: "Wat bewonder je het meest aan de ander, maar zeg je misschien te weinig?", en: "What do you admire most about this person — that you maybe don't say enough?" },
  { index: 8,  nl: "Welk avontuur staat er nog op onze gezamenlijke bucketlist?",         en: "What adventure is still on our shared bucket list?" },
  { index: 9,  nl: "Hoe heeft onze relatie jou geholpen een betere versie van jezelf te worden?", en: "How has your relationship helped you become a better version of yourself?" },
  { index: 10, nl: "Wat is onze 'geheime' binnengrap die niemand anders begrijpt?",      en: "What's our secret inside joke that nobody else would understand?" },
  { index: 11, nl: "Als je de ander één dag volledig kon sturen, wat zou je veranderen?", en: "If you could take the wheel for a day and change one thing about the other, what would it be?" },
  { index: 12, nl: "Welke plek heeft voor ons allebei een bijzondere betekenis — en waarom?", en: "Which place holds a special meaning for both of us — and why?" },
  { index: 13, nl: "Wat is het moeilijkste moment dat we samen doorstaan hebben, en wat leerde het ons?", en: "What's the hardest thing we've been through together, and what did it teach us?" },
  { index: 14, nl: "Als je nu een brief schreef aan jezelf van vijf jaar geleden, wat zou je zeggen over de ander?", en: "If you wrote a letter to yourself from five years ago, what would you say about this person?" },
  { index: 15, nl: "Waar zie jij ons samen over tien jaar?",                              en: "Where do you see the two of us ten years from now?" },
  { index: 16, nl: "Hoe zorg jij ervoor dat de ander zich gezien en gewaardeerd voelt?", en: "How do you make sure the other person feels truly seen and valued?" },
  { index: 17, nl: "Wat is het mooiste compliment dat je ooit van de ander hebt ontvangen?", en: "What's the best compliment you've ever received from each other?" },
  { index: 18, nl: "Als we samen een project konden starten — wat voor project zou dat zijn?", en: "If we could start a project together, what would it be?" },
  { index: 19, nl: "Wanneer voel jij je het meest verbonden met de ander?",              en: "When do you feel most connected to this person?" },
  { index: 20, nl: "Is er iets wat je de ander wil vergeven, of waarvoor je sorry wil zeggen?", en: "Is there something you want to forgive the other for — or something you want to say sorry for?" },
  { index: 21, nl: "Wat wil je de ander laten weten dat je al een tijdje met je meedraagt?", en: "What's something you've been carrying for a while that you want the other to know?" },
];

export const QUESTIONS_BY_BRANCH: Record<GameBranch, EngagementQuestion[]> = {
  new_flame: NEW_FLAME_QUESTIONS,
  long_term: LONG_TERM_QUESTIONS,
};

/* ─────────────────────────────── route tips ───────────────────────────────── */

export const ROUTE_TIPS: Bilingual[] = [
  {
    nl: "Jullie zijn op weg — kijk even omhoog onderweg. Antwerpen heeft daken die de meeste mensen nooit zien. ✨",
    en: "You're on your way — look up as you walk. Antwerp has rooftops most people never notice. ✨",
  },
  {
    nl: "Als je onderweg langs water passeert: maak nu een foto. Straks zijn jullie er te druk voor.",
    en: "If you pass any water along the way: take a photo now — later you'll be too caught up to remember.",
  },
  {
    nl: "Klein cadeau: zeg iets vriendelijks tegen een voorbijganger. Het kost niets, maar het zet de toon voor de avond.",
    en: "Small gift: say something kind to a stranger you walk past. It costs nothing, but it sets the tone for the evening.",
  },
  {
    nl: "Nog even en jullie zijn er. Perfect moment voor een check-in: hoe voel jij je? Geen agenda. Gewoon vragen.",
    en: "A few minutes to go — perfect moment for a check-in: how are you feeling? No agenda. Just asking.",
  },
  {
    nl: "Jullie zijn er bijna. Adem in, adem uit. De rest van de avond regelt zichzelf.",
    en: "Almost there. Breathe in, breathe out. The rest of the evening takes care of itself.",
  },
];

/* ───────────────────────────── landmark facts ─────────────────────────────── */

export const LANDMARK_FACTS: Bilingual[] = [
  {
    nl: "Toeval bestaat niet — Antwerpen verhandelt al meer dan 500 jaar bijna de helft van alle ruwe diamanten ter wereld. Ze liggen er gewoon, zo een beetje.",
    en: "Not a coincidence — Antwerp has traded nearly half the world's rough diamonds for over 500 years. They basically just lie around here.",
  },
  {
    nl: "Die barokke kerk die je misschien vanuit de verte zag? Ze is ooit ingestort. En herbouwd. Antwerpen heeft geduld.",
    en: "That massive baroque church you might have spotted? It collapsed. Got rebuilt. Antwerp has patience.",
  },
  {
    nl: "Ergens in de stad staat een oud huis dat ooit thuishoorde aan Peter Paul Rubens. De man schilderde alsof zijn leven ervan afhing — en dat deed het ook. Rijker dan God, even productief.",
    en: "Somewhere in this city is an old house that belonged to Peter Paul Rubens. The man painted like his life depended on it — and honestly, it did. Wealthier than God, twice as productive.",
  },
  {
    nl: "De Schelde — die rivier heeft de stad letterlijk gemaakt en gebroken, keer op keer. Antwerpen is er zowat geboren dankzij haar.",
    en: "The Scheldt — that river made and broke this city, repeatedly. Antwerp basically owes its existence to it.",
  },
  {
    nl: "Wist je dat Antwerpen zijn naam dankt aan een legende over een reus wiens hand werd afgehakt en in de rivier gegooid? Handwerpen. Zo simpel. Zo Antwerps.",
    en: "Antwerp's name comes from a legend about a giant whose hand was cut off and thrown into the river. 'Handwerpen.' Just like that. So Antwerp.",
  },
];

/* ───────────────────────── preference guard helpers ───────────────────────── */

export interface ChannelPrefRow {
  whatsapp_enabled: boolean;
}

export interface CategoryPrefRow {
  category: string;
  opted_in: boolean;
}

/**
 * Two-level preference check before any engagement track send:
 *   1. global WhatsApp channel toggle (user_channel_prefs.whatsapp_enabled)
 *   2. per-track category opt-in (user_channel_category_prefs)
 *
 * Defaults to allowed when the category row is absent (opted_in starts true).
 */
export function isEngagementAllowed(
  trackId: EngagementTrackId,
  channelPref: ChannelPrefRow | null,
  categoryPrefs: CategoryPrefRow[],
): boolean {
  if (!channelPref?.whatsapp_enabled) return false;
  const category = ENGAGEMENT_TRACK_CATEGORY[trackId];
  const row = categoryPrefs.find((r) => r.category === category);
  // If no row exists, treat as opted-in (new users start opted in per DoD).
  return row ? row.opted_in : true;
}

/**
 * Returns true when the user has explicitly muted this track.
 * Callers can skip further sends on this track without checking the full pref state.
 */
export function isTrackMuted(
  trackId: EngagementTrackId,
  categoryPrefs: CategoryPrefRow[],
): boolean {
  const category = ENGAGEMENT_TRACK_CATEGORY[trackId];
  const row = categoryPrefs.find((r) => r.category === category);
  return row?.opted_in === false;
}

/* ─────────────────────────── button builders ──────────────────────────────── */

export interface EngagementButton {
  id: string;
  title: string;
}

/**
 * Branch selection buttons for the start of the couples game.
 * Brand voice: warm, light, no spoilers.
 */
export function buildBranchButtons(lang: "nl" | "en"): EngagementButton[] {
  if (lang === "nl") {
    return [
      { id: "branch_new_flame",  title: "Nieuwe vlam 🌱" },
      { id: "branch_long_term",  title: "Lang samen 💛" },
      { id: "game_mute",         title: "Mute" },
    ];
  }
  return [
    { id: "branch_new_flame",  title: "New flame 🌱" },
    { id: "branch_long_term",  title: "Together a while 💛" },
    { id: "game_mute",         title: "Mute" },
  ];
}

/**
 * Buttons for each question message: advance the game or mute the track.
 * WhatsApp interactive reply_buttons allow max 3 buttons.
 */
export function buildQuestionButtons(lang: "nl" | "en"): EngagementButton[] {
  if (lang === "nl") {
    return [
      { id: "game_next",  title: "Volgende vraag ▶" },
      { id: "game_keep",  title: "Keep" },
      { id: "game_mute",  title: "Mute" },
    ];
  }
  return [
    { id: "game_next",  title: "Next question ▶" },
    { id: "game_keep",  title: "Keep" },
    { id: "game_mute",  title: "Mute" },
  ];
}

/**
 * Buttons appended to route tip and landmark fact messages.
 * Three-button cap: acknowledge, keep, mute.
 */
export function buildTrackButtons(lang: "nl" | "en"): EngagementButton[] {
  if (lang === "nl") {
    return [
      { id: "track_ok",   title: "👍" },
      { id: "track_keep", title: "Keep" },
      { id: "track_mute", title: "Mute" },
    ];
  }
  return [
    { id: "track_ok",   title: "👍" },
    { id: "track_keep", title: "Keep" },
    { id: "track_mute", title: "Mute" },
  ];
}

/* ─────────────────────── content accessors ────────────────────────────────── */

/**
 * Returns the question at `zeroBasedIndex` for `branch`, or null when the
 * game is complete (index >= 21).
 */
export function getQuestion(
  branch: GameBranch,
  zeroBasedIndex: number,
): EngagementQuestion | null {
  const questions = QUESTIONS_BY_BRANCH[branch];
  if (zeroBasedIndex < 0 || zeroBasedIndex >= questions.length) return null;
  return questions[zeroBasedIndex] ?? null;
}

/** Returns a random route tip (deterministic-by-index for testability). */
export function getRouteTip(index: number): Bilingual {
  return ROUTE_TIPS[index % ROUTE_TIPS.length]!;
}

/** Returns a random landmark fact (deterministic-by-index for testability). */
export function getLandmarkFact(index: number): Bilingual {
  return LANDMARK_FACTS[index % LANDMARK_FACTS.length]!;
}

/* ───────────────────── game branch body builders ──────────────────────────── */

/** Opening message for the couples game — asks which branch to take. */
export function buildGameOpeningBody(lang: "nl" | "en"): string {
  if (lang === "nl") {
    return (
      "Zin in een spelletje? 🎲\n\n" +
      "novel? speelt vanavond 21 Vragen met jullie — beurtelings, één vraag per bericht, geen props nodig.\n\n" +
      "Eerst even dit: zijn jullie...?"
    );
  }
  return (
    "Feel like a game? 🎲\n\n" +
    "novel? is playing 21 Questions with you tonight — taking turns, one question per message, no props needed.\n\n" +
    "First things first: are you...?"
  );
}

/** Formats a single question message body for the game. */
export function buildQuestionBody(
  question: EngagementQuestion,
  lang: "nl" | "en",
): string {
  const header = lang === "nl"
    ? `Vraag ${question.index} van 21`
    : `Question ${question.index} of 21`;
  const body = lang === "nl" ? question.nl : question.en;
  const footer = lang === "nl"
    ? "Beurt wisselen na het antwoord. 🎙️"
    : "Switch turns after answering. 🎙️";
  return `${header}\n\n${body}\n\n${footer}`;
}
