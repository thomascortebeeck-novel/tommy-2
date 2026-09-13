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

  // Stub GET /browse (discovery lane data)
  await page.route("**/browse*", async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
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

test.describe("Home discovery lanes (NOVA-3858)", () => {
  test("renders the three taxon lanes in English", async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page);
    await stubHome(page);
    await page.goto("/home");
    await waitForRender(page);

    await expect(page.getByTestId("home-lanes")).toBeVisible();
    await expect(
      page.getByTestId("lane-themes").getByRole("heading", { name: "Theme nights" })
    ).toBeVisible();
    await expect(
      page.getByTestId("lane-categories").getByRole("heading", { name: "Activities by category" })
    ).toBeVisible();
    await expect(
      page.getByTestId("lane-cuisines").getByRole("heading", { name: "Restaurants by cuisine" })
    ).toBeVisible();
  });

  test("ONE card per taxon — no duplicate slugs, no duplicate URLs", async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page);
    await stubHome(page);
    await page.goto("/home");
    await waitForRender(page);

    // Stub carries art+creative / adventure+creative activities → 3 category
    // cards; belgian+french / japanese restaurants → 3 cuisine cards; 1 preset.
    // Every one of them renders through the SAME DiscoveryCard component.
    await expect(page.locator('[data-testid="discovery-card"][data-kind="theme"]')).toHaveCount(1);
    await expect(page.getByTestId("discovery-card")).toHaveCount(7);

    const slugs = await page
      .getByTestId("discovery-card")
      .evaluateAll((els) => els.map((el) => `${el.getAttribute("data-kind")}:${el.getAttribute("data-slug")}`));
    expect(new Set(slugs).size, "every card is a distinct taxon").toBe(slugs.length);

    const hrefs = await page
      .getByTestId("discovery-card-link")
      .evaluateAll((els) => els.map((el) => el.getAttribute("href")));
    expect(new Set(hrefs).size, "no two cards share a link").toBe(hrefs.length);
  });

  test("cards are ordered by how much hides underneath, then alphabetically", async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page);
    await stubHome(page);
    await page.goto("/home");
    await waitForRender(page);

    // "creative" carries 2 activities → first; adventure/art (1 each) follow alphabetically.
    const categoryCards = page.getByTestId("lane-categories").getByTestId("discovery-card");
    await expect(categoryCards.nth(0)).toHaveAttribute("data-slug", "creative");
    await expect(categoryCards.nth(1)).toHaveAttribute("data-slug", "adventure");
    await expect(categoryCards.nth(2)).toHaveAttribute("data-slug", "art");
  });

  test("cards deep-link to their taxon pages", async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page);
    await stubHome(page);
    await page.goto("/home");
    await waitForRender(page);

    await expect(
      page.locator('[data-testid="discovery-card-link"][data-slug="adventure"]')
    ).toHaveAttribute("href", "/browse/category/adventure");
    await expect(
      page.locator('[data-testid="discovery-card-link"][data-slug="japanese"]')
    ).toHaveAttribute("href", "/browse/food_type/japanese");
    await expect(
      page.locator('[data-testid="discovery-card-link"][data-kind="theme"]')
    ).toHaveAttribute("href", "/browse/theme/artists-evening");
  });

  test("lane titles and card labels are localised (NL)", async ({ page }) => {
    await setLanguage(page, "nl");
    await stubApi(page);
    await stubHome(page);
    await page.goto("/home");
    await waitForRender(page);

    await expect(
      page.getByTestId("lane-categories").getByRole("heading", { name: "Activiteiten per categorie" })
    ).toBeVisible();
    await expect(page.getByTestId("lane-categories").getByText("Avontuur")).toBeVisible();
    await expect(page.getByTestId("lane-cuisines").getByText("Japans")).toBeVisible();
  });

  test("venue names from the catalog never leak onto the home page", async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page);
    await stubHome(page);
    await page.goto("/home");
    await waitForRender(page);

    await expect(page.getByTestId("lane-themes")).toBeVisible();
    for (const name of ["Candlelight Paint & Sip", "Bistro Het Zuid", "Omakase Antwerpen"]) {
      await expect(page.getByText(name)).toHaveCount(0);
    }
  });
});
