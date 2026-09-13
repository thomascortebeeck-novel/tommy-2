/**
 * Mandatory onboarding quiz E2E (NOVA-3855, doodle revamp).
 *
 * /onboarding is the one-and-only taste quiz (the standalone /quiz page was
 * removed 2026-07-07; the 5 scales are edited on /profile afterwards).
 *
 * Covers:
 * - New users (tasteProfileDone=false) are redirected to /onboarding from /home.
 * - Users with tasteProfileDone=true reach /home directly.
 * - Question 1 renders the doodle stage with an accessible 5-position radio group.
 * - Picking a position updates the caption; Next/Back walk the progressbar.
 * - The consent step gates the finish button on a valid phone + accepted T&C.
 * - Completing the flow POSTs the axes to /quiz and lands on /home.
 * - The API error state keeps the user on the consent step with an alert.
 * - NL copy is shown when language is set to nl.
 */
import { test, expect } from "@playwright/test";
import {
  setLanguage,
  waitForRender,
  completeOnboarding,
  gotoOnboarding,
  stubApi,
  seedCookieConsent,
} from "./helpers";

const EN = { next: "Next →", finish: "See my matches ✨" };
const NL = { next: "Volgende →", finish: "Toon mijn matches ✨" };

test.describe("Mandatory onboarding quiz (NOVA-3855)", () => {
  // The fixed cookie banner overlays the bottom nav — pre-accept it so
  // "Next" clicks are never intercepted.
  test.beforeEach(async ({ page }) => {
    await seedCookieConsent(page);
  });

  test("new user navigating to /home is redirected to onboarding", async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page, { tasteProfileDone: false });
    await page.goto("/home");
    await waitForRender(page);

    await expect(page).toHaveURL(/\/onboarding/);
    // Without a signup bridge the phase-1 consent gate greets them first.
    await expect(page.getByTestId("consent-checkboxes")).toBeVisible();
  });

  test("user with tasteProfileDone=true can reach /home", async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page, { tasteProfileDone: true });
    await page.goto("/home");
    await waitForRender(page);

    await expect(page).not.toHaveURL(/\/onboarding/);
  });

  test("question 1 renders the scale stage with a 5-position radio group", async ({ page }) => {
    await gotoOnboarding(page, "en");

    await expect(
      page.getByRole("heading", { name: "How should the night feel?" }),
    ).toBeVisible();
    // Memes are the DEFAULT scale variant (operator risk-accepted 2026-07-18);
    // the crayon doodle stage only renders under ?variant=doodle. This stale
    // doodle-stage assertion was masked in CI while the consent gate blocked
    // the quiz from ever rendering — the gate fix surfaced it.
    await expect(page.getByTestId("gif-stage")).toBeVisible();
    await expect(page.getByRole("radio")).toHaveCount(5);
    await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
  });

  test("picking a scale position updates the caption", async ({ page }) => {
    await gotoOnboarding(page, "en");

    const caption = page.getByTestId("doodle-caption");
    const before = await caption.textContent();
    // The radios are visually hidden (sr-only) behind the drawn dots — force.
    await page.getByRole("radio").first().check({ force: true });
    await expect(caption).not.toHaveText(before ?? "");
  });

  test("Next and Back walk the 5 questions via the progressbar", async ({ page }) => {
    await gotoOnboarding(page, "en");
    const progress = page.getByRole("progressbar");

    await page.getByRole("button", { name: EN.next }).click();
    await expect(progress).toHaveAttribute("aria-valuenow", "2");
    await page.getByRole("button", { name: "Back" }).click();
    await expect(progress).toHaveAttribute("aria-valuenow", "1");
  });

  test("phase-1 gate blocks the quiz until T&C; final step gates finish on the phone", async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page, { tasteProfileDone: false });
    await page.goto("/onboarding");
    await waitForRender(page);

    // Gate first: Continue is locked until the terms box is ticked.
    const cont = page.getByTestId("consent-continue");
    await expect(cont).toBeVisible();
    await expect(cont).toBeDisabled();
    await page.getByTestId("consent-terms").check({ force: true });
    await expect(cont).toBeEnabled();
    await cont.click();

    for (let i = 0; i < 5; i++) {
      await page.getByRole("button", { name: EN.next }).click();
    }
    // Final step is phone-only — no consent rows, finish gated on the phone.
    await expect(page.getByTestId("consent-checkboxes")).toHaveCount(0);
    const finish = page.getByTestId("onboarding-finish");
    await expect(finish).toBeVisible();
    await expect(finish).toBeDisabled();

    await page.getByTestId("onboarding-phone").fill("+32470123456");
    await expect(finish).toBeEnabled();
  });

  test("completing onboarding POSTs the axes and lands on /home", async ({ page }) => {
    await gotoOnboarding(page, "en");

    const quizPost = page.waitForRequest(
      (r) => r.url().endsWith("/quiz") && r.method() === "POST",
    );
    await completeOnboarding(page, EN);

    const req = await quizPost;
    const payload = req.postDataJSON() as { axes: Record<string, number> };
    expect(Object.keys(payload.axes).sort()).toEqual([
      "active_calm",
      "handson_spectator",
      "heady_sensory",
      "lively_intimate",
      "novelty_comfort",
    ]);

    // The stub flips tasteProfileDone on POST /quiz, so the guard lets us in.
    await expect(page).toHaveURL(/\/home/);
  });

  test("API failure keeps the user on the consent step with an alert", async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page, { tasteProfileDone: false, failQuiz: true });
    await page.goto("/onboarding");
    await waitForRender(page);

    await completeOnboarding(page, EN);

    await expect(
      page.getByText("Something went wrong saving your taste. Please try again."),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/onboarding/);
  });

  test("NL: vraag 1 in het Nederlands", async ({ page }) => {
    await gotoOnboarding(page, "nl");

    await expect(
      page.getByRole("heading", { name: "Hoe mag de avond voelen?" }),
    ).toBeVisible();
  });

  test("NL: volledige onboarding landt op /home", async ({ page }) => {
    await gotoOnboarding(page, "nl");

    await completeOnboarding(page, NL);

    await expect(page).toHaveURL(/\/home/);
  });
});
