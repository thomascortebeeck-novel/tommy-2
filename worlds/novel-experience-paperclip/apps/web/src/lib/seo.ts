/**
 * Client-side `<head>` management for the SPA (NOVA-36, per-route NOVA-267). The
 * app is fully client-rendered, so SEO/OpenGraph/Twitter tags, hreflang
 * alternates and JSON-LD are injected into the document head on mount and kept
 * in sync with the active UI language and the current route. A headless render
 * (`chrome --headless --dump-dom`) reflects these tags because they are applied
 * synchronously in a `useEffect` after hydration.
 *
 * The tag *shape* is produced by the pure {@link buildSeoTags} builder (unit
 * tested, no DOM), and {@link applySeo} is the thin idempotent DOM writer on top.
 * No `react-helmet` dependency — the surface is tiny and the imperative DOM
 * writes are deterministic, idempotent (keyed by a `data-seo` marker), and
 * cleaned up when the owning component unmounts.
 */

/** Absolute site origin used for canonical + OpenGraph URLs (no trailing slash). */
export const SITE_URL = (
  (import.meta.env.VITE_SITE_URL as string | undefined) ?? "https://novelexperience.be"
).replace(/\/+$/, "");

/** Marker attribute so we only ever touch tags this module owns. */
const OWNED = "data-seo";

/** Canonical service type used across the Service JSON-LD (language-neutral). */
const SERVICE_TYPE = "Surprise date-night planning for couples";

export interface SeoMeta {
  /** UI language (BCP-47), e.g. "nl" or "en". */
  lang: string;
  title: string;
  description: string;
  /** Path of the current page, e.g. "/" — combined with SITE_URL for canonical. */
  path: string;
  /** Absolute share-image URL (OpenGraph/Twitter). */
  image: string;
  /** OpenGraph locale, e.g. "nl_BE" / "en_US". */
  ogLocale: string;
  siteName: string;
  /**
   * When true, emit `robots: noindex,follow` — the app-internal routes
   * (sign-in, the funnel, admin) carry no public SEO value and must stay out of
   * the index. Only the public landing page is indexable.
   */
  noindex?: boolean;
}

/**
 * The per-route metadata layer. Each entry maps a typed route key to its i18n
 * copy key (under `seo.`), its canonical path and whether it is indexable. The
 * `<Seo>`/`useSeo` consumers read `seo.<key>.title` + `seo.<key>.description`.
 */
export interface RouteSeo {
  /** i18n key under `seo.` holding `title` + `description`. */
  key: string;
  /** Canonical path for the route (a `:id` route passes an override at runtime). */
  path: string;
  /** Public + indexable. Only the landing page is. */
  index: boolean;
}

export const ROUTE_SEO = {
  landing: { key: "landing", path: "/", index: true },
  signin: { key: "signin", path: "/signin", index: false },
  home: { key: "home", path: "/home", index: false },
  browse: { key: "browse", path: "/browse", index: false },
  // Public experience detail pages (J1). Base path only — the page passes the
  // full /browse/:kind/:id canonical via the useSeo `path` override.
  experienceDetail: { key: "experienceDetail", path: "/browse", index: false },
  book: { key: "book", path: "/book", index: false },
  bookingStatus: { key: "bookingStatus", path: "/bookings", index: false },
  profile: { key: "profile", path: "/profile", index: false },
  admin: { key: "admin", path: "/admin", index: false },
  gift: { key: "gift", path: "/gift", index: false },
  redeem: { key: "redeem", path: "/redeem", index: false },
} as const satisfies Record<string, RouteSeo>;

export type RouteSeoKey = keyof typeof ROUTE_SEO;

type MetaTag =
  | { name: string; content: string }
  | { property: string; content: string };

interface LinkTag {
  rel: string;
  href: string;
  /** Present only for `rel="alternate"` hreflang variants. */
  hreflang?: string;
}

export interface SeoTags {
  title: string;
  lang: string;
  metas: MetaTag[];
  links: LinkTag[];
  /** Serialized JSON-LD `@graph` (Organization + Service). */
  jsonLd: string;
}

/** Absolute canonical URL for a path (root keeps its trailing slash). */
export function canonicalUrl(path: string): string {
  if (path === "/") return `${SITE_URL}/`;
  return `${SITE_URL}${path.startsWith("/") ? "" : "/"}${path.replace(/\/+$/, "")}`;
}

/**
 * Per-language hreflang alternates for a canonical path. NL/EN share the same
 * route (language is a client preference, not a URL segment), so we expose a
 * `?lang=` variant per language — and the i18n detector reads `lang` from the
 * querystring, so each alternate genuinely serves that language. `x-default`
 * points at the clean canonical (NL is the fallback language).
 */
export function buildAlternates(path: string): Array<{ hreflang: string; href: string }> {
  const base = canonicalUrl(path);
  const sep = base.includes("?") ? "&" : "?";
  return [
    { hreflang: "nl", href: `${base}${sep}lang=nl` },
    { hreflang: "en", href: `${base}${sep}lang=en` },
    { hreflang: "x-default", href: base },
  ];
}

/**
 * JSON-LD structured data: an `Organization` for the brand plus the `Service`
 * it offers (surprise date-night planning in Antwerp), linked by `@id`. Emitted
 * as a `@graph` so a single script carries both nodes.
 */
function buildJsonLd(meta: SeoMeta, url: string): string {
  const orgId = `${SITE_URL}/#organization`;
  const area = { "@type": "City", name: "Antwerpen" };
  return JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": orgId,
        name: meta.siteName,
        url: `${SITE_URL}/`,
        logo: `${SITE_URL}/og-share.svg`,
        image: meta.image,
        description: meta.description,
        knowsLanguage: ["nl", "en"],
        areaServed: area,
        address: {
          "@type": "PostalAddress",
          addressLocality: "Antwerpen",
          addressCountry: "BE",
        },
      },
      {
        "@type": "Service",
        "@id": `${SITE_URL}/#service`,
        name: meta.siteName,
        serviceType: SERVICE_TYPE,
        provider: { "@id": orgId },
        areaServed: area,
        description: meta.description,
        inLanguage: meta.lang,
        availableLanguage: ["nl", "en"],
        priceRange: "€€-€€€€",
        url,
      },
    ],
  });
}

/**
 * Pure builder: turn a {@link SeoMeta} into the exact tag set the page needs.
 * No DOM access — this is the unit-tested core; {@link applySeo} writes it.
 */
export function buildSeoTags(meta: SeoMeta): SeoTags {
  const url = canonicalUrl(meta.path);
  const altOgLocale = meta.ogLocale === "nl_BE" ? "en_US" : "nl_BE";

  const metas: MetaTag[] = [
    { name: "description", content: meta.description },
    { name: "robots", content: meta.noindex ? "noindex,follow" : "index,follow" },
    // OpenGraph
    { property: "og:type", content: "website" },
    { property: "og:site_name", content: meta.siteName },
    { property: "og:title", content: meta.title },
    { property: "og:description", content: meta.description },
    { property: "og:url", content: url },
    { property: "og:locale", content: meta.ogLocale },
    { property: "og:locale:alternate", content: altOgLocale },
    { property: "og:image", content: meta.image },
    { property: "og:image:type", content: "image/svg+xml" },
    { property: "og:image:width", content: "1200" },
    { property: "og:image:height", content: "630" },
    { property: "og:image:alt", content: meta.siteName },
    // Twitter
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: meta.title },
    { name: "twitter:description", content: meta.description },
    { name: "twitter:image", content: meta.image },
    { name: "twitter:image:alt", content: meta.siteName },
  ];

  const links: LinkTag[] = [
    { rel: "canonical", href: url },
    ...buildAlternates(meta.path).map((a) => ({
      rel: "alternate",
      href: a.href,
      hreflang: a.hreflang,
    })),
  ];

  return { title: meta.title, lang: meta.lang, metas, links, jsonLd: buildJsonLd(meta, url) };
}

function upsertMeta(tag: MetaTag): void {
  const key = "name" in tag ? `meta[name="${tag.name}"]` : `meta[property="${tag.property}"]`;
  let el = document.head.querySelector<HTMLMetaElement>(key);
  if (!el) {
    el = document.createElement("meta");
    if ("name" in tag) el.setAttribute("name", tag.name);
    else el.setAttribute("property", tag.property);
    el.setAttribute(OWNED, "");
    document.head.appendChild(el);
  }
  el.setAttribute("content", tag.content);
}

function upsertLink(tag: LinkTag): void {
  // Adopt a static baseline tag (from index.html) if present, else create one.
  // hreflang alternates are keyed by (rel, hreflang); the canonical is the lone
  // rel="canonical" without an hreflang attribute.
  const sel = tag.hreflang
    ? `link[rel="${tag.rel}"][hreflang="${tag.hreflang}"]`
    : `link[rel="${tag.rel}"]:not([hreflang])`;
  let el = document.head.querySelector<HTMLLinkElement>(sel);
  if (!el) {
    el = document.createElement("link");
    el.setAttribute("rel", tag.rel);
    if (tag.hreflang) el.setAttribute("hreflang", tag.hreflang);
    el.setAttribute(OWNED, "");
    document.head.appendChild(el);
  }
  el.setAttribute("href", tag.href);
}

function upsertJsonLd(json: string): void {
  // Adopt the static baseline JSON-LD (from index.html) if present.
  let el = document.head.querySelector<HTMLScriptElement>(`script[type="application/ld+json"]`);
  if (!el) {
    el = document.createElement("script");
    el.setAttribute("type", "application/ld+json");
    el.setAttribute(OWNED, "");
    document.head.appendChild(el);
  }
  el.textContent = json;
}

/**
 * Apply all SEO tags for a page. Idempotent — safe to call on every language or
 * route change. Tags persist until {@link clearSeo} or replacement.
 */
export function applySeo(meta: SeoMeta): void {
  const tags = buildSeoTags(meta);

  document.title = tags.title;
  document.documentElement.lang = tags.lang;

  for (const m of tags.metas) upsertMeta(m);
  for (const l of tags.links) upsertLink(l);
  upsertJsonLd(tags.jsonLd);
}

/** Remove every tag this module owns (component unmount). */
export function clearSeo(): void {
  document.head.querySelectorAll(`[${OWNED}]`).forEach((el) => el.remove());
}
