/**
 * Admin themed-experiences CRUD (2026-07-11). Admin authors themes (title,
 * description, paired venues, tags); each gets a public /browse/theme/:slug
 * page. "Delete" ARCHIVES (active=false) — the no-DELETE rail (§24.2) plus the
 * bookings.theme_id FK forbid removal.
 */
import type { IRouter } from "express";
import { query } from "@novel/db";
import { ThemeCreate, ThemeUpdate } from "@novel/shared";
import { notifySlack } from "../../lib/notifySlack.js";

export function registerThemeRoutes(router: IRouter): void {
  // GET /admin/themes — all themes incl. archived (admin sees everything).
  router.get("/themes", async (_req, res, next) => {
    try {
      const { rows } = await query<{
        theme_id: number; name: string; name_en: string | null; slug: string;
        description: string | null; description_en: string | null;
        activity_id: number | null; restaurant_id: number | null;
        theme_tags: string[]; active: boolean;
        image_asset_id: string | null; image_url: string | null;
        seo_title_nl: string | null; seo_title_en: string | null;
        seo_description_nl: string | null; seo_description_en: string | null;
        og_image_url: string | null; noindex: boolean;
      }>(
        `SELECT theme_id, name, name_en, slug, description, description_en, activity_id, restaurant_id,
                theme_tags, active, image_asset_id, image_url, seo_title_nl, seo_title_en,
                seo_description_nl, seo_description_en, og_image_url, noindex
           FROM themed_experiences ORDER BY active DESC, name ASC`,
        [],
      );
      res.json({
        themes: rows.map((r) => ({
          themeId: Number(r.theme_id),
          name: r.name,
          nameEn: r.name_en,
          slug: r.slug,
          description: r.description,
          activityId: r.activity_id === null ? null : Number(r.activity_id),
          restaurantId: r.restaurant_id === null ? null : Number(r.restaurant_id),
          themeTags: r.theme_tags,
          active: r.active,
          descriptionEn: r.description_en,
          imageAssetId: r.image_asset_id,
          imageUrl: r.image_url,
          seoTitleNl: r.seo_title_nl,
          seoTitleEn: r.seo_title_en,
          seoDescriptionNl: r.seo_description_nl,
          seoDescriptionEn: r.seo_description_en,
          ogImageUrl: r.og_image_url,
          noindex: r.noindex,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  // POST /admin/themes — create a theme (+ its public /browse/theme/:slug page).
  router.post("/themes", async (req, res, next) => {
    const parsed = ThemeCreate.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const d = parsed.data;
    try {
      const { rows } = await query<{ theme_id: number }>(
        `INSERT INTO themed_experiences
           (name, name_en, slug, description, description_en, activity_id, restaurant_id, theme_tags,
            image_asset_id, image_url, seo_title_nl, seo_title_en,
            seo_description_nl, seo_description_en, og_image_url, noindex)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
         RETURNING theme_id`,
        [
          d.name, d.nameEn ?? null, d.slug, d.description ?? null, d.descriptionEn ?? null,
          d.activityId ?? null, d.restaurantId ?? null, d.themeTags,
          d.imageAssetId ?? null, d.imageUrl ?? null,
          d.seoTitleNl ?? null, d.seoTitleEn ?? null,
          d.seoDescriptionNl ?? null, d.seoDescriptionEn ?? null,
          d.ogImageUrl ?? null, d.noindex ?? false,
        ],
      );
      void notifySlack("admin/themes", "theme created", { slug: d.slug, name: d.name });
      res.status(201).json({ themeId: Number(rows[0]!.theme_id), slug: d.slug });
    } catch (err) {
      // Unique slug collision → 409, not 500.
      if ((err as { constraint?: string }).constraint === "themed_experiences_slug_key") {
        res.status(409).json({ error: "slug_taken" });
        return;
      }
      next(err);
    }
  });

  // PATCH /admin/themes/:id — edit fields (slug is immutable to keep URLs stable).
  router.patch("/themes/:id", async (req, res, next) => {
    const themeId = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(themeId)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }
    const parsed = ThemeUpdate.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const d = parsed.data as Record<string, unknown>;
    // Presence-based partial update (FU3): a field ABSENT from the body leaves
    // its column untouched; present as `null` clears it; present with a value
    // sets it. COALESCE could only ever replace, never clear, since it can't
    // tell "not sent" from "sent null". Fixed camelKey -> snake_case column
    // map: identifiers are compile-time constants (never request input), so
    // interpolating them below is injection-safe; only values are parameterized.
    const COLUMN_MAP: Record<string, string> = {
      name: "name", nameEn: "name_en",
      description: "description", descriptionEn: "description_en",
      activityId: "activity_id", restaurantId: "restaurant_id",
      themeTags: "theme_tags",
      imageAssetId: "image_asset_id", imageUrl: "image_url",
      seoTitleNl: "seo_title_nl", seoTitleEn: "seo_title_en",
      seoDescriptionNl: "seo_description_nl", seoDescriptionEn: "seo_description_en",
      ogImageUrl: "og_image_url", noindex: "noindex", active: "active",
    };
    const setClauses: string[] = [];
    const params: unknown[] = [];
    for (const [camelKey, column] of Object.entries(COLUMN_MAP)) {
      if (d[camelKey] !== undefined) {
        params.push(d[camelKey]);
        setClauses.push(`${column} = $${params.length}`);
      }
    }
    // themed_experiences has no updated_at column, so unlike taxa.ts the SET
    // can legitimately be empty — guard rather than issue a no-op UPDATE.
    if (setClauses.length === 0) {
      res.status(400).json({ error: "no_fields" });
      return;
    }
    params.push(themeId);
    try {
      const { rowCount } = await query(
        // eslint-disable-next-line no-restricted-syntax -- safe: setClauses are built only from the fixed COLUMN_MAP above (never user input); SQL identifiers can't be parameterized
        `UPDATE themed_experiences SET ${setClauses.join(", ")} WHERE theme_id = $${params.length}`,
        params,
      );
      if (rowCount === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      res.json({ ok: true, themeId });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /admin/themes/:id — ARCHIVE (active=false). Never removes the row
  // (no-DELETE rail; bookings reference theme_id). Reversible via PATCH active.
  router.delete("/themes/:id", async (req, res, next) => {
    const themeId = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(themeId)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }
    try {
      const { rowCount } = await query(
        `UPDATE themed_experiences SET active = false WHERE theme_id = $1`,
        [themeId],
      );
      if (rowCount === 0) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      void notifySlack("admin/themes", "theme archived", { themeId });
      res.json({ ok: true, themeId, archived: true });
    } catch (err) {
      next(err);
    }
  });
}
