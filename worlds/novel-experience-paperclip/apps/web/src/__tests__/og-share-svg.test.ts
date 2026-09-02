import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Guards the social/link-preview card (apps/web/public/og-share.svg) against the
 * pre-redesign warm brand (NOVA-70). The card leaks into every shared link, so it
 * must carry the real Mystery gradient, the Outfit/Inter type, deep-plum ink and
 * the magenta `?` — never the retired orange/amber or the old marker/script fonts.
 */
// vitest runs from the apps/web package root, so the public dir is cwd-relative.
const svg = readFileSync(resolve(process.cwd(), "public/og-share.svg"), "utf8");

describe("og-share.svg social card", () => {
  it("uses the real brand gradient stops (violet → purple → magenta)", () => {
    expect(svg).toContain('stop-color="#7c3aed"');
    expect(svg).toContain('stop-color="#a855f7"');
    expect(svg).toContain('stop-color="#ec4899"');
  });

  it("carries no orange/amber leak or misleading amber comment", () => {
    expect(svg).not.toContain("#ffa700");
    expect(svg).not.toContain("#8f93e8");
    expect(svg).not.toContain("#c9a2c0");
    expect(svg.toLowerCase()).not.toContain("amber");
  });

  it("uses the Mystery type system (Outfit / Inter) and drops the legacy fonts", () => {
    expect(svg).toContain("'Outfit'");
    expect(svg).toContain("'Inter'");
    expect(svg).not.toContain("Permanent Marker");
    expect(svg).not.toContain("Caveat");
    expect(svg).not.toContain("Fredoka");
  });

  it("inks the wordmark/tagline in deep plum, not the retired warm ink", () => {
    expect(svg).toContain('fill="#241439"');
    expect(svg).not.toMatch(/<text[^>]*fill="#231f20"/);
  });

  it("renders the integral `?` glyph in magenta to echo the Logo", () => {
    expect(svg).toContain('novel<tspan fill="#ec4899">?</tspan>');
  });

  it("keeps the locked 1200x630 frame and Activity → Dinner → Drinks → ? timeline", () => {
    expect(svg).toContain('viewBox="0 0 1200 630"');
    expect(svg).toContain(">Activity<");
    expect(svg).toContain(">→ Dinner<");
    expect(svg).toContain(">→ Drinks<");
    expect(svg).toContain(">→ ?<");
  });
});
