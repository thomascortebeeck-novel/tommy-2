/**
 * Profile page happy-path tests (NOVA-3859, overhauled for spec G3 2026-07-23).
 * Stubs GET /me/profile + /me/purchases so the page renders without a live API.
 * G3 contract: stats/referral/interests/Woonplaats/points are GONE; avatar,
 * archetype badge, quiz-redo link, 4 Profielsterkte step chips, purchase
 * history and legal links are IN.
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
  avatarUrl: null,
  tasteProfileDone: true,
  stats: { planned: 2, saved: 0, past: 3 },
  restrictions: ["heights"],
  cuisineBlocklist: ["gluten"],
};

const PURCHASES_STUB = {
  purchases: [
    {
      kind: "voucher",
      label: "GIFT-AAAA-BBBB",
      amountEur: "49.99",
      status: "paid",
      bookingId: null,
      createdAt: "2026-07-20T10:00:00Z",
    },
  ],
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
  // TasteSection: axes → archetype badge (heady_sensory − handson_spectator
  // = 1.5 → cultuurvos) + the scale editor.
  await page.route(/\/me\/taste-profile/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        axis_active_calm: 0.5,
        axis_handson_spectator: -0.5,
        axis_novelty_comfort: 0,
        axis_heady_sensory: 1,
        axis_lively_intimate: -1,
      }),
    });
  });
  await page.route(/\/me\/purchases/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(PURCHASES_STUB),
    });
  });
  // PATCH endpoints — acknowledge silently
  await page.route(/\/me(\/restrictions)?$/, async (route) => {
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

  test("removed sections stay removed: stats, referral, interests, loyalty", async ({ page }) => {
    await expect(page.getByTestId("profile-stats")).toHaveCount(0);
    await expect(page.getByTestId("referral-row")).toHaveCount(0);
    await expect(page.getByTestId("interest-suggestions")).toHaveCount(0);
    await expect(page.getByTestId("loyalty-widget")).toHaveCount(0);
  });

  test("avatar upload affordance present (initials fallback + file input)", async ({ page }) => {
    await expect(page.getByTestId("avatar-input")).toBeAttached();
    // No avatarUrl in the stub → the img must not render.
    await expect(page.getByTestId("profile-avatar-img")).toHaveCount(0);
  });

  test("taste section shows archetype badge + retake-quiz link", async ({ page }) => {
    await expect(page.getByTestId("taste-archetype")).toBeVisible();
    await expect(page.getByTestId("redo-quiz-link")).toHaveAttribute(
      "href",
      "/onboarding?step=taste-redo",
    );
  });

  test("save restrictions button present", async ({ page }) => {
    await expect(page.getByTestId("save-restrictions-btn")).toBeVisible();
  });

  test("Profielsterkte: bar + four actionable step chips", async ({ page }) => {
    const bar = page.getByTestId("completeness-bar");
    await expect(bar).toBeVisible();
    // taste ✓ + phone ✓ + restrictions ✓, photo missing → 75.
    await expect(bar).toHaveAttribute("aria-valuenow", "75");
    const steps = page.getByTestId("completeness-steps");
    await expect(steps.getByTestId("step-photo")).toHaveAttribute("href", "#profile-header");
    await expect(steps.getByTestId("step-taste")).toContainText("✓");
    await expect(steps.getByTestId("step-restrictions")).toContainText("✓");
    await expect(steps.getByTestId("step-phone")).toContainText("✓");
  });

  test("purchase history lists the stubbed voucher", async ({ page }) => {
    const list = page.getByTestId("purchases-list");
    await expect(list).toBeVisible();
    await expect(list).toContainText("GIFT-AAAA-BBBB");
    await expect(list).toContainText("€49.99");
  });

  test("legal links: terms, FAQ, contact mailto", async ({ page }) => {
    const legal = page.getByTestId("legal-links");
    await expect(legal.getByRole("link", { name: /terms/i })).toHaveAttribute("href", "/terms");
    await expect(legal.getByRole("link", { name: /frequently asked/i })).toHaveAttribute(
      "href",
      "/#faq",
    );
    await expect(legal.getByRole("link", { name: /contact/i })).toHaveAttribute(
      "href",
      "mailto:hello@novel-experience.com",
    );
  });

  test("edit profile opens form — and has no Woonplaats field", async ({ page }) => {
    await page.getByRole("button", { name: /Edit/i }).click();
    await expect(page.getByRole("button", { name: /Save changes/i })).toBeVisible();
    await expect(page.getByText("Home city")).toHaveCount(0);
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

  test("NL: aankoopgeschiedenis + quiz-redo copy", async ({ page }) => {
    await expect(page.getByText("Aankoopgeschiedenis")).toBeVisible();
    await expect(page.getByText("Doe de quiz opnieuw")).toBeVisible();
  });

  test("NL restrictions groups visible incl. the 2026-07-23 additions", async ({ page }) => {
    await expect(page.getByText("Angst & fobieën")).toBeVisible();
    await expect(page.getByText("Fysieke behoeften")).toBeVisible();
    await expect(page.getByText("Voeding & dieet")).toBeVisible();
    await expect(page.getByRole("button", { name: "Zwangerschap" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Geen alcohol" })).toBeVisible();
  });
});
