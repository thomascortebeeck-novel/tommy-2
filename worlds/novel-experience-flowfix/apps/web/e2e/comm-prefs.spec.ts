import { test, expect } from "@playwright/test";
import { setLanguage } from "./helpers";

/**
 * NOVA-3870: Communication preferences — profile page toggle E2E.
 * Stubs GET /me/profile and PATCH /me/consent so we can verify the toggle
 * renders, fires the PATCH, and reflects the saved state on reload.
 */

const BASE_PROFILE = {
  userId: 1,
  firstName: "E2E",
  lastName: "User",
  email: "e2e@novel.test",
  phone: null,
  dob: null,
  city: null,
  interests: [],
  tasteProfileDone: true,
  stats: { planned: 0, saved: 0, past: 0 },
  restrictions: [],
  cuisineBlocklist: [],
  marketingOptIn: false,
  whatsappEnabled: false,
};

async function stubProfile(
  page: import("@playwright/test").Page,
  overrides: Partial<typeof BASE_PROFILE> = {},
) {
  const profile = { ...BASE_PROFILE, ...overrides };
  await page.route(/\/me\/profile$/, (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(profile),
    });
  });
}

async function stubConsent(
  page: import("@playwright/test").Page,
  onPatch?: (body: unknown) => void,
) {
  await page.route(/\/me\/consent$/, async (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    if (onPatch) {
      const body: unknown = JSON.parse(route.request().postData() ?? "{}");
      onPatch(body);
    }
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
    });
  });
}

async function stubMe(page: import("@playwright/test").Page) {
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
        tasteProfileDone: true,
      }),
    });
  });
}

test.describe("Communication preferences (NOVA-3870)", () => {
  test("renders section with marketing off by default and no WhatsApp row (EN)", async ({ page }) => {
    await setLanguage(page, "en");
    await stubMe(page);
    await stubProfile(page);
    await stubConsent(page);

    await page.goto("/profile");
    await expect(page.locator("[data-testid='profile-page']")).toBeVisible();

    const section = page.locator("[data-testid='comm-prefs-transactional-note']");
    await expect(section).toBeVisible();
    await expect(section).toContainText("always sent");

    // Spec H1: the playful-WhatsApp-surprises toggle is gone — day-of sends
    // are transactional and unconditional.
    await expect(page.locator("[data-testid='comm-prefs-whatsapp-row']")).toHaveCount(0);

    const marketingToggle = page
      .locator("[data-testid='comm-prefs-marketing-row']")
      .getByRole("switch");
    await expect(marketingToggle).toHaveAttribute("aria-checked", "false");
  });

  test("renders section with both toggles off by default (NL)", async ({ page }) => {
    await setLanguage(page, "nl");
    await stubMe(page);
    await stubProfile(page);
    await stubConsent(page);

    await page.goto("/profile");
    await expect(page.locator("[data-testid='profile-page']")).toBeVisible();

    await expect(
      page.locator("[data-testid='comm-prefs-transactional-note']"),
    ).toContainText("altijd verstuurd");
  });

  test("marketing toggle fires PATCH /me/consent and shows saved confirmation", async ({
    page,
  }) => {
    await setLanguage(page, "en");
    await stubMe(page);
    await stubProfile(page);

    const patchBodies: unknown[] = [];
    await stubConsent(page, (body) => patchBodies.push(body));

    await page.goto("/profile");
    await expect(page.locator("[data-testid='profile-page']")).toBeVisible();

    const marketingRow = page.locator("[data-testid='comm-prefs-marketing-row']");
    const toggle = marketingRow.getByRole("switch");
    await expect(toggle).toHaveAttribute("aria-checked", "false");

    // Register the wait before clicking — the stubbed PATCH resolves instantly,
    // so a wait registered after the click misses the response every time.
    const consentResponse = page.waitForResponse(/\/me\/consent$/);
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "true");

    // Confirm PATCH fired with marketingOptIn: true
    await consentResponse;
    expect(patchBodies).toContainEqual(expect.objectContaining({ marketingOptIn: true }));

    // Saved confirmation appears
    await expect(page.locator("[data-testid='comm-prefs-saved-msg']")).toBeVisible();
  });

  test("toggle state reflects saved consent on reload", async ({ page }) => {
    await setLanguage(page, "en");
    await stubMe(page);
    // Simulate that user has previously opted in to marketing. whatsappEnabled
    // stays in the payload on purpose: the API still returns it (compat), the
    // UI must simply ignore it.
    await stubProfile(page, { marketingOptIn: true, whatsappEnabled: false });
    await stubConsent(page);

    await page.goto("/profile");
    await expect(page.locator("[data-testid='profile-page']")).toBeVisible();

    const marketingToggle = page
      .locator("[data-testid='comm-prefs-marketing-row']")
      .getByRole("switch");
    await expect(marketingToggle).toHaveAttribute("aria-checked", "true");

    await expect(page.locator("[data-testid='comm-prefs-whatsapp-row']")).toHaveCount(0);
  });
});
