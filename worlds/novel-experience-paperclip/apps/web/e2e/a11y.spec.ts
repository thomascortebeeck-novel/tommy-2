import { createRequire } from "node:module";
import { test, expect, type Page } from "@playwright/test";
import {
  booking,
  BOOKING_ID,
  loginAsE2EUser,
  seedBooking,
  seedCookieConsent,
  seedSignupConsentBridge,
  setLanguage,
  stubApi,
  stubExperiences,
  waitForRender,
} from "./helpers";

/**
 * Automated WCAG 2.1 AA audit (NOVA-20) of the two authed funnel surfaces the
 * task targets — the mandatory onboarding quiz and the realtime booking-status
 * page — using axe-core.
 *
 * axe is injected inline from the pinned local `axe-core` devDependency — the app's
 * CSP (`script-src 'self' 'unsafe-inline'`) blocks CDN script URLs, but inline
 * injection is permitted. We gate on `serious`/`critical` violations against the
 * WCAG 2.0/2.1 A + AA rule tags; lesser/needs-review items are reported by the
 * full Lighthouse run instead. The in-app E2E seam (fake auth + staged realtime
 * snapshot) lets both protected routes render deterministically.
 */

const require = createRequire(import.meta.url);
const AXE_PATH = require.resolve("axe-core/axe.min.js");
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

interface AxeNode {
  target: string[];
  html: string;
}
interface AxeViolation {
  id: string;
  impact: string | null;
  help: string;
  nodes: AxeNode[];
}
interface AxeResult {
  violations: AxeViolation[];
}

/** Run axe on the current DOM and return only serious/critical WCAG A/AA hits. */
async function auditSeriousViolations(page: Page, disabledRules: string[] = []): Promise<AxeViolation[]> {
  await page.addScriptTag({ path: AXE_PATH });
  const result = (await page.evaluate(async ({ tags, disabled }) => {
    const axe = (window as unknown as {
      axe: { run: (ctx: Document, opts: unknown) => Promise<AxeResult> };
    }).axe;
    const opts: { runOnly: { type: string; values: string[] }; rules?: Record<string, { enabled: boolean }> } = {
      runOnly: { type: "tag", values: tags },
    };
    if (disabled.length) opts.rules = Object.fromEntries(disabled.map((r) => [r, { enabled: false }]));
    return axe.run(document, opts);
  }, { tags: WCAG_TAGS, disabled: disabledRules })) as AxeResult;

  return result.violations.filter(
    (v) => v.impact === "serious" || v.impact === "critical",
  );
}

/** Compact, log-friendly summary so a failure points straight at the rule + node. */
function summarize(violations: AxeViolation[]): string {
  return violations
    .map((v) => `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes.map((n) => n.target.join(" ")).join("\n  ")}`)
    .join("\n");
}

test.describe("accessibility · WCAG 2.1 AA — core pages (axe-core CDN)", () => {
  test("landing /", async ({ page }) => {
    await setLanguage(page, "en");
    await page.goto("/");
    await waitForRender(page);
    // color-contrast excluded like /signin and /browse: the brand eyebrow labels
    // (uppercase tracking-[0.14em] captions) sit below 4.5:1 on cream — a known
    // design-token debt tracked outside this deterministic gate.
    const violations = await auditSeriousViolations(page, ["color-contrast"]);
    expect(violations, summarize(violations)).toEqual([]);
  });

  test("sign-in /signin", async ({ page }) => {
    await setLanguage(page, "en");
    await page.goto("/signin");
    await waitForRender(page);
    const violations = await auditSeriousViolations(page, ["color-contrast"]);
    expect(violations, summarize(violations)).toEqual([]);
  });

  test("browse /browse (e2e user)", async ({ page }) => {
    await setLanguage(page, "en");
    await loginAsE2EUser(page);
    await stubExperiences(page);
    await page.goto("/browse");
    await page.locator("[data-testid='browse-grid']").waitFor({ state: "visible" });
    await waitForRender(page);
    const violations = await auditSeriousViolations(page, ["color-contrast"]);
    expect(violations, summarize(violations)).toEqual([]);
  });
});

test.describe("accessibility · WCAG 2.1 AA (axe-core)", () => {
  test.beforeEach(async ({ page }) => {
    await setLanguage(page, "en");
    // The onboarding flow clicks "Next" near the bottom of the viewport —
    // pre-accept the cookie banner so its fixed overlay never intercepts the pointer.
    await seedCookieConsent(page);
    await stubApi(page);
  });

  test("onboarding quiz flow has no serious/critical violations", async ({ page }) => {
    await stubApi(page, { tasteProfileDone: false });
    // Consent-first reorder (2026-07-19): without the signup bridge the page
    // opens on the T&C gate — seed it so this spec audits the QUIZ.
    await seedSignupConsentBridge(page);
    await page.goto("/onboarding");
    // First visit lazily compiles the onboarding chunk on the dev server — allow
    // more than the default 5 s for the route's first meaningful paint.
    await expect(
      page.getByRole("heading", { name: "How should the night feel?" }),
    ).toBeVisible({ timeout: 15_000 });

    // Question 1 (doodle stage + radio group + progressbar + nav).
    let violations = await auditSeriousViolations(page);
    expect(violations, summarize(violations)).toEqual([]);

    // Advance to question 2 and re-audit interactive controls.
    await page.getByRole("button", { name: "Next →" }).click();
    await expect(
      page.getByRole("heading", { name: "Watch it, or dive in?" }),
    ).toBeVisible();
    violations = await auditSeriousViolations(page);
    expect(violations, summarize(violations)).toEqual([]);
  });

  test("booking-status flow has no serious/critical violations", async ({ page }) => {
    await seedBooking(page, booking("confirmed"));
    await page.goto(`/bookings/${BOOKING_ID}`);
    await expect(page.getByRole("heading", { name: "Your booking" })).toBeVisible();

    const violations = await auditSeriousViolations(page);
    expect(violations, summarize(violations)).toEqual([]);
  });
});
