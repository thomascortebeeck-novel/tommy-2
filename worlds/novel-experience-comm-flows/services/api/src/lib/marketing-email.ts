/**
 * Marketing email renderer — marketing-email-core Phase 1 (spec §4.3),
 * expanded tokens marketing-email-ux Phase 2 (spec §3).
 *
 * Renders DB-backed marketing/transactional templates (markdown body,
 * NL/EN paired fields) into the branded email shell, with:
 *  - MARKETING_TOKENS substitution ({{first_name}}, {{last_name}}, {{city}},
 *    {{booking_date}}, {{last_booking_date}} — the date tokens arrive
 *    ALREADY humanized by the caller, never raw YYYY-MM-DD) plus any other
 *    {{token}} left in the source is stripped to empty (unknown/typo'd
 *    tokens must never leak raw `{{...}}` syntax into a sent email);
 *  - markdown via `marked` after a 3-char HTML pre-escape (`marked` does
 *    not sanitize; raw HTML in template bodies must never pass through);
 *  - CTA button with utm_source=novel&utm_medium=email&utm_campaign=…;
 *  - marketing kind only: unsubscribe footer + RFC 8058 List-Unsubscribe
 *    headers (Gmail/Yahoo bulk-sender requirement). Rendering a marketing
 *    template WITHOUT an unsubscribe_url throws — unlawful-send guard.
 *
 * Copy follows docs/brand/VOICE-AND-TONE.md operator rules: no em/en
 * dashes, no raw ISO dates in customer copy (enforced by tests).
 *
 * The two legacy hardcoded renderers in email-templates.ts stay untouched
 * (bare fragments, pre-shell) — migrating them is out of scope for Phase 1.
 */
import { marked } from "marked";
import { MARKETING_TOKENS } from "@novel/shared";

export interface MarketingTemplateRow {
  template_key: string;
  kind: "marketing" | "transactional";
  subject_nl: string;
  subject_en: string;
  body_md_nl: string;
  body_md_en: string;
  cta_label_nl: string | null;
  cta_label_en: string | null;
  cta_url: string | null;
  utm_campaign: string | null;
}

export interface RenderParams {
  first_name?: string | null;
  last_name?: string | null;
  city?: string | null;
  booking_date?: string | null; // ALREADY humanized by caller, never ISO
  last_booking_date?: string | null; // ALREADY humanized by caller, never ISO
  unsubscribe_url?: string | null; // required when kind === "marketing"
}

/**
 * The RenderParams keys that are personalization tokens (everything EXCEPT
 * unsubscribe_url, which is infrastructure, not a body token). `satisfies`
 * makes TS verify at COMPILE time that each entry is a real RenderParams key,
 * so renaming a param without updating here is a red build. A test asserts
 * this list matches the shared MARKETING_TOKENS ids bidirectionally, so the
 * catalog the UI picker offers can never drift from what the renderer fills.
 */
export const RENDER_PARAM_TOKEN_KEYS = [
  "first_name",
  "last_name",
  "city",
  "booking_date",
  "last_booking_date",
] as const satisfies readonly (keyof RenderParams)[];

export interface RenderedEmail {
  subject: string;
  html: string;
  headers: Record<string, string>; // List-Unsubscribe(+Post) for marketing kind, else {}
}

/* ── brand tokens (packages/config/src/brand-tokens.css — keep in sync) ── */
const VIOLET = "#7c3aed"; /* --novel-periwinkle: wordmark + CTA */
const INK = "#241439"; /* --novel-ink: body text */
const INK_SOFT = "#5b4a73"; /* --novel-ink-soft: footer */
const CREAM = "#faf7fb"; /* --novel-cream: page background */
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

/**
 * Branded outer layout for marketing-platform emails: single centered white
 * card on the warm off-white background, wordmark header, plain footer.
 * Email-safe: table-based, inline styles only, no external resources.
 */
export function emailShell(bodyHtml: string, lang: "nl" | "en"): string {
  return `<!doctype html>
<html lang="${lang}">
<body style="margin:0;padding:0;background-color:${CREAM};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:${CREAM};">
<tr><td align="center" style="padding:32px 12px;">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background-color:#ffffff;border-radius:22px;">
<tr><td style="padding:28px 32px 4px 32px;font-family:${FONT};font-size:26px;font-weight:700;color:${VIOLET};">novel?</td></tr>
<tr><td style="padding:12px 32px 28px 32px;font-family:${FONT};font-size:16px;line-height:1.6;color:${INK};">
${bodyHtml}
</td></tr>
</table>
<p style="margin:16px 0 0 0;font-family:${FONT};font-size:12px;color:${INK_SOFT};">novel? &middot; Antwerpen</p>
</td></tr>
</table>
</body>
</html>`;
}

/**
 * Append the fixed novel UTM triple to a URL, preserving existing query
 * params (`&` join when a `?` is already present).
 */
export function appendUtm(url: string, campaign: string): string {
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}utm_source=novel&utm_medium=email&utm_campaign=${encodeURIComponent(campaign)}`;
}

/** Pick the lang field; empty falls back to the other language (worker buttonTitle philosophy). */
export function pick(nl: string, en: string, lang: "nl" | "en"): string {
  const primary = lang === "nl" ? nl : en;
  return primary.trim() ? primary : (lang === "nl" ? en : nl);
}

/**
 * Generic `{{token}}` substitution + missing-token cleanup, shared by the email
 * and push renderers (marketing-push.ts reuses this verbatim so push
 * personalization is identical to email). Replaces every `{{key}}` present in
 * `tokens` with its trimmed value (missing/undefined → ""), then cleans up what a
 * removed token leaves behind: collapse space runs mid-sentence ("op  zit" →
 * "op zit"), then drop the space before punctuation ("Hoi !" → "Hoi!").
 * Plain-space collapse is safe here — marketing bodies carry no code blocks.
 */
export function substituteMarketingTokens(
  src: string,
  tokens: Record<string, string | null | undefined>,
): string {
  let out = src;
  for (const [key, value] of Object.entries(tokens)) {
    out = out.replaceAll(`{{${key}}}`, (value ?? "").trim());
  }
  return out.replace(/[ \t]{2,}/g, " ").replace(/\s+([!?.,])/g, "$1");
}

/** Email token set: the two personalization tokens supported in email copy. */
function substituteTokens(src: string, params: RenderParams): string {
  let out = src;
  for (const token of MARKETING_TOKENS) {
    const value = params[token.id as keyof RenderParams] as string | null | undefined;
    out = out.replaceAll(`{{${token.id}}}`, value?.trim() ?? "");
  }
  return out
    .replace(/\{\{[^{}]+\}\}/g, "") // any remaining (unknown) token -> empty
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+([!?.,])/g, "$1");
}

/** 3-char HTML escape — run on markdown source BEFORE marked (which does not sanitize). */
function escapeHtml(src: string): string {
  return src.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export function renderMarketingEmail(
  tpl: MarketingTemplateRow,
  lang: "nl" | "en",
  params: RenderParams,
): RenderedEmail {
  const unsubscribeUrl = params.unsubscribe_url?.trim() || null;
  if (tpl.kind === "marketing" && !unsubscribeUrl) {
    throw new Error(
      `marketing template "${tpl.template_key}" rendered without unsubscribe_url; ` +
        "marketing sends require a working unsubscribe link (RFC 8058 / GDPR)",
    );
  }

  const subject = substituteTokens(pick(tpl.subject_nl, tpl.subject_en, lang), params);
  const bodyMd = substituteTokens(pick(tpl.body_md_nl, tpl.body_md_en, lang), params);
  let inner = marked.parse(escapeHtml(bodyMd), { async: false, breaks: true }) as string;

  const ctaLabel = pick(tpl.cta_label_nl ?? "", tpl.cta_label_en ?? "", lang).trim();
  if (tpl.cta_url && ctaLabel) {
    const href = appendUtm(tpl.cta_url, tpl.utm_campaign?.trim() || tpl.template_key);
    inner +=
      `<p style="margin:24px 0 8px 0;"><a href="${href}" ` +
      `style="display:inline-block;background-color:${VIOLET};color:#ffffff;` +
      `font-family:${FONT};font-size:16px;font-weight:600;text-decoration:none;` +
      `padding:12px 28px;border-radius:999px;">${escapeHtml(ctaLabel)}</a></p>`;
  }

  if (tpl.kind === "marketing") {
    const linkStyle = `color:${INK_SOFT};text-decoration:underline;`;
    const footer =
      lang === "nl"
        ? `Liever geen mails meer van ons? <a href="${unsubscribeUrl}" style="${linkStyle}">Schrijf je hier uit</a>.`
        : `Rather not get these mails? <a href="${unsubscribeUrl}" style="${linkStyle}">Unsubscribe here</a>.`;
    inner += `<p style="margin:24px 0 0 0;font-size:12px;color:${INK_SOFT};">${footer}</p>`;
  }

  const headers: Record<string, string> =
    tpl.kind === "marketing"
      ? {
          "List-Unsubscribe": `<${unsubscribeUrl}>`,
          "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
        }
      : {};

  return { subject, html: emailShell(inner, lang), headers };
}
