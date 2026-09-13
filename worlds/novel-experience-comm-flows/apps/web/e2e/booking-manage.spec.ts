import { test, expect } from "@playwright/test";
import {
  booking,
  BOOKING_ID,
  seedBooking,
  seedCookieConsent,
  setLanguage,
  stubApi,
  type Lang,
} from "./helpers";

/**
 * NOVA-656: Self-service cancel + reschedule flows from BookingStatusPage.
 * Covers the happy path (cancel confirmed booking, see success) and the
 * modal dismiss path (open modal → keep booking). Driven via API stubs so
 * no real backend is required — we verify UI wiring, not API logic.
 */

const LANGS: Lang[] = ["en", "nl"];

const CANCEL_ENDPOINT = `**/bookings/${BOOKING_ID}/cancel`;
const RESCHEDULE_ENDPOINT = `**/bookings/${BOOKING_ID}/reschedule`;

for (const lang of LANGS) {
  test.describe(`manage booking card — confirmed status (${lang})`, () => {
    test.beforeEach(async ({ page }) => {
      await setLanguage(page, lang);
      await seedCookieConsent(page);
      await stubApi(page);
      await seedBooking(page, booking("confirmed"));
      await page.goto(`/bookings/${BOOKING_ID}`);
      await expect(page.getByRole("heading", { name: lang === "en" ? "Your booking" : "Jouw boeking" })).toBeVisible();
    });

    test("manage card is visible with cancel and reschedule CTAs", async ({ page }) => {
      const manageTitle = lang === "en" ? "Manage my booking" : "Mijn boeking beheren";
      await expect(page.getByText(manageTitle)).toBeVisible();

      const cancelCta = lang === "en" ? "Cancel booking" : "Boeking annuleren";
      const rescheduleCta = lang === "en" ? "Reschedule" : "Verzetten";
      await expect(page.getByTestId("cancel-btn")).toBeVisible();
      await expect(page.getByRole("button", { name: cancelCta })).toBeVisible();
      await expect(page.getByRole("button", { name: rescheduleCta })).toBeVisible();
    });

    test("manage card is NOT shown for planning-phase bookings", async ({ page }) => {
      // Navigate to a non-confirmed booking — no manage card expected.
      await seedBooking(page, booking("matching"));
      await page.goto(`/bookings/${BOOKING_ID}`);
      await expect(page.getByRole("heading", { name: lang === "en" ? "Your booking" : "Jouw boeking" })).toBeVisible();
      const manageTitle = lang === "en" ? "Manage my booking" : "Mijn boeking beheren";
      await expect(page.getByText(manageTitle)).toHaveCount(0);
    });
  });
}

test.describe("cancel flow — full happy path (EN)", () => {
  test.beforeEach(async ({ page }) => {
    await setLanguage(page, "en");
    await seedCookieConsent(page);
    await stubApi(page);
    await page.route(CANCEL_ENDPOINT, async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, bookingId: BOOKING_ID, status: "cancelled" }),
      });
    });
    await seedBooking(page, booking("confirmed"));
    await page.goto(`/bookings/${BOOKING_ID}`);
    await expect(page.getByRole("heading", { name: "Your booking" })).toBeVisible();
  });

  test("open cancel modal, confirm, see success banner", async ({ page }) => {
    // Open cancel confirmation modal
    await page.getByTestId("cancel-btn").click();
    const modal = page.getByRole("dialog");
    await expect(modal).toBeVisible();
    await expect(modal.getByText("Cancel your booking?")).toBeVisible();

    // Confirm cancellation
    await page.getByTestId("modal-confirm-btn").click();

    // Modal dismisses and success banner appears
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText("Booking cancelled.")).toBeVisible();

    // Manage card is gone after cancellation
    await expect(page.getByText("Manage my booking")).toHaveCount(0);
  });

  test("dismiss modal with 'Keep my booking' — no cancellation", async ({ page }) => {
    await page.getByTestId("cancel-btn").click();
    await expect(page.getByRole("dialog")).toBeVisible();

    await page.getByRole("button", { name: "Keep my booking" }).click();

    // Modal dismissed, manage card still visible
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText("Manage my booking")).toBeVisible();
    await expect(page.getByText("Booking cancelled.")).toHaveCount(0);
  });
});

test.describe("reschedule flow — confirmed → cancel + redirect (EN)", () => {
  test("open reschedule modal, confirm, navigate to /book", async ({ page }) => {
    await setLanguage(page, "en");
    await seedCookieConsent(page);
    await stubApi(page);
    await page.route(RESCHEDULE_ENDPOINT, async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ok: true, bookingId: BOOKING_ID, status: "cancelled", rebookUrl: "/book" }),
      });
    });
    await seedBooking(page, booking("confirmed"));
    await page.goto(`/bookings/${BOOKING_ID}`);
    await expect(page.getByRole("heading", { name: "Your booking" })).toBeVisible();

    await page.getByTestId("reschedule-btn").click();
    const modal = page.getByRole("dialog");
    await expect(modal).toBeVisible();
    await expect(modal.getByText("Reschedule your booking?")).toBeVisible();

    await page.getByTestId("modal-confirm-btn").click();

    // Should navigate to /book
    await expect(page).toHaveURL(/\/book/);
  });
});

test.describe("cancel error handling (EN)", () => {
  test("shows deadline error when API returns 409 cancellation_deadline_passed", async ({ page }) => {
    await setLanguage(page, "en");
    await seedCookieConsent(page);
    await stubApi(page);
    await page.route(CANCEL_ENDPOINT, async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      return route.fulfill({
        status: 409,
        contentType: "application/json",
        body: JSON.stringify({ error: "cancellation_deadline_passed" }),
      });
    });
    await seedBooking(page, booking("confirmed"));
    await page.goto(`/bookings/${BOOKING_ID}`);
    await expect(page.getByRole("heading", { name: "Your booking" })).toBeVisible();

    await page.getByTestId("cancel-btn").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByTestId("modal-confirm-btn").click();

    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText("Bookings can't be cancelled within 48 h of the experience.")).toBeVisible();
  });
});
