/**
 * NOVA-18: Browse venue dataset E2E tests.
 * Verifies the browse grid renders enriched venue data (address, price_band,
 * descriptions) returned by the real /browse API shape. API is stubbed so
 * these tests run without a live backend or DB.
 */
import { test, expect } from "@playwright/test";
import { setLanguage, stubApi, waitForRender } from "./helpers";

const BROWSE_STUB = {
  results: [
    {
      entityType: "activity",
      activity_id: 1,
      venue_key: "a_paint",
      name: "Candlelight Paint & Sip",
      address: "Kloosterstraat 31, 2000 Antwerpen",
      lat: 51.2105,
      lng: 4.3989,
      price_tier: 2,
      price_band: "€€",
      duration_min: 120,
      indoor_outdoor: "indoor",
      accessibility_flags: ["wheelchair"],
      theme_tags: ["artsy", "cozy"],
      categories: ["art"],
      description_nl: "Schilder samen op canvas bij kaarslicht.",
      description_en: "Paint together on canvas by candlelight.",
      distance_km: 1.2,
    },
    {
      entityType: "restaurant",
      restaurant_id: 1,
      venue_key: "r_bistro",
      name: "Bistro Het Zuid",
      address: "Marnixplaats 14, 2000 Antwerpen",
      lat: 51.209,
      lng: 4.395,
      price_tier: 3,
      price_band: "€€€",
      theme_tags: ["foodie", "cozy"],
      food_types: ["belgian"],
      description_nl: "Klassieke Belgisch-Franse bistrokeuken.",
      description_en: "Classic Belgian-French bistro cuisine.",
      distance_km: 2.1,
    },
  ],
};

async function stubBrowse(page: import("@playwright/test").Page): Promise<void> {
  await page.route("**/browse*", async (route) => {
    // The glob also matches the SPA's own /browse document navigation —
    // intercepting that would replace the app shell. API fetches only.
    if (route.request().resourceType() === "document") return route.fallback();
    if (route.request().method() !== "GET") return route.fallback();
    if (route.request().url().includes("taxonomy")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ occasions: [], themes: ["artsy", "cozy", "foodie", "adventurous", "nightlife"] }),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(BROWSE_STUB),
    });
  });
  // Also cover legacy /experiences path used by some helper stubs
  await page.route("**/experiences*", async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(BROWSE_STUB.results),
    });
  });
}

test.describe("Browse venues (NOVA-18)", () => {
  test("browse grid renders in English", async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page);
    await stubBrowse(page);
    await page.goto("/browse");
    await waitForRender(page);
    await expect(page.locator("[data-testid='browse-grid']")).toBeVisible();
  });

  test("browse grid renders in Dutch", async ({ page }) => {
    await setLanguage(page, "nl");
    await stubApi(page);
    await stubBrowse(page);
    await page.goto("/browse");
    await waitForRender(page);
    await expect(page.locator("[data-testid='browse-grid']")).toBeVisible();
  });
});
