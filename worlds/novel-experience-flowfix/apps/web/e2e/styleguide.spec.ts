import { test, expect } from "@playwright/test";

/**
 * E2E smoke-tests for the internal /styleguide route (NOVA-271).
 *
 * Verifies: catalog renders, all sections visible, nav doesn't link to it,
 * and reduced-motion variant behaves correctly.
 */

test.describe("styleguide catalog", () => {
  test("renders the catalog page with its heading", async ({ page }) => {
    await page.goto("/styleguide");
    await expect(
      page.getByRole("heading", { name: /Mystery design-system catalog/i, level: 1 })
    ).toBeVisible();
  });

  test("shows the internal-only badge", async ({ page }) => {
    await page.goto("/styleguide");
    await expect(page.getByText(/Internal · not linked in nav/i)).toBeVisible();
  });

  test("all major sections are visible", async ({ page }) => {
    await page.goto("/styleguide");
    for (const testId of [
      "sg-section-tokens",
      "sg-section-typography",
      "sg-section-shadows",
      "sg-section-button",
      "sg-section-pill",
      "sg-section-chip",
      "sg-section-badge",
      "sg-section-tag",
      "sg-section-card",
      "sg-section-timeline",
    ]) {
      await expect(page.getByTestId(testId)).toBeVisible();
    }
  });

  test("renders all six booking-state timelines plus the revealOnView one (7 total)", async ({ page }) => {
    await page.goto("/styleguide");
    const timelines = page.getByTestId("mystery-timeline");
    await expect(timelines).toHaveCount(7);
  });

  test("color token swatches are present", async ({ page }) => {
    await page.goto("/styleguide");
    // exact + first: "Magenta" would otherwise also match "Magenta Deep",
    // and each token renders a swatch in more than one demo row.
    await expect(page.getByLabel("Periwinkle", { exact: true }).first()).toBeVisible();
    await expect(page.getByLabel("Magenta", { exact: true }).first()).toBeVisible();
    await expect(page.getByLabel("Cream Deep", { exact: true }).first()).toBeVisible();
  });

  test("disabled button cannot be activated", async ({ page }) => {
    await page.goto("/styleguide");
    const disabledBtn = page.getByRole("button", { name: "Primary disabled" });
    await expect(disabledBtn).toBeVisible();
    await expect(disabledBtn).toBeDisabled();
  });

  test("chip toggle demo toggles between selected and unselected", async ({ page }) => {
    await page.goto("/styleguide");
    const toggle = page.getByRole("button", { name: "Unselected", exact: true });
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await toggle.click();
    // Toggled label is "Selected ✓" — a plain /Selected/i also matches the
    // static "Selected" demo chip (strict-mode violation).
    await expect(page.getByRole("button", { name: "Selected ✓" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  test("confirmed state shows the live dot", async ({ page }) => {
    await page.goto("/styleguide");
    await expect(page.getByTestId("timeline-live-dot")).toBeVisible();
  });

  test("styleguide is NOT linked anywhere in the landing-page nav", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("link", { name: /styleguide/i })).toHaveCount(0);
  });

  test("no chrome nav bar appears on /styleguide", async ({ page }) => {
    await page.goto("/styleguide");
    // ChromeNav suppresses Navbar on /styleguide — the nav element should be absent.
    await expect(page.getByRole("navigation")).toHaveCount(0);
  });
});

test.describe("styleguide — reduced-motion variant", () => {
  // test.use({ reducedMotion: "reduce" }) does not reach matchMedia in this
  // setup (verified: no-preference still matches) — emulate per page instead.
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
  });

  test("page renders correctly under prefers-reduced-motion", async ({ page }) => {
    await page.goto("/styleguide");
    await expect(
      page.getByRole("heading", { name: /Mystery design-system catalog/i, level: 1 })
    ).toBeVisible();
  });

  test("revealOnView timeline shows no locked ? stops under reduced motion", async ({ page }) => {
    await page.goto("/styleguide");
    const revealSection = page.getByTestId("sg-reveal-on-view");
    await expect(revealSection).toBeVisible();
    // revealOnView + reduced motion → jumps straight to fully revealed: no ? badges.
    await expect(revealSection.getByText("?")).toHaveCount(0);
  });

  test("timeline reveal has no CSS transition under reduced motion", async ({ page }) => {
    await page.goto("/styleguide");
    // MysteryTimeline stop labels use motion-safe:transition-* — reduced motion removes it.
    const stopLabel = page
      .getByTestId("sg-section-timeline")
      .locator("ol li span span")
      .first();
    const duration = await stopLabel.evaluate(
      (el) => getComputedStyle(el).transitionDuration
    );
    expect(["0s", ""]).toContain(duration);
  });
});
