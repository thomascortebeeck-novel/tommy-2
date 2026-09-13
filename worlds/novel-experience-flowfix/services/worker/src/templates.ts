/**
 * Messaging templates — PRD §15.6.
 * Template-only: no free-form AI text ever leaves the system.
 * All messages are parameterized placeholders, NL + EN.
 *
 * Copy follows docs/brand/VOICE-AND-TONE.md. Operator rules (2026-07-05/10):
 * no em/en dashes in customer-facing copy, and never a raw YYYY-MM-DD date —
 * always formatBookingDate(). templates.test.ts enforces the dash rule.
 */

export type TemplateId =
  | "partner_outreach_whatsapp"
  | "partner_outreach_email"
  | "user_dayof_whatsapp"
  | "user_dayof_post_activity"
  | "user_dayof_fun_fact"
  | "user_dayof_game_offer"
  | "user_dayof_game"
  | "user_dayof_game_decline"
  | "user_booking_approved"
  | "user_booking_confirmed"
  | "user_booking_declined"
  | "user_feedback_activity"
  | "user_feedback_restaurant"
  | "user_feedback_overall";

export interface TemplateParams {
  partnerName?: string;
  bookingDate?: string;  // YYYY-MM-DD
  groupSize?: number;
  startTime?: string;    // e.g. "20:00"
  activityName?: string;
  restaurantName?: string;
  userName?: string;
  bookingId?: number;
  /** Street address of the first location (activity) — included in day_of_reveal CTA. */
  activityAddress?: string;
  /** Street address of the restaurant — included in dayof_post_activity CTA. */
  restaurantAddress?: string;
  /** Per-venue local fun/historical fact for dayof_post_activity. Omitted when null. */
  funFact?: string;
  // ── J6 (spec D7): leg-ordered params (restaurant-first works too) ───────────
  /** Name of the FIRST leg's venue (confirmed_time order) for day_of_reveal.
   *  Falls back to activityName when absent (legacy activity-first). */
  firstVenueName?: string;
  /** Street address of the first leg's venue — directions in day_of_reveal. */
  firstVenueAddress?: string;
  /** Name of the SECOND leg's venue for day_of_reveal ("Daarna: …"). */
  secondVenueName?: string;
  /** Name of the NEXT leg's venue for dayof_post_activity handover. Falls back
   *  to restaurantName when absent (legacy activity→restaurant). */
  nextVenueName?: string;
  /** Street address of the next leg's venue for dayof_post_activity. */
  nextVenueAddress?: string;
  /** Slot type of the leg just completed — picks the "done" line in the
   *  dayof_post_activity handover. Absent → activity (legacy). */
  prevSlotType?: "activity" | "restaurant";
}

interface Template {
  id: TemplateId;
  channel: "whatsapp" | "email";
  language: "nl" | "en";
  render(params: TemplateParams): string;
}

/**
 * Google Maps directions deep link. The universal Maps URLs scheme needs NO
 * API key or Google Cloud project: it opens turn-by-turn navigation from the
 * user's current location to the venue, in-app on mobile.
 */
export function mapsDirectionsUrl(address: string): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;
}

/**
 * Human date for customer copy ("vrijdag 10 juli"). Raw YYYY-MM-DD is banned
 * in customer-facing text (operator dash rule + it reads like a database).
 * Non-ISO input passes through untouched; missing input gets a soft fallback.
 */
export function formatBookingDate(
  iso: string | undefined,
  lang: "nl" | "en",
  opts?: { year?: boolean },
): string {
  if (!iso) return lang === "nl" ? "nader te bepalen" : "to be confirmed";
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12));
  return new Intl.DateTimeFormat(lang === "nl" ? "nl-BE" : "en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(opts?.year ? { year: "numeric" as const } : {}),
  }).format(d);
}

export const TEMPLATES: Template[] = [
  {
    id: "partner_outreach_whatsapp",
    channel: "whatsapp",
    language: "nl",
    render: (p) =>
      `Beste ${p.partnerName ?? "partner"},\n\n` +
      `Wij hebben een boeking voor ${p.groupSize ?? 2} personen op ${formatBookingDate(p.bookingDate, "nl", { year: true })} ` +
      `om ${p.startTime ?? "20:00"}.\n\n` +
      `Activiteit: ${p.activityName ?? "nvt"}\n` +
      `Restaurant: ${p.restaurantName ?? "nvt"}\n\n` +
      `Boekingsnummer: #${p.bookingId ?? 0}\n\n` +
      `Gelieve te bevestigen via WhatsApp. Dank u!`,
  },
  {
    id: "partner_outreach_whatsapp",
    channel: "whatsapp",
    language: "en",
    render: (p) =>
      `Dear ${p.partnerName ?? "partner"},\n\n` +
      `We have a booking for ${p.groupSize ?? 2} guests on ${formatBookingDate(p.bookingDate, "en", { year: true })} ` +
      `at ${p.startTime ?? "20:00"}.\n\n` +
      `Activity: ${p.activityName ?? "N/A"}\n` +
      `Restaurant: ${p.restaurantName ?? "N/A"}\n\n` +
      `Booking reference: #${p.bookingId ?? 0}\n\n` +
      `Please confirm via WhatsApp. Thank you!`,
  },
  {
    id: "partner_outreach_email",
    channel: "email",
    language: "nl",
    render: (p) =>
      `Beste ${p.partnerName ?? "partner"},\n\n` +
      `Dit is een back-up bevestiging voor boeking #${p.bookingId ?? 0}.\n` +
      `Datum: ${formatBookingDate(p.bookingDate, "nl", { year: true })} om ${p.startTime ?? "20:00"}\n` +
      `Aantal personen: ${p.groupSize ?? 2}\n\n` +
      `Reactie per e-mail of WhatsApp gewenst. Dank u.`,
  },
  {
    id: "partner_outreach_email",
    channel: "email",
    language: "en",
    render: (p) =>
      `Dear ${p.partnerName ?? "partner"},\n\n` +
      `This is a backup confirmation for booking #${p.bookingId ?? 0}.\n` +
      `Date: ${formatBookingDate(p.bookingDate, "en", { year: true })} at ${p.startTime ?? "20:00"}\n` +
      `Guests: ${p.groupSize ?? 2}\n\n` +
      `Please reply via email or WhatsApp. Thank you.`,
  },
  {
    id: "user_dayof_whatsapp",
    channel: "whatsapp",
    language: "nl",
    render: (p) => {
      // J6: legs are confirmed_time-ordered — first/second venue params win;
      // legacy activity→restaurant params remain as fallback.
      const first = p.firstVenueName ?? p.activityName ?? "een verrassing";
      const second = p.secondVenueName ?? p.restaurantName ?? "een verrassing";
      const addr = p.firstVenueAddress
        ? `\nAdres: ${p.firstVenueAddress}\nRoute: ${mapsDirectionsUrl(p.firstVenueAddress)}`
        : "";
      return (
        `Hoi ${p.userName ?? "daar"}! 🎉\n\n` +
        `Vandaag is het zover. Jullie novel? ervaring start om ${p.startTime ?? "20:00"}.\n\n` +
        `Eerste stop: ${first}${addr}\n\n` +
        `Daarna: ${second}. Meer verklappen we nog niet.\n\n` +
        `Alles is geregeld. Jullie hoeven alleen maar op te dagen.\n\n` +
        `novel?`
      );
    },
  },
  {
    id: "user_dayof_whatsapp",
    channel: "whatsapp",
    language: "en",
    render: (p) => {
      const first = p.firstVenueName ?? p.activityName ?? "a surprise";
      const second = p.secondVenueName ?? p.restaurantName ?? "a surprise";
      const addr = p.firstVenueAddress
        ? `\nAddress: ${p.firstVenueAddress}\nDirections: ${mapsDirectionsUrl(p.firstVenueAddress)}`
        : "";
      return (
        `Hey ${p.userName ?? "there"}! 🎉\n\n` +
        `Today's the day. Your novel? experience starts at ${p.startTime ?? "20:00"}.\n\n` +
        `First stop: ${first}${addr}\n\n` +
        `Then: ${second}. That's all we're saying for now.\n\n` +
        `Everything's sorted. All you have to do is show up.\n\n` +
        `novel?`
      );
    },
  },
  // ── Day-of sequence steps 2 & 3 (NOVA-3871) ──────────────────────────────────
  {
    id: "user_dayof_post_activity",
    channel: "whatsapp",
    language: "nl",
    render: (p) => {
      // J6: generic leg handover — works restaurant-first too.
      const done = p.prevSlotType === "restaurant" ? "Dat was het diner." : "Dat was de activiteit.";
      const venue = p.nextVenueName ?? p.restaurantName ?? "jullie volgende stop";
      const addrVal = p.nextVenueAddress ?? p.restaurantAddress;
      const addr = addrVal ? `\nAdres: ${addrVal}\nRoute: ${mapsDirectionsUrl(addrVal)}` : "";
      const fact = p.funFact ? `\n\n${p.funFact}` : "";
      return `${done}\n\nVolgende stop: ${venue}.${addr}${fact}\n\nTot zo!\n\nnovel?`;
    },
  },
  {
    id: "user_dayof_post_activity",
    channel: "whatsapp",
    language: "en",
    render: (p) => {
      const done = p.prevSlotType === "restaurant" ? "That was dinner." : "That was the activity.";
      const venue = p.nextVenueName ?? p.restaurantName ?? "your next stop";
      const addrVal = p.nextVenueAddress ?? p.restaurantAddress;
      const addr = addrVal ? `\nAddress: ${addrVal}\nDirections: ${mapsDirectionsUrl(addrVal)}` : "";
      const fact = p.funFact ? `\n\n${p.funFact}` : "";
      return `${done}\n\nNext up: ${venue}.${addr}${fact}\n\nSee you there!\n\nnovel?`;
    },
  },
  // ── J6 (spec D7): standalone venue fun-fact interstitial ────────────────────
  {
    id: "user_dayof_fun_fact",
    channel: "whatsapp",
    language: "nl",
    render: (p) => `Wist je dit?\n\n${p.funFact ?? ""}\n\nnovel?`,
  },
  {
    id: "user_dayof_fun_fact",
    channel: "whatsapp",
    language: "en",
    render: (p) => `Did you know?\n\n${p.funFact ?? ""}\n\nnovel?`,
  },
  {
    id: "user_dayof_game_offer",
    channel: "whatsapp",
    language: "nl",
    render: (_p) =>
      "Zitten jullie goed?\n\nWij hebben een spelletje voor bij het eten. Zin in?",
  },
  {
    id: "user_dayof_game_offer",
    channel: "whatsapp",
    language: "en",
    render: (_p) =>
      "Settled in?\n\nWe have a little dinner game for you. Want to play?",
  },
  {
    id: "user_dayof_game",
    channel: "whatsapp",
    language: "nl",
    render: (_p) =>
      "Oké, we starten! Eén vraag om op te warmen:\n\n" +
      "Als jullie samen één ding van de bucketlist mochten doen, wat zou dat zijn?\n\n" +
      "Geen verkeerde antwoorden. Geniet van het eten! 🍽️\n\nnovel?",
  },
  {
    id: "user_dayof_game",
    channel: "whatsapp",
    language: "en",
    render: (_p) =>
      "Right, let's go! One question to kick things off:\n\n" +
      "If you could do one thing from your bucket list together, what would it be?\n\n" +
      "No wrong answers. Enjoy the food! 🍽️\n\nnovel?",
  },
  {
    id: "user_dayof_game_decline",
    channel: "whatsapp",
    language: "nl",
    render: (_p) =>
      "Geen probleem. Geniet van het eten, tot later!\n\nnovel?",
  },
  {
    id: "user_dayof_game_decline",
    channel: "whatsapp",
    language: "en",
    render: (_p) =>
      "No worries. Enjoy dinner, see you later!\n\nnovel?",
  },
  // Operator-approved 2026-07-08: admin pressed Approve → tell the couple
  // planning is underway. Brand voice matches the customer status label
  // ("Being planned"); the mystery holds — no venue names.
  {
    id: "user_booking_approved",
    channel: "whatsapp",
    language: "nl",
    render: (p) =>
      `Hoi${p.userName ? ` ${p.userName}` : ""}! ✨ Jouw novel? ervaring op ${formatBookingDate(p.bookingDate, "nl")} ` +
      `wordt nu gepland. Wij regelen alles in stilte, jij hoeft niets te doen. ` +
      `Zodra alles vastligt hoor je van ons. Tot dan blijft het een verrassing.`,
  },
  {
    id: "user_booking_approved",
    channel: "whatsapp",
    language: "en",
    render: (p) =>
      `Hey${p.userName ? ` ${p.userName}` : ""}! ✨ Your novel? experience on ${formatBookingDate(p.bookingDate, "en")} ` +
      `is now being planned. We're quietly locking everything in, nothing for you to do. ` +
      `You'll hear from us once it's all set. Until then, it stays a surprise.`,
  },
  // NOVA-3865: partner confirmed / declined — user notification (logged, not sent yet).
  {
    id: "user_booking_confirmed",
    channel: "whatsapp",
    language: "nl",
    render: (p) =>
      `Goed nieuws! Jouw novel? ervaring op ${formatBookingDate(p.bookingDate, "nl")} is bevestigd. ` +
      `Waar je heen gaat, houden we nog even voor onszelf. Op de dag zelf onthullen we alles. Tot dan!`,
  },
  {
    id: "user_booking_confirmed",
    channel: "whatsapp",
    language: "en",
    render: (p) =>
      `Good news! Your novel? experience on ${formatBookingDate(p.bookingDate, "en")} is confirmed. ` +
      `Where you're going stays our secret for now. We'll reveal everything on the day itself.`,
  },
  {
    id: "user_booking_declined",
    channel: "whatsapp",
    language: "nl",
    render: (p) =>
      `Kleine hobbel: één van de locaties voor je ervaring op ${formatBookingDate(p.bookingDate, "nl")} ` +
      `kan toch niet. Geen zorgen, wij zoeken iets beters. Je hoort snel van ons.`,
  },
  {
    id: "user_booking_declined",
    channel: "whatsapp",
    language: "en",
    render: (p) =>
      `Small bump: one of the venues for your experience on ${formatBookingDate(p.bookingDate, "en")} ` +
      `fell through. No worries, we're already finding you something better. You'll hear from us soon.`,
  },
  // Post-experience feedback asks (NOVA-10; wired 2026-07-08 — feedback now
  // carries 15% of matching, so these MUST go out). 1–5 quick replies.
  {
    id: "user_feedback_activity",
    channel: "whatsapp",
    language: "nl",
    render: (_p) =>
      `Hoe was de activiteit? Antwoord met een cijfer van 1 (matig) tot 5 (geweldig). 🎨`,
  },
  {
    id: "user_feedback_activity",
    channel: "whatsapp",
    language: "en",
    render: (_p) =>
      `How was the activity? Reply with a score from 1 (meh) to 5 (amazing). 🎨`,
  },
  {
    id: "user_feedback_restaurant",
    channel: "whatsapp",
    language: "nl",
    render: (_p) =>
      `En het restaurant? Antwoord met een cijfer van 1 (matig) tot 5 (geweldig). 🍷`,
  },
  {
    id: "user_feedback_restaurant",
    channel: "whatsapp",
    language: "en",
    render: (_p) =>
      `And the restaurant? Reply with a score from 1 (meh) to 5 (amazing). 🍷`,
  },
  {
    id: "user_feedback_overall",
    channel: "whatsapp",
    language: "nl",
    render: (_p) =>
      `Laatste vraag: jullie novel? ervaring als geheel, van 1 (matig) tot 5 (geweldig)? Jullie score maakt de volgende verrassing beter. 💜`,
  },
  {
    id: "user_feedback_overall",
    channel: "whatsapp",
    language: "en",
    render: (_p) =>
      `Last one: your novel? experience overall, from 1 (meh) to 5 (amazing)? Your score makes the next surprise better. 💜`,
  },
];

/**
 * Render a template by id + language. Falls back to "en" if language not found.
 * Never returns free-form text.
 */
export function renderTemplate(
  id: TemplateId,
  language: "nl" | "en",
  params: TemplateParams
): string {
  const tmpl =
    TEMPLATES.find((t) => t.id === id && t.language === language) ??
    TEMPLATES.find((t) => t.id === id && t.language === "en");
  if (!tmpl) throw new Error(`Template not found: ${id}`);
  return tmpl.render(params);
}
