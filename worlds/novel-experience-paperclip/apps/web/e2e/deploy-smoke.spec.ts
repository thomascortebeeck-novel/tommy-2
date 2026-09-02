import { test, expect } from "@playwright/test";
import { setLanguage, startSignedOut } from "./helpers";

/**
 * Deploy smoke tests (NOVA-284).
 *
 * Verifies the minimal happy path a deployment must satisfy: the app loads,
 * core routes respond, and key UI landmarks are present in both languages.
 * These run in CI on every PR and on every push to 'develop', acting as a
 * post-deploy sanity check for the Firebase Hosting / Cloud Run pipeline.
 */

test.describe("Deploy smoke — landing page", () => {
  test("renders the landing page and key sections (EN)", async ({ page }) => {
    await startSignedOut(page);
    await page.goto("/");
    await expect(page.locator("#root")).not.toBeEmpty();
    // The page title should reference 'novel?' (the brand wordmark)
    await expect(page).toHaveTitle(/novel/i);
    // Primary CTA is present (hero: "Plan my surprise" / "Plan mijn verrassing")
    await expect(
      page.getByRole("link", { name: /plan (my surprise|mijn verrassing)/i }).first()
    ).toBeVisible({ timeout: 10_000 });
  });

  test("renders the landing page and key sections (NL)", async ({ page }) => {
    // addInitScript-based language seed — a bare evaluate() on about:blank
    // throws SecurityError, and the app reads `novel-lang`, not i18nextLng.
    await startSignedOut(page);
    await setLanguage(page, "nl");
    await page.goto("/");
    await expect(page.locator("#root")).not.toBeEmpty();
    await expect(page).toHaveTitle(/novel/i);
  });
});

test.describe("Deploy smoke — sign-in route", () => {
  test("sign-in page is reachable (EN)", async ({ page }) => {
    await startSignedOut(page);
    await page.goto("/signin");
    await expect(page.locator("#root")).not.toBeEmpty();
    await expect(
      page.getByRole("heading", { name: /welcome back/i })
    ).toBeVisible({ timeout: 10_000 });
  });

  test("sign-in page is reachable (NL)", async ({ page }) => {
    await startSignedOut(page);
    await setLanguage(page, "nl");
    await page.goto("/signin");
    await expect(page.locator("#root")).not.toBeEmpty();
    await expect(
      page.getByRole("heading", { name: /welkom terug/i })
    ).toBeVisible({ timeout: 10_000 });
  });
});
