/**
 * Booking form · the "Jouw avond" mystery-preview card was REMOVED (operator
 * 2026-07-22) — the form opens straight on the choices. This spec pins the
 * removal and the /book deep links that replaced the preview's job of
 * reflecting a pick: ?theme= / ?category= / ?food= preselect the form.
 * (The status page keeps its MysteryTimeline — covered by motion.spec.ts and
 * mystery-guards.spec.ts.)
 */
import { test, expect } from "@playwright/test";
import { setLanguage, stubApi } from "./helpers";

const TAXONOMY = {
  occasions: [],
  themes: [],
  activityCategories: ["adventure", "art"],
  foodTypes: ["italian", "japanese"],
  categoryImages: {},
  foodTypeImages: {},
  themedExperiences: [
    { theme_id: 9, name: "Artist's Evening", slug: "artists-evening", theme_tags: ["artsy"] },
  ],
};

test.describe("booking form · no preview card + deep-link preselects", () => {
  test.beforeEach(async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page);
    await page.route("**/browse/taxonomy", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(TAXONOMY),
      }),
    );
  });

  test("the booking form renders without the mystery-preview card", async ({ page }) => {
    await page.goto("/book");
    await expect(page.getByTestId("booking-mode-custom")).toBeVisible();
    await expect(page.getByTestId("mystery-timeline")).toHaveCount(0);
  });

  test("/book?theme=<slug> opens theme mode with that preset selected", async ({ page }) => {
    await page.goto("/book?theme=artists-evening");
    await expect(page.getByTestId("booking-mode-theme")).toHaveAttribute("aria-checked", "true");
    await expect(
      page.locator('[data-testid="theme-preset-card"][data-theme-id="9"]'),
    ).toHaveAttribute("aria-checked", "true");
  });

  test("/book?category=<slug> seeds an activity slot on that category", async ({ page }) => {
    await page.goto("/book?category=adventure");
    await expect(page.getByTestId("booking-mode-custom")).toHaveAttribute("aria-checked", "true");
    await expect(
      page.locator('[data-testid="slot-category-option"][data-value="adventure"]'),
    ).toHaveAttribute("aria-checked", "true");
  });

  test("/book?food=<slug> seeds a restaurant slot on that cuisine", async ({ page }) => {
    await page.goto("/book?food=italian");
    await expect(page.getByTestId("slot-kind-restaurant")).toHaveAttribute("aria-checked", "true");
    await expect(
      page.locator('[data-testid="slot-category-option"][data-value="italian"]'),
    ).toHaveAttribute("aria-checked", "true");
  });

  test("the theme rail's search narrows the presets", async ({ page }) => {
    await page.goto("/book");
    await page.getByTestId("booking-mode-theme").click();
    await page.getByTestId("theme-search").fill("artist");
    await expect(page.getByTestId("theme-preset-card")).toHaveCount(1);
    await page.getByTestId("theme-search").fill("zzz");
    await expect(page.getByTestId("theme-preset-card")).toHaveCount(0);
    // The "Verras me" lead never disappears.
    await expect(page.getByTestId("theme-surprise-card")).toBeVisible();
  });
});
