import { test, expect } from "@playwright/test";
import {
  BOOKING_ID,
  booking,
  gotoLanding,
  seedBooking,
  setLanguage,
  startSignedOut,
  stubApi,
  waitForRender,
} from "./helpers";

test.describe("motion system — landing page", () => {
  test("reveal sections are immediately visible under prefers-reduced-motion", async ({
    page,
  }) => {
    // Signal reduced motion preference before page load so both the CSS media
    // query (@media prefers-reduced-motion: reduce) and the useReveal hook's
    // shouldSkipAnimation() check both see it.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await startSignedOut(page); // "/" redirects authed users to /home
    await setLanguage(page, "en");
    await stubApi(page);
    await page.goto("/");
    await waitForRender(page);

    // Scroll to the bottom so all sections have had a chance to enter the
    // viewport — even though with reduced motion useReveal() starts revealed=true,
    // this also confirms nothing breaks on scroll.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(150);

    // Every .novel-reveal section must be visible (opacity 1, not the
    // pre-animation opacity: 0 that the class sets for normal-motion users).
    const revealSections = page.locator(".novel-reveal");
    const count = await revealSections.count();
    // Sanity: we expect at least 4 reveal sections on the landing page
    expect(count).toBeGreaterThanOrEqual(4);

    for (let i = 0; i < count; i++) {
      const section = revealSections.nth(i);
      await expect(section).toBeVisible();
      const opacity = await section.evaluate((el) =>
        parseFloat(window.getComputedStyle(el).opacity)
      );
      expect(opacity).toBe(1);
    }
  });

  test("hero keyword morph is static under prefers-reduced-motion", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await startSignedOut(page); // "/" redirects authed users to /home
    await setLanguage(page, "en");
    await stubApi(page);
    await page.goto("/");
    await waitForRender(page);

    // The hero keyword is a GooeyText morph. Under reduced motion it renders the
    // static single-word form: a plain span, no aria-hidden morphing word stack.
    const h1 = page.locator("h1").first();
    await expect(h1.locator(".text-magenta-deep").first()).toBeVisible();
    await expect(h1.locator('[aria-hidden="true"]')).toHaveCount(0);
  });

  test("city chip lift animation is absent under prefers-reduced-motion", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await startSignedOut(page); // "/" redirects authed users to /home
    await setLanguage(page, "en");
    await stubApi(page);
    await page.goto("/");
    await waitForRender(page);

    // The .novel-lift class sets a CSS transition; under reduced-motion it is
    // overridden to transition: none. Verify no transform on hover via computed style.
    const cityChip = page.locator(".novel-lift").first();
    await cityChip.hover();
    const transform = await cityChip.evaluate(
      (el) => window.getComputedStyle(el).transform
    );
    // Under reduced-motion: transform is 'none' (no translateY applied on hover)
    expect(transform).toBe("none");
  });
});

// NOVA-62: hero gradient drift + scroll-triggered locked-timeline reveal
test.describe("hero gradient drift + timeline reveal (NOVA-62)", () => {
  test("hero aurora blobs carry the drift animation under normal motion", async ({
    page,
  }) => {
    await gotoLanding(page, "en");

    // Two decorative blobs inside the aria-hidden overlay each carry
    // motion-safe:animate-[novel-hero-drift_...], so under normal motion the
    // computed animation-name includes the keyframe name.
    const blobs = page.locator('[aria-hidden="true"] .blur-3xl');
    await expect(blobs).toHaveCount(2);
    const animName = await blobs.first().evaluate(
      (el) => window.getComputedStyle(el).animationName,
    );
    expect(animName).toContain("novel-hero-drift");
  });

  test("hero aurora blobs have no animation under reduced motion", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await gotoLanding(page, "en");

    // motion-safe: gated — under reduced motion the animation is suppressed.
    const blobs = page.locator('[aria-hidden="true"] .blur-3xl');
    const animName = await blobs.first().evaluate(
      (el) => window.getComputedStyle(el).animationName,
    );
    expect(animName).toBe("none");
  });

  // The hero now shows the PhoneChat day-of conversation; the MysteryTimeline
  // lives on the booking status page, so the reveal checks target it there.
  test("status timeline shows fully-revealed state under reduced motion (confirmed)", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await setLanguage(page, "en");
    await stubApi(page);
    await seedBooking(page, booking("confirmed"));
    await page.goto(`/bookings/${BOOKING_ID}`);
    await waitForRender(page);

    // reveal + reduced-motion = skip staging, jump to the all-revealed state.
    const timeline = page.getByTestId("mystery-timeline").first();
    await expect(timeline).toBeVisible();
    await expect(timeline.getByText("?")).toHaveCount(0);
  });

  test("status timeline reveals all stops after load (normal motion, confirmed)", async ({
    page,
  }) => {
    await setLanguage(page, "en");
    await stubApi(page);
    await seedBooking(page, booking("confirmed"));
    await page.goto(`/bookings/${BOOKING_ID}`);
    await waitForRender(page);

    const timeline = page.getByTestId("mystery-timeline").first();
    await expect(timeline).toBeVisible();

    // Staggered reveal timers: ~520ms × 2 stops = 1040ms. Wait with margin.
    await page.waitForTimeout(1600);
    await expect(timeline.getByText("?")).toHaveCount(0);
  });
});
