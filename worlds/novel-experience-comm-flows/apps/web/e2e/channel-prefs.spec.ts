import { test, expect } from "@playwright/test";
import { stubApi, setLanguage } from "./helpers";

/**
 * NOVA-296: channel-prefs data model — E2E smoke test.
 * Stubs the /me endpoint to include future channel_prefs shape and verifies
 * the booking page still loads without regression.
 */

test.describe("channel prefs (NOVA-296) — booking page regression", () => {
  test("booking page loads in NL with stubbed channel prefs response", async ({
    page,
  }) => {
    await setLanguage(page, "nl");
    await stubApi(page);

    // Stub /me to include channel_prefs as the backend will return them
    await page.route("**/me", (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          user_id: 1,
          email: "test@example.com",
          language: "nl",
          channel_prefs: [
            { category: "day_of_reminder", opted_in: true },
            { category: "booking_confirmation", opted_in: true },
          ],
        }),
      });
    });

    await page.goto("/book");
    await expect(page.locator("#root")).not.toBeEmpty();
  });

  test("booking page loads in EN with channel prefs opted-out", async ({
    page,
  }) => {
    await setLanguage(page, "en");
    await stubApi(page);

    await page.route("**/me", (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          user_id: 2,
          email: "test@example.com",
          language: "en",
          channel_prefs: [
            { category: "day_of_reminder", opted_in: false },
          ],
        }),
      });
    });

    await page.goto("/book");
    await expect(page.locator("#root")).not.toBeEmpty();
  });
});
