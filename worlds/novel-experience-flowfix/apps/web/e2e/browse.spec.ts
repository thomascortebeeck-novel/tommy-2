import { test, expect } from "@playwright/test";
import { gotoBrowse, setLanguage, stubApi, type Lang } from "./helpers";

const LANGS: Lang[] = ["nl", "en"];

/**
 * Browse page smoke tests (NOVA-3863).
 * The API stub in gotoBrowse intercepts GET /browse; these tests confirm the
 * page mounts, the grid renders, and guests can browse without signing in.
 */

test.describe("browse page — renders grid for authenticated user", () => {
  for (const lang of LANGS) {
    test(`browse grid is visible (${lang})`, async ({ page }) => {
      await gotoBrowse(page, lang);
      await expect(page.locator("[data-testid='browse-grid']")).toBeVisible();
    });
  }
});

test.describe("browse page — public access (IA spec 2026-07-04)", () => {
  test("renders for guests without auth — no redirect", async ({ page }) => {
    await setLanguage(page, "en");
    // Do NOT call stubApi — /me returns 401; /browse is a public discovery hub
    // (no ProtectedRoute/OnboardingGuard), so the page must still render.
    await page.route(/\/me$/, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({ status: 401, contentType: "application/json", body: `{"error":"unauthorized"}` });
    });
    await page.route(/\/browse(\?.*)?$/, async (route) => {
      const req = route.request();
      if (req.method() !== "GET" || req.resourceType() === "document") return route.fallback();
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          results: [
            { entityType: "activity", activity_id: 1, price_tier: 2, theme_tags: ["artsy"], categories: ["art"], distance_km: 1.2 },
          ],
        }),
      });
    });
    await page.goto("/browse");
    await expect(page.locator("[data-testid='browse-grid']")).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/browse");
  });
});

test.describe("browse page — filter rail (operator 2026-07-23)", () => {
  test("no € budget chips; themes stay visible under the Activities chip", async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page);

    // Stub the /browse data fetch (never the /browse document navigation itself)
    await page.route(/\/browse(\?.*)?$/, async (route) => {
      const req = route.request();
      if (req.method() !== "GET" || req.resourceType() === "document") return route.fallback();
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          results: [
            { entityType: "activity", activity_id: 1, price_tier: 2, theme_tags: ["artsy"], categories: ["art"], distance_km: 1.2 },
            { entityType: "themed", theme_id: 9, name: "Artist's Evening", slug: "artists-evening", price_tier: "themed", theme_tags: ["artsy"] },
          ],
        }),
      });
    });

    await page.goto("/browse");
    await page.locator("[data-testid='browse-grid']").waitFor({ state: "visible" });
    await expect(page.locator("[data-testid='browse-filter-budget']")).toHaveCount(0);
    // Themed evenings contain an activity → the Themes lane survives the kind filter.
    await page.getByRole("button", { name: "Activities" }).click();
    await expect(page.locator("[data-testid='browse-section-themes']")).toBeVisible();
    await expect(page.locator("[data-testid='browse-section-cuisines']")).toHaveCount(0);
  });
});
