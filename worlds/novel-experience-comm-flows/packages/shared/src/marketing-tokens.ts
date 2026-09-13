/**
 * Dynamic email personalization tokens (marketing-email-ux spec §2 + §3).
 *
 * Single source of truth for the render token set (services/api's
 * `substituteTokens` in lib/marketing-email.ts) and the web admin's
 * variable-insert picker (EmailTemplatesPanel toolbar), so the two can never
 * drift — every token the UI offers to insert is one the renderer actually
 * substitutes, and vice versa.
 *
 * `id` doubles as the `RenderParams` field name in marketing-email.ts
 * (`{{first_name}}` reads `params.first_name`) — keep the two in sync.
 */
export interface MarketingToken {
  /** Substituted in template subjects/bodies as `{{id}}`. */
  id: string;
  label_nl: string;
  label_en: string;
}

export const MARKETING_TOKENS: MarketingToken[] = [
  { id: "first_name", label_nl: "Voornaam", label_en: "First name" },
  { id: "last_name", label_nl: "Achternaam", label_en: "Last name" },
  { id: "city", label_nl: "Stad", label_en: "City" },
  { id: "booking_date", label_nl: "Boekingsdatum", label_en: "Booking date" },
  { id: "last_booking_date", label_nl: "Laatste boekingsdatum", label_en: "Last booking date" },
];
