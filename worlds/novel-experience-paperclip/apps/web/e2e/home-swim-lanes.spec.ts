/**
 * NOVA-3858 (revised 2026-07-08, taxon discovery): Home discovery lanes E2E.
 *
 * Discovery mirrors the BOOKING vocabularies — theme presets, activity
 * categories, restaurant food types. Venue-level rows are mystery-safe (no
 * names), so cards aggregate per taxon. These tests pin the invariants: one
 * card per taxon, no duplicate slugs/URLs, and venue names never leak.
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
      price_tier: 2,
      price_band: "€€",
      duration_min: 120,
      indoor_outdoor: "indoor",
      accessibility_flags: ["wheelchair"],
      theme_tags: ["artsy", "cozy"],
      categories: ["art", "creative"],
      distance_km: 1.2,
    },
    {
      entityType: "activity",
      activity_id: 2,
      venue_key: "a_climb",
      name: "Bouldering Night",
      price_tier: 3,
      price_band: "€€€",
      duration_min: 90,
      indoor_outdoor: "indoor",
      accessibility_flags: [],
      theme_tags: ["adventurous"],
      categories: ["adventure", "creative"],
      distance_km: 3.4,
    },
    {
      entityType: "restaurant",
      restaurant_id: 1,
      venue_key: "r_bistro",
      name: "Bistro Het Zuid",
      price_tier: 3,
      price_band: "€€€",
      theme_tags: ["foodie", "cozy"],
      food_types: ["belgian", "french"],
      distance_km: 2.1,
    },
    {
      entityType: "restaurant",
      restaurant_id: 2,
      venue_key: "r_sushi",
      name: "Omakase Antwerpen",
      price_tier: 4,
      price_band: "€€€€",
      theme_tags: ["foodie"],
      food_types: ["japanese"],
      distance_km: 1.8,
    },
    {
      entityType: "themed",
      theme_id: 9,
      name: "Artist's Evening",
      slug: "artists-evening",
      price_tier: "themed",
      theme_tags: ["artsy", "cozy"],
      distance_km: null,
    },
  ],
};

const BOOKINGS_STUB: unknown[] = [];

async function stubHome(page: import("@playwright/test").Page): Promise<void> {
  // Stub GET /bookings (home page fetches booking history)
  await page.route(/\/bookings$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(BOOKINGS_STUB),
    });
  });

  // Stub GET /browse (discovery lane data). The /browse PAGE navigation is a
  // GET to the same path — without the document guard this stub fulfills the
  // navigation itself with JSON and the app never mounts (#root empty).
  await page.route("**/browse*", async (route) => {
    const req = route.request();
    if (req.method() !== "GET" || req.resourceType() === "document") return route.fallback();
    if (route.request().url().includes("taxonomy")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          occasions: [],
          themes: ["artsy", "cozy", "foodie", "adventurous", "nightlife"],
          activityCategories: ["adventure", "art", "creative"],
          foodTypes: ["belgian", "french", "japanese"],
          themedExperiences: [
            { theme_id: 9, name: "Artist's Evening", slug: "artists-evening", theme_tags: ["artsy"] },
          ],
        }),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(BROWSE_STUB),
    });
  });
}

test.describe("Home dashboard + browse lanes (revised 2026-07-22)", () => {
  test.beforeEach(async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page);
    await stubHome(page);
  });

  test("dashboard: no discovery lanes on /home; suggestions lane when nothing is planned", async ({ page }) => {
    await page.goto("/home");
    await waitForRender(page);
    await expect(page.getByTestId("home-suggestions-lane")).toBeVisible();
    await expect(page.getByTestId("home-lanes")).toHaveCount(0);
    await expect(page.getByTestId("lane-categories")).toHaveCount(0);
    await expect(page.getByTestId("home-gift-cta")).toBeVisible();
    // Mystery invariant: venue names never leak into the dashboard.
    await expect(page.locator("body")).not.toContainText("Candlelight Paint & Sip");
  });

  test("dashboard: upcoming hero with day countdown replaces suggestions", async ({ page }) => {
    const future = new Date();
    future.setDate(future.getDate() + 5);
    const date = future.toISOString().slice(0, 10);
    await page.route(/\/bookings$/, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          { id: 7, type: "multi", status: "confirmed", date, groupSize: 2, rating: null },
        ]),
      });
    });
    await page.goto("/home");
    await waitForRender(page);
    const hero = page.getByTestId("upcoming-hero");
    await expect(hero).toBeVisible();
    await expect(hero).toHaveAttribute("href", "/bookings/7");
    await expect(page.getByTestId("hero-countdown")).toContainText("5");
    await expect(page.getByTestId("home-suggestions")).toHaveCount(0);
  });

  test("browse lanes: ONE card per taxon — no duplicate slugs, no duplicate URLs", async ({ page }) => {
    await page.goto("/browse");
    await waitForRender(page);
    const lane = page.getByTestId("browse-section-categories");
    const slugs = await lane.getByTestId("discovery-card").evaluateAll((els) =>
      els.map((el) => el.getAttribute("data-slug")),
    );
    expect(new Set(slugs).size).toBe(slugs.length);
    const hrefs = await lane.getByTestId("discovery-card-link").evaluateAll((els) =>
      els.map((el) => el.getAttribute("href")),
    );
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  test("browse lanes: cards ordered by how much hides underneath, then alphabetically", async ({ page }) => {
    await page.goto("/browse");
    await waitForRender(page);
    const slugs = await page
      .getByTestId("browse-section-categories")
      .getByTestId("discovery-card")
      .evaluateAll((els) => els.map((el) => el.getAttribute("data-slug")));
    // creative backs 2 venues; adventure/art 1 each (alphabetical tiebreak).
    expect(slugs).toEqual(["creative", "adventure", "art"]);
  });

  test("browse lanes: cards deep-link to their taxon pages; venue names never leak", async ({ page }) => {
    await page.goto("/browse");
    await waitForRender(page);
    const link = page
      .getByTestId("browse-section-categories")
      .locator('[data-testid="discovery-card-link"][data-slug="adventure"]');
    await expect(link).toHaveAttribute("href", "/browse/category/adventure");
    await expect(page.locator("body")).not.toContainText("Bistro Het Zuid");
    await expect(page.locator("body")).not.toContainText("Omakase Antwerpen");
  });

  test("browse lane titles are localised (NL)", async ({ page }) => {
    await setLanguage(page, "nl");
    await page.goto("/browse");
    await waitForRender(page);
    await expect(
      page.getByTestId("browse-section-categories").getByRole("heading", { name: "Activiteiten" }),
    ).toBeVisible();
    await expect(
      page.getByTestId("browse-section-cuisines").getByRole("heading", { name: "Restaurants" }),
    ).toBeVisible();
  });
});
