import { test, expect, type Page } from "@playwright/test";
import { setLanguage, startSignedOut, type Lang } from "./helpers";

/**
 * Per-route SEO / share-card render check (NOVA-36, extended NOVA-267). Confirms
 * every route exposes a unique localized title + description, canonical, robots,
 * OpenGraph + Twitter card tags, the NL/EN/x-default hreflang alternates and the
 * Organization + Service JSON-LD graph — after the in-app <Seo> layer applies
 * them. Protected routes are reachable through the app's E2E auth seam
 * (`vite --mode e2e` → the fake signed-in user), so the head is asserted on
 * whatever state the route mounts in (loading/guarded included).
 */

interface RouteCase {
  path: string;
  /** Substring expected in the localized <title> per language. */
  title: { nl: string; en: string };
  /** Trailing canonical path segment expected. */
  canonical: string;
  indexable: boolean;
}

const ROUTES: RouteCase[] = [
  // Landing title dropped the couples-only framing (brand-voice rule): now
  // "Verrassende momenten in Antwerpen" / "Surprise moments in Antwerp".
  { path: "/", title: { nl: "momenten in Antwerpen", en: "moments in Antwerp" }, canonical: "/", indexable: true },
  { path: "/signin", title: { nl: "Welkom terug", en: "Welcome back" }, canonical: "/signin", indexable: false },
  { path: "/home", title: { nl: "Jullie avonden", en: "Your evenings" }, canonical: "/home", indexable: false },
  { path: "/browse", title: { nl: "Ontdek ervaringen", en: "Explore experiences" }, canonical: "/browse", indexable: false },
  { path: "/book", title: { nl: "Boek jullie avond", en: "Book your evening" }, canonical: "/book", indexable: false },
  { path: "/bookings/4242", title: { nl: "Jullie boeking", en: "Your booking" }, canonical: "/bookings/4242", indexable: false },
  { path: "/admin", title: { nl: "Goedkeuringswachtrij", en: "Approval queue" }, canonical: "/admin", indexable: false },
];

const LANGS: Lang[] = ["nl", "en"];

function content(page: Page, selector: string) {
  return page.locator(selector).getAttribute("content");
}

for (const lang of LANGS) {
  for (const route of ROUTES) {
    test(`${route.path} exposes per-route SEO + share-card meta (${lang})`, async ({ page }) => {
      // Each route is compiled on demand by the Vite dev server; the first hit can
      // be slow when this spec runs in isolation, so allow extra headroom.
      test.slow();
      // "/" redirects the seam's signed-in user to /home, which carries the
      // WRONG head for this row — the marketing landing is a guest surface.
      if (route.path === "/") await startSignedOut(page);
      await setLanguage(page, lang);
      // domcontentloaded (not the default "load") so navigation doesn't block on the
      // Google-hosted font stylesheet; the #root wait below confirms the SPA mounted.
      await page.goto(route.path, { waitUntil: "domcontentloaded" });

      // App mounted (the headless render the PRD describes).
      await expect(page.locator("#root")).not.toBeEmpty();

      // Localized, route-unique title + a non-empty description.
      await expect(page).toHaveTitle(new RegExp(route.title[lang]));
      const desc = await content(page, 'meta[name="description"]');
      expect(desc?.length ?? 0).toBeGreaterThan(0);

      // Canonical points at this route's clean URL.
      const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
      expect(canonical).toMatch(/^https?:\/\//);
      expect(canonical?.replace(/\/$/, "")).toContain(route.canonical.replace(/\/$/, ""));

      // robots reflects whether the route is publicly indexable.
      expect(await content(page, 'meta[name="robots"]')).toBe(
        route.indexable ? "index,follow" : "noindex,follow",
      );

      // OpenGraph + Twitter, localized.
      expect(await content(page, 'meta[property="og:type"]')).toBe("website");
      expect(await content(page, 'meta[property="og:title"]')).toContain(route.title[lang]);
      expect(await content(page, 'meta[property="og:locale"]')).toBe(lang === "nl" ? "nl_BE" : "en_US");
      expect(await content(page, 'meta[property="og:image"]')).toContain("/og-share.svg");
      expect(await content(page, 'meta[name="twitter:card"]')).toBe("summary_large_image");
      expect(await content(page, 'meta[name="twitter:image"]')).toContain("/og-share.svg");

      // hreflang alternates: NL, EN and x-default.
      expect(await page.locator('link[rel="alternate"][hreflang="nl"]').getAttribute("href")).toContain("lang=nl");
      expect(await page.locator('link[rel="alternate"][hreflang="en"]').getAttribute("href")).toContain("lang=en");
      await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveCount(1);

      // JSON-LD graph describing the Antwerp Organization + Service.
      const ld = await page.locator('script[type="application/ld+json"]').first().textContent();
      const data = JSON.parse(ld ?? "{}");
      const types = ((data["@graph"] ?? []) as Array<{ "@type": string }>).map((n) => n["@type"]);
      expect(types).toContain("Organization");
      expect(types).toContain("Service");
    });
  }
}
