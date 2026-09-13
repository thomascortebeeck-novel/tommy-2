import { test, expect } from "@playwright/test";
import { booking, BOOKING_ID, seedBooking, setLanguage, stubApi } from "./helpers";

/**
 * Booking status page renders without errors for the four states not covered
 * by mystery-guards.spec.ts (awaiting_approval, completed, no_availability, cancelled).
 * Together with mystery-guards.spec.ts this gives 100% status coverage in E2E.
 */
const REMAINING_STATES = [
  "awaiting_approval",
  "completed",
  "no_availability",
  "cancelled",
] as const;

test.describe("booking status page renders all states without errors", () => {
  test.beforeEach(async ({ page }) => {
    await setLanguage(page, "en");
    await stubApi(page);
  });

  for (const status of REMAINING_STATES) {
    test(`status=${status}: page mounts and shows booking heading`, async ({ page }) => {
      await seedBooking(page, booking(status));
      await page.goto(`/bookings/${BOOKING_ID}`);
      await expect(page.getByRole("heading", { name: "Your booking" })).toBeVisible();
    });
  }
});
