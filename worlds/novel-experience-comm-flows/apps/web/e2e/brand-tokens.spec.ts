import { test, expect } from "@playwright/test";

/**
 * Brand-token propagation guard (NOVA-26).
 *
 * Verifies that the Mystery palette CSS custom properties defined in
 * packages/config/src/brand-tokens.css are present and carry the correct values
 * on the live app, and that the .text-novel-gradient utility is wired up.
 *
 * This is a compile-time → runtime bridge: if someone accidentally renames a token
 * or forgets to import brand-tokens.css, this test will catch it before a visual
 * regression appears.
 */

const EXPECTED_TOKENS: Array<[string, string]> = [
  ["--novel-periwinkle", "#7c3aed"],
  ["--novel-magenta", "#ec4899"],
  ["--novel-ink", "#241439"],
  ["--novel-ink-soft", "#5b4a73"],
  ["--novel-cream", "#faf7fb"],
  ["--novel-gold", "#f6b94a"],
  ["--novel-hairline", "#ece6f2"],
  ["--novel-radius", "22px"],
  ["--novel-radius-pill", "999px"],
  ["--novel-font-display-tracking", "-0.02em"],
];

test.describe("Brand-token propagation", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/");
    await page.waitForSelector("#root:not(:empty)", { timeout: 10_000 });
  });

  test("Mystery palette CSS custom properties are set on :root", async ({ page }) => {
    const values = await page.evaluate((tokens: string[]) => {
      const style = getComputedStyle(document.documentElement);
      return tokens.map((t) => style.getPropertyValue(t).trim());
    }, EXPECTED_TOKENS.map(([name]) => name));

    for (let i = 0; i < EXPECTED_TOKENS.length; i++) {
      const [name, expected] = EXPECTED_TOKENS[i];
      expect(values[i], `Token ${name} should equal ${expected}`).toBe(expected);
    }
  });

  test(".text-novel-gradient utility applies gradient or solid violet fallback", async ({ page }) => {
    // Inject a test span with the utility class and read its computed color.
    // In @supports(-webkit-background-clip:text) browsers the color is transparent;
    // in fallback browsers it resolves to the solid periwinkle value.
    const result = await page.evaluate(() => {
      const el = document.createElement("span");
      el.className = "text-novel-gradient";
      el.textContent = "test";
      document.body.appendChild(el);
      const style = getComputedStyle(el);
      const color = style.color;
      const bgImg = style.backgroundImage;
      document.body.removeChild(el);
      return { color, bgImg };
    });

    const hasGradient = result.bgImg.includes("gradient");
    if (hasGradient) {
      // Gradient path: color must be transparent so the clip shows through
      expect(result.color, ".text-novel-gradient with clip must set color:transparent").toBe(
        "rgba(0, 0, 0, 0)"
      );
    } else {
      // Fallback path: solid violet (AA contrast on cream)
      expect(result.color, ".text-novel-gradient fallback must be solid periwinkle").toBe(
        "rgb(124, 58, 237)"
      );
    }
  });

  test("wordmark (novel?) is present and not obscured", async ({ page }) => {
    // The `novel?` wordmark must remain visible on the landing page.
    const logo = page.locator('[data-testid="logo"], .font-marker').first();
    await expect(logo).toBeVisible();
    const text = await logo.textContent();
    expect(text).toContain("novel");
  });
});
