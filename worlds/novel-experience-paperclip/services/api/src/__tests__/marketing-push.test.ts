/**
 * Task 6 (marketing-web-push, spec §7): the push RENDERER — unit tests.
 *
 * renderPush reuses the SAME {{token}} substitution + language pick as the email
 * renderer (marketing-email.ts), then strips markdown to plain text (a push
 * notification carries no markup). Enqueue/fan-out is proven against Postgres in
 * marketing-enqueue.integration.test.ts.
 */
import { describe, it, expect } from "vitest";
import { renderPush, stripMarkdown, type PushTemplate } from "../lib/marketing/push.js";

const TPL: PushTemplate = {
  subjectNl: "Hoi {{first_name}}!",
  subjectEn: "Hi {{first_name}}!",
  bodyMdNl: "Hoi {{first_name}}, **welkom** bij [novel](https://novel-experience.com).",
  bodyMdEn: "Hi {{first_name}}, **welcome** to [novel](https://novel-experience.com).",
  ctaUrl: "https://novel-experience.com/booking/42",
};

describe("renderPush", () => {
  it("substitutes {{first_name}} into the title and body", () => {
    const out = renderPush(TPL, { first_name: "Lena" }, "nl");
    expect(out.title).toBe("Hoi Lena!");
    expect(out.body).toContain("Hoi Lena,");
  });

  it("returns cta_url as deepLink", () => {
    const out = renderPush(TPL, { first_name: "Lena" }, "nl");
    expect(out.deepLink).toBe("https://novel-experience.com/booking/42");
  });

  it("strips **bold** to plain text", () => {
    const out = renderPush(TPL, { first_name: "Lena" }, "en");
    expect(out.body).toContain("welcome");
    expect(out.body).not.toContain("**");
  });

  it("keeps the link TEXT and drops the URL for [text](url)", () => {
    const out = renderPush(TPL, { first_name: "Lena" }, "en");
    expect(out.body).toContain("novel");
    expect(out.body).not.toContain("](");
    expect(out.body).not.toContain("https://novel-experience.com)");
  });

  it("renders the localized (en) title/body", () => {
    const out = renderPush(TPL, { first_name: "Sam" }, "en");
    expect(out.title).toBe("Hi Sam!");
    expect(out.body).toContain("Hi Sam,");
  });

  it("omits deepLink when cta_url is empty/null", () => {
    expect(renderPush({ ...TPL, ctaUrl: null }, { first_name: "Lena" }, "nl").deepLink).toBeUndefined();
    expect(renderPush({ ...TPL, ctaUrl: "  " }, { first_name: "Lena" }, "nl").deepLink).toBeUndefined();
  });

  it("collapses whitespace (incl. newlines) and cleans up a missing token", () => {
    const out = renderPush(
      { ...TPL, bodyMdNl: "Hoi {{first_name}}!\n\nTot snel." },
      { first_name: "" },
      "nl",
    );
    expect(out.body).toBe("Hoi! Tot snel.");
  });
});

describe("stripMarkdown", () => {
  it("unwraps bold + links and collapses whitespace", () => {
    expect(stripMarkdown("**bold** and [text](http://x.com)")).toBe("bold and text");
  });

  it("removes heading, blockquote and list markers", () => {
    expect(stripMarkdown("# Title\n\n> quote\n\n- one\n- two")).toBe("Title quote one two");
  });
});
