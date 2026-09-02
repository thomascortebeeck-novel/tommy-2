/**
 * Marketing email renderer tests (Task 3, marketing-email-core plan).
 * Covers the 8 cases from the task brief plus the emailShell wrapper:
 * token substitution, markdown escaping, UTM appending, unsubscribe
 * footer + RFC 8058 headers, and the VOICE-AND-TONE operator rules
 * (no em/en dashes, no raw YYYY-MM-DD) on full rendered output —
 * mirroring services/worker/src/__tests__/templates.test.ts.
 */
import { describe, expect, it } from "vitest";
import { MARKETING_TOKENS } from "@novel/shared";
import {
  appendUtm,
  emailShell,
  renderMarketingEmail,
  RENDER_PARAM_TOKEN_KEYS,
  type MarketingTemplateRow,
} from "../lib/marketing/email.js";

function makeTpl(overrides: Partial<MarketingTemplateRow> = {}): MarketingTemplateRow {
  return {
    template_key: "post_booking_upsell",
    kind: "marketing",
    subject_nl: "Klaar voor jullie volgende verrassing, {{first_name}}?",
    subject_en: "Ready for your next surprise, {{first_name}}?",
    body_md_nl:
      "Hoi {{first_name}}!\n\nJullie ervaring op {{booking_date}} zit erop. **Zin in meer?** We stellen graag iets nieuws voor jullie samen.",
    body_md_en:
      "Hey {{first_name}}!\n\nYour experience on {{booking_date}} is a wrap. **Up for more?** We'd love to plan something new for you.",
    cta_label_nl: "Plan de volgende",
    cta_label_en: "Plan the next one",
    cta_url: "https://novel-experience.com/book",
    utm_campaign: "summer",
    ...overrides,
  };
}

const UNSUB = "https://api.novel-experience.com/unsubscribe?token=abc";

describe("renderMarketingEmail", () => {
  // 1. token substitution
  it("substitutes {{first_name}} into the body", () => {
    const { html } = renderMarketingEmail(makeTpl(), "nl", {
      first_name: "Lena",
      booking_date: "vrijdag 10 juli 2026",
      unsubscribe_url: UNSUB,
    });
    expect(html).toContain("Hoi Lena!");
  });

  // 2. missing first_name → no dangling token, greeting collapses cleanly
  it("renders without a dangling token when first_name is absent", () => {
    const { html, subject } = renderMarketingEmail(makeTpl(), "nl", {
      booking_date: "vrijdag 10 juli 2026",
      unsubscribe_url: UNSUB,
    });
    expect(html).not.toContain("{{");
    expect(subject).not.toContain("{{");
    // "Hoi !" double-space collapse: greeting stays natural without a name.
    expect(html).toContain("Hoi!");
    expect(html).not.toContain("Hoi !");
  });

  // 2b. empty token flanked by spaces mid-sentence must not leave a double space
  it("collapses the double space left by an empty mid-sentence token", () => {
    const tpl = makeTpl({
      body_md_nl: "Jullie ervaring op {{booking_date}} zit erop. Zin in meer?",
    });
    const { html } = renderMarketingEmail(tpl, "nl", {
      first_name: "Lena",
      unsubscribe_url: UNSUB,
    });
    expect(html).toContain("op zit");
    expect(html).not.toMatch(/ {2,}/);
  });

  // 3. markdown rendered, raw HTML escaped (marked does not sanitize)
  it("renders markdown but never passes raw HTML through", () => {
    const tpl = makeTpl({
      body_md_nl: "Hoi {{first_name}}!\n\n**vetgedrukt** en dan <script>alert(1)</script>",
    });
    const { html } = renderMarketingEmail(tpl, "nl", {
      first_name: "Lena",
      unsubscribe_url: UNSUB,
    });
    expect(html).toContain("<strong>vetgedrukt</strong>");
    expect(html).not.toContain("<script>");
  });

  // 4. CTA link carries UTM params
  it("appends utm params to the CTA href", () => {
    const { html } = renderMarketingEmail(makeTpl(), "nl", {
      first_name: "Lena",
      unsubscribe_url: UNSUB,
    });
    expect(html).toContain(
      "https://novel-experience.com/book?utm_source=novel&utm_medium=email&utm_campaign=summer",
    );
    // Rendered as an actual link, with the CTA label as its text.
    expect(html).toMatch(/<a href="https:\/\/novel-experience\.com\/book\?utm_source=novel[^"]*"/);
    expect(html).toContain("Plan de volgende");
  });

  // 5. marketing kind → unsubscribe footer + RFC 8058 headers
  it("marketing kind gets an unsubscribe footer and List-Unsubscribe headers", () => {
    const { html, headers } = renderMarketingEmail(makeTpl(), "nl", {
      first_name: "Lena",
      unsubscribe_url: UNSUB,
    });
    expect(html).toContain("Liever geen mails meer van ons?");
    expect(html).toContain(`<a href="${UNSUB}"`);
    expect(headers["List-Unsubscribe"]).toBe(`<${UNSUB}>`);
    expect(headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
  });

  it("renders the English unsubscribe footer for lang=en", () => {
    const { html } = renderMarketingEmail(makeTpl(), "en", {
      first_name: "Lena",
      unsubscribe_url: UNSUB,
    });
    expect(html).toContain("Rather not get these mails?");
  });

  // 6. transactional kind → no footer, empty headers
  it("transactional kind has no unsubscribe footer and empty headers", () => {
    const tpl = makeTpl({ kind: "transactional" });
    const { html, headers } = renderMarketingEmail(tpl, "nl", { first_name: "Lena" });
    expect(html).not.toContain("Liever geen mails meer van ons?");
    expect(html).not.toContain("List-Unsubscribe");
    expect(headers).toEqual({});
  });

  // 7. voice rules on the FULL rendered html (VOICE-AND-TONE operator rules)
  it("full rendered html contains no em/en dashes and no raw YYYY-MM-DD", () => {
    for (const lang of ["nl", "en"] as const) {
      const { html, subject } = renderMarketingEmail(makeTpl(), lang, {
        first_name: "Lena",
        booking_date: "vrijdag 10 juli 2026",
        unsubscribe_url: UNSUB,
      });
      expect(html, `html (${lang})`).not.toMatch(/[—–]/);
      expect(html, `html (${lang})`).not.toMatch(/\d{4}-\d{2}-\d{2}/);
      expect(subject, `subject (${lang})`).not.toMatch(/[—–]/);
    }
  });

  // 8. marketing without unsubscribe_url → throws (unlawful-send guard)
  it("throws when a marketing template is rendered without an unsubscribe_url", () => {
    expect(() => renderMarketingEmail(makeTpl(), "nl", { first_name: "Lena" })).toThrow(
      /unsubscribe/i,
    );
  });

  // language fallback (worker buttonTitle philosophy: empty → other language)
  it("falls back to the other language when a field is empty", () => {
    const tpl = makeTpl({ subject_nl: "", body_md_nl: "" });
    const { subject, html } = renderMarketingEmail(tpl, "nl", {
      first_name: "Lena",
      booking_date: "vrijdag 10 juli 2026",
      unsubscribe_url: UNSUB,
    });
    expect(subject).toContain("Ready for your next surprise");
    expect(html).toContain("Hey Lena!");
  });
});

describe("renderMarketingEmail — expanded tokens (marketing-email-ux spec §3)", () => {
  it("substitutes {{last_name}} and {{city}}", () => {
    const tpl = makeTpl({
      body_md_nl: "Hoi {{first_name}} {{last_name}} uit {{city}}!",
      body_md_en: "Hi {{first_name}} {{last_name}} from {{city}}!",
    });
    const { html } = renderMarketingEmail(tpl, "nl", {
      first_name: "Lena",
      last_name: "Peeters",
      city: "Antwerpen",
      unsubscribe_url: UNSUB,
    });
    expect(html).toContain("Hoi Lena Peeters uit Antwerpen!");
  });

  it("substitutes {{last_booking_date}} with the already-humanized value, never a raw ISO date", () => {
    const tpl = makeTpl({
      body_md_nl: "Je laatste ervaring was op {{last_booking_date}}.",
      body_md_en: "Your last experience was on {{last_booking_date}}.",
    });
    const { html } = renderMarketingEmail(tpl, "nl", {
      first_name: "Lena",
      last_booking_date: "vrijdag 10 juli 2026",
      unsubscribe_url: UNSUB,
    });
    expect(html).toContain("Je laatste ervaring was op vrijdag 10 juli 2026.");
    expect(html).not.toMatch(/\d{4}-\d{2}-\d{2}/);
  });

  it("omits an unknown/typo'd {{token}} rather than leaking raw {{...}} into the email", () => {
    const tpl = makeTpl({
      body_md_nl: "Hoi {{first_name}}! Dit is een {{unknown_token}} test.",
    });
    const { html } = renderMarketingEmail(tpl, "nl", {
      first_name: "Lena",
      unsubscribe_url: UNSUB,
    });
    expect(html).not.toContain("{{");
    expect(html).not.toContain("}}");
    expect(html).toContain("Dit is een test.");
  });

  it("renders missing last_name/city/last_booking_date as empty (no dangling tokens)", () => {
    const tpl = makeTpl({
      body_md_nl: "Hoi {{first_name}} {{last_name}}, kom terug naar {{city}}.",
    });
    const { html } = renderMarketingEmail(tpl, "nl", {
      first_name: "Lena",
      unsubscribe_url: UNSUB,
    });
    expect(html).not.toContain("{{");
    expect(html).toContain("Hoi Lena, kom terug naar.");
  });
});

describe("MARKETING_TOKENS ↔ RenderParams sync (catalog can't drift)", () => {
  // The renderer fills tokens by looking up params[token.id]; the UI picker
  // offers the same MARKETING_TOKENS. If a token id is not a RenderParams key
  // (or a param token key is missing from the catalog) the two silently drift —
  // a UI-offered token the renderer can never fill, or vice versa. Assert the
  // two sets are identical. RENDER_PARAM_TOKEN_KEYS is compile-time-checked to
  // be real RenderParams keys (`satisfies`), so this pins both directions.
  it("every MARKETING_TOKENS id is a RenderParams token key, and vice versa", () => {
    const catalogIds = MARKETING_TOKENS.map((token) => token.id).sort();
    const paramKeys = [...RENDER_PARAM_TOKEN_KEYS].sort();
    expect(catalogIds).toEqual(paramKeys);
  });
});

describe("appendUtm", () => {
  it("appends utm params with ? on a bare url", () => {
    expect(appendUtm("https://novel-experience.com/book", "summer")).toBe(
      "https://novel-experience.com/book?utm_source=novel&utm_medium=email&utm_campaign=summer",
    );
  });

  it("preserves existing query params and joins with &", () => {
    expect(appendUtm("https://novel-experience.com/book?ref=x", "summer")).toBe(
      "https://novel-experience.com/book?ref=x&utm_source=novel&utm_medium=email&utm_campaign=summer",
    );
  });
});

describe("emailShell", () => {
  it("wraps the body in the branded layout with the wordmark", () => {
    const shell = emailShell("<p>BODY-MARKER</p>", "nl");
    expect(shell).toContain("<p>BODY-MARKER</p>");
    expect(shell).toContain("novel?");
    expect(shell).toContain('lang="nl"');
    // Footer per brief: "novel? · Antwerpen"
    expect(shell).toContain("Antwerpen");
    // Email-safe: no external resources.
    expect(shell).not.toMatch(/<link|@import|https?:\/\/[^"']*\.(css|woff)/);
  });
});
