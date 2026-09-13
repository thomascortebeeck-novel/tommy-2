import { test, expect } from "@playwright/test";
import { setLanguage, startSignedOut } from "./helpers";

/**
 * Consent data model smoke tests (NOVA-3866).
 *
 * The full consent UI (T&C checkbox + marketing opt-in toggle at signup and in
 * the profile) is wired in a follow-up ticket. These guards verify the sign-in
 * page — the entry point for consent capture at account creation — renders
 * correctly in both languages and does not emit unexpected console errors.
 */
test.describe("consent — sign-in entry point (NOVA-3866)", () => {
  test("sign-in page renders in EN without critical console errors", async ({ page }) => {
    const criticalErrors: string[] = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") {
        const text = msg.text();
        // Firebase errors are expected in the E2E environment (no real config),
        // and so are refused fetches to the API origin (no API server in CI —
        // "Failed to load resource: net::ERR_CONNECTION_REFUSED").
        if (
          !text.includes("Firebase") &&
          !text.includes("auth/") &&
          !text.includes("VITE_FIREBASE") &&
          !text.includes("ERR_CONNECTION_REFUSED") &&
          !text.includes("Failed to load resource")
        ) {
          criticalErrors.push(text);
        }
      }
    });

    await startSignedOut(page);
    await setLanguage(page, "en");
    await page.goto("/sign-in");
    await expect(page.getByRole("heading").first()).toBeVisible();
    expect(criticalErrors).toHaveLength(0);
  });

  test("sign-in page renders in NL", async ({ page }) => {
    await startSignedOut(page);
    await setLanguage(page, "nl");
    await page.goto("/sign-in");
    await expect(page.getByRole("heading").first()).toBeVisible();
  });
});
