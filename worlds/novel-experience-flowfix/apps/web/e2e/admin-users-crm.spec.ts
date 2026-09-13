import { test, expect } from "@playwright/test";
import { seedCookieConsent, setLanguage, stubApi } from "./helpers";

/**
 * Admin Users CRM tab E2E coverage (NOVA-288):
 * - Users tab renders the guest table.
 * - Search input is visible.
 * - Detail drawer opens on "View" and shows taste axes, booking history, billing.
 * - Drawer closes via Close button.
 * - NL copy renders correctly.
 */

const USERS_FIXTURE = [
  {
    user_id: 1,
    first_name: "Jane",
    last_name: "Doe",
    email: "jane@example.com",
    language: "nl",
    created_at: "2026-01-15T10:00:00Z",
    booking_count: 2,
    taste_done: true,
  },
];

const DETAIL_FIXTURE = {
  user_id: 1,
  first_name: "Jane",
  last_name: "Doe",
  email: "jane@example.com",
  language: "nl",
  created_at: "2026-01-15T10:00:00Z",
  anonymized_at: null,
  taste: {
    axis_active_calm: 0.5,
    axis_handson_spectator: 0.2,
    axis_novelty_comfort: -0.3,
    axis_heady_sensory: 0.1,
    axis_lively_intimate: 0.8,
    category_vector: { art: 0.8 },
    preferred_occasion: "anniversary",
    preferred_theme_tags: ["cozy"],
    updated_at: "2026-01-16T00:00:00Z",
  },
  restrictions: ["heights"],
  cuisine_blocklist: [],
  experience_history: [
    { id: 1, entity_type: "activity", entity_id: 10, category: "art", done_at: "2026-02-01T00:00:00Z" },
  ],
  bookings: [
    {
      booking_id: 7,
      type: "single",
      status: "confirmed",
      date: "2026-08-01",
      group_size: 2,
      budget_tier: 2,
      created_at: "2026-03-01T00:00:00Z",
    },
  ],
  billing: [
    {
      id: 1,
      booking_id: 7,
      type: "charge",
      amount_eur: "3.99",
      provider_ref: "cs_test_abc",
      created_at: "2026-03-01T00:00:00Z",
    },
  ],
};

async function stubAdminCheck(page: Parameters<typeof stubApi>[0]): Promise<void> {
  await page.route("**/admin/check", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ isAdmin: true }),
    })
  );
}

async function stubAdminBookings(page: Parameters<typeof stubApi>[0]): Promise<void> {
  await page.route("**/admin/bookings", (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ bookings: [] }),
    });
  });
}

async function stubAdminUsers(page: Parameters<typeof stubApi>[0]): Promise<void> {
  await page.route("**/admin/users\\?**", (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        users: USERS_FIXTURE,
        total: 1,
        page: 1,
        limit: 20,
      }),
    });
  });
  await page.route("**/admin/users/1", (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ user: DETAIL_FIXTURE }),
    });
  });
}

test.describe("admin users CRM — happy path", () => {
  test("Users tab shows guest table (EN)", async ({ page }) => {
    await setLanguage(page, "en");
    await seedCookieConsent(page);
    await stubApi(page);
    await stubAdminCheck(page);
    await stubAdminBookings(page);
    await stubAdminUsers(page);

    await page.goto("/admin");

    // Click Users tab
    await page.getByRole("tab", { name: "Users" }).click();

    // Table should be visible with user data
    await expect(page.getByTestId("users-table")).toBeVisible();
    await expect(page.getByText("Jane Doe")).toBeVisible();
    await expect(page.getByText("jane@example.com")).toBeVisible();
    await expect(page.getByText("Done")).toBeVisible();

    // Search input visible
    await expect(page.getByTestId("users-search")).toBeVisible();
  });

  test("Users tab shows guest table (NL)", async ({ page }) => {
    await setLanguage(page, "nl");
    await seedCookieConsent(page);
    await stubApi(page);
    await stubAdminCheck(page);
    await stubAdminBookings(page);
    await stubAdminUsers(page);

    await page.goto("/admin");

    await page.getByRole("tab", { name: "Gebruikers" }).click();

    await expect(page.getByTestId("users-table")).toBeVisible();
    await expect(page.getByText("Ingevuld")).toBeVisible();
  });

  test("View button opens detail drawer with taste axes and billing", async ({ page }) => {
    await setLanguage(page, "en");
    await seedCookieConsent(page);
    await stubApi(page);
    await stubAdminCheck(page);
    await stubAdminBookings(page);
    await stubAdminUsers(page);

    await page.goto("/admin");
    await page.getByRole("tab", { name: "Users" }).click();

    await expect(page.getByTestId("users-table")).toBeVisible();

    // Open drawer
    await page.getByRole("button", { name: "View" }).first().click();

    // Drawer appears
    const drawer = page.getByTestId("user-detail-drawer");
    await expect(drawer).toBeVisible();

    // Taste axes section
    await expect(drawer.getByText("Taste axes")).toBeVisible();

    // Booking history
    await expect(drawer.getByText("Booking history")).toBeVisible();
    await expect(drawer.getByText("#7")).toBeVisible();

    // Billing
    await expect(drawer.getByText("Billing")).toBeVisible();
    await expect(drawer.getByText("€3.99")).toBeVisible();
  });

  test("Close button dismisses the drawer", async ({ page }) => {
    await setLanguage(page, "en");
    await seedCookieConsent(page);
    await stubApi(page);
    await stubAdminCheck(page);
    await stubAdminBookings(page);
    await stubAdminUsers(page);

    await page.goto("/admin");
    await page.getByRole("tab", { name: "Users" }).click();
    await expect(page.getByTestId("users-table")).toBeVisible();

    await page.getByRole("button", { name: "View" }).first().click();
    await expect(page.getByTestId("user-detail-drawer")).toBeVisible();

    // Scope to the drawer — the selected users-table row's toggle also reads "Close".
    await page.getByTestId("user-detail-drawer").getByRole("button", { name: "Close" }).click();
    await expect(page.getByTestId("user-detail-drawer")).not.toBeVisible();
  });

  test("drawer shows experience_history (venue history) section when data present", async ({ page }) => {
    await setLanguage(page, "en");
    await seedCookieConsent(page);
    await stubApi(page);
    await stubAdminCheck(page);
    await stubAdminBookings(page);
    await stubAdminUsers(page);

    await page.goto("/admin");
    await page.getByRole("tab", { name: "Users" }).click();
    await expect(page.getByTestId("users-table")).toBeVisible();

    await page.getByRole("button", { name: "View" }).first().click();
    const drawer = page.getByTestId("user-detail-drawer");
    await expect(drawer).toBeVisible();

    await expect(drawer.getByText("Venue history")).toBeVisible();
    await expect(drawer.getByText(/activity #10/)).toBeVisible();
  });

  test("search input placeholder mentions phone (NOVA-287)", async ({ page }) => {
    await setLanguage(page, "en");
    await seedCookieConsent(page);
    await stubApi(page);
    await stubAdminCheck(page);
    await stubAdminBookings(page);
    await stubAdminUsers(page);

    await page.goto("/admin");
    await page.getByRole("tab", { name: "Users" }).click();

    const searchInput = page.getByTestId("users-search");
    await expect(searchInput).toBeVisible();
    await expect(searchInput).toHaveAttribute("placeholder", /phone/i);
  });

  test("drawer closes on Escape key", async ({ page }) => {
    await setLanguage(page, "en");
    await seedCookieConsent(page);
    await stubApi(page);
    await stubAdminCheck(page);
    await stubAdminBookings(page);
    await stubAdminUsers(page);

    await page.goto("/admin");
    await page.getByRole("tab", { name: "Users" }).click();
    await expect(page.getByTestId("users-table")).toBeVisible();

    await page.getByRole("button", { name: "View" }).first().click();
    await expect(page.getByTestId("user-detail-drawer")).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(page.getByTestId("user-detail-drawer")).not.toBeVisible();
  });
});
