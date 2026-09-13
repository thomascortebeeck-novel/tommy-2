import { describe, it, expect, beforeEach } from "vitest";
import {
  applySeo,
  buildAlternates,
  buildSeoTags,
  canonicalUrl,
  clearSeo,
  ROUTE_SEO,
  SITE_URL,
  type SeoMeta,
} from "../seo";

/**
 * Unit coverage for the per-route SEO meta-builder (NOVA-267). The pure
 * {@link buildSeoTags}/{@link buildAlternates} core is asserted without a DOM;
 * {@link applySeo}/{@link clearSeo} are asserted against jsdom's document head.
 */

function meta(overrides: Partial<SeoMeta> = {}): SeoMeta {
  return {
    lang: "en",
    title: "novel? — Book your evening",
    description: "We plan the whole evening and keep it sealed until you arrive.",
    path: "/book",
    image: `${SITE_URL}/og-share.svg`,
    ogLocale: "en_US",
    siteName: "Novel Experience",
    ...overrides,
  };
}

function metaContent(tags: ReturnType<typeof buildSeoTags>, key: string): string | undefined {
  const tag = tags.metas.find(
    (m) => ("name" in m && m.name === key) || ("property" in m && m.property === key),
  );
  return tag?.content;
}

describe("route registry", () => {
  it("covers all 11 routes with unique keys", () => {
    // 11 since the standalone /quiz route was removed (2026-07-07).
    const entries = Object.values(ROUTE_SEO);
    expect(entries).toHaveLength(11);
    // experienceDetail deliberately shares the /browse base path (its real
    // /browse/:kind/:id canonical is passed at runtime), so paths dedupe to 10.
    expect(new Set(entries.map((e) => e.path)).size).toBe(10);
    expect(new Set(entries.map((e) => e.key)).size).toBe(11);
  });

  it("marks only the public landing page as indexable", () => {
    const indexable = Object.values(ROUTE_SEO).filter((e) => e.index);
    expect(indexable).toEqual([ROUTE_SEO.landing]);
  });
});

describe("canonicalUrl", () => {
  it("keeps the root trailing slash", () => {
    expect(canonicalUrl("/")).toBe(`${SITE_URL}/`);
  });

  it("strips a trailing slash from a sub-path", () => {
    expect(canonicalUrl("/browse/")).toBe(`${SITE_URL}/browse`);
  });

  it("builds an :id path", () => {
    expect(canonicalUrl("/bookings/42")).toBe(`${SITE_URL}/bookings/42`);
  });
});

describe("buildAlternates", () => {
  it("emits nl, en and x-default for a route", () => {
    const alts = buildAlternates("/browse");
    expect(alts.map((a) => a.hreflang)).toEqual(["nl", "en", "x-default"]);
    expect(alts.map((a) => a.href)).toEqual([
      `${SITE_URL}/browse?lang=nl`,
      `${SITE_URL}/browse?lang=en`,
      `${SITE_URL}/browse`,
    ]);
  });

  it("keeps the root slash before the query", () => {
    expect(buildAlternates("/").map((a) => a.href)).toContain(`${SITE_URL}/?lang=nl`);
  });
});

describe("buildSeoTags", () => {
  it("sets the title and a localized description", () => {
    const tags = buildSeoTags(meta());
    expect(tags.title).toBe("novel? — Book your evening");
    expect(metaContent(tags, "description")).toContain("sealed");
  });

  it("mirrors title/description into OpenGraph and Twitter", () => {
    const tags = buildSeoTags(meta());
    expect(metaContent(tags, "og:title")).toBe(tags.title);
    expect(metaContent(tags, "og:description")).toBe("We plan the whole evening and keep it sealed until you arrive.");
    expect(metaContent(tags, "og:type")).toBe("website");
    expect(metaContent(tags, "twitter:card")).toBe("summary_large_image");
    expect(metaContent(tags, "twitter:title")).toBe(tags.title);
    expect(metaContent(tags, "twitter:image")).toContain("/og-share.svg");
  });

  it("derives the alternate OG locale from the active one", () => {
    expect(metaContent(buildSeoTags(meta({ ogLocale: "en_US" })), "og:locale:alternate")).toBe("nl_BE");
    expect(metaContent(buildSeoTags(meta({ ogLocale: "nl_BE" })), "og:locale:alternate")).toBe("en_US");
  });

  it("emits robots noindex,follow only when requested", () => {
    expect(metaContent(buildSeoTags(meta()), "robots")).toBe("index,follow");
    expect(metaContent(buildSeoTags(meta({ noindex: true })), "robots")).toBe("noindex,follow");
  });

  it("includes the canonical and the three hreflang alternates", () => {
    const tags = buildSeoTags(meta());
    const canonical = tags.links.find((l) => l.rel === "canonical");
    expect(canonical?.href).toBe(`${SITE_URL}/book`);
    const alts = tags.links.filter((l) => l.rel === "alternate");
    expect(alts.map((l) => l.hreflang)).toEqual(["nl", "en", "x-default"]);
  });

  it("builds an Organization + Service JSON-LD graph linked by @id", () => {
    const graph = JSON.parse(buildSeoTags(meta()).jsonLd);
    expect(graph["@context"]).toBe("https://schema.org");
    const nodes = graph["@graph"] as Array<Record<string, unknown>>;
    const org = nodes.find((n) => n["@type"] === "Organization");
    const service = nodes.find((n) => n["@type"] === "Service");
    expect(org).toBeTruthy();
    expect(service).toBeTruthy();
    // The Service references the Organization as its provider.
    expect((service?.provider as { "@id": string })["@id"]).toBe(org?.["@id"]);
    expect((org?.areaServed as { name: string }).name).toBe("Antwerpen");
    expect(service?.inLanguage).toBe("en");
  });
});

describe("buildSeoTags robots gate", () => {
  it("noindex,follow when meta.noindex is true", () => {
    const tags = buildSeoTags({
      lang: "en", title: "T", description: "D", path: "/browse/category/x",
      image: "https://x/og.png", ogLocale: "en_US", siteName: "Novel", noindex: true,
    });
    const robots = tags.metas.find((m) => "name" in m && m.name === "robots");
    expect(robots && "content" in robots ? robots.content : "").toBe("noindex,follow");
  });

  it("index,follow when meta.noindex is false", () => {
    const tags = buildSeoTags({
      lang: "en", title: "T", description: "D", path: "/browse/category/x",
      image: "https://x/og.png", ogLocale: "en_US", siteName: "Novel", noindex: false,
    });
    const robots = tags.metas.find((m) => "name" in m && m.name === "robots");
    expect(robots && "content" in robots ? robots.content : "").toBe("index,follow");
  });
});

describe("applySeo / clearSeo (DOM)", () => {
  beforeEach(() => {
    document.head.innerHTML = "";
    document.title = "";
  });

  it("writes the title, lang, meta, canonical, hreflang and JSON-LD into the head", () => {
    applySeo(meta({ lang: "nl", ogLocale: "nl_BE", path: "/browse", noindex: true }));

    expect(document.title).toBe("novel? — Book your evening");
    expect(document.documentElement.lang).toBe("nl");
    expect(document.querySelector('meta[name="description"]')?.getAttribute("content")).toContain("sealed");
    expect(document.querySelector('meta[name="robots"]')?.getAttribute("content")).toBe("noindex,follow");
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(`${SITE_URL}/browse`);
    expect(document.querySelectorAll('link[rel="alternate"][hreflang]').length).toBe(3);
    expect(document.querySelector('link[rel="alternate"][hreflang="en"]')?.getAttribute("href")).toContain("lang=en");
    const ld = document.querySelector('script[type="application/ld+json"]')?.textContent ?? "{}";
    expect(JSON.parse(ld)["@graph"]).toHaveLength(2);
  });

  it("is idempotent — re-applying does not duplicate tags", () => {
    applySeo(meta());
    applySeo(meta({ title: "novel? — Explore experiences", path: "/browse" }));

    expect(document.querySelectorAll('meta[name="description"]').length).toBe(1);
    expect(document.querySelectorAll('link[rel="canonical"]').length).toBe(1);
    expect(document.querySelectorAll('link[rel="alternate"][hreflang]').length).toBe(3);
    expect(document.title).toBe("novel? — Explore experiences");
    expect(document.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(`${SITE_URL}/browse`);
  });

  it("clearSeo removes only the tags it owns", () => {
    document.head.innerHTML = `<meta name="keep" content="static" />`;
    applySeo(meta());
    clearSeo();

    expect(document.querySelector('meta[name="keep"]')).toBeTruthy();
    expect(document.querySelectorAll('link[rel="alternate"][hreflang]').length).toBe(0);
    expect(document.querySelector('meta[name="description"]')).toBeFalsy();
  });
});
