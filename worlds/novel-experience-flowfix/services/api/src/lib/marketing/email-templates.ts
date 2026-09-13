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
