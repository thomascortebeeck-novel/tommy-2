/**
 * Marketing web push renderer — NOVA-313 Phase 3 (spec §7).
 *
 * Renders a DB-backed push template (marketing_templates channel='push', where
 * subject_{nl,en} = title, body_md_{nl,en} = body, cta_url = deep link) into a
 * plain-text push notification.
 *
 *  - Personalization reuses the SAME {{token}} substitution + language pick as
 *    the email renderer (marketing-email.ts) so push copy is identical to email;
 *  - the body is then stripped to plain text — a push notification carries no
 *    markup: `**bold**` → bold, `[text](url)` → text (link text kept, URL
 *    dropped), heading/blockquote/emphasis/list markers → readable text, all
 *    whitespace (incl. newlines) collapsed to single spaces.
 *
 * Enqueue/fan-out (one message per active device, dedupe, policy gate) lives in
 * marketing-enqueue.ts; this module is pure + dependency-free so it is unit-testable.
 */
import { pick, substituteMarketingTokens } from "./marketing-email.js";

export interface PushTemplate {
  subjectNl: string;
  subjectEn: string;
  bodyMdNl: string;
  bodyMdEn: string;
  ctaUrl?: string | null;
}

export interface RenderedPush {
  title: string;
  body: string;
  deepLink?: string;
}

/**
 * Strip markdown to plain text for a push notification body. Keeps link TEXT and
 * drops the URL, unwraps bold/italic/inline-code, removes heading/blockquote/list
 * markers at line start, and collapses all whitespace (incl. newlines) to single
 * spaces.
 */
export function stripMarkdown(md: string): string {
  return md
    // images ![alt](url) → alt (before links — they share the [..](..) shape)
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    // links [text](url) → text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    // bold / bold-italic: **x** __x__
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    // italic: *x* _x_
    .replace(/(\*|_)(.*?)\1/g, "$2")
    // inline code `x` → x
    .replace(/`([^`]+)`/g, "$1")
    // heading / blockquote / unordered-list markers at the start of a line
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s{0,3}>\s?/gm, "")
    .replace(/^\s{0,3}[-*+]\s+/gm, "")
    // collapse all whitespace (incl. newlines) to single spaces
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Render a push template into { title, body, deepLink } for the recipient's
 * locale. `params` carries the personalization tokens (e.g. first_name); the
 * caller supplies the full known token set so no `{{token}}` is ever left
 * dangling (mirrors the email enqueue contract).
 */
export function renderPush(
  tpl: PushTemplate,
  params: Record<string, string | undefined>,
  locale: "nl" | "en",
): RenderedPush {
  const title = substituteMarketingTokens(pick(tpl.subjectNl, tpl.subjectEn, locale), params);
  const bodyText = substituteMarketingTokens(pick(tpl.bodyMdNl, tpl.bodyMdEn, locale), params);
  const body = stripMarkdown(bodyText);
  const deepLink = tpl.ctaUrl?.trim() || undefined;
  return deepLink ? { title, body, deepLink } : { title, body };
}
