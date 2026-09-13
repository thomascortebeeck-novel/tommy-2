import { test, expect, type Page } from "@playwright/test";
import { setLanguage, waitForRender, seedCookieConsent } from "./helpers";

/**
 * Profile taste-scale editor E2E (NOVA-3864, /quiz retake page removed
 * 2026-07-07). The 5 onboarding axes are edited inline on /profile:
 * GET /me/taste-profile pre-fills the scales, saving PATCHes axes-only.
 */

const ME_DONE = {
  uid: "e2e-user",
  userId: 1,
  email: "e2e@novel.test",
  name: "E2E",
  language: "en",
  tasteProfileDone: true,
};

const EXISTING_PROFILE = {
  axis_active_calm: 0.5,
  axis_handson_spectator: -0.5,
  axis_novelty_comfort: 0,
  axis_heady_sensory: 0,
  axis_lively_intimate: 0,
  category_vector: { food: 0.7, art: 0.5 },
  preferred_occasion: null,
  preferred_theme_tags: ["foodie"],
};

async function stubProfileApi(page: Page) {
  // The fixed cookie banner overlays the bottom of the page — pre-accept it so
  // save clicks are never intercepted.
  await seedCookieConsent(page);

  await page.route(/\/me\/profile$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        userId: 1,
        firstName: "E2E",
        lastName: "User",
        email: "e2e@novel.test",
        phone: "+32476000000",
        dob: null,
        city: "Antwerpen",
        interests: ["food"],
        tasteProfileDone: true,
        stats: { planned: 1, saved: 0, past: 2 },
        restrictions: [],
        cuisineBlocklist: [],
        marketingOptIn: false,
        whatsappEnabled: true,
      }),
    });
  });

  // Stub GET /me (exact endpoint — not /me/taste-profile)
  await page.route(/\/me$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(ME_DONE),
    });
  });

  // Stub GET and PATCH /me/taste-profile
  await page.route(/\/me\/taste-profile/, async (route) => {
    const method = route.request().method();
    if (method === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(EXISTING_PROFILE),
      });
    }
    if (method === "PATCH") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true }),
      });
    }
    return route.fallback();
  });
}

test.describe("Profile taste-scale editor (NOVA-3864)", () => {
  test("profile shows the 5 scales pre-filled from GET /me/taste-profile", async ({ page }) => {
    await setLanguage(page, "en");
    await stubProfileApi(page);
    await page.goto("/profile");
    await waitForRender(page);

    const scales = page.getByTestId("taste-scales");
    await expect(scales).toBeVisible();
    // 5 axes × 5 positions.
    await expect(scales.getByRole("radio")).toHaveCount(25);
    // axis_active_calm = 0.5 → 4th position of the first axis checked.
    await expect(scales.getByRole("radio").nth(3)).toBeChecked();
  });

  test("adjusting a scale and saving PATCHes axes-only", async ({ page }) => {
    await setLanguage(page, "en");
    await stubProfileApi(page);
    await page.goto("/profile");
    await waitForRender(page);

    const scales = page.getByTestId("taste-scales");
    await expect(scales).toBeVisible();

    // Move the first axis to its leftmost position (-1). The radios are
    // visually hidden (sr-only) behind the drawn dots — force.
    await scales.getByRole("radio").first().check({ force: true });

    const patch = page.waitForRequest(
      (r) => r.url().includes("/me/taste-profile") && r.method() === "PATCH",
    );
    await page.getByTestId("save-taste-btn").click();

    const body = (await patch).postDataJSON() as { axes: Record<string, number> };
    expect(body).toEqual({
      axes: {
        active_calm: -1,
        handson_spectator: -0.5,
        novelty_comfort: 0,
        heady_sensory: 0,
        lively_intimate: 0,
      },
    });

    // "Saved" also appears as a stats label — scope to the editor.
    await expect(scales.getByText("Saved")).toBeVisible();
  });

  test("no quiz links remain on the profile page", async ({ page }) => {
    await setLanguage(page, "en");
    await stubProfileApi(page);
    await page.goto("/profile");
    await waitForRender(page);

    await expect(page.getByTestId("taste-scales")).toBeVisible();
    const quizLinks = await page.locator('a[href*="/quiz"]').count();
    expect(quizLinks).toBe(0);
  });

  test("NL copy: sectie en bewaarknop in het Nederlands", async ({ page }) => {
    await setLanguage(page, "nl");
    await stubProfileApi(page);
    await page.goto("/profile");
    await waitForRender(page);

    await expect(page.getByText("Jouw smaak", { exact: true })).toBeVisible();
    await expect(page.getByTestId("save-taste-btn")).toHaveText("Sla mijn smaak op");
  });
});
