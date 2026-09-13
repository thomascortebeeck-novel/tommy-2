import { test, expect } from "@playwright/test";
import { setLanguage, stubApi } from "./helpers";

/**
 * Smoke tests for the Mystery-styled loading skeleton, empty, and error states
 * introduced in NOVA-251. These intercept the /browse API to deterministically
 * exercise each state without relying on network timing.
 */

test.describe("BrowsePage — loading / empty / error states", () => {
  test("shows the skeleton loader while the API is pending (EN)", async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page);

    // Intercept /browse and delay it so we can catch the loading state.
    await page.route("**/browse*", async (route) => {
      // The glob also matches the SPA's own /browse document navigation —
      // intercepting that would replace the app shell. API fetches only.
      if (route.request().resourceType() === "document") return route.fallback();
      // Never resolve — keeps the skeleton visible so we can assert on it.
      await new Promise<void>(() => undefined);
      await route.fallback();
    });

    await page.goto("/browse");

    // The skeleton must be visible before any data arrives.
    await expect(page.getByRole("status", { name: "Loading tonight's surprises…" })).toBeVisible();
  });

  test("shows the empty state when the API returns no results (EN)", async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page);

    await page.route("**/browse*", async (route) => {
      // The glob also matches the SPA's own /browse document navigation —
      // intercepting that would replace the app shell. API fetches only.
      if (route.request().resourceType() === "document") return route.fallback();
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ results: [] }),
      });
    });

    await page.goto("/browse");
    await expect(page.getByTestId("browse-empty")).toBeVisible();
    await expect(page.getByText("Nothing lined up yet")).toBeVisible();
    await expect(page.getByText(/check back Friday/i)).toBeVisible();
  });

  test("shows the empty state in NL", async ({ page }) => {
    await setLanguage(page, "nl");
    await stubApi(page);

    await page.route("**/browse*", async (route) => {
      // The glob also matches the SPA's own /browse document navigation —
      // intercepting that would replace the app shell. API fetches only.
      if (route.request().resourceType() === "document") return route.fallback();
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ results: [] }),
      });
    });

    await page.goto("/browse");
    await expect(page.getByText("Nog niets gepland")).toBeVisible();
    await expect(page.getByText(/kom vrijdag terug/i)).toBeVisible();
  });

  test("shows the error state with a retry button when the API fails (EN)", async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page);

    await page.route("**/browse*", async (route) => {
      // The glob also matches the SPA's own /browse document navigation —
      // intercepting that would replace the app shell. API fetches only.
      if (route.request().resourceType() === "document") return route.fallback();
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({ status: 500, body: "" });
    });

    await page.goto("/browse");
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  });

  test("error state shows in NL", async ({ page }) => {
    await setLanguage(page, "nl");
    await stubApi(page);

    await page.route("**/browse*", async (route) => {
      // The glob also matches the SPA's own /browse document navigation —
      // intercepting that would replace the app shell. API fetches only.
      if (route.request().resourceType() === "document") return route.fallback();
      if (route.request().method() !== "GET") return route.fallback();
      return route.fulfill({ status: 500, body: "" });
    });

    await page.goto("/browse");
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page.getByRole("button", { name: "Opnieuw proberen" })).toBeVisible();
  });
});
