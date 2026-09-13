import { test, expect } from "@playwright/test";
import { gotoLanding } from "./helpers";

/**
 * Guards the hero full-bleed gradient fix (NOVA-248).
 *
 * Verifies that the hero <section> spans the full viewport width on both
 * mobile and desktop — no grey/cream margins visible beside the gradient wash.
 * Uses geometry checks (no committed pixel baselines) so this runs in the
 * standard chromium project alongside the funnel/a11y suites.
 */

const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844 },
  { name: "desktop", width: 1440, height: 900 },
] as const;

for (const vp of VIEWPORTS) {
  test(`hero section fills the full viewport width — ${vp.name} (NOVA-248)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await gotoLanding(page, "en");

    const heroSection = page.locator("section").first();

    // Section must exist and be visible.
    await expect(heroSection).toBeVisible();

    // The bounding box left edge must be at 0 (full-bleed — no horizontal margin).
    const box = await heroSection.boundingBox();
    expect(box).not.toBeNull();
    // +1px tolerance for sub-pixel rounding.
    expect(box!.x, "hero left edge must be flush with the viewport").toBeLessThanOrEqual(1);
    expect(box!.width, "hero width must fill the viewport").toBeGreaterThanOrEqual(
      vp.width - 1,
    );
  });

  test(`hero section has a gradient background (not plain cream) — ${vp.name} (NOVA-248)`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await gotoLanding(page, "en");

    const bg = await page.evaluate(() => {
      const hero = document.querySelector("section");
      if (!hero) return "";
      return window.getComputedStyle(hero).backgroundImage;
    });

    // Must contain a radial-gradient — not "none" (the cream fallback).
    expect(bg, "hero background must be a gradient, not none").toMatch(/radial-gradient/);
  });
}
