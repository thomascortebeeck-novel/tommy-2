import { test, expect } from "@playwright/test";
import { gotoLanding } from "./helpers";

/**
 * FAQ accordion — landing page (NOVA-41).
 * Covers: render, open/close interaction, single-open constraint, keyboard access, NL copy.
 */

test.describe("FAQ section — landing page", () => {
  test("renders FAQ heading and 4 collapsed items in EN", async ({ page }) => {
    await gotoLanding(page, "en");

    await expect(
      page.getByRole("heading", { name: "Your questions, answered" }),
    ).toBeVisible();

    // All 4 triggers should be present and collapsed by default.
    const triggers = page.locator('[data-testid="faq-list"] button');
    await expect(triggers).toHaveCount(4);
    for (let i = 0; i < 4; i++) {
      await expect(triggers.nth(i)).toHaveAttribute("aria-expanded", "false");
    }
  });

  test("opens an item on click and shows its answer", async ({ page }) => {
    await gotoLanding(page, "en");

    const trigger = page.getByRole("button", {
      name: /How does the surprise actually work/i,
    });
    await expect(trigger).toHaveAttribute("aria-expanded", "false");

    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");

    await expect(
      page.getByText(/You tell us your taste/),
    ).toBeVisible();
  });

  test("closes an open item on second click", async ({ page }) => {
    await gotoLanding(page, "en");

    const trigger = page.getByRole("button", {
      name: /What does the planning fee cover/i,
    });
    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "true");

    await trigger.click();
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  test("only one item stays open at a time", async ({ page }) => {
    await gotoLanding(page, "en");

    const first = page.getByRole("button", {
      name: /How does the surprise actually work/i,
    });
    const second = page.getByRole("button", {
      name: /What does the planning fee cover/i,
    });

    await first.click();
    await expect(first).toHaveAttribute("aria-expanded", "true");

    await second.click();
    await expect(first).toHaveAttribute("aria-expanded", "false");
    await expect(second).toHaveAttribute("aria-expanded", "true");
  });

  test("is keyboard-accessible via Enter and Space", async ({ page }) => {
    await gotoLanding(page, "en");

    const trigger = page.getByRole("button", {
      name: /Do you handle dietary/i,
    });
    await trigger.focus();

    await page.keyboard.press("Enter");
    await expect(trigger).toHaveAttribute("aria-expanded", "true");

    await page.keyboard.press("Space");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
  });

  test("renders NL copy", async ({ page }) => {
    await gotoLanding(page, "nl");

    await expect(
      page.getByRole("heading", { name: "Jouw vragen, beantwoord" }),
    ).toBeVisible();

    const trigger = page.getByRole("button", {
      name: /Hoe werkt de verrassing eigenlijk/i,
    });
    await expect(trigger).toBeVisible();
    await trigger.click();
    await expect(
      page.getByText(/Jij vertelt ons jouw smaak/),
    ).toBeVisible();
  });
});
