import { test, expect } from "@playwright/test";
import {
  booking,
  BOOKING_ID,
  completeOnboarding,
  pushBooking,
  seedBooking,
  seedCookieConsent,
  seedSignupConsentBridge,
  setLanguage,
  stubApi,
  type Lang,
} from "./helpers";

/**
 * Booking-funnel E2E coverage (NOVA-21): onboarding quiz → book → realtime
 * status, in NL and EN, plus the loading / empty / error states. The REST
 * boundary is stubbed with `page.route`; auth + the Firestore realtime read run
 * through the in-app E2E seam. Selectors are accessibility-first (roles, names,
 * labels, text).
 */

const STRINGS = {
  nl: {
    onbQuestion1: "Hoe mag de avond voelen?",
    onbNext: "Volgende →",
    onbFinish: "Toon mijn matches ✨",
    onbError: "Er ging iets mis bij het opslaan van je smaak. Probeer opnieuw.",
    bookTitle: "Boek jouw ervaring",
    bookSubmit: "Boek nu",
    bookError: "Er ging iets mis. Probeer opnieuw.",
    statusTitle: "Jouw boeking",
    beingPlanned: "We zijn jouw avond aan het plannen...",
    venueHidden: "Verborgen tot de dag zelf",
    notFound: "Boeking niet gevonden.",
    back: "Terug naar overzicht",
    // Customer-facing status tag (home.status.confirmed) — brand voice, not ops.
    confirmed: "Geregeld",
    dayOf: "Het is vandaag!",
  },
  en: {
    onbQuestion1: "How should the night feel?",
    onbNext: "Next →",
    onbFinish: "See my matches ✨",
    onbError: "Something went wrong saving your taste. Please try again.",
    bookTitle: "Book your experience",
    bookSubmit: "Book now",
    bookError: "Something went wrong. Please try again.",
    statusTitle: "Your booking",
    beingPlanned: "We're planning your evening...",
    venueHidden: "Hidden until the day",
    notFound: "Booking not found.",
    back: "Back to overview",
    // Customer-facing status tag (home.status.confirmed) — brand voice, not ops.
    confirmed: "Locked in",
    dayOf: "It's today!",
  },
} as const;

const VENUE = { name: "Bar Burbure", address: "Burburestraat 6, Antwerpen" };

const LANGS: Lang[] = ["nl", "en"];

for (const lang of LANGS) {
  test.describe(`booking funnel (${lang})`, () => {
    const s = STRINGS[lang];

    test.beforeEach(async ({ page }) => {
      await setLanguage(page, lang);
      // Cookie banner (fixed bottom overlay) would intercept clicks on the quiz
      // and booking submit controls — pre-accept essentials.
      await seedCookieConsent(page);
      // Consent-first gate: these tests cover the QUIZ → BOOK path, not the
      // gate — seed the signup bridge so it never renders (clicking through it
      // proved flaky in CI: the disabled Continue swallowed quiz-Next clicks).
      await seedSignupConsentBridge(page);
      await stubApi(page);
    });

    test("onboarding quiz → book → realtime status reveal", async ({ page }) => {
      // The status page lands in the planning state; transitions are pushed live.
      await seedBooking(page, booking("queued"));

      // 1) Onboarding — the mandatory post-signup taste quiz. Starting as a
      // fresh account (tasteProfileDone=false); the stub flips the flag on
      // POST /quiz, exactly like the real backend, so the guard lets us
      // continue to /book afterwards.
      await stubApi(page, { tasteProfileDone: false });
      await page.goto("/onboarding");
      await expect(page.getByRole("heading", { name: s.onbQuestion1 })).toBeVisible();
      await completeOnboarding(page, { next: s.onbNext, finish: s.onbFinish });
      await expect(page).toHaveURL(/\/home/);

      // 2) Book — defaults are valid (a prefilled Fri/Sat date), so submit routes
      // to the status page via the stubbed booking id.
      await page.goto("/book");
      await expect(page.getByRole("heading", { name: s.bookTitle })).toBeVisible();

      // Spec H2 (2026-07-23): the city card is preselected (Antwerp, sole
      // option) and the experience-language chip defaults to the UI locale.
      await expect(page.getByTestId("city-antwerp")).toHaveAttribute("aria-checked", "true");
      await expect(page.getByTestId(`lang-chip-${lang}`)).toHaveAttribute("aria-checked", "true");

      // Capture the create payload — city + language must ride along.
      let bookingPayload: Record<string, unknown> | undefined;
      page.on("request", (req) => {
        if (req.method() === "POST" && /\/bookings$/.test(req.url())) {
          bookingPayload = req.postDataJSON() as Record<string, unknown>;
        }
      });

      await page.getByRole("button", { name: s.bookSubmit }).click();
      await expect(page).toHaveURL(new RegExp(`/bookings/${BOOKING_ID}$`));
      expect(bookingPayload).toMatchObject({ city: "antwerp", language: lang });

      // 3) Status — state machine: planning card, venue hidden.
      await expect(page.getByRole("heading", { name: s.statusTitle })).toBeVisible();
      await expect(page.getByRole("heading", { name: s.beingPlanned })).toBeVisible();
      await expect(page.getByText(s.venueHidden)).toBeVisible();

      // Realtime reveal → confirmed: planning card disappears.
      await pushBooking(page, booking("confirmed"));
      await expect(page.getByText(s.confirmed).first()).toBeVisible();
      await expect(page.getByRole("heading", { name: s.beingPlanned })).toBeHidden();

      // Realtime reveal → day_of: the venue is finally surfaced (mystery rule).
      await pushBooking(page, booking("day_of", { venue: VENUE }));
      await expect(page.getByText(VENUE.name)).toBeVisible();
      await expect(page.getByText(VENUE.address)).toBeVisible();
      await expect(page.getByText(s.venueHidden)).toBeHidden();
    });

    test("status page shows the loading state before data arrives", async ({ page }) => {
      // No seed → the realtime read stays pending.
      await page.goto(`/bookings/${BOOKING_ID}`);
      await expect(page.getByRole("status")).toBeVisible();
      await expect(page.getByRole("heading", { name: s.statusTitle })).toBeHidden();
    });

    test("status page shows the empty/not-found state on error", async ({ page }) => {
      await seedBooking(page, "error");
      await page.goto(`/bookings/${BOOKING_ID}`);
      await expect(page.getByText(s.notFound)).toBeVisible();
      // The "back" CTA is a link styled as a button (it navigates) — role=link.
      await expect(page.getByRole("link", { name: s.back })).toBeVisible();
    });

    test("onboarding surfaces an error when the API fails", async ({ page }) => {
      await stubApi(page, { tasteProfileDone: false, failQuiz: true });
      await page.goto("/onboarding");
      await completeOnboarding(page, { next: s.onbNext, finish: s.onbFinish });
      await expect(page.getByText(s.onbError)).toBeVisible();
    });

    test("booking surfaces an error and stays on the form when the API fails", async ({ page }) => {
      await stubApi(page, { failBooking: true });
      await page.goto("/book");
      await page.getByRole("button", { name: s.bookSubmit }).click();
      await expect(page.getByText(s.bookError)).toBeVisible();
      await expect(page).toHaveURL(/\/book$/);
    });
  });
}
