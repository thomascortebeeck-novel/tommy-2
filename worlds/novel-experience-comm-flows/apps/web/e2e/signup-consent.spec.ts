import { test, expect } from "@playwright/test";
import { seedCookieConsent, setLanguage, stubApi, waitForRender } from "./helpers";

/**
 * Consent capture E2E tests (NOVA-3869).
 *
 * Two paths covered:
 *  1. Email/password signup: "Create account" is disabled until T&C accepted.
 *  2. Onboarding flow: "Finish" is disabled until T&C accepted (and a valid
 *     phone entered) on the consent step, and the POST /me/consent request
 *     (J8: POST stamps terms_accepted_at — the PATCH variant never did) fires
 *     with the correct marketingOptIn value when the user completes.
 */

test.describe("signup consent", () => {
  test.beforeEach(async ({ page }) => {
    // The cookie banner's fixed bottom overlay would intercept clicks on
    // controls near the bottom of the viewport — pre-accept essentials.
    await seedCookieConsent(page);
  });

  test("cannot finish email signup without accepting terms", async ({ page }) => {
    await setLanguage(page, "en");
    await page.goto("/signup");
    await waitForRender(page);

    // Fill in credentials.
    await page.fill('input[type="email"]', "test@example.com");
    await page.fill('input[type="password"]', "password123");

    // Submit button should be disabled before T&C is checked.
    const submitBtn = page.getByRole("button", { name: /Create account/i });
    await expect(submitBtn).toBeDisabled();

    // Accept T&C.
    await page.locator("#consent-terms").check();
    await expect(submitBtn).toBeEnabled();
  });

  test("cannot finish email signup without accepting terms — NL", async ({ page }) => {
    await setLanguage(page, "nl");
    await page.goto("/signup");
    await waitForRender(page);

    await page.fill('input[type="email"]', "test@example.com");
    await page.fill('input[type="password"]', "password123");

    const submitBtn = page.getByRole("button", { name: /Account aanmaken/i });
    await expect(submitBtn).toBeDisabled();

    await page.locator("#consent-terms").check();
    await expect(submitBtn).toBeEnabled();
  });

  test("consent persists: POST /me/consent called with terms + marketingOptIn=true", async ({
    page,
  }) => {
    await setLanguage(page, "en");
    await stubApi(page, { tasteProfileDone: false });

    // Capture the consent POST body (J8: POST /me/consent stamps terms_accepted_at).
    // Registered AFTER stubApi — the newest matching route handler wins.
    const consentRequests: unknown[] = [];
    await page.route(/\/me\/consent$/, async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      consentRequests.push(JSON.parse(route.request().postData() ?? "{}"));
      return route.fulfill({ status: 201, contentType: "application/json", body: `{"ok":true}` });
    });

    // Arrive at onboarding directly (simulates post-signup / Google sign-in path).
    await page.goto("/onboarding");
    await waitForRender(page);

    // Advance through all 5 scale steps using the "Next →" button.
    const nextBtn = page.getByRole("button", { name: /Next/i });
    for (let i = 0; i < 5; i++) {
      await expect(nextBtn).toBeVisible();
      await nextBtn.click();
    }

    // Consent step should now be visible.
    await expect(page.getByTestId("consent-checkboxes")).toBeVisible();

    // Finish button disabled until terms accepted AND a valid phone is entered
    // (the experience is delivered over WhatsApp — phone is mandatory).
    const finishBtn = page.getByTestId("onboarding-finish");
    await expect(finishBtn).toBeDisabled();

    // Accept T&C + opt into marketing.
    await page.locator("#consent-terms").check();
    await page.locator("#consent-marketing").check();

    // Terms alone are not enough — the phone is still missing.
    await expect(finishBtn).toBeDisabled();
    await page.getByTestId("onboarding-phone").fill("+32470123456");

    await expect(finishBtn).toBeEnabled();

    // Stub the quiz POST so navigation can proceed.
    await page.route(/\/quiz$/, async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      return route.fulfill({ status: 201, contentType: "application/json", body: `{"ok":true}` });
    });

    await finishBtn.click();

    // Wait for the consent POST to fire.
    await expect.poll(() => consentRequests.length).toBeGreaterThan(0);
    expect(consentRequests[0]).toMatchObject({ termsAccepted: true, marketingOptIn: true });
  });

  test("opt-in is off by default on onboarding consent step", async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page, { tasteProfileDone: false });

    await page.goto("/onboarding");
    await waitForRender(page);

    const nextBtn = page.getByRole("button", { name: /Next/i });
    for (let i = 0; i < 5; i++) {
      await nextBtn.click();
    }

    await expect(page.getByTestId("consent-checkboxes")).toBeVisible();

    // Marketing checkbox should be unchecked by default.
    await expect(page.locator("#consent-marketing")).not.toBeChecked();
  });
});
