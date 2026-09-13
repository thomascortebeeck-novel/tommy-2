import { test, expect } from "@playwright/test";
import { stubApi } from "./helpers";

test.describe("branded verify-email page (NOVA-316)", () => {
  test("shows the expired state when the link carries no oobCode", async ({ page }) => {
    await stubApi(page);
    await page.goto("/verify-email");
    await expect(page.getByTestId("verify-email-expired")).toBeVisible();
  });

  test("offers a resend from the expired state", async ({ page }) => {
    await stubApi(page);
    await page.route("**/me/resend-verification", (r) =>
      r.fulfill({ status: 202, body: "{}" }),
    );
    await page.goto("/verify-email");
    await page.getByTestId("verify-email-resend").click();
    await expect(page.getByTestId("verify-email-resend")).toBeDisabled();
  });

  // Final whole-branch review, Finding 2: a non-429 resend failure must NOT
  // leave the button permanently disabled claiming "Sent" for mail that never
  // sent — it has to reset so the user can retry.
  test("re-enables the resend button after a non-429 failure", async ({ page }) => {
    await stubApi(page);
    await page.route("**/me/resend-verification", (r) =>
      r.fulfill({ status: 500, body: "{}" }),
    );
    await page.goto("/verify-email");
    const resendButton = page.getByTestId("verify-email-resend");
    await resendButton.click();
    await expect(resendButton).toBeEnabled();
    await expect(resendButton).not.toHaveText(/sent/i);
  });
});
