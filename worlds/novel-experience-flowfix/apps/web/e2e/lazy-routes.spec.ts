import { test, expect } from "@playwright/test";
import { setLanguage, startSignedOut, stubApi } from "./helpers";

/**
 * Route-level code splitting — NOVA-657.
 *
 * LandingPage is eagerly bundled (no lazy chunk waterfall for first-time
 * visitors). All other routes are React.lazy(). These tests verify:
 *   1. The landing route renders without a PageSkeleton / reload-error state.
 *   2. Lazy routes (SignIn, Browse) also load cleanly without chunk errors.
 */

test.describe("Landing page — eager bundle", () => {
  test("renders without a chunk-error reload pill (EN)", async ({ page }) => {
    await startSignedOut(page); // "/" redirects authed users to /home
    await setLanguage(page, "en");
    await page.goto("/");
    await expect(page.locator("#root")).not.toBeEmpty({ timeout: 10_000 });
    // Core CTA from LandingPage (hero + final CTA share the label — take the first)
    await expect(
      page.getByRole("link", { name: "Plan my surprise" }).first()
    ).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/tap to reload/i)).not.toBeVisible();
  });

  test("renders without a chunk-error reload pill (NL)", async ({ page }) => {
    await startSignedOut(page);
    await setLanguage(page, "nl");
    await page.goto("/");
    await expect(page.locator("#root")).not.toBeEmpty({ timeout: 10_000 });
    await expect(page.getByText(/tik om te herladen/i)).not.toBeVisible();
  });
});

test.describe("Non-landing routes — lazy chunks", () => {
  test("SignIn lazy-loads without errors (EN)", async ({ page }) => {
    await startSignedOut(page);
    await setLanguage(page, "en");
    await page.goto("/signin");
    await expect(page.locator("#root")).not.toBeEmpty({ timeout: 10_000 });
    await expect(
      page.getByRole("heading", { name: /welcome back/i })
    ).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/tap to reload/i)).not.toBeVisible();
  });

  test("Browse lazy-loads without errors after auth stub (EN)", async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page);
    // Intercept the experiences fetch so the page can settle without a DB.
    await page.route("**/experiences*", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([]),
      })
    );
    await page.goto("/browse");
    await expect(page.locator("#root")).not.toBeEmpty({ timeout: 10_000 });
    await expect(page.getByText(/tap to reload/i)).not.toBeVisible();
  });
});
