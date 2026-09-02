import { expect, type Page } from "@playwright/test";

export type Lang = "nl" | "en";

const LANG_KEY = "novel-lang";
export const BOOKING_ID = 4242;

/**
 * A booking snapshot the harness stages on `window.__E2E_BOOKING__` for the
 * Firestore-backed realtime read (mirrors the shape the worker projects).
 */
export interface E2EBooking {
  id: number;
  type: string;
  status: string;
  date: string;
  startTimePref: string;
  groupSize: number;
  budgetTier: number;
  venue?: { name: string; address: string } | null;
  revealSlots?: Array<{
    slotType: string;
    venueName: string;
    venueAddress: string;
    arrivalTime?: string;
  }> | null;
  rationaleTag?: string[];
  weatherHint?: "rain" | "cold" | null;
}

export function booking(status: string, overrides: Partial<E2EBooking> = {}): E2EBooking {
  return {
    id: BOOKING_ID,
    type: "single",
    status,
    date: "2026-07-03",
    startTimePref: "19:00",
    groupSize: 2,
    budgetTier: 2,
    venue: null,
    ...overrides,
  };
}

/**
 * Walk the mandatory onboarding quiz (/onboarding) to submission: 5 DoodleScale
 * questions (defaults are valid answers), then the consent step — mandatory
 * phone + T&C — and the finish button. Pass the localized button names.
 */
export async function completeOnboarding(
  page: Page,
  labels: { next: string; finish: string },
): Promise<void> {
  // Phase-1 consent gate (2026-07-19): arriving WITHOUT the signup bridge
  // (direct /onboarding navigation, Google path) shows T&C + marketing first.
  // Email signups that answered on the signup form skip straight to the quiz.
  const gate = await page
    .getByTestId("consent-continue")
    .isVisible()
    .catch(() => false);
  if (gate) {
    await page.getByTestId("consent-terms").check({ force: true });
    await page.getByTestId("consent-continue").click();
  }

  const progress = page.getByRole("progressbar");
  // Advance one doodle question at a time, confirming each landing
  // (aria-valuenow) before the next click so we never race React's re-render.
  for (let step = 2; step <= 5; step++) {
    await page.getByRole("button", { name: labels.next }).click();
    await expect(progress).toHaveAttribute("aria-valuenow", String(step));
  }
  // The 5th "Next" swaps the doodle stage for the phone-only final step.
  await page.getByRole("button", { name: labels.next }).click();
  await expect(page.getByTestId("onboarding-phone")).toBeVisible();

  // Phone is mandatory (WhatsApp delivery); consent is never asked here.
  await page.getByTestId("onboarding-phone").fill("+32470123456");
  await page.getByTestId("onboarding-finish").click();
}

/**
 * Block until webfonts have settled and the SPA has mounted, so a visual snapshot
 * captures the final Mystery look (Permanent Marker / Fredoka / Caveat) rather than
 * a fallback-font flash. `document.fonts.ready` resolves once all `@font-face`
 * loads requested so far have finished; we add a short rAF settle for layout.
 */
export async function waitForRender(page: Page): Promise<void> {
  await expect(page.locator("#root")).not.toBeEmpty();
  await page.evaluate(async () => {
    await (document as Document & { fonts: FontFaceSet }).fonts.ready;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
}

/**
 * Guest surfaces (landing, /signin) must be visited signed OUT. The e2e auth
 * seam signs the session IN by default (lib/e2e.ts, J8) and "/" redirects
 * authed users to /home since c08f22b (2026-07-13) — without this flag every
 * landing spec silently tests the dashboard instead. Passes in CI's fresh
 * `vite --mode e2e` server; locally the reuseExistingServer seam can mask it.
 */
export async function startSignedOut(page: Page): Promise<void> {
  await page.addInitScript(() => {
    (window as unknown as { __E2E_SIGNED_OUT__?: boolean }).__E2E_SIGNED_OUT__ = true;
  });
}

/** Pin language, stub the API, open the landing page and wait for fonts + mount. */
export async function gotoLanding(page: Page, lang: Lang): Promise<void> {
  await startSignedOut(page); // guests see the marketing page, not /home
  await setLanguage(page, lang);
  await stubApi(page);
  await page.goto("/");
  await waitForRender(page);
}

/**
 * Deterministic `/browse` listing (visual baselines NOVA-268 + browse smoke). The
 * real grid is data-driven, so we pin a fixed trio of results (one per entity
 * type, ascending budget) before navigation — otherwise a live seed change would
 * churn the snapshot for reasons unrelated to the Mystery look. Shape mirrors the
 * per-entity, mystery-safe rows of `GET /browse` (see BrowsePage.tsx).
 */
const VISUAL_EXPERIENCES = [
  { entityType: "activity", activity_id: 1, price_tier: 2, theme_tags: ["artsy"], categories: ["art"], distance_km: 3.1 },
  { entityType: "restaurant", restaurant_id: 2, price_tier: 3, theme_tags: ["cozy"], food_types: ["italian"], distance_km: 1.4 },
  { entityType: "themed", theme_id: 3, name: "Artist's Evening", slug: "artists-evening", price_tier: "themed", theme_tags: ["artsy"], distance_km: null },
] as const;

/**
 * Stub the browse listing (`GET /browse?…` on the API origin) with the fixed
 * fixture. The page itself lives at `/browse` too, so document navigations are
 * passed through — only the XHR/fetch data call is fulfilled.
 */
export async function stubExperiences(page: Page): Promise<void> {
  await page.route(/\/browse(\?.*)?$/, async (route) => {
    const req = route.request();
    if (req.method() !== "GET" || req.resourceType() === "document") return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ results: VISUAL_EXPERIENCES }),
    });
  });
}

/** Pin language + stubs, open `/browse` and wait for the card grid to settle. */
export async function gotoBrowse(page: Page, lang: Lang): Promise<void> {
  await setLanguage(page, lang);
  await stubApi(page);
  await stubExperiences(page);
  await page.goto("/browse");
  // Block on the async experiences query resolving into the card grid — the
  // transient loading spinner has no committed look worth pinning.
  await page.locator("[data-testid='browse-grid']").waitFor({ state: "visible" });
  await waitForRender(page);
}

/** Pin language + stubs (fresh account: tasteProfileDone=false), open the
 *  mandatory `/onboarding` quiz (question 1) and wait for mount. */
export async function gotoOnboarding(page: Page, lang: Lang): Promise<void> {
  await setLanguage(page, lang);
  // Phase-1 consent gate (2026-07-19): seed the signup bridge so the gate never
  // renders — clicking through it (`check({force:true})`) proved flaky in CI
  // (the disabled Continue swallowed clicks). Callers of this helper test the
  // QUIZ; signup-consent.spec.ts / onboarding-gate.spec.ts own the gate and
  // navigate directly without this helper.
  await seedSignupConsentBridge(page);
  await stubApi(page, { tasteProfileDone: false });
  await page.goto("/onboarding");
  await waitForRender(page);
}

/** Pin language + stubs, open the `/book` form and wait for mount. */
export async function gotoBooking(page: Page, lang: Lang): Promise<void> {
  await setLanguage(page, lang);
  await stubApi(page);
  await page.goto("/book");
  await waitForRender(page);
}

/** Pin the UI language before any app script runs (i18n reads localStorage first). */
export async function setLanguage(page: Page, lang: Lang): Promise<void> {
  await page.addInitScript(
    ([key, value]) => window.localStorage.setItem(key, value),
    [LANG_KEY, lang] as const,
  );
}

/**
 * Pre-accept the cookie banner (essentials only) so its fixed bottom overlay
 * never intercepts clicks on controls near the bottom of the viewport.
 * Mirrors the payload lib/consent.ts persists under `novel-consent`.
 */
export async function seedCookieConsent(page: Page): Promise<void> {
  await page.addInitScript(() => {
    // MUST mirror lib/consent.ts's StoredConsent + CONSENT_VERSION exactly: a
    // stale payload (e.g. the pre-advertising v1 this seeded until 2026-07-23)
    // is treated as unanswered, so the banner re-prompts and its fixed overlay
    // intercepts every bottom-of-viewport click — which silently broke the
    // a11y + admin suites for days while the Actions budget froze E2E runs.
    window.localStorage.setItem(
      "novel-consent",
      JSON.stringify({ v: 2, analytics: false, advertising: false, ts: new Date().toISOString() }),
    );
  });
}

/**
 * Seed the signup→onboarding consent bridge (novel-consent-pending, written by
 * SignInPage at email signup). Since the 2026-07-19 consent-first reorder,
 * /onboarding opens on the T&C gate for anyone WITHOUT this bridge — specs
 * that drive the quiz directly need it seeded or they stall on the gate.
 */
export async function seedSignupConsentBridge(page: Page): Promise<void> {
  await page.addInitScript(() => {
    window.localStorage.setItem(
      "novel-consent-pending",
      JSON.stringify({ termsAccepted: true, marketingOptIn: false }),
    );
  });
}

/**
 * Seed the realtime booking snapshot before navigation so it is present on
 * mount. Re-applied on every load (addInitScript), surviving reloads. Pass
 * `undefined` to leave it unset (loading state).
 */
export async function seedBooking(page: Page, snapshot: E2EBooking | "error" | null): Promise<void> {
  await page.addInitScript((snap) => {
    (window as unknown as { __E2E_BOOKING__?: unknown }).__E2E_BOOKING__ = snap;
  }, snapshot);
}

/** Push a new realtime snapshot into the live page and notify subscribers. */
export async function pushBooking(page: Page, snapshot: E2EBooking | "error" | null): Promise<void> {
  await page.evaluate((snap) => {
    (window as unknown as { __E2E_BOOKING__?: unknown }).__E2E_BOOKING__ = snap;
    window.dispatchEvent(new CustomEvent("e2e:booking"));
  }, snapshot);
}

/**
 * Prepare the page for an authenticated E2E session. In E2E mode
 * (VITE_E2E=true) the AuthContext seam automatically signs in E2E_USER, so
 * no explicit auth step is needed — this helper stubs the shared REST
 * boundary so protected routes can load data.
 */
export async function loginAsE2EUser(page: Page): Promise<void> {
  await stubApi(page);
}

/**
 * Stub the funnel's REST boundary (`GET /me`, `POST /quiz`, `POST /bookings`,
 * `PATCH /me/consent`). `tasteProfileDone` defaults to true so existing tests
 * pass OnboardingGuard. Set `failQuiz`/`failBooking` to exercise error states.
 */
export async function stubApi(
  page: Page,
  opts: { failQuiz?: boolean; failBooking?: boolean; tasteProfileDone?: boolean; isAdmin?: boolean } = {},
): Promise<void> {
  // Mirrors the real backend: POST /quiz creates the taste-profile row, so a
  // successful submit flips tasteProfileDone for every later GET /me — letting
  // onboarding-completion tests pass OnboardingGuard without re-stubbing.
  let tasteProfileDone = opts.tasteProfileDone ?? true;

  // Stub GET /me — needed by OnboardingGuard on /home, /browse, /book.
  await page.route(/\/me$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      // Keep this mirror of GET /me CURRENT: stale stubs rot invisibly.
      // termsAccepted/phoneVerified/emailVerified gate onboarding steps that
      // most specs assume are behind them (the gate specs stub their own /me);
      // isAdmin gates the ImpersonationBar since the /admin/check probe was
      // retired (PR #76) — both went unnoticed while the Actions-budget
      // freeze cancelled E2E runs (fixed 2026-07-23).
      body: JSON.stringify({
        uid: "e2e-user",
        userId: 1,
        email: "e2e@novel.test",
        name: "E2E",
        language: "en",
        tasteProfileDone,
        termsAccepted: true,
        phoneVerified: true,
        emailVerified: true,
        isAdmin: opts.isAdmin ?? false,
      }),
    });
  });

  // Stub /me/consent — POST captures T&C at signup (NOVA-3867), PATCH updates
  // marketing/channel prefs (NOVA-3869/3870).
  await page.route(/\/me\/consent$/, async (route) => {
    const method = route.request().method();
    if (method !== "PATCH" && method !== "POST") return route.fallback();
    return route.fulfill({ status: 200, contentType: "application/json", body: `{"ok":true}` });
  });

  // Stub PATCH /me/phone — mandatory phone save during onboarding.
  await page.route(/\/me\/phone$/, async (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    return route.fulfill({ status: 200, contentType: "application/json", body: `{"ok":true}` });
  });

  // Stub GET /me/profile — the booking form prefills its (required) home
  // address from here, so every submitting spec passes without per-spec fills.
  await page.route(/\/me\/profile$/, async (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        userId: 1,
        firstName: "E2E",
        lastName: "User",
        email: "e2e@novel.test",
        phone: "+32470000001",
        dob: null,
        city: null,
        interests: [],
        homeAddress: "Meir 1, 2000 Antwerpen",
        homeLat: 51.2194,
        homeLng: 4.4025,
        tasteProfileDone: true,
        stats: { planned: 0, saved: 0, past: 0 },
        restrictions: [],
        cuisineBlocklist: [],
        marketingOptIn: false,
        advertisingOptIn: false,
        whatsappEnabled: true,
        pushEnabled: false,
        termsAccepted: true,
        termsAcceptedAt: null,
        termsVersion: null,
      }),
    });
  });

  // Stub PATCH /me/address — the booking submit saves the address first.
  await page.route(/\/me\/address$/, async (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    return route.fulfill({ status: 200, contentType: "application/json", body: `{"ok":true}` });
  });

  await page.route("**/quiz", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    if (opts.failQuiz) {
      return route.fulfill({ status: 500, contentType: "application/json", body: `{"error":"boom"}` });
    }
    tasteProfileDone = true;
    return route.fulfill({ status: 201, contentType: "application/json", body: `{"ok":true}` });
  });

  await page.route("**/bookings", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    if (opts.failBooking) {
      return route.fulfill({ status: 500, contentType: "application/json", body: `{"error":"boom"}` });
    }
    return route.fulfill({
      status: 201,
      contentType: "application/json",
      // The real API returns { bookingId }; `id` kept for older assertions.
      body: JSON.stringify({ bookingId: BOOKING_ID, id: BOOKING_ID }),
    });
  });
}
