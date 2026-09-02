import { test, expect } from "@playwright/test";
import { seedCookieConsent, setLanguage, stubApi } from "./helpers";

/**
 * Admin "view as user" (read-only impersonation) E2E coverage (NOVA-314):
 * - Launcher visible, banner absent, for an admin with no active target.
 * - Launcher opens the search popover; typing surfaces a matching user.
 * - Picking a result starts the session: banner shows "Viewing as …", and the
 *   control-plane audit POST fires WITHOUT the X-Impersonate-User-Id header.
 * - A data-plane request (GET /me) after a reload DOES carry the header —
 *   the target persists across reload via sessionStorage.
 * - Exit stops the session: banner disappears, launcher returns, and the
 *   audit POST fires again with action: "stop".
 */

const USERS_FIXTURE = [
  {
    user_id: 1,
    first_name: "Jane",
    last_name: "Doe",
    email: "jane@example.com",
    language: "nl",
    created_at: "2026-01-15T10:00:00Z",
    booking_count: 0,
    taste_done: false,
  },
];

async function stubAdminCheck(page: Parameters<typeof stubApi>[0]): Promise<void> {
  await page.route("**/admin/check", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ isAdmin: true }),
    })
  );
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
        limit: 8,
      }),
    });
  });
}

async function stubImpersonationLog(page: Parameters<typeof stubApi>[0]): Promise<void> {
  await page.route("**/admin/impersonation/log", (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({ ok: true }),
    });
  });
}

test.describe("admin impersonation — view as user (happy path)", () => {
  test("start and stop a view-as session, with read-only header on data-plane calls only", async ({
    page,
  }) => {
    await setLanguage(page, "en");
    await seedCookieConsent(page);
    // isAdmin rides on GET /me since PR #76 (the /admin/check probe was
    // retired) — the ImpersonationBar only renders when this is true.
    await stubApi(page, { isAdmin: true });
    await stubAdminCheck(page);
    await stubAdminUsers(page);
    await stubImpersonationLog(page);

    await page.goto("/admin");

    // 1. Launcher visible, banner absent.
    const launcher = page.getByRole("button", { name: "View as user" });
    await expect(launcher).toBeVisible();
    await expect(page.getByTestId("impersonation-banner")).not.toBeVisible();

    // 2. Open the search popover.
    await launcher.click();
    const searchPopover = page.getByTestId("impersonation-search");
    await expect(searchPopover).toBeVisible();

    // 3. Search for the seeded user.
    await searchPopover.locator("input").fill("jane");
    const resultRow = searchPopover.getByText("Jane Doe");
    await expect(resultRow).toBeVisible();

    // 4. Pick the result — the control-plane audit POST must NOT carry the
    // impersonation header (it runs as the real admin).
    const logStartReq = page.waitForRequest("**/admin/impersonation/log");
    await resultRow.click();
    const startRequest = await logStartReq;
    expect(startRequest.postDataJSON().action).toBe("start");
    expect(startRequest.headers()["x-impersonate-user-id"]).toBeUndefined();

    // 5. Banner now shows the active target.
    const banner = page.getByTestId("impersonation-banner");
    await expect(banner).toBeVisible();
    await expect(banner).toContainText("Viewing as Jane Doe");

    // 6. The target persists in sessionStorage across a full page load, and a
    // data-plane request then carries the impersonation header. Since PR #76
    // /home fires TWO GET /me requests: OnboardingGuard's (data-plane, header
    // attached) and the ImpersonationBar's own admin gate ({asAdmin:true},
    // header deliberately suppressed) — so collect them all and assert the
    // split instead of racing whichever lands first.
    const meHeaders: Array<string | undefined> = [];
    page.on("request", (r) => {
      if (/\/me$/.test(r.url()) && r.method() === "GET") {
        meHeaders.push(r.headers()["x-impersonate-user-id"]);
      }
    });
    await page.goto("/home");
    await expect(banner).toBeVisible();
    await expect
      .poll(() => meHeaders.filter((h) => h === "1").length, { timeout: 10_000 })
      .toBeGreaterThan(0); // data-plane /me carried the target
    expect(meHeaders.every((h) => h === "1" || h === undefined)).toBe(true);

    // 7. Exit — the audit POST fires with action: "stop", then the launcher
    // returns and the banner is gone.
    const logStopReq = page.waitForRequest("**/admin/impersonation/log");
    await banner.getByRole("button", { name: "Exit" }).click();
    const stopRequest = await logStopReq;
    expect(stopRequest.postDataJSON().action).toBe("stop");

    await expect(banner).not.toBeVisible();
    await expect(page.getByRole("button", { name: "View as user" })).toBeVisible();
  });
});
