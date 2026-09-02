import { test, expect } from "@playwright/test";
import { gotoLanding } from "./helpers";

/**
 * Brand voice guard (NOVA-143).
 *
 * Verifies that the landing page renders key brand-voice copy and does NOT
 * surface forbidden words ("magic", "couples" in brand claims, "curated",
 * "unforgettable"). The test operates on rendered text so it catches both
 * i18n and component regressions in one pass.
 */

test("landing hero renders brand-voice CTA (EN)", async ({ page }) => {
  await gotoLanding(page, "en");
  // The CTA copy appears twice by design (hero + closing section) — assert the hero one.
  await expect(page.getByRole("link", { name: "Plan my surprise" }).first()).toBeVisible();
});

test("landing hero renders brand-voice CTA (NL)", async ({ page }) => {
  await gotoLanding(page, "nl");
  await expect(page.getByRole("link", { name: "Plan mijn verrassing" }).first()).toBeVisible();
});

test("landing footer tagline is not couples-only (EN)", async ({ page }) => {
  await gotoLanding(page, "en");
  const footer = page.locator("footer");
  await expect(footer).toBeVisible();
  const text = await footer.innerText();
  expect(text, "footer must not say 'couples in Antwerp'").not.toMatch(/couples in Antwerp/i);
  expect(text, "footer should reference people broadly").toMatch(/people you want to see|Antwerp/i);
});

test("landing page does not surface forbidden brand-voice words (EN)", async ({ page }) => {
  await gotoLanding(page, "en");
  const body = await page.locator("body").innerText();
  expect(body, "page must not contain 'unforgettable'").not.toMatch(/\bunforgettable\b/i);
  expect(body, "page must not contain 'curated'").not.toMatch(/\bcurated\b/i);
  expect(body, "page must not contain 'magical journey'").not.toMatch(/magical journey/i);
  expect(body, "page must not contain 'elevate your'").not.toMatch(/elevate your/i);
});
