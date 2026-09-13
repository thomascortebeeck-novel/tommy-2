import { Router, type IRouter } from "express";
import { query } from "@novel/db";
import { CategoryCreate, CategoryUpdate, FoodTypeCreate, FoodTypeUpdate } from "@novel/shared";
import type { ZodType } from "zod";
import type { AppDeps } from "../app.js";
import { requireAuth, requireAdmin } from "./middleware.js";
import { notifySlack } from "../lib/notifySlack.js";

interface TaxonResource {
  path: string;          // "/activity-categories"
  table: string;         // "activity_categories"
  idColumn: string;      // "category_id"
  idKey: string;         // "categoryId"
  slugConstraint: string;// "activity_categories_slug_key"
  keyConstraint: string; // "activity_categories_key_key"
  slack: string;         // "admin/activity-categories"
  /** SQL scalar subquery (aliased associated_count) counting active links by key. */
  countSql: string;
  create: ZodType;
  update: ZodType;
}

type Row = Record<string, unknown>;

function mapRow(r: Row, idColumn: string, idKey: string) {
  return {
    [idKey]: Number(r[idColumn]),
    key: r["key"],
    slug: r["slug"],
    nameNl: r["name_nl"],
    nameEn: r["name_en"],
    descriptionNl: r["description_nl"],
    descriptionEn: r["description_en"],
    tags: r["tags"],
    imageAssetId: r["image_asset_id"],
    imageUrl: r["image_url"],
    seoTitleNl: r["seo_title_nl"],
    seoTitleEn: r["seo_title_en"],
    seoDescriptionNl: r["seo_description_nl"],
    seoDescriptionEn: r["seo_description_en"],
    ogImageUrl: r["og_image_url"],
    noindex: r["noindex"],
    active: r["active"],
    sortOrder: Number(r["sort_order"]),
    associatedCount: Number(r["associated_count"] ?? 0),
  };
}

function mountResource(router: IRouter, rc: TaxonResource): void {
  // LIST — includes archived (admin sees everything) + live associated count.
  router.get(rc.path, async (_req, res, next) => {
    try {
      const { rows } = await query<Row>(
        // eslint-disable-next-line no-restricted-syntax -- safe: ${rc.table}/${rc.countSql} are hardcoded identifiers from the mountResource configs below (never user input); SQL identifiers can't be parameterized
        `SELECT t.*, (${rc.countSql}) AS associated_count
           FROM ${rc.table} t
          ORDER BY t.active DESC, t.sort_order ASC, t.name_en ASC`,
        [],
      );
      res.json({ items: rows.map((r) => mapRow(r, rc.idColumn, rc.idKey)) });
    } catch (err) {
      next(err);
    }
  });

  // DETAIL
  router.get(`${rc.path}/:id`, async (req, res, next) => {
    const id = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(id)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }
    try {
      const { rows } = await query<Row>(
        // eslint-disable-next-line no-restricted-syntax -- safe: ${rc.table}/${rc.idColumn}/${rc.countSql} are hardcoded identifiers from the mountResource configs below (never user input); SQL identifiers can't be parameterized
        `SELECT t.*, (${rc.countSql}) AS associated_count
           FROM ${rc.table} t WHERE t.${rc.idColumn} = $1`,
        [id],
      );
      if (!rows[0]) {
        res.status(404).json({ error: "not_found" });
        return;
      }
      res.json(mapRow(rows[0], rc.idColumn, rc.idKey));
    } catch (err) {
      next(err);
    }
  });

  // CREATE
  router.post(rc.path, async (req, res, next) => {
    const parsed = rc.create.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const d = parsed.data as Record<string, unknown>;
    try {
      const { rows } = await query<Row>(
        // eslint-disable-next-line no-restricted-syntax -- safe: ${rc.table}/${rc.idColumn} are hardcoded identifiers from the mountResource configs below (never user input); SQL identifiers can't be parameterized
        `INSERT INTO ${rc.table}
           (key, slug, name_nl, name_en, description_nl, description_en, tags,
            image_asset_id, image_url, seo_title_nl, seo_title_en,
            seo_description_nl, seo_description_en, og_image_url, noindex, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
         RETURNING ${rc.idColumn}`,
        [
          d["key"], d["slug"], d["nameNl"], d["nameEn"],
          d["descriptionNl"] ?? null, d["descriptionEn"] ?? null, d["tags"] ?? [],
          d["imageAssetId"] ?? null, d["imageUrl"] ?? null,
          d["seoTitleNl"] ?? null, d["seoTitleEn"] ?? null,
          d["seoDescriptionNl"] ?? null, d["seoDescriptionEn"] ?? null,
          d["ogImageUrl"] ?? null, d["noindex"] ?? false, d["sortOrder"] ?? 0,
        ],
      );
      void notifySlack(rc.slack, "created", { slug: d["slug"], name: d["nameEn"] });
      res.status(201).json({ id: Number(rows[0]![rc.idColumn]), slug: d["slug"] });
    } catch (err) {
      const c = (err as { constraint?: string }).constraint;
      if (c === rc.slugConstraint) { res.status(409).json({ error: "slug_taken" }); return; }
      if (c === rc.keyConstraint) { res.status(409).json({ error: "key_taken" }); return; }
      next(err);
    }
  });

  // UPDATE (presence-based partial; key + slug immutable)
  // A field ABSENT from the body leaves its column untouched. A field PRESENT
  // as `null` clears the column. A field present with a value sets it. This is
  // what lets the edit form clear image/SEO/name fields — COALESCE could only
  // ever replace, never clear, since it can't tell "not sent" from "sent null".
  router.patch(`${rc.path}/:id`, async (req, res, next) => {
    const id = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(id)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }
    const parsed = rc.update.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "validation", issues: parsed.error.issues });
      return;
    }
    const d = parsed.data as Record<string, unknown>;
    // Fixed camelKey -> snake_case column map. Identifiers are compile-time
    // constants (never derived from request input), so interpolating them
    // below is injection-safe; only the values are parameterized.
    const COLUMN_MAP: Record<string, string> = {
      nameNl: "name_nl", nameEn: "name_en",
      descriptionNl: "description_nl", descriptionEn: "description_en",
      tags: "tags", imageAssetId: "image_asset_id", imageUrl: "image_url",
      seoTitleNl: "seo_title_nl", seoTitleEn: "seo_title_en",
      seoDescriptionNl: "seo_description_nl", seoDescriptionEn: "seo_description_en",
      ogImageUrl: "og_image_url", noindex: "noindex",
      active: "active", sortOrder: "sort_order",
    };
    const setClauses: string[] = [];
    const params: unknown[] = [];
    for (const [camelKey, column] of Object.entries(COLUMN_MAP)) {
      if (d[camelKey] !== undefined) {
        params.push(d[camelKey]);
        setClauses.push(`${column} = $${params.length}`);
      }
    }
    setClauses.push("updated_at = now()");
    params.push(id);
    try {
      const { rowCount } = await query(
        // eslint-disable-next-line no-restricted-syntax -- safe: ${rc.table}/${rc.idColumn} are hardcoded identifiers from the mountResource configs below, and setClauses are built only from the fixed COLUMN_MAP above (never user input); SQL identifiers can't be parameterized
        `UPDATE ${rc.table} SET ${setClauses.join(", ")} WHERE ${rc.idColumn} = $${params.length}`,
        params,
      );
      if (rowCount === 0) { res.status(404).json({ error: "not_found" }); return; }
      res.json({ ok: true, [rc.idKey]: id });
    } catch (err) {
      next(err);
    }
  });

  // ARCHIVE (soft delete)
  router.delete(`${rc.path}/:id`, async (req, res, next) => {
    const id = parseInt(req.params["id"] ?? "", 10);
    if (isNaN(id)) {
      res.status(400).json({ error: "invalid_id" });
      return;
    }
    try {
      const { rowCount } = await query(
        // eslint-disable-next-line no-restricted-syntax -- safe: ${rc.table}/${rc.idColumn} are hardcoded identifiers from the mountResource configs below (never user input); SQL identifiers can't be parameterized
        `UPDATE ${rc.table} SET active = false, updated_at = now() WHERE ${rc.idColumn} = $1`,
        [id],
      );
      if (rowCount === 0) { res.status(404).json({ error: "not_found" }); return; }
      void notifySlack(rc.slack, "archived", { id });
      res.json({ ok: true, [rc.idKey]: id, archived: true });
    } catch (err) {
      next(err);
    }
  });
}

const ACTIVITY_COUNT =
  `SELECT count(*) FROM activity_has_category ahc
     JOIN activities a ON a.activity_id = ahc.activity_id
    WHERE ahc.category = t.key AND a.active`;

const RESTAURANT_COUNT =
  `SELECT count(*) FROM restaurant_has_food_type rft
     JOIN restaurants r ON r.restaurant_id = rft.restaurant_id
    WHERE rft.food_type = t.key AND r.active`;

export function taxaRouter(deps: AppDeps): IRouter {
  const router = Router();
  router.use(requireAuth(deps));
  router.use(requireAdmin(deps));

  mountResource(router, {
    path: "/activity-categories",
    table: "activity_categories",
    idColumn: "category_id",
    idKey: "categoryId",
    slugConstraint: "activity_categories_slug_key",
    keyConstraint: "activity_categories_key_key",
    slack: "admin/activity-categories",
    countSql: ACTIVITY_COUNT,
    create: CategoryCreate,
    update: CategoryUpdate,
  });

  mountResource(router, {
    path: "/food-types",
    table: "food_types",
    idColumn: "food_type_id",
    idKey: "foodTypeId",
    slugConstraint: "food_types_slug_key",
    keyConstraint: "food_types_key_key",
    slack: "admin/food-types",
    countSql: RESTAURANT_COUNT,
    create: FoodTypeCreate,
    update: FoodTypeUpdate,
  });

  return router;
}
