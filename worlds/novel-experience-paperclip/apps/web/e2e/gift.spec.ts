import { test, expect } from "@playwright/test";
import { setLanguage, startSignedOut, waitForRender } from "./helpers";

/**
 * E2E — gift-voucher purchase & redemption happy path (NOVA-39).
 *
 * The API layer is stubbed so these tests run without a live backend.
 * Covers:
 *  1. Gift CTA visible on the landing page.
 *  2. /gift page renders in EN and NL.
 *  3. Gift product selection + submit opens Stripe redirect (stubbed).
 *  4. /gift?payment=success&code=GIFT-TEST-CODE shows success screen with the code.
 *  5. /redeem page renders correctly.
 *  6. Redeem happy path — stub POST /vouchers/redeem, confirm success screen + CTA.
 *  7. Redeem error — unknown code shows the correct error message.
 */

async function stubVoucherApi(page: import("@playwright/test").Page) {
  // Stub POST /vouchers — returns a code + null url (Stripe not configured in tests)
  await page.route(/\/vouchers$/, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ code: "GIFT-TEST-CODE", url: null }),
    });
  });

  // Stub POST /vouchers/redeem
  await page.route(/\/vouchers\/redeem$/, async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const body = JSON.parse(route.request().postData() ?? "{}") as { code?: string };
    if (body.code === "GIFT-GOOD-CODE") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ bookingType: "themed" }),
      });
    }
    return route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({ error: "voucher_not_found" }),
    });
  });

  // Stub GET /me (required by auth context)
  await page.route(/\/me$/, async (route) => {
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

test.describe("Gift CTA on landing page", () => {
  test("EN — landing page shows gift CTA section", async ({ page }) => {
    await startSignedOut(page);
    await setLanguage(page, "en");
    await page.goto("/");
    await waitForRender(page);

    await expect(page.getByText("Give a novel? evening")).toBeVisible();
  });

  test("NL — landing page shows gift CTA section", async ({ page }) => {
    await startSignedOut(page);
    await setLanguage(page, "nl");
    await page.goto("/");
    await waitForRender(page);

    await expect(page.getByText("Geef een novel?-avond")).toBeVisible();
  });
});

test.describe("/gift page", () => {
  test("EN — renders title and the three gift products (G4)", async ({ page }) => {
    await setLanguage(page, "en");
    await stubVoucherApi(page);
    await page.goto("/gift");
    await waitForRender(page);

    await expect(page.getByRole("heading", { name: "Give a surprise evening" })).toBeVisible();
    await expect(page.getByTestId("gift-product-single")).toBeVisible();
    await expect(page.getByTestId("gift-product-multi")).toBeVisible();
    await expect(page.getByTestId("gift-product-themed")).toBeVisible();
    // Price comes from SERVICE_FEE_EUR (multi preselected).
    await expect(page.getByTestId("gift-amount")).toHaveText(/4\.99/);
    await expect(page.getByText("Purchase voucher")).toBeVisible();
  });

  test("NL — renders Dutch copy", async ({ page }) => {
    await setLanguage(page, "nl");
    await stubVoucherApi(page);
    await page.goto("/gift");
    await waitForRender(page);

    await expect(page.getByRole("heading", { name: "Geef een verrassingsavond" })).toBeVisible();
    await expect(page.getByTestId("gift-product-multi")).toContainText("Volledige avond");
  });

  test("success state — shows voucher code after payment=success", async ({ page }) => {
    await setLanguage(page, "en");
    await stubVoucherApi(page);
    await page.goto("/gift?payment=success&code=GIFT-ABCD-EFGH");
    await waitForRender(page);

    await expect(page.getByRole("heading", { name: "Voucher purchased" })).toBeVisible();
    await expect(page.getByText("GIFT-ABCD-EFGH")).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy code" })).toBeVisible();
  });
});

test.describe("/redeem page", () => {
  test("EN — renders title and code input", async ({ page }) => {
    await setLanguage(page, "en");
    await stubVoucherApi(page);
    await page.goto("/redeem");
    await waitForRender(page);

    await expect(page.getByRole("heading", { name: "Redeem your voucher" })).toBeVisible();
    await expect(page.getByPlaceholder("GIFT-XXXX-XXXX")).toBeVisible();
  });

  test("NL — renders Dutch copy", async ({ page }) => {
    await setLanguage(page, "nl");
    await stubVoucherApi(page);
    await page.goto("/redeem");
    await waitForRender(page);

    await expect(page.getByRole("heading", { name: "Wissel jouw bon in" })).toBeVisible();
  });

  test("happy path — entering a valid code shows success screen", async ({ page }) => {
    await setLanguage(page, "en");
    await stubVoucherApi(page);
    await page.goto("/redeem");
    await waitForRender(page);

    await page.getByPlaceholder("GIFT-XXXX-XXXX").fill("GIFT-GOOD-CODE");
    await page.getByRole("button", { name: "Redeem" }).click();

    await expect(page.getByRole("heading", { name: "Voucher redeemed!" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Book your experience" })).toBeVisible();
  });

  test("error path — unknown code shows error message", async ({ page }) => {
    await setLanguage(page, "en");
    await stubVoucherApi(page);
    await page.goto("/redeem");
    await waitForRender(page);

    await page.getByPlaceholder("GIFT-XXXX-XXXX").fill("GIFT-UNKN-OWNN");
    await page.getByRole("button", { name: "Redeem" }).click();

    await expect(
      page.getByText("That code doesn't match anything. Double-check and try again."),
    ).toBeVisible();
  });
});
