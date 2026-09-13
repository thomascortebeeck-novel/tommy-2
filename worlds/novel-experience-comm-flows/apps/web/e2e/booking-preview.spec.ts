/**
 * Booking form · the "Your evening" phone card mirrors the picks LIVE
 * (operator 2026-07-08). A chosen activity category / restaurant food type
 * un-blurs its stop with the pick's label; selecting a theme preset reveals
 * the preset's name on both stops; "surprise me" stays sealed. Mystery-safe:
 * only taxon labels ever surface — never a venue.
 */
import { test, expect } from "@playwright/test";
import { setLanguage, stubApi } from "./helpers";

const TAXONOMY = {
  occasions: [],
  themes: [],
  activityCategories: ["adventure", "art"],
  foodTypes: ["italian", "japanese"],
  themedExperiences: [
    { theme_id: 9, name: "Artist's Evening", slug: "artists-evening", theme_tags: ["artsy"] },
  ],
};

test.describe("booking form · live 'Your evening' preview", () => {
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
    await page.goto("/book");
    await expect(page.getByTestId("mystery-timeline")).toBeVisible();
  });

  test("a category pick un-blurs its stop; surprise-me reseals it", async ({ page }) => {
    const timeline = page.getByTestId("mystery-timeline");
    // Default: one custom slot on "surprise me" → sealed.
    await expect(timeline).toContainText("Still a surprise");
    await expect(timeline).not.toContainText("Adventure");

    await page.getByTestId("slot-category").selectOption("adventure");
    await expect(timeline).toContainText("Adventure");
    await expect(timeline).not.toContainText("Still a surprise");

    // Add the restaurant slot and steer it too — second stop appears and fills.
    await page.getByTestId("add-slot-btn").click();
    await page.getByTestId("slot-category").nth(1).selectOption("italian");
    await expect(timeline).toContainText("Italian");

    // Back to surprise me → the stop reseals.
    await page.getByTestId("slot-category").first().selectOption("");
    await expect(timeline).not.toContainText("Adventure");
    await expect(timeline).toContainText("Still a surprise");
  });

  test("a theme pick reveals the preset name on both stops", async ({ page }) => {
    await page.getByTestId("booking-mode-theme").click();
    const timeline = page.getByTestId("mystery-timeline");
    // No preset chosen yet → both stops sealed.
    await expect(timeline).not.toContainText("Artist's Evening");

    await page.getByTestId("theme-preset-card").first().click();
    await expect(timeline.getByText("Artist's Evening")).toHaveCount(2);

    // Flipping back to custom returns to the slot-driven (sealed) preview.
    await page.getByTestId("booking-mode-custom").click();
    await expect(timeline).not.toContainText("Artist's Evening");
    await expect(timeline).toContainText("Still a surprise");
  });
});
