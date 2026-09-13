import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import {
  applySeo,
  clearSeo,
  ROUTE_SEO,
  SITE_URL,
  type RouteSeoKey,
  type SeoMeta,
} from "../lib/seo";
import { notifyCritical } from "../lib/notify";

/** OpenGraph locale per UI language; falls back to the language code. */
const OG_LOCALE: Record<string, string> = { nl: "nl_BE", en: "en_US" };

/**
 * Declaratively manage the document `<head>` for a route (NOVA-36, per-route
 * NOVA-267). On mount and on every language/route change it writes the localized
 * title, description, canonical, robots, OpenGraph/Twitter, hreflang alternates
 * and Organization + Service JSON-LD, and clears them on unmount so the next
 * page starts clean.
 *
 * Hook form so pages with early returns (loading/error/guarded) still set their
 * meta — it must run before any conditional `return`. `<Seo>` is the equivalent
 * render-nothing component for pages without early returns.
 *
 * @param route  Typed route key into {@link ROUTE_SEO}.
 * @param path   Optional canonical-path override (e.g. `/bookings/42` for a
 *               `:id` route, where the registry only holds the base path).
 */
/**
 * Per-entity SEO override (NOVA taxonomy pages — category/food-type/theme).
 * When passed to {@link useSeo}/{@link Seo}, `title`/`description`/`image`
 * override the i18n route defaults (falling back to them when null/empty),
 * and `noindex` gates the robots tag directly instead of the route default.
 */
export interface EntitySeo {
  title?: string | null;
  description?: string | null;
  image?: string | null;
  noindex?: boolean;
}

export function useSeo(route: RouteSeoKey, path?: string, entity?: EntitySeo): void {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage ?? i18n.language ?? "nl";
  const entry = ROUTE_SEO[route];
  const canonicalPath = path ?? entry.path;

  const entTitle = entity?.title ?? null;
  const entDesc = entity?.description ?? null;
  const entImage = entity?.image ?? null;
  const entNoindex = entity?.noindex;

  useEffect(() => {
    try {
      const meta: SeoMeta = {
        lang,
        title: entTitle || t(`seo.${entry.key}.title`),
        description: entDesc || t(`seo.${entry.key}.description`),
        path: canonicalPath,
        image: entImage || `${SITE_URL}/og-share.svg`,
        ogLocale: OG_LOCALE[lang] ?? lang,
        siteName: t("seo.siteName"),
        noindex: entNoindex ?? !entry.index,
      };
      applySeo(meta);
    } catch (err) {
      // A broken head write must never crash the page, but it also must not be
      // swallowed — surface it to the shared alerter (CLAUDE.md observability).
      notifyCritical("web.seo", err, { route, path: canonicalPath });
    }
    return () => clearSeo();
    // `entry` is a stable module-constant reference for a given `route`.
  }, [t, lang, entry, canonicalPath, route, entTitle, entDesc, entImage, entNoindex]);
}

export interface SeoProps {
  /** Typed route key into {@link ROUTE_SEO}. */
  route: RouteSeoKey;
  /** Optional canonical-path override for `:id` routes. */
  path?: string;
  /** Optional per-entity content-gated SEO override. */
  entity?: EntitySeo;
}

/** Render-nothing wrapper around {@link useSeo} for pages without early returns. */
export function Seo({ route, path, entity }: SeoProps) {
  useSeo(route, path, entity);
  return null;
}
