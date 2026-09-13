import { test, expect } from "@playwright/test";
import { seedCookieConsent, setLanguage, stubApi } from "./helpers";

/**
 * Mandatory onboarding gate: a signed-in user who has NOT finished onboarding
 * (GET /me → tasteProfileDone=false) is redirected to /onboarding from every
 * platform surface — the marketing "/", /browse and /profile — so onboarding is
 * always completed before the app is reachable. A finished user instead reaches
 * the app ("/" → /home; /browse renders).
 *
 * Registered AFTER stubApi so this /me stub takes precedence (Playwright matches
 * routes in reverse registration order).
 */
async function stubMe(page: Parameters<typeof stubApi>[0], tasteProfileDone: boolean): Promise<void> {
  await page.route(/\/me$/, (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        uid: "e2e-user",
        userId: 1,
        email: "e2e@novel.test",
        name: "E2E",
        language: "en",
        tasteProfileDone,
        termsAccepted: true,
      }),
    });
  });
}

test.describe("mandatory onboarding gate", () => {
  test("un-onboarded user is redirected to /onboarding from /, /browse and /profile", async ({ page }) => {
    await setLanguage(page, "en");
    await seedCookieConsent(page);
    await stubApi(page);
    await stubMe(page, false);

    for (const path of ["/", "/browse", "/profile"]) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/onboarding/);
    }
  });

  test("finished user reaches the app: / redirects to /home, /browse renders", async ({ page }) => {
    await setLanguage(page, "en");
    await seedCookieConsent(page);
    await stubApi(page);
    await stubMe(page, true);

    await page.goto("/");
    await expect(page).toHaveURL(/\/home/);

    await page.goto("/browse");
    await expect(page).toHaveURL(/\/browse$/);
  });
});
