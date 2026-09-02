/**
 * Task 7 (final-review fix): public sitemap.
 *
 * UNauthenticated — GET /sitemap.xml lists only active, non-noindex,
 * content-complete (image + description in BOTH languages)
 * category/food-type/theme URLs. This ELIGIBLE predicate is the server-side
 * URL-inclusion gate; it is intentionally consistent with the per-language
 * client-side noindex gate on the public taxon pages
 * (apps/web/src/pages/TaxonPage.tsx) — both keep thin/backfilled rows out of
 * search.
 *
 * Env `SITE_URL` (falls back to the production origin).
 */
import { Router, type IRouter } from "express";
import { query } from "@novel/db";
import type { AppDeps } from "../app.js";

const SITE_URL = (process.env["SITE_URL"] ?? "https://novelexperience.be").replace(/\/+$/, "");

/** A row is eligible when active, not noindex, has an image AND a description
 *  in BOTH languages. Keeps thin/unfinished pages out of the sitemap.
 *  Static clause — no user input, never interpolated with request data. */
const ELIGIBLE =
  `active AND NOT noindex AND image_url IS NOT NULL
     AND description_nl IS NOT NULL AND description_en IS NOT NULL`;

// themed_experiences stores its NL copy in `description` (not `description_nl`) —
// consistent with the theme queries in browse.ts / admin.ts. Same content gate,
// theme-specific NL column, so the sitemap query doesn't reference a missing column.
const ELIGIBLE_THEME =
  `active AND NOT noindex AND image_url IS NOT NULL
     AND description IS NOT NULL AND description_en IS NOT NULL`;

export function sitemapRouter(_deps: AppDeps): IRouter {
  const router = Router();

  router.get("/sitemap.xml", async (_req, res, next) => {
    try {
      const [cats, foods, themes] = await Promise.all([
        query<{ slug: string }>(
          // eslint-disable-next-line no-restricted-syntax -- safe: ${ELIGIBLE} is the static clause defined above; no request data is interpolated
          `SELECT slug FROM activity_categories WHERE ${ELIGIBLE}`,
          [],
        ),
        query<{ slug: string }>(
          // eslint-disable-next-line no-restricted-syntax -- safe: ${ELIGIBLE} is the static clause defined above; no request data is interpolated
          `SELECT slug FROM food_types WHERE ${ELIGIBLE}`,
          [],
        ),
        query<{ slug: string }>(
          // eslint-disable-next-line no-restricted-syntax -- safe: ${ELIGIBLE_THEME} is the static clause defined above; no request data is interpolated
          `SELECT slug FROM themed_experiences WHERE ${ELIGIBLE_THEME}`,
          [],
        ),
      ]);
      const urls = [
        ...cats.rows.map((r) => `/browse/category/${r.slug}`),
        ...foods.rows.map((r) => `/browse/food_type/${r.slug}`),
        ...themes.rows.map((r) => `/browse/theme/${r.slug}`),
      ];
      const body =
        `<?xml version="1.0" encoding="UTF-8"?>\n` +
        `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
        urls.map((u) => `  <url><loc>${SITE_URL}${u}</loc></url>`).join("\n") +
        `\n</urlset>\n`;
      res.set("Content-Type", "application/xml; charset=utf-8").send(body);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
