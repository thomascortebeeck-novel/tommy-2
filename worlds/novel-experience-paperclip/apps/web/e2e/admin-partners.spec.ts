import { test, expect } from "@playwright/test";
import { seedCookieConsent, setLanguage, stubApi } from "./helpers";

/**
 * Admin Partners CRM tab E2E coverage (NOVA-290):
 * - Partners tab is visible in the admin console.
 * - Navigating to Partners tab renders the partners list UI.
 * - NL search placeholder renders correctly.
 * - Clicking View opens the partner detail drawer.
 * - API stub for GET /admin/partners returns the expected shape.
 */

async function stubAdminCheck(page: Parameters<typeof stubApi>[0]): Promise<void> {
  await page.route("**/admin/check", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ isAdmin: true }),
    }),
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

async function stubAdminPartners(page: Parameters<typeof stubApi>[0]): Promise<void> {
  await page.route("**/admin/partners**", (route) => {
    if (route.request().method() !== "GET") return route.fallback();

    const url = route.request().url();
    // Detail request: /admin/partners/1
    if (/\/admin\/partners\/\d+/.test(url)) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          partner: {
            partner_id: 1,
            company_name: "MakerSpace Antwerp",
            contact_first: "Jan",
            contact_last: "De Smet",
            email: "hello@makerspace.be",
            phone: "+32 3 000 0001",
            whatsapp: null,
            website: null,
            description: null,
            webhook_url: null,
            active: true,
            created_at: "2026-01-15T10:00:00Z",
            activities: [
              {
                activity_id: 10,
                name: "Laser Cutting Workshop",
                price_tier: 2,
                indoor_outdoor: "indoor",
                weather_sensitive: false,
                theme_tags: ["artsy", "hands-on"],
                active: true,
              },
            ],
            restaurants: [],
          },
        }),
      });
    }

    // List request
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        partners: [
          {
            partner_id: 1,
            company_name: "MakerSpace Antwerp",
            email: "hello@makerspace.be",
            phone: "+32 3 000 0001",
            active: true,
            created_at: "2026-01-15T10:00:00Z",
            activity_count: 1,
            restaurant_count: 0,
          },
        ],
        total: 1,
        page: 1,
        limit: 20,
      }),
    });
  });
}

test.describe("admin console — Partners tab (EN)", () => {
  test("Partners tab shows partner list with search input", async ({ page }) => {
    await setLanguage(page, "en");
    await seedCookieConsent(page);
    await stubApi(page);
    await stubAdminCheck(page);
    await stubAdminBookings(page);
    await stubAdminPartners(page);

    await page.goto("/admin");

    const partnersTab = page.getByRole("tab", { name: "Partners" });
    await expect(partnersTab).toBeVisible();
    await partnersTab.click();

    // Real UI: search input and "New partner" button
    await expect(page.getByTestId("partners-search")).toBeVisible();
    await expect(page.getByTestId("new-partner-btn")).toBeVisible();

    // Partner row is rendered
    await expect(page.getByText("MakerSpace Antwerp")).toBeVisible();
  });

  test("clicking View opens the partner detail drawer", async ({ page }) => {
    await setLanguage(page, "en");
    await seedCookieConsent(page);
    await stubApi(page);
    await stubAdminCheck(page);
    await stubAdminBookings(page);
    await stubAdminPartners(page);

    await page.goto("/admin");
    await page.getByRole("tab", { name: "Partners" }).click();

    // Wait for the table to load
    await expect(page.getByTestId("partners-table")).toBeVisible();

    // Click view on the first partner
    await page.getByTestId("view-partner-1").click();

    // Drawer should appear
    await expect(page.getByTestId("partner-detail-drawer")).toBeVisible();
    await expect(
      page.getByTestId("partner-detail-drawer").getByText("MakerSpace Antwerp"),
    ).toBeVisible();
  });
});

test.describe("admin console — experience forms score the five taste axes", () => {
  test("Add restaurant form shows the 5 axis sliders and POSTs all five scores", async ({ page }) => {
    await setLanguage(page, "en");
    await seedCookieConsent(page);
    await stubApi(page);
    await stubAdminCheck(page);
    await stubAdminBookings(page);
    await stubAdminPartners(page);
    await page.route("**/admin/restaurants", (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({ restaurant: { restaurant_id: 55, name: "Test", active: true } }),
      });
    });

    await page.goto("/admin");
    await page.getByRole("tab", { name: "Partners" }).click();
    await expect(page.getByTestId("partners-table")).toBeVisible();
    await page.getByTestId("view-partner-1").click();
    await page.getByTestId("new-restaurant-btn").click();

    // All five taste-quiz axes render as sliders, flanked by the SAME pole
    // labels the couple sees in onboarding.
    for (const axis of [
      "active_calm",
      "handson_spectator",
      "novelty_comfort",
      "heady_sensory",
      "lively_intimate",
    ]) {
      await expect(page.getByTestId(`axis-${axis}`)).toBeVisible();
    }
    await expect(page.getByText("Chill")).toBeVisible();
    await expect(page.getByText("Adventurous")).toBeVisible();

    // Fill the required fields and nudge one slider off neutral.
    const form = page.getByTestId("partner-detail-drawer").locator("form");
    await form.locator("input").first().fill("Trattoria Test");
    await page.getByPlaceholder("51.22").fill("51.21");
    await page.getByPlaceholder("4.40").fill("4.41");
    await page.getByTestId("axis-lively_intimate").focus();
    for (let i = 0; i < 5; i++) await page.keyboard.press("ArrowRight");

    const [createReq] = await Promise.all([
      page.waitForRequest(
        (req) => req.url().includes("/admin/restaurants") && req.method() === "POST",
      ),
      page.getByRole("button", { name: "Add restaurant" }).click(),
    ]);
    const body = createReq.postDataJSON() as Record<string, unknown>;
    expect(body["axisActiveCalm"]).toBe(0);
    expect(body["axisHandsonSpectator"]).toBe(0);
    expect(body["axisNoveltyComfort"]).toBe(0);
    expect(body["axisHeadySensory"]).toBe(0);
    expect(body["axisLivelyIntimate"]).toBeCloseTo(0.5, 5);
  });

  test("Add activity form scores the same five axes into axisScores", async ({ page }) => {
    await setLanguage(page, "en");
    await seedCookieConsent(page);
    await stubApi(page);
    await stubAdminCheck(page);
    await stubAdminBookings(page);
    await stubAdminPartners(page);
    await page.route("**/admin/activities", (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({ activity: { activity_id: 66, name: "Test", active: true } }),
      });
    });

    await page.goto("/admin");
    await page.getByRole("tab", { name: "Partners" }).click();
    await expect(page.getByTestId("partners-table")).toBeVisible();
    await page.getByTestId("view-partner-1").click();
    await page.getByTestId("new-activity-btn").click();

    await expect(page.getByTestId("axis-active_calm")).toBeVisible();

    const form = page.getByTestId("partner-detail-drawer").locator("form");
    await form.locator("input").first().fill("Pottery Jam");
    await page.getByPlaceholder("51.22").fill("51.20");
    await page.getByPlaceholder("4.40").fill("4.39");
    await page.getByPlaceholder("creative, culinary").fill("creative");
    await page.getByTestId("axis-active_calm").focus();
    for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowLeft");

    const [createReq] = await Promise.all([
      page.waitForRequest(
        (req) => req.url().includes("/admin/activities") && req.method() === "POST",
      ),
      page.getByRole("button", { name: "Add activity" }).click(),
    ]);
    const body = createReq.postDataJSON() as {
      axisScores?: Record<string, number>;
      categories?: Array<{ category: string; weight: number }>;
    };
    expect(body.axisScores).toBeDefined();
    expect(body.axisScores!["active_calm"]).toBeCloseTo(-0.3, 5);
    expect(body.axisScores!["lively_intimate"]).toBe(0);
    // Categories ride along so the experience is matchable by category picks.
    expect(body.categories).toEqual([{ category: "creative", weight: 0.8 }]);
  });
});

test.describe("admin console — Partners tab (NL)", () => {
  test("Partners tab renders NL search placeholder", async ({ page }) => {
    await setLanguage(page, "nl");
    await seedCookieConsent(page);
    await stubApi(page);
    await stubAdminCheck(page);
    await stubAdminBookings(page);
    await stubAdminPartners(page);

    await page.goto("/admin");

    const partnersTab = page.getByRole("tab", { name: "Partners" });
    await expect(partnersTab).toBeVisible();
    await partnersTab.click();

    // NL placeholder text
    await expect(
      page.getByPlaceholder("Zoek op naam of e-mail…"),
    ).toBeVisible();
    await expect(page.getByText("MakerSpace Antwerp")).toBeVisible();
  });
});

test.describe("GET /admin/partners API contract (stub)", () => {
  test("stub returns well-shaped partner list", async ({ page }) => {
    let interceptedResponse: Record<string, unknown> | null = null;

    await setLanguage(page, "en");
    await seedCookieConsent(page);
    await stubApi(page);
    await stubAdminCheck(page);
    await stubAdminBookings(page);

    await page.route("**/admin/partners**", async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const body = {
        partners: [
          {
            partner_id: 1,
            company_name: "Acme",
            active: true,
            activity_count: 2,
            restaurant_count: 1,
          },
        ],
        total: 1,
        page: 1,
        limit: 20,
      };
      interceptedResponse = body;
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    });

    await page.goto("/admin");

    // The partners list fetch only fires once the Partners tab mounts — click it
    // and block on the stubbed response before asserting the contract.
    const partnersResponse = page.waitForResponse(
      (res) => res.url().includes("/admin/partners") && res.request().method() === "GET",
    );
    await page.getByRole("tab", { name: "Partners" }).click();
    await partnersResponse;

    expect(interceptedResponse).not.toBeNull();
    const res = interceptedResponse as {
      partners: unknown[];
      total: number;
      page: number;
    };
    expect(res.total).toBe(1);
    expect(res.page).toBe(1);
    expect((res.partners as { partner_id: number }[])[0]?.partner_id).toBe(1);
  });
});
