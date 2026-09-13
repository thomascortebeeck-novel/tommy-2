/**
 * Profile page happy-path tests (NOVA-3859).
 * Stubs GET /me/profile so the page renders without a live API.
 */
import { test, expect } from "@playwright/test";
import { setLanguage, stubApi } from "./helpers";

const PROFILE_STUB = {
  userId: 1,
  firstName: "Lotte",
  lastName: "Janssen",
  email: "lotte@novel.test",
  phone: "+32 123 456 789",
  dob: "1992-06-15",
  city: "Antwerpen",
  interests: ["cooking", "art"],
  tasteProfileDone: true,
  stats: { planned: 2, saved: 0, past: 3 },
  restrictions: ["heights"],
  cuisineBlocklist: ["gluten"],
};

async function stubProfile(page: import("@playwright/test").Page) {
  await page.route(/\/me\/profile/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(PROFILE_STUB),
    });
  });
  // PATCH endpoints — acknowledge silently
  await page.route(/\/me(\/restrictions|\/interests)?$/, async (route) => {
    if (route.request().method() === "PATCH") {
      return route.fulfill({ status: 200, contentType: "application/json", body: `{"ok":true}` });
    }
    return route.fallback();
  });
}

test.describe("Profile page — EN", () => {
  test.beforeEach(async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page);
    await stubProfile(page);
    await page.goto("/profile");
    await expect(page.getByTestId("profile-page")).toBeVisible();
  });

  test("renders page heading", async ({ page }) => {
    await expect(
      page.getByRole("heading", { name: /Your Experience Profile/i }),
    ).toBeVisible();
  });

  test("shows display name and email", async ({ page }) => {
    const name = page.getByTestId("profile-display-name");
    await expect(name).toContainText("Lotte Janssen");
    await expect(page.getByText("lotte@novel.test")).toBeVisible();
  });

  test("shows booking stats", async ({ page }) => {
    const stats = page.getByTestId("profile-stats");
    await expect(stats).toContainText("2"); // planned
    await expect(stats).toContainText("3"); // past
  });

  test("shows referral row with copy button", async ({ page }) => {
    await expect(page.getByTestId("referral-row")).toBeVisible();
    await expect(
      page.getByTestId("referral-copy-btn"),
    ).toBeVisible();
  });

  test("shows interest suggestions", async ({ page }) => {
    const suggestions = page.getByTestId("interest-suggestions");
    await expect(suggestions).toBeVisible();
    // "cooking" and "art" are already selected so should NOT be in suggestions
    await expect(suggestions.getByText("Cooking")).toHaveCount(0);
    // Other suggestions should be present
    await expect(suggestions.getByText(/Music|Theatre|Sport/i).first()).toBeVisible();
  });

  test("selected interests rendered as active chips", async ({ page }) => {
    const selected = page.getByTestId("selected-interests");
    await expect(selected).toBeVisible();
    await expect(selected.getByText(/Cooking/i)).toBeVisible();
    await expect(selected.getByText(/Art/i)).toBeVisible();
  });

  test("save restrictions button present", async ({ page }) => {
    await expect(page.getByTestId("save-restrictions-btn")).toBeVisible();
  });

  test("completeness progress bar rendered", async ({ page }) => {
    const bar = page.getByTestId("completeness-bar");
    await expect(bar).toBeVisible();
    const valuenow = await bar.getAttribute("aria-valuenow");
    expect(Number(valuenow)).toBeGreaterThan(0);
  });

  test("loyalty widget rendered", async ({ page }) => {
    await expect(page.getByTestId("loyalty-widget")).toBeVisible();
    // 3 past × 100 + 2 planned × 50 = 400
    await expect(page.getByTestId("loyalty-widget")).toContainText("400");
  });

  test("edit profile opens form", async ({ page }) => {
    await page.getByRole("button", { name: /Edit/i }).click();
    await expect(page.getByRole("button", { name: /Save changes/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Cancel/i })).toBeVisible();
  });

  test("cancel edit closes form", async ({ page }) => {
    await page.getByRole("button", { name: /Edit/i }).click();
    await page.getByRole("button", { name: /Cancel/i }).click();
    await expect(page.getByRole("button", { name: /Edit/i })).toBeVisible();
  });
});

test.describe("Profile page — NL", () => {
  test.beforeEach(async ({ page }) => {
    await setLanguage(page, "nl");
    await stubApi(page);
    await stubProfile(page);
    await page.goto("/profile");
    await expect(page.getByTestId("profile-page")).toBeVisible();
  });

  test("renders NL heading", async ({ page }) => {
    await expect(
      page.getByRole("heading", { name: /Jouw ervaringsprofiel/i }),
    ).toBeVisible();
  });

  test("NL referral section title", async ({ page }) => {
    await expect(page.getByText("Vertel het een vriend")).toBeVisible();
  });

  test("NL restrictions groups visible", async ({ page }) => {
    await expect(page.getByText("Angst & fobieën")).toBeVisible();
    await expect(page.getByText("Fysieke behoeften")).toBeVisible();
    await expect(page.getByText("Voeding & dieet")).toBeVisible();
  });
});
