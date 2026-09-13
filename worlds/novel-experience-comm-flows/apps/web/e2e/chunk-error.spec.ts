import { test, expect } from "@playwright/test";
import { setLanguage } from "./helpers";

/**
 * ChunkErrorBoundary E2E — NOVA-3189
 *
 * Happy path: ChunkErrorBoundary wraps <Suspense> and must NOT interfere with
 * normal lazy-chunk loading across multiple pages.
 *
 * Error path: aborting JS chunk requests forces a dynamic-import failure; the
 * boundary (or the outer ErrorBoundary for non-chunk typed errors) must surface
 * a reload button rather than a blank screen.
 *
 * Note: in Vite dev mode the modulepreload path differs from production, so the
 * vite:preloadError auto-reload is exercised manually in prod; the error
 * boundary fallback is tested here via aborted network requests.
 */

test.describe("ChunkErrorBoundary — happy path", () => {
  test("landing page loads without chunk error pill (EN)", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByText(/tap to reload/i)).not.toBeVisible();
    // The page renders content (not blank / not an error boundary)
    await expect(page.locator("#root")).not.toBeEmpty();
  });

  test("sign-in page lazy-loads without triggering boundary (EN)", async ({
    page,
  }) => {
    await page.goto("/signin");
    await expect(page.getByText(/tap to reload/i)).not.toBeVisible();
    await expect(
      page.getByRole("heading", { name: /welcome back/i })
    ).toBeVisible();
  });

  test("sign-in page lazy-loads without triggering boundary (NL)", async ({
    page,
  }) => {
    // The app reads `novel-lang` (not i18nextLng) — use the shared helper.
    await setLanguage(page, "nl");
    await page.goto("/signin");
    await expect(page.getByText(/tik om te herladen/i)).not.toBeVisible();
    await expect(
      page.getByRole("heading", { name: /welkom terug/i })
    ).toBeVisible();
  });
});

test.describe("ChunkErrorBoundary — chunk failure fallback", () => {
  test("shows a reload button when a lazy chunk cannot be fetched", async ({
    page,
  }) => {
    // Abort only the SignInPage module (dev serves /src/pages/SignInPage.tsx,
    // a build serves /assets/SignInPage-<hash>.js). A broader pattern also
    // aborts eagerly imported modules (e.g. LandingPage), which kills the
    // whole initial import graph so React never mounts and no boundary shows.
    await page.route(/SignInPage/, (route) => route.abort("failed"));

    // Navigate to a page whose lazy chunk will be aborted
    await page.goto("/signin", { waitUntil: "domcontentloaded" });

    // Either the ChunkErrorBoundary pill or the outer ErrorBoundary reload
    // button must appear — either way the user has a path forward.
    await expect(
      page.getByRole("button", { name: /reload|tap to reload|herladen/i })
    ).toBeVisible({ timeout: 15_000 });
  });
});
