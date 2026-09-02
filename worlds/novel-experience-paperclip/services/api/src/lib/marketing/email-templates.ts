/**
 * Email template renderers — NL + EN, template-only (no free-form).
 * Follows docs/brand/VOICE-AND-TONE.md: warm, calm-confident, light wink.
 * No "elevate/curate/unforgettable/magical", no exclamation stacks, and
 * (operator rule) no em/en dashes or raw YYYY-MM-DD dates in customer copy.
 */

export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

/** Human date ("vrijdag 10 juli 2026"): raw YYYY-MM-DD never reaches copy.
 *  Exported (Task 6) so the marketing enqueue pipeline humanizes booking_date
 *  with the exact same Intl approach — never passing a raw ISO into params. */
export function formatDate(iso: string, lang: "nl" | "en"): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12));
  return new Intl.DateTimeFormat(lang === "nl" ? "nl-BE" : "en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(d);
}

/* -------------------------------------------------------------------------- */
/* partner_pitch_email — templateId in messaging-policy allowlist              */
/*                                                                            */
/* The partnership pitch, sent to a DISCOVERED venue before it is published    */
/* (2026-08-07). Template-only by rail: partner sends are never AI-authored     */
/* prose, so everything venue-specific arrives through these vars.             */
/*                                                                            */
/* The ask is deliberately small: hold a spot, guests settle on location. No    */
/* commission talk, no contract, no pressure — the reply we want is one word.  */
/*                                                                            */
/* Categorised MARKETING (operator 2026-08-07): the venue is not a partner     */
/* yet, so this is unsolicited B2B promotion. That is why the copy always      */
/* carries an explicit opt-out — a "no" is recorded in outreach_suppressions   */
/* and that address is never written to again.                                */
/* -------------------------------------------------------------------------- */

export interface PartnerPitchVars {
  lang: "nl" | "en";
  /** Venue name as the guest would recognise it. */
  venueName: string;
  /** "activity" | "restaurant" — changes one noun, nothing else. */
  kind: "activity" | "restaurant";
  /** True when the probe found upfront payment: names the actual obstacle. */
  prepaymentSeen: boolean;
  city: string;
}

export function renderPartnerPitch(v: PartnerPitchVars): EmailContent {
  if (v.lang === "nl") {
    const subject = `Samenwerken met novel? (${v.venueName})`;
    const lines = [
      `Beste team van ${v.venueName},`,
      "",
      `Wij zijn novel?, een klein platform uit ${v.city}. Koppels boeken bij ons een verrassingsmoment: zij kiezen een datum en een sfeer, wij plannen de rest. Waar ze naartoe gaan horen ze pas op de dag zelf.`,
      "",
      `${v.venueName} past bij wat onze mensen zoeken, en we zouden jullie graag voorstellen.`,
      "",
      v.prepaymentSeen
        ? "Eén ding houdt ons tegen: online reserveren vraagt bij jullie vooruitbetaling. Onze gasten rekenen ter plaatse af, dus dat past niet in onze opzet."
        : "We reserveren graag een plek voor twee, meestal op vrijdag- of zaterdagavond.",
      "",
      "Onze vraag is simpel: mogen we bij jullie een plek vastleggen zonder vooraf te betalen? De gasten rekenen gewoon bij jullie af, zoals elke andere klant. Wij sturen de reservatie door met alles wat jullie nodig hebben: datum, uur, aantal personen en een naam.",
      "",
      "Interesse? Antwoord kort op deze mail, dan regelen wij de rest.",
      "",
      "Liever geen berichten van ons? Antwoord met \"nee\" en we schrappen jullie uit onze lijst. Dan horen jullie nooit meer iets van ons.",
      "",
      "Met vriendelijke groeten,",
      "Het novel?-team",
    ];
    const text = lines.join("\n");
    const html = lines
      .filter((l) => l !== "")
      .map((l) => `<p>${l}</p>`)
      .join("\n");
    return { subject, html, text };
  }

  const noun = v.kind === "restaurant" ? "restaurant" : "activity";
  const subject = `Partnering with novel? (${v.venueName})`;
  const lines = [
    `Hello ${v.venueName} team,`,
    "",
    `We are novel?, a small platform in ${v.city}. Couples book a surprise moment with us: they pick a date and a mood, we plan the rest. Where they are going stays secret until the day itself.`,
    "",
    `${v.venueName} fits what our couples look for, and we would like to suggest your ${noun} to them.`,
    "",
    v.prepaymentSeen
      ? "One thing is in the way: booking online with you asks for payment up front. Our guests settle on location, so that does not fit how we work."
      : "We would like to hold a spot for two, usually on a Friday or Saturday evening.",
    "",
    "Our question is simple: may we reserve a spot with you without paying in advance? Guests settle with you directly, like any other customer. We send the reservation over with everything you need: date, time, party size and a name.",
    "",
    "Interested? A short reply is enough and we will take it from there.",
    "",
    "Rather not hear from us? Reply with \"no\" and we will remove you from our list. You will not hear from us again.",
    "",
    "Warm regards,",
    "The novel? team",
  ];
  const text = lines.join("\n");
  const html = lines
    .filter((l) => l !== "")
    .map((l) => `<p>${l}</p>`)
    .join("\n");
  return { subject, html, text };
}

/* -------------------------------------------------------------------------- */
/* partner_outreach_email — templateId in messaging-policy allowlist           */
/* -------------------------------------------------------------------------- */

export interface PartnerOutreachVars {
  lang: "nl" | "en";
  partnerName: string;
  venueName: string;
  bookingDate: string;
  groupSize: number;
}

export function renderPartnerOutreach(v: PartnerOutreachVars): EmailContent {
  if (v.lang === "nl") {
    const date = formatDate(v.bookingDate, "nl");
    const subject = `Beschikbaarheidsvraag: ${v.venueName} op ${date}`;
    const text = [
      `Beste ${v.partnerName},`,
      "",
      `We plannen een verrassingservaring op ${date} voor ${v.groupSize} personen en ${v.venueName} staat bovenaan onze lijst.`,
      "",
      "Is de locatie beschikbaar op die datum? Antwoord op dit bericht om te bevestigen. Wij zorgen voor alle details.",
      "",
      "Met vriendelijke groeten,",
      "Het novel?-team",
    ].join("\n");
    const html = `<p>Beste ${v.partnerName},</p>
<p>We plannen een verrassingservaring op <strong>${date}</strong> voor ${v.groupSize} personen en <strong>${v.venueName}</strong> staat bovenaan onze lijst.</p>
<p>Is de locatie beschikbaar op die datum? Antwoord op dit bericht om te bevestigen. Wij zorgen voor alle details.</p>
<p>Met vriendelijke groeten,<br><strong>Het novel?-team</strong></p>`;
    return { subject, html, text };
  }

  const date = formatDate(v.bookingDate, "en");
  const subject = `Availability request: ${v.venueName} on ${date}`;
  const text = [
    `Hi ${v.partnerName},`,
    "",
    `We're planning a surprise experience on ${date} for ${v.groupSize} guests and ${v.venueName} is at the top of our list.`,
    "",
    "Is the venue available on that date? Reply to this email to confirm. We'll take care of all the details.",
    "",
    "Warm regards,",
    "The novel? team",
  ].join("\n");
  const html = `<p>Hi ${v.partnerName},</p>
<p>We're planning a surprise experience on <strong>${date}</strong> for ${v.groupSize} guests and <strong>${v.venueName}</strong> is at the top of our list.</p>
<p>Is the venue available on that date? Reply to this email to confirm. We'll take care of all the details.</p>
<p>Warm regards,<br><strong>The novel? team</strong></p>`;
  return { subject, html, text };
}

/* -------------------------------------------------------------------------- */
/* user_booking_confirmed_email — templateId in messaging-policy allowlist     */
/* -------------------------------------------------------------------------- */

export interface UserConfirmedVars {
  lang: "nl" | "en";
  firstName: string | null;
  bookingDate: string;
}

export function renderUserConfirmed(v: UserConfirmedVars): EmailContent {
  const name = v.firstName?.trim() || (v.lang === "nl" ? "daar" : "there");

  if (v.lang === "nl") {
    const date = formatDate(v.bookingDate, "nl");
    const subject = "Je ervaring staat vast, tot dan!";
    const text = [
      `Hey ${name},`,
      "",
      `Jouw verrassingservaring op ${date} is bevestigd. Hou je telefoon bij de hand: we sturen je alle details op het juiste moment.`,
      "",
      "Tot dan,",
      "novel?",
    ].join("\n");
    const html = `<p>Hey ${name},</p>
<p>Jouw verrassingservaring op <strong>${date}</strong> is bevestigd. Hou je telefoon bij de hand: we sturen je alle details op het juiste moment.</p>
<p>Tot dan,<br><strong>novel?</strong></p>`;
    return { subject, html, text };
  }

  const date = formatDate(v.bookingDate, "en");
  const subject = "Your experience is locked in, can't wait!";
  const text = [
    `Hey ${name},`,
    "",
    `Your surprise experience on ${date} is confirmed. Keep your phone close: we'll send you all the details at exactly the right moment.`,
    "",
    "Can't wait,",
    "novel?",
  ].join("\n");
  const html = `<p>Hey ${name},</p>
<p>Your surprise experience on <strong>${date}</strong> is confirmed. Keep your phone close: we'll send you all the details at exactly the right moment.</p>
<p>Can't wait,<br><strong>novel?</strong></p>`;
  return { subject, html, text };
}
