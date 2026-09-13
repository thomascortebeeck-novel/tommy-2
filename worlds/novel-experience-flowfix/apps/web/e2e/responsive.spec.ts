import { test, expect, type Page } from "@playwright/test";
import { gotoLanding } from "./helpers";

/**
 * Mobile-first responsive guards for the redesigned Mystery landing (NOVA-37).
 *
 * Most date-night traffic is mobile, so the Mystery look has to hold at the
 * bottom of the phone range first. These are deterministic DOM/geometry checks
 * (no committed pixel baselines), so they run in the standard `chromium` project
 * alongside the funnel/a11y suites rather than the baseline-gated `visual` one.
 *
 * The matrix spans the common small-phone widths (iPhone SE → large Android):
 *   - the page never scrolls horizontally (single-column stack, mockup fits), and
 *   - every interactive control clears a 44px touch target (WCAG 2.5.5).
 */

const WIDTHS = [320, 360, 390, 414, 430] as const;
const TAP_TARGET_MIN = 44;

/** True when the document has no horizontal overflow at the current viewport. */
async function hasNoHorizontalOverflow(page: Page): Promise<boolean> {
  return page.evaluate(() => {
    const el = document.documentElement;
    // +1px tolerance for sub-pixel rounding of the layout viewport.
    return el.scrollWidth <= el.clientWidth + 1;
  });
}

for (const width of WIDTHS) {
  test.describe(`landing @ ${width}px`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await gotoLanding(page, "en");
    });

    test("stacks without horizontal overflow", async ({ page }) => {
      expect(await hasNoHorizontalOverflow(page)).toBe(true);
    });

    test("phone mockup scales within the viewport", async ({ page }) => {
      // The single aria-hidden teaser is the hero phone mockup; it must never be
      // wider than the viewport (the source of mobile overflow we're guarding).
      const mockup = page.locator('[aria-hidden="true"]').first();
      const box = await mockup.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.width).toBeLessThanOrEqual(width);
    });

    test("interactive controls meet the 44px tap target", async ({ page }) => {
      // Every visible link/button a thumb can hit must be at least 44px tall.
      // Hidden desktop nav links (display:none) report no box and are skipped.
      const controls = page.locator("a, button");
      const count = await controls.count();
      expect(count).toBeGreaterThan(0);

      for (let i = 0; i < count; i++) {
        const control = controls.nth(i);
        if (!(await control.isVisible())) continue;
        const box = await control.boundingBox();
        if (!box) continue;
        const label = (await control.textContent())?.trim() || "(no text)";
        expect(box.height, `"${label}" was ${box.height}px tall`).toBeGreaterThanOrEqual(
          TAP_TARGET_MIN,
        );
      }
    });
  });
}
