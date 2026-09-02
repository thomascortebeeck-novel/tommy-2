import { test, expect } from "@playwright/test";
import { booking, BOOKING_ID, seedBooking, startSignedOut, stubApi } from "./helpers";

/**
 * Palette guard (NOVA-3191 / NOVA-108).
 * Verifies that no rendered page exposes amber-* Tailwind class names in the
 * DOM — a runtime complement to the ESLint no-restricted-syntax lint rule that
 * catches static literals at build time.
 *
 * NOVA-108 extends coverage to /bookings/:id (BookingStatusPage) and adds a
 * targeted assertion that the how-it-works step chips use bg-novel-01 (gradient)
 * rather than the retired amber fill.
 */

const PAGES = ["/", "/browse", "/about"];

// The banned token, as a DOM attribute-substring selector. This guard test is the
// one place that must name the off-brand token on purpose, so the brand
// no-restricted-syntax rule is disabled for this single line.
// eslint-disable-next-line no-restricted-syntax
const OFF_BRAND_SELECTOR = '[class*="amber-"]';

test.describe("Palette guard — no off-brand colour classes in DOM", () => {
  for (const path of PAGES) {
    test(`${path} renders without off-brand colour classes`, async ({ page }) => {
      await page.goto(path);
      // Wait for the React root to hydrate before inspecting the DOM.
      await page.waitForSelector("#root:not(:empty)", { timeout: 10_000 });

      const count = await page.locator(OFF_BRAND_SELECTOR).count();
      expect(count, `Found ${count} off-brand colour class(es) on ${path}`).toBe(0);
    });
  }

  test("/bookings/:id renders without off-brand colour classes (NOVA-108)", async ({ page }) => {
    await stubApi(page);
    await seedBooking(page, booking("confirmed"));
    await page.goto(`/bookings/${BOOKING_ID}`);
    await page.waitForSelector("#root:not(:empty)", { timeout: 10_000 });

    const count = await page.locator(OFF_BRAND_SELECTOR).count();
    expect(count, `Found ${count} off-brand colour class(es) on /bookings/:id`).toBe(0);
  });
});

test.describe("Step chips — gradient fill (NOVA-108)", () => {
  test("how-it-works step circles use bg-novel-01 gradient, not amber", async ({ page }) => {
    await startSignedOut(page); // "#how" lives on the guest landing page
    await page.goto("/");
    await page.waitForSelector("#how", { timeout: 10_000 });

    // The three step-number chips (spec H3, 2026-07-23) must each carry the
    // gradient class.
    const chips = page.locator("#how .bg-novel-01");
    await expect(chips).toHaveCount(3);

    // None of them must carry any amber class.
    // eslint-disable-next-line no-restricted-syntax
    const amberChips = page.locator("#how [class*='amber-']");
    await expect(amberChips).toHaveCount(0);
  });
});
