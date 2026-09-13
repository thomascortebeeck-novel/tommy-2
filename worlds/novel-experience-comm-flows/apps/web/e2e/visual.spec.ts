import { test, expect } from "@playwright/test";
import { gotoBooking, gotoBrowse, gotoLanding, gotoOnboarding } from "./helpers";

/**
 * Visual-regression baselines that lock the redesigned Mystery look (NOVA-30,
 * extended NOVA-268).
 *
 * Runs as its own `visual` Playwright project (see playwright.config.ts) so the
 * deterministic functional suites never depend on committed pixel baselines.
 * Snapshots pin the violet→magenta gradient, Outfit/Permanent-Marker type, pill
 * buttons, depth and section rhythm so a stray brand token or layout change —
 * including any amber creep the source-level guard in
 * `src/components/ui/__tests__/mystery-primitives.test.tsx` can't see at the
 * rendered-pixel level — can't silently break the look. The config threshold
 * (`threshold: 0.2`, `maxDiffPixelRatio: 0.02`) tolerates sub-pixel antialiasing
 * but trips on a real palette/depth/layout regression.
 *
 * Coverage:
 *   - Full-page landing across mobile / tablet / desktop (the canonical NOVA-30 set).
 *   - The hero and how-it-works sections, plus the browse / onboarding / booking
 *     funnel pages, at the two breakpoints NOVA-268 locks: mobile 390px + desktop 1440px.
 *
 * Determinism: the `goto*` helpers wait for webfonts + mount (browse also waits
 * for its async card grid); `toHaveScreenshot` (config defaults) freezes
 * animations to their final frame and hides the caret. The booking form's
 * native, date-dependent `<input type="date">` is masked so the snapshot never
 * churns with the calendar. Baselines are OS-specific and MUST be regenerated on
 * Linux to match CI — see `e2e/VISUAL-SNAPSHOTS.md`.
 */

const BREAKPOINTS = [
  // Smallest phone we support — pins the single-column stack + 260px phone mockup
  // against horizontal overflow at the bottom of the mobile range.
  { name: "mobile-small", width: 320, height: 720 },
  { name: "mobile", width: 390, height: 844 },
  { name: "tablet", width: 834, height: 1112 },
  { name: "desktop", width: 1440, height: 900 },
] as const;

for (const bp of BREAKPOINTS) {
  test(`landing renders the Mystery look (${bp.name})`, async ({ page }) => {
    await page.setViewportSize({ width: bp.width, height: bp.height });
    await gotoLanding(page, "en");

    await expect(page).toHaveScreenshot(`landing-${bp.name}.png`, {
      fullPage: true,
    });
  });
}

// NOVA-268: lock the hero, how-it-works and the browse / onboarding / booking funnel
// at the two breakpoints that matter most — the bottom of the mobile range and a
// roomy desktop — so palette/depth/layout regressions surface as a pixel diff.
const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844 },
  { name: "desktop", width: 1440, height: 900 },
] as const;

for (const vp of VIEWPORTS) {
  test(`landing hero locks the Mystery look (${vp.name})`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await gotoLanding(page, "en");
    // The hero is the first <section> (the sticky nav is a <header>); clipping to
    // it pins the eyebrow pill, gradient headline, pill CTAs and phone mockup.
    await expect(page.locator("section").first()).toHaveScreenshot(`hero-${vp.name}.png`);
  });

  test(`hero phone timeline locks the Mystery motion (${vp.name})`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await gotoLanding(page, "en");
    // The animated locked timeline (NOVA-645): mystery `?` reveal, pulsing
    // "ride on the way" dot, gold micro-sparkle. `toHaveScreenshot` freezes
    // animations to their final frame, so this pins the fully-revealed end state
    // — the same static frame reduced-motion visitors get.
    const timeline = page.getByTestId("mystery-timeline");
    await timeline.scrollIntoViewIfNeeded();
    await expect(timeline).toHaveScreenshot(`hero-timeline-${vp.name}.png`);
  });

  test(`landing how-it-works locks the Mystery look (${vp.name})`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await gotoLanding(page, "en");
    const how = page.locator("#how");
    await how.scrollIntoViewIfNeeded();
    await expect(how).toHaveScreenshot(`how-it-works-${vp.name}.png`);
  });

  test(`browse locks the Mystery look (${vp.name})`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await gotoBrowse(page, "en");
    await expect(page).toHaveScreenshot(`browse-${vp.name}.png`, { fullPage: true });
  });

  test(`onboarding quiz locks the Mystery look (${vp.name})`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await gotoOnboarding(page, "en");
    await expect(page).toHaveScreenshot(`onboarding-${vp.name}.png`, { fullPage: true });
  });

  test(`booking locks the Mystery look (${vp.name})`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await gotoBooking(page, "en");
    await expect(page).toHaveScreenshot(`booking-${vp.name}.png`, {
      fullPage: true,
      // The native date picker is OS-specific and its default value moves with
      // the calendar — mask it so only the Mystery chrome is compared.
      mask: [page.locator('input[type="date"]')],
    });
  });
}
