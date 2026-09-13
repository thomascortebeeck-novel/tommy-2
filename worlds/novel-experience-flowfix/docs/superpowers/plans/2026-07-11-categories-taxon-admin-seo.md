# Categories admin, shared taxon page & public SEO — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Promote activity categories and food-types into first-class, admin-editable records with bilingual Airbnb-style public landing pages, give themes the same rich fields, and turn category/food-type/theme pages into content-gated, indexable Google landing pages.

**Architecture:** Additive Postgres migration (two lookup tables + extended `themed_experiences`) backfilled from existing free-text join-table tags. New `@novel/shared` Zod schemas. A generic Express admin CRUD helper mounted twice (`/admin/activity-categories`, `/admin/food-types`) plus extended theme routes and extended public `/browse/*` handlers. A shared presentational `TaxonEditForm` reused by a new `CategoriesTab` and the existing `ThemesPanel`. `TaxonLayout` rebuilt into the two-column listing, and `useSeo` extended to accept per-entity, content-gated metadata, with a public `/sitemap.xml` API route.

**Tech Stack:** pnpm/turbo monorepo · Postgres 15 (podman container `novel-db`) · services/api (Express + Zod, raw SQL via `@novel/db`) · packages/shared (Zod) · apps/web (React + Vite + TanStack Query + react-i18next) · Vitest everywhere.

## Global Constraints

- **Branch:** `feat/comm-flows-tab` in worktree `C:\Users\ThomasCortebeeck\novel-experience-comm-flows`. Do NOT push (every push needs the user's explicit per-push approval).
- **Migrations are manual + idempotent:** append dated `CREATE TABLE IF NOT EXISTS` / `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` / `INSERT ... ON CONFLICT DO NOTHING` blocks at the **tail** of `services/api/src/db/schema.sql`. Apply with `pnpm --filter @novel/db seed`. There is no migration runner. `psql` is not on PATH — use `podman exec novel-db psql -U novel -d novel`.
- **No-DELETE rule:** "delete" is always a soft archive (`active = false`). Never `DELETE`/`DROP`/`TRUNCATE` rows (also needs user approval regardless).
- **Tailwind:** `amber-*` classes are lint-forbidden (brand rule). Use brand tokens (`gold`, `periwinkle`, `magenta`, `ink`, `ink-soft`, `cream`, `cream-deep`, `tan`) and default Tailwind colors (violet/emerald/sky/red are fine). Reuse the `INPUT` const, `rounded-novel`, `border-cream-deep`, `focus:ring-periwinkle`.
- **Bilingual NL/EN** for every content + SEO field. Reuse the per-field language toggle pattern from `GamesTab.tsx` `TokenTextarea` (`lang`/`onLangChange` + one `editorLang` state).
- **Mystery USP:** public pages must NEVER render a venue name, address, or photo. Only taxon-level fields (admin-uploaded mood image, aggregate counts, price band).
- **Test commands:**
  - shared: `pnpm --filter @novel/shared exec vitest run <file>`
  - api: `pnpm --filter @novel/api test <file>` (vitest, `globals:false` → import `describe/it/expect/vi`)
  - web: `pnpm --filter @novel/web exec vitest run <file>` (vitest jsdom, `globals:true`)
- **Commit after each task.** Conventional-commit messages. End every commit message with the trailer `Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>`.

---

## File Structure

**Create:**
- `services/api/src/routes/taxa.ts` — generic admin CRUD for activity-categories + food-types.
- `services/api/src/routes/sitemap.ts` — public `GET /sitemap.xml`.
- `services/api/src/__tests__/taxa.test.ts` — taxa route tests.
- `services/api/src/__tests__/sitemap.test.ts` — sitemap route test.
- `packages/shared/src/__tests__/taxon-schemas.test.ts` — Zod tests.
- `apps/web/src/components/ui/TaxonEditForm.tsx` — shared bilingual edit form.
- `apps/web/src/components/ui/CategoriesTab.tsx` — new admin tab (2 sub-tabs + list).
- `apps/web/src/components/ui/__tests__/CategoriesTab.test.tsx` — component test.

**Modify:**
- `services/api/src/db/schema.sql` — migration + backfill (tail).
- `packages/shared/src/schemas.ts` — taxon schemas + extended theme schemas.
- `services/api/src/routes/admin.ts` — extend themes GET/POST/PATCH with new fields.
- `services/api/src/routes/browse.ts` — extend the 3 public handlers.
- `services/api/src/app.ts` — mount `taxaRouter` + `sitemapRouter`.
- `apps/web/src/components/ui/ThemesPanel.tsx` — use `TaxonEditForm`.
- `apps/web/src/pages/AdminPage.tsx` — register the categories tab.
- `apps/web/src/pages/TaxonPage.tsx` — Airbnb layout + new fields.
- `apps/web/src/lib/seo.ts` + `apps/web/src/components/Seo.tsx` — per-entity meta + content gate.
- `apps/web/src/lib/__tests__/seo.test.ts` — content-gate tests.
- `apps/web/src/i18n/locales/en.json` + `nl.json` — new keys (both files, identical shape).

---

## Task 1: Database migration + backfill

**Files:**
- Modify: `services/api/src/db/schema.sql` (append at tail, after the existing final block)

**Interfaces:**
- Produces: tables `activity_categories` and `food_types` (see columns below); extended `themed_experiences` (adds `description_en`, `image_asset_id`, `image_url`, `seo_title_nl/_en`, `seo_description_nl/_en`, `og_image_url`, `noindex`). Existing `themed_experiences.description` is the NL copy.

- [ ] **Step 1: Append the migration block to `schema.sql`**

Append exactly this to the end of `services/api/src/db/schema.sql`:

```sql
-- ============ Taxonomy admin + SEO (2026-07-11) ============
-- Promote free-text category / food_type tags into first-class, admin-editable
-- records with bilingual content + SEO for public /browse landing pages.
-- No-DELETE rule §24.2: archive via active=false. Idempotent (safe to re-run).

CREATE TABLE IF NOT EXISTS activity_categories (
  category_id        BIGSERIAL PRIMARY KEY,
  key                TEXT UNIQUE NOT NULL,
  slug               TEXT UNIQUE NOT NULL,
  name_nl            TEXT NOT NULL,
  name_en            TEXT NOT NULL,
  description_nl     TEXT,
  description_en     TEXT,
  tags               TEXT[] NOT NULL DEFAULT '{}',
  image_asset_id     UUID REFERENCES media_assets(id),
  image_url          TEXT,
  seo_title_nl       TEXT,
  seo_title_en       TEXT,
  seo_description_nl TEXT,
  seo_description_en TEXT,
  og_image_url       TEXT,
  noindex            BOOLEAN NOT NULL DEFAULT false,
  active             BOOLEAN NOT NULL DEFAULT true,
  sort_order         INT NOT NULL DEFAULT 0,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS food_types (
  food_type_id       BIGSERIAL PRIMARY KEY,
  key                TEXT UNIQUE NOT NULL,
  slug               TEXT UNIQUE NOT NULL,
  name_nl            TEXT NOT NULL,
  name_en            TEXT NOT NULL,
  description_nl     TEXT,
  description_en     TEXT,
  tags               TEXT[] NOT NULL DEFAULT '{}',
  image_asset_id     UUID REFERENCES media_assets(id),
  image_url          TEXT,
  seo_title_nl       TEXT,
  seo_title_en       TEXT,
  seo_description_nl TEXT,
  seo_description_en TEXT,
  og_image_url       TEXT,
  noindex            BOOLEAN NOT NULL DEFAULT false,
  active             BOOLEAN NOT NULL DEFAULT true,
  sort_order         INT NOT NULL DEFAULT 0,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Themes gain the same content surface as categories (edited in comm-flows).
-- Existing themed_experiences.description is the NL copy.
ALTER TABLE themed_experiences ADD COLUMN IF NOT EXISTS description_en     TEXT;
ALTER TABLE themed_experiences ADD COLUMN IF NOT EXISTS image_asset_id     UUID REFERENCES media_assets(id);
ALTER TABLE themed_experiences ADD COLUMN IF NOT EXISTS image_url          TEXT;
ALTER TABLE themed_experiences ADD COLUMN IF NOT EXISTS seo_title_nl       TEXT;
ALTER TABLE themed_experiences ADD COLUMN IF NOT EXISTS seo_title_en       TEXT;
ALTER TABLE themed_experiences ADD COLUMN IF NOT EXISTS seo_description_nl TEXT;
ALTER TABLE themed_experiences ADD COLUMN IF NOT EXISTS seo_description_en TEXT;
ALTER TABLE themed_experiences ADD COLUMN IF NOT EXISTS og_image_url       TEXT;
ALTER TABLE themed_experiences ADD COLUMN IF NOT EXISTS noindex            BOOLEAN NOT NULL DEFAULT false;

-- Backfill one lookup row per distinct existing tag. name defaults to a
-- humanised key; content/SEO left NULL so the content-gate keeps pages noindex
-- until an admin fills them in. initcap(replace(key,'-',' ')) humanises slugs.
INSERT INTO activity_categories (key, slug, name_nl, name_en)
SELECT DISTINCT ahc.category,
       ahc.category,
       initcap(replace(ahc.category, '-', ' ')),
       initcap(replace(ahc.category, '-', ' '))
FROM activity_has_category ahc
WHERE ahc.category IS NOT NULL AND ahc.category &lt;&gt; ''
ON CONFLICT (key) DO NOTHING;

INSERT INTO food_types (key, slug, name_nl, name_en)
SELECT DISTINCT rft.food_type,
       rft.food_type,
       initcap(replace(rft.food_type, '-', ' ')),
       initcap(replace(rft.food_type, '-', ' '))
FROM restaurant_has_food_type rft
WHERE rft.food_type IS NOT NULL AND rft.food_type &lt;&gt; ''
ON CONFLICT (key) DO NOTHING;
```

Note: existing join-table tag values already match `SLUG_RE` (`/^[a-z][a-z_-]{0,49}$/`) usage in `browse.ts`, so `key` doubles as the URL `slug`. If a legacy tag ever contained characters invalid for a slug, a follow-up would remap `slug`; none exist today.

- [ ] **Step 2: Apply the schema**

Run: `pnpm --filter @novel/db seed`
Expected: prints `schema applied` and the fixture-upsert logs, exits 0.

- [ ] **Step 3: Verify the tables + backfill**

Run:
```bash
podman exec novel-db psql -U novel -d novel -c "\d activity_categories" -c "\d food_types" -c "SELECT count(*) FROM activity_categories; SELECT count(*) FROM food_types;"
```
Expected: both tables list all columns above; counts equal the number of distinct tags in the join tables (non-zero if fixtures seeded any activities/restaurants).

- [ ] **Step 4: Verify idempotency (re-run inserts nothing new)**

Run: `pnpm --filter @novel/db seed` again, then re-run the count query from Step 3.
Expected: identical counts (the `ON CONFLICT DO NOTHING` + `IF NOT EXISTS` make re-runs a no-op).

- [ ] **Step 5: Commit**

```bash
git add services/api/src/db/schema.sql
git commit -m "feat(db): activity_categories + food_types tables, extend themes, backfill

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

## Task 2: Shared Zod schemas

**Files:**
- Modify: `packages/shared/src/schemas.ts` (append after the themed-experiences block, ~line 814)
- Test: `packages/shared/src/__tests__/taxon-schemas.test.ts` (create)

**Interfaces:**
- Produces (exported from `@novel/shared`):
  - `TaxonCreate`, `TaxonUpdate` (Zod objects + inferred types)
  - `CategoryCreate = TaxonCreate`, `CategoryUpdate = TaxonUpdate`, `FoodTypeCreate = TaxonCreate`, `FoodTypeUpdate = TaxonUpdate`
  - extended `ThemeCreate` / `ThemeUpdate` (add `descriptionEn`, `imageAssetId`, `imageUrl`, `seoTitleNl/En`, `seoDescriptionNl/En`, `ogImageUrl`, `noindex`)
  - `TaxonCreate` field names (camelCase): `key, slug, nameNl, nameEn, descriptionNl, descriptionEn, tags, imageAssetId, imageUrl, seoTitleNl, seoTitleEn, seoDescriptionNl, seoDescriptionEn, ogImageUrl, noindex, sortOrder`.

- [ ] **Step 1: Write the failing test**

Create `packages/shared/src/__tests__/taxon-schemas.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import {
  TaxonCreate,
  TaxonUpdate,
  CategoryCreate,
  FoodTypeCreate,
  ThemeCreate,
} from "../schemas";

describe("TaxonCreate", () => {
  const valid = {
    key: "adventurous",
    slug: "adventurous",
    nameNl: "Avontuurlijk",
    nameEn: "Adventurous",
    tags: ["hands-on", "outdoorsy"],
  };

  it("accepts a minimal valid taxon and applies defaults", () => {
    const parsed = TaxonCreate.parse(valid);
    expect(parsed.tags).toEqual(["hands-on", "outdoorsy"]);
    expect(parsed.sortOrder).toBe(0);
    expect(parsed.noindex).toBeUndefined();
  });

  it("rejects a non-kebab slug", () => {
    expect(TaxonCreate.safeParse({ ...valid, slug: "Not A Slug" }).success).toBe(false);
  });

  it("requires both language names", () => {
    expect(TaxonCreate.safeParse({ ...valid, nameEn: "" }).success).toBe(false);
  });

  it("accepts a null description (nullable)", () => {
    expect(TaxonCreate.safeParse({ ...valid, descriptionNl: null }).success).toBe(true);
  });

  it("Category/FoodType create aliases share the shape", () => {
    expect(CategoryCreate.safeParse(valid).success).toBe(true);
    expect(FoodTypeCreate.safeParse(valid).success).toBe(true);
  });
});

describe("TaxonUpdate", () => {
  it("allows a partial update and omits key/slug", () => {
    const parsed = TaxonUpdate.parse({ nameEn: "New name", active: false });
    expect(parsed.nameEn).toBe("New name");
    expect(parsed.active).toBe(false);
    expect("slug" in parsed).toBe(false);
  });
});

describe("ThemeCreate (extended)", () => {
  it("accepts the new bilingual + SEO fields", () => {
    const parsed = ThemeCreate.parse({
      name: "Midnight Jazz",
      slug: "midnight-jazz",
      description: "NL copy",
      descriptionEn: "EN copy",
      imageUrl: "https://cdn.example.com/x.png",
      seoTitleEn: "Midnight Jazz date night",
      noindex: true,
    });
    expect(parsed.descriptionEn).toBe("EN copy");
    expect(parsed.noindex).toBe(true);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm --filter @novel/shared exec vitest run src/__tests__/taxon-schemas.test.ts`
Expected: FAIL — `TaxonCreate`/`TaxonUpdate` not exported.

- [ ] **Step 3: Add the schemas to `schemas.ts`**

Append after the `ThemeUpdate` block (~line 814) in `packages/shared/src/schemas.ts`:

```ts
/* --------- Taxonomy admin: categories & food-types (2026-07-11) --------- */

/** Slug: lowercase kebab, used in /browse/:kind/:slug URLs. */
const TaxonSlug = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug must be lowercase kebab-case")
  .max(120);

/** SEO + image fields shared by every editable taxon (category/food-type/theme). */
const taxonSeoFields = {
  imageAssetId: z.string().uuid().nullable().optional(),
  imageUrl: z.string().url().max(600).nullable().optional(),
  seoTitleNl: z.string().max(70).nullable().optional(),
  seoTitleEn: z.string().max(70).nullable().optional(),
  seoDescriptionNl: z.string().max(320).nullable().optional(),
  seoDescriptionEn: z.string().max(320).nullable().optional(),
  ogImageUrl: z.string().url().max(600).nullable().optional(),
  noindex: z.boolean().optional(),
};

export const TaxonCreate = z.object({
  key: z.string().min(1).max(100),
  slug: TaxonSlug,
  nameNl: z.string().min(1).max(200),
  nameEn: z.string().min(1).max(200),
  descriptionNl: z.string().max(4000).nullable().optional(),
  descriptionEn: z.string().max(4000).nullable().optional(),
  tags: z.array(z.string().max(60)).max(20).default([]),
  sortOrder: z.coerce.number().int().default(0),
  ...taxonSeoFields,
});
export type TaxonCreate = z.infer<typeof TaxonCreate>;

/** Edit: every field optional; key + slug immutable (keeps public URLs stable). */
export const TaxonUpdate = z.object({
  nameNl: z.string().min(1).max(200).optional(),
  nameEn: z.string().min(1).max(200).optional(),
  descriptionNl: z.string().max(4000).nullable().optional(),
  descriptionEn: z.string().max(4000).nullable().optional(),
  tags: z.array(z.string().max(60)).max(20).optional(),
  sortOrder: z.coerce.number().int().optional(),
  active: z.boolean().optional(),
  ...taxonSeoFields,
});
export type TaxonUpdate = z.infer<typeof TaxonUpdate>;

// Categories and food-types share one shape; explicit aliases keep call sites clear.
export const CategoryCreate = TaxonCreate;
export const CategoryUpdate = TaxonUpdate;
export const FoodTypeCreate = TaxonCreate;
export const FoodTypeUpdate = TaxonUpdate;
```

- [ ] **Step 4: Extend the theme schemas**

In `packages/shared/src/schemas.ts`, replace the `ThemeCreate` object (lines ~795-803) so it reads:

```ts
export const ThemeCreate = z.object({
  name: z.string().min(1).max(200),
  slug: ThemeSlug,
  description: z.string().max(4000).optional(),
  descriptionEn: z.string().max(4000).nullable().optional(),
  activityId: z.coerce.number().int().positive().optional(),
  restaurantId: z.coerce.number().int().positive().optional(),
  themeTags: z.array(z.string().max(60)).max(20).default([]),
  imageAssetId: z.string().uuid().nullable().optional(),
  imageUrl: z.string().url().max(600).nullable().optional(),
  seoTitleNl: z.string().max(70).nullable().optional(),
  seoTitleEn: z.string().max(70).nullable().optional(),
  seoDescriptionNl: z.string().max(320).nullable().optional(),
  seoDescriptionEn: z.string().max(320).nullable().optional(),
  ogImageUrl: z.string().url().max(600).nullable().optional(),
  noindex: z.boolean().optional(),
});
export type ThemeCreate = z.infer<typeof ThemeCreate>;
```

And replace the `ThemeUpdate` object (lines ~805-814) so it reads:

```ts
/** Edit: every field optional; slug immutable (keeps the public URL stable). */
export const ThemeUpdate = z.object({
  name: z.string().min(1).max(200).optional(),
  description: z.string().max(4000).nullable().optional(),
  descriptionEn: z.string().max(4000).nullable().optional(),
  activityId: z.coerce.number().int().positive().nullable().optional(),
  restaurantId: z.coerce.number().int().positive().nullable().optional(),
  themeTags: z.array(z.string().max(60)).max(20).optional(),
  imageAssetId: z.string().uuid().nullable().optional(),
  imageUrl: z.string().url().max(600).nullable().optional(),
  seoTitleNl: z.string().max(70).nullable().optional(),
  seoTitleEn: z.string().max(70).nullable().optional(),
  seoDescriptionNl: z.string().max(320).nullable().optional(),
  seoDescriptionEn: z.string().max(320).nullable().optional(),
  ogImageUrl: z.string().url().max(600).nullable().optional(),
  noindex: z.boolean().optional(),
  active: z.boolean().optional(),
});
export type ThemeUpdate = z.infer<typeof ThemeUpdate>;
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `pnpm --filter @novel/shared exec vitest run src/__tests__/taxon-schemas.test.ts`
Expected: PASS (all cases green).

- [ ] **Step 6: Commit**

```bash
git add packages/shared/src/schemas.ts packages/shared/src/__tests__/taxon-schemas.test.ts
git commit -m "feat(shared): TaxonCreate/Update schemas + extend theme schemas

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

## Task 3: Taxa admin router — generic helper + activity-categories

**Files:**
- Create: `services/api/src/routes/taxa.ts`
- Test: `services/api/src/__tests__/taxa.test.ts`
- Modify: `services/api/src/app.ts` (mount)

**Interfaces:**
- Consumes: `CategoryCreate`, `CategoryUpdate`, `FoodTypeCreate`, `FoodTypeUpdate` from `@novel/shared`; `query` from `@novel/db`; `requireAuth`, `requireAdmin` from `./middleware.js`; `AppDeps` from `../app.js`.
- Produces: `export function taxaRouter(deps: AppDeps): IRouter` mounting both resources. Each resource exposes `GET /<path>`, `GET /<path>/:id`, `POST /<path>`, `PATCH /<path>/:id`, `DELETE /<path>/:id`. Camel response rows include `associatedCount: number`.

- [ ] **Step 1: Write the failing test**

Create `services/api/src/__tests__/taxa.test.ts`:

```ts
import express from "express";
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { taxaRouter } from "../routes/taxa.js";
import type { AppDeps } from "../app.js";

vi.mock("@novel/db", () => ({
  query: vi.fn(),
  withTransaction: vi.fn(),
  getPool: vi.fn(),
  closePool: vi.fn(),
  fixtures: {},
}));
vi.mock("../lib/notifySlack.js", () => ({ notifySlack: vi.fn() }));

import { query } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;

const stubVerify = vi.fn().mockResolvedValue({ uid: "admin-uid" });
const deps = { verifyToken: stubVerify, adminUids: ["admin-uid"] } as unknown as AppDeps;

const app = express();
app.use(express.json());
app.use("/admin", taxaRouter(deps));
const auth = { Authorization: "Bearer tok" };

beforeEach(() => {
  vi.clearAllMocks();
  stubVerify.mockResolvedValue({ uid: "admin-uid" });
});

describe("GET /admin/activity-categories", () => {
  it("returns camel rows with associatedCount", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          category_id: 1, key: "adventurous", slug: "adventurous",
          name_nl: "Avontuurlijk", name_en: "Adventurous",
          description_nl: null, description_en: null, tags: ["hands-on"],
          image_asset_id: null, image_url: null,
          seo_title_nl: null, seo_title_en: null,
          seo_description_nl: null, seo_description_en: null,
          og_image_url: null, noindex: false, active: true,
          sort_order: 0, associated_count: "14",
        },
      ],
    });
    const res = await request(app).get("/admin/activity-categories").set(auth);
    expect(res.status).toBe(200);
    expect(res.body.items[0]).toMatchObject({
      categoryId: 1, key: "adventurous", nameEn: "Adventurous", associatedCount: 14,
    });
  });
});

describe("POST /admin/activity-categories", () => {
  it("422 on invalid body", async () => {
    const res = await request(app).post("/admin/activity-categories").set(auth).send({ slug: "bad slug" });
    expect(res.status).toBe(422);
  });

  it("201 on valid create", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ category_id: 7 }] });
    const res = await request(app).post("/admin/activity-categories").set(auth)
      .send({ key: "cozy", slug: "cozy", nameNl: "Knus", nameEn: "Cozy" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ id: 7, slug: "cozy" });
  });

  it("409 on slug collision", async () => {
    mockQuery.mockRejectedValueOnce({ constraint: "activity_categories_slug_key" });
    const res = await request(app).post("/admin/activity-categories").set(auth)
      .send({ key: "cozy", slug: "cozy", nameNl: "Knus", nameEn: "Cozy" });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ error: "slug_taken" });
  });
});

describe("PATCH /admin/activity-categories/:id", () => {
  it("404 when row missing", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 0 });
    const res = await request(app).patch("/admin/activity-categories/99").set(auth).send({ nameEn: "X" });
    expect(res.status).toBe(404);
  });
});

describe("DELETE /admin/activity-categories/:id (archive)", () => {
  it("archives via active=false", async () => {
    mockQuery.mockResolvedValueOnce({ rowCount: 1 });
    const res = await request(app).delete("/admin/activity-categories/1").set(auth);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ archived: true });
    expect(String(mockQuery.mock.calls[0][0])).toContain("active = false");
  });
});

describe("auth", () => {
  it("403 for non-admin", async () => {
    stubVerify.mockResolvedValue({ uid: "nope" });
    const res = await request(app).get("/admin/activity-categories").set(auth);
    expect(res.status).toBe(403);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `pnpm --filter @novel/api test src/__tests__/taxa.test.ts`
Expected: FAIL — `../routes/taxa.js` cannot be found.

- [ ] **Step 3: Implement `taxa.ts`**

Create `services/api/src/routes/taxa.ts`:

```ts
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

const CONTENT_COLUMNS = [
  "key", "slug", "name_nl", "name_en", "description_nl", "description_en",
  "tags", "image_asset_id", "image_url", "seo_title_nl", "seo_title_en",
  "seo_description_nl", "seo_description_en", "og_image_url", "noindex",
  "active", "sort_order",
] as const;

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
      const { rows } = await query<{ id: number }>(
        `INSERT INTO ${rc.table}
           (key, slug, name_nl, name_en, description_nl, description_en, tags,
            image_asset_id, image_url, seo_title_nl, seo_title_en,
            seo_description_nl, seo_description_en, og_image_url, noindex, sort_order)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
         RETURNING ${rc.idColumn} AS id`,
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
      res.status(201).json({ id: Number(rows[0]!.id), slug: d["slug"] });
    } catch (err) {
      const c = (err as { constraint?: string }).constraint;
      if (c === rc.slugConstraint) { res.status(409).json({ error: "slug_taken" }); return; }
      if (c === rc.keyConstraint) { res.status(409).json({ error: "key_taken" }); return; }
      next(err);
    }
  });

  // UPDATE (COALESCE partial; key + slug immutable)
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
    const u = (v: unknown) => (v === undefined ? null : v);
    try {
      const { rowCount } = await query(
        `UPDATE ${rc.table} SET
            name_nl            = COALESCE($1, name_nl),
            name_en            = COALESCE($2, name_en),
            description_nl     = COALESCE($3, description_nl),
            description_en     = COALESCE($4, description_en),
            tags               = COALESCE($5, tags),
            image_asset_id     = COALESCE($6, image_asset_id),
            image_url          = COALESCE($7, image_url),
            seo_title_nl       = COALESCE($8, seo_title_nl),
            seo_title_en       = COALESCE($9, seo_title_en),
            seo_description_nl = COALESCE($10, seo_description_nl),
            seo_description_en = COALESCE($11, seo_description_en),
            og_image_url       = COALESCE($12, og_image_url),
            noindex            = COALESCE($13, noindex),
            active             = COALESCE($14, active),
            sort_order         = COALESCE($15, sort_order),
            updated_at         = now()
          WHERE ${rc.idColumn} = $16`,
        [
          d["nameNl"] ?? null, d["nameEn"] ?? null,
          u(d["descriptionNl"]), u(d["descriptionEn"]),
          d["tags"] ?? null, u(d["imageAssetId"]), u(d["imageUrl"]),
          u(d["seoTitleNl"]), u(d["seoTitleEn"]),
          u(d["seoDescriptionNl"]), u(d["seoDescriptionEn"]),
          u(d["ogImageUrl"]), d["noindex"] ?? null, d["active"] ?? null,
          d["sortOrder"] ?? null, id,
        ],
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
```

Note: `CONTENT_COLUMNS` is declared for reference symmetry with the INSERT column list; it is not otherwise consumed. If your linter flags it as unused, delete the `CONTENT_COLUMNS` const — it is documentation only.

- [ ] **Step 4: Mount the router in `app.ts`**

In `services/api/src/app.ts`, add an import near the other route imports (~line 17-26):

```ts
import { taxaRouter } from "./routes/taxa.js";
```

And add this line immediately after `app.use("/admin", mediaRouter(deps));` (~line 182):

```ts
  app.use("/admin", taxaRouter(deps));
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `pnpm --filter @novel/api test src/__tests__/taxa.test.ts`
Expected: PASS (all cases green).

- [ ] **Step 6: Commit**

```bash
git add services/api/src/routes/taxa.ts services/api/src/__tests__/taxa.test.ts services/api/src/app.ts
git commit -m "feat(api): taxa admin CRUD router (activity-categories + food-types)

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

## Task 4: Food-types coverage test

**Files:**
- Test: `services/api/src/__tests__/taxa.test.ts` (extend)

The `/food-types` resource was mounted in Task 3 by the same `mountResource` helper. This task adds a test proving the second mount works and uses the restaurant count query, so a reviewer can confirm both resources independently.

**Interfaces:**
- Consumes: `taxaRouter` from Task 3.

- [ ] **Step 1: Add the failing test**

Append to `services/api/src/__tests__/taxa.test.ts`:

```ts
describe("GET /admin/food-types", () => {
  it("lists food-types with associatedCount and restaurant count SQL", async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          food_type_id: 3, key: "italian", slug: "italian",
          name_nl: "Italiaans", name_en: "Italian",
          description_nl: null, description_en: null, tags: [],
          image_asset_id: null, image_url: null,
          seo_title_nl: null, seo_title_en: null,
          seo_description_nl: null, seo_description_en: null,
          og_image_url: null, noindex: false, active: true,
          sort_order: 0, associated_count: "5",
        },
      ],
    });
    const res = await request(app).get("/admin/food-types").set(auth);
    expect(res.status).toBe(200);
    expect(res.body.items[0]).toMatchObject({ foodTypeId: 3, key: "italian", associatedCount: 5 });
    expect(String(mockQuery.mock.calls[0][0])).toContain("restaurant_has_food_type");
  });
});

describe("POST /admin/food-types", () => {
  it("201 on valid create", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 9 }] });
    const res = await request(app).post("/admin/food-types").set(auth)
      .send({ key: "sushi", slug: "sushi", nameNl: "Sushi", nameEn: "Sushi" });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ id: 9, slug: "sushi" });
  });
});
```

- [ ] **Step 2: Run the test**

Run: `pnpm --filter @novel/api test src/__tests__/taxa.test.ts`
Expected: PASS (no implementation change needed — validates the second mount).

- [ ] **Step 3: Commit**

```bash
git add services/api/src/__tests__/taxa.test.ts
git commit -m "test(api): cover /admin/food-types resource

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

## Task 5: Extend theme routes with the new fields

**Files:**
- Modify: `services/api/src/routes/admin.ts` (themes GET list ~45-77, POST ~79-104, PATCH ~106-147)
- Test: `services/api/src/__tests__/themes-content.test.ts` (create)

**Interfaces:**
- Consumes: extended `ThemeCreate`/`ThemeUpdate` from Task 2.
- Produces: `GET /admin/themes` rows now include `descriptionEn, imageAssetId, imageUrl, seoTitleNl/En, seoDescriptionNl/En, ogImageUrl, noindex`; POST/PATCH persist them.

- [ ] **Step 1: Write the failing test**

Create `services/api/src/__tests__/themes-content.test.ts`:

```ts
import express from "express";
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { adminRouter } from "../routes/admin.js";
import type { AppDeps } from "../app.js";

vi.mock("@novel/db", () => ({
  query: vi.fn(), withTransaction: vi.fn(), getPool: vi.fn(), closePool: vi.fn(), fixtures: {},
}));
vi.mock("../lib/notifySlack.js", () => ({ notifySlack: vi.fn() }));

import { query } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;
const stubVerify = vi.fn().mockResolvedValue({ uid: "admin-uid" });
const deps = { verifyToken: stubVerify, adminUids: ["admin-uid"] } as unknown as AppDeps;
const app = express();
app.use(express.json());
app.use("/admin", adminRouter(deps));
const auth = { Authorization: "Bearer tok" };

beforeEach(() => { vi.clearAllMocks(); stubVerify.mockResolvedValue({ uid: "admin-uid" }); });

describe("POST /admin/themes persists content fields", () => {
  it("inserts descriptionEn + image + seo", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ theme_id: 5 }] });
    const res = await request(app).post("/admin/themes").set(auth).send({
      name: "Midnight Jazz", slug: "midnight-jazz",
      description: "NL", descriptionEn: "EN",
      imageUrl: "https://cdn.example.com/x.png", seoTitleEn: "Jazz night", noindex: true,
    });
    expect(res.status).toBe(201);
    const sql = String(mockQuery.mock.calls[0][0]);
    expect(sql).toContain("description_en");
    expect(sql).toContain("seo_title_en");
    expect(sql).toContain("noindex");
  });
});
```

- [ ] **Step 2: Run it — expect FAIL**

Run: `pnpm --filter @novel/api test src/__tests__/themes-content.test.ts`
Expected: FAIL — the current INSERT does not include `description_en`.

- [ ] **Step 3: Update the themes GET list SELECT**

In `services/api/src/routes/admin.ts`, replace the themes `SELECT` (~line 57-59) with the extended column list and extend the row type + mapping accordingly:

```ts
      const { rows } = await query<{
        theme_id: number; name: string; slug: string;
        description: string | null; description_en: string | null;
        activity_id: number | null; restaurant_id: number | null;
        theme_tags: string[]; active: boolean;
        image_asset_id: string | null; image_url: string | null;
        seo_title_nl: string | null; seo_title_en: string | null;
        seo_description_nl: string | null; seo_description_en: string | null;
        og_image_url: string | null; noindex: boolean;
      }>(
        `SELECT theme_id, name, slug, description, description_en, activity_id, restaurant_id,
                theme_tags, active, image_asset_id, image_url, seo_title_nl, seo_title_en,
                seo_description_nl, seo_description_en, og_image_url, noindex
           FROM themed_experiences ORDER BY active DESC, name ASC`,
        [],
      );
```

And in the `res.json({ themes: rows.map(...) })` mapping (~line 62-73) add the new camel fields after `active: r.active,`:

```ts
          descriptionEn: r.description_en,
          imageAssetId: r.image_asset_id,
          imageUrl: r.image_url,
          seoTitleNl: r.seo_title_nl,
          seoTitleEn: r.seo_title_en,
          seoDescriptionNl: r.seo_description_nl,
          seoDescriptionEn: r.seo_description_en,
          ogImageUrl: r.og_image_url,
          noindex: r.noindex,
```

- [ ] **Step 4: Update the themes INSERT (POST)**

Replace the INSERT (~line 89-95) with:

```ts
      const { rows } = await query<{ theme_id: number }>(
        `INSERT INTO themed_experiences
           (name, slug, description, description_en, activity_id, restaurant_id, theme_tags,
            image_asset_id, image_url, seo_title_nl, seo_title_en,
            seo_description_nl, seo_description_en, og_image_url, noindex)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
         RETURNING theme_id`,
        [
          d.name, d.slug, d.description ?? null, d.descriptionEn ?? null,
          d.activityId ?? null, d.restaurantId ?? null, d.themeTags,
          d.imageAssetId ?? null, d.imageUrl ?? null,
          d.seoTitleNl ?? null, d.seoTitleEn ?? null,
          d.seoDescriptionNl ?? null, d.seoDescriptionEn ?? null,
          d.ogImageUrl ?? null, d.noindex ?? false,
        ],
      );
```

- [ ] **Step 5: Update the themes UPDATE (PATCH)**

Replace the `UPDATE themed_experiences SET ...` block (~line 122-141) with:

```ts
      const { rowCount } = await query(
        `UPDATE themed_experiences
            SET name               = COALESCE($1, name),
                description        = COALESCE($2, description),
                description_en     = COALESCE($3, description_en),
                activity_id        = COALESCE($4, activity_id),
                restaurant_id      = COALESCE($5, restaurant_id),
                theme_tags         = COALESCE($6, theme_tags),
                active             = COALESCE($7, active),
                image_asset_id     = COALESCE($8, image_asset_id),
                image_url          = COALESCE($9, image_url),
                seo_title_nl       = COALESCE($10, seo_title_nl),
                seo_title_en       = COALESCE($11, seo_title_en),
                seo_description_nl = COALESCE($12, seo_description_nl),
                seo_description_en = COALESCE($13, seo_description_en),
                og_image_url       = COALESCE($14, og_image_url),
                noindex            = COALESCE($15, noindex)
          WHERE theme_id = $16`,
        [
          d.name ?? null,
          d.description === undefined ? null : d.description,
          d.descriptionEn === undefined ? null : d.descriptionEn,
          d.activityId === undefined ? null : d.activityId,
          d.restaurantId === undefined ? null : d.restaurantId,
          d.themeTags ?? null,
          d.active ?? null,
          d.imageAssetId === undefined ? null : d.imageAssetId,
          d.imageUrl === undefined ? null : d.imageUrl,
          d.seoTitleNl === undefined ? null : d.seoTitleNl,
          d.seoTitleEn === undefined ? null : d.seoTitleEn,
          d.seoDescriptionNl === undefined ? null : d.seoDescriptionNl,
          d.seoDescriptionEn === undefined ? null : d.seoDescriptionEn,
          d.ogImageUrl === undefined ? null : d.ogImageUrl,
          d.noindex ?? null,
          themeId,
        ],
      );
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `pnpm --filter @novel/api test src/__tests__/themes-content.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add services/api/src/routes/admin.ts services/api/src/__tests__/themes-content.test.ts
git commit -m "feat(api): persist bilingual + image + SEO fields on themes

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

## Task 6: Extend public browse handlers

**Files:**
- Modify: `services/api/src/routes/browse.ts` (category ~318-353, food_type ~356-390, theme ~395-434)
- Test: `services/api/src/__tests__/browse-taxon-content.test.ts` (create)

**Interfaces:**
- Produces: each of the three public GETs returns the taxon content block: `nameNl, nameEn, descriptionNl, descriptionEn, tags, imageUrl, seoTitleNl/En, seoDescriptionNl/En, ogImageUrl, noindex` alongside the existing count/priceBands. The theme handler keeps `themeId, name, slug, hasActivity, hasRestaurant` and adds the same content block (mapping `description`→`descriptionNl`).
- Mystery guard: NO venue fields are added.

- [ ] **Step 1: Write the failing test**

Create `services/api/src/__tests__/browse-taxon-content.test.ts`:

```ts
import express from "express";
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { browseRouter } from "../routes/browse.js";
import type { AppDeps } from "../app.js";

vi.mock("@novel/db", () => ({
  query: vi.fn(), withTransaction: vi.fn(), getPool: vi.fn(), closePool: vi.fn(), fixtures: {},
}));
import { query } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;
const deps = { verifyToken: vi.fn(), adminUids: [] } as unknown as AppDeps;
const app = express();
app.use("/browse", browseRouter(deps));

beforeEach(() => vi.clearAllMocks());

describe("GET /browse/category/:slug", () => {
  it("returns aggregate + editable content, no venue fields", async () => {
    // 1st query: aggregate counts; 2nd query: content row.
    mockQuery
      .mockResolvedValueOnce({ rows: [{ activities: "14", price_bands: ["€€", "€€€€"] }] })
      .mockResolvedValueOnce({ rows: [{
        name_nl: "Avontuurlijk", name_en: "Adventurous",
        description_nl: "NL", description_en: "EN", tags: ["hands-on"],
        image_url: "https://cdn.example.com/a.png",
        seo_title_nl: null, seo_title_en: "Adventurous date night",
        seo_description_nl: null, seo_description_en: "Book it",
        og_image_url: null, noindex: false,
      }] });
    const res = await request(app).get("/browse/category/adventurous");
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      category: "adventurous", activities: 14,
      nameEn: "Adventurous", descriptionEn: "EN", imageUrl: "https://cdn.example.com/a.png",
      seoTitleEn: "Adventurous date night", noindex: false,
    });
    expect(JSON.stringify(res.body)).not.toContain("address");
  });

  it("404 when no activities", async () => {
    mockQuery.mockResolvedValueOnce({ rows: [{ activities: "0", price_bands: null }] });
    const res = await request(app).get("/browse/category/ghost");
    expect(res.status).toBe(404);
  });
});
```

- [ ] **Step 2: Run it — expect FAIL**

Run: `pnpm --filter @novel/api test src/__tests__/browse-taxon-content.test.ts`
Expected: FAIL — response lacks `nameEn`/content fields.

- [ ] **Step 3: Extend the category handler**

In `services/api/src/routes/browse.ts`, in the `GET /category/:category` handler, after the existing aggregate query resolves and the `activities === 0` → 404 guard, add a second query for the content row and merge it into the response. Replace the existing `res.json({ category, activities, priceBands })` (~L345-349) with:

```ts
      const { rows: content } = await query<{
        name_nl: string; name_en: string;
        description_nl: string | null; description_en: string | null;
        tags: string[]; image_url: string | null;
        seo_title_nl: string | null; seo_title_en: string | null;
        seo_description_nl: string | null; seo_description_en: string | null;
        og_image_url: string | null; noindex: boolean;
      }>(
        `SELECT name_nl, name_en, description_nl, description_en, tags, image_url,
                seo_title_nl, seo_title_en, seo_description_nl, seo_description_en,
                og_image_url, noindex
           FROM activity_categories WHERE key = $1 AND active`,
        [category],
      );
      const c = content[0];
      res.json({
        category,
        activities,
        priceBands,
        nameNl: c?.name_nl ?? null,
        nameEn: c?.name_en ?? null,
        descriptionNl: c?.description_nl ?? null,
        descriptionEn: c?.description_en ?? null,
        tags: c?.tags ?? [],
        imageUrl: c?.image_url ?? null,
        seoTitleNl: c?.seo_title_nl ?? null,
        seoTitleEn: c?.seo_title_en ?? null,
        seoDescriptionNl: c?.seo_description_nl ?? null,
        seoDescriptionEn: c?.seo_description_en ?? null,
        ogImageUrl: c?.og_image_url ?? null,
        noindex: c?.noindex ?? true,
      });
```

Note: `noindex` defaults to `true` when there is no content row, so an un-authored category is never indexed.

- [ ] **Step 4: Extend the food_type handler**

Apply the same shape in `GET /food_type/:foodType`. Replace its `res.json({ foodType, restaurants, priceBands })` with the analogous block, querying `food_types` and returning `foodType, restaurants, priceBands` plus the identical content fields (`name_nl … noindex`).

```ts
      const { rows: content } = await query<{
        name_nl: string; name_en: string;
        description_nl: string | null; description_en: string | null;
        tags: string[]; image_url: string | null;
        seo_title_nl: string | null; seo_title_en: string | null;
        seo_description_nl: string | null; seo_description_en: string | null;
        og_image_url: string | null; noindex: boolean;
      }>(
        `SELECT name_nl, name_en, description_nl, description_en, tags, image_url,
                seo_title_nl, seo_title_en, seo_description_nl, seo_description_en,
                og_image_url, noindex
           FROM food_types WHERE key = $1 AND active`,
        [foodType],
      );
      const c = content[0];
      res.json({
        foodType,
        restaurants,
        priceBands,
        nameNl: c?.name_nl ?? null,
        nameEn: c?.name_en ?? null,
        descriptionNl: c?.description_nl ?? null,
        descriptionEn: c?.description_en ?? null,
        tags: c?.tags ?? [],
        imageUrl: c?.image_url ?? null,
        seoTitleNl: c?.seo_title_nl ?? null,
        seoTitleEn: c?.seo_title_en ?? null,
        seoDescriptionNl: c?.seo_description_nl ?? null,
        seoDescriptionEn: c?.seo_description_en ?? null,
        ogImageUrl: c?.og_image_url ?? null,
        noindex: c?.noindex ?? true,
      });
```

- [ ] **Step 5: Extend the theme handler**

In `GET /theme/:slug`, extend the existing SELECT to pull the new columns and add them to the response. Replace the SELECT (~L411-414) with:

```ts
        `SELECT theme_id, name, slug, description, description_en, theme_tags,
                image_url, seo_title_nl, seo_title_en, seo_description_nl,
                seo_description_en, og_image_url, noindex,
                (activity_id IS NOT NULL)   AS has_activity,
                (restaurant_id IS NOT NULL) AS has_restaurant
           FROM themed_experiences WHERE slug = $1 AND active`,
```

And extend the `res.json({...})` (~L422-430) to add, after `themeTags: r.theme_tags,`:

```ts
        descriptionNl: r.description,
        descriptionEn: r.description_en,
        imageUrl: r.image_url,
        seoTitleNl: r.seo_title_nl,
        seoTitleEn: r.seo_title_en,
        seoDescriptionNl: r.seo_description_nl,
        seoDescriptionEn: r.seo_description_en,
        ogImageUrl: r.og_image_url,
        noindex: r.noindex,
```

(Update the inline row type for this query to include the new nullable columns: `description_en, image_url, seo_title_nl, seo_title_en, seo_description_nl, seo_description_en, og_image_url` as `string | null` and `noindex: boolean`.)

- [ ] **Step 6: Run the test to verify it passes**

Run: `pnpm --filter @novel/api test src/__tests__/browse-taxon-content.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add services/api/src/routes/browse.ts services/api/src/__tests__/browse-taxon-content.test.ts
git commit -m "feat(api): return editable taxon content from public browse handlers

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

## Task 7: Public sitemap route

**Files:**
- Create: `services/api/src/routes/sitemap.ts`
- Test: `services/api/src/__tests__/sitemap.test.ts`
- Modify: `services/api/src/app.ts` (mount, UNauthenticated)

**Interfaces:**
- Consumes: `query` from `@novel/db`; `AppDeps`.
- Produces: `export function sitemapRouter(deps: AppDeps): IRouter` serving `GET /sitemap.xml` (text/xml). Lists only active, non-noindex, content-complete (image + description present in at least one language) category/food-type/theme URLs. Env `SITE_URL` (`process.env.SITE_URL ?? "https://novelexperience.be"`).

- [ ] **Step 1: Write the failing test**

Create `services/api/src/__tests__/sitemap.test.ts`:

```ts
import express from "express";
import { describe, it, expect, vi, beforeEach } from "vitest";
import request from "supertest";
import { sitemapRouter } from "../routes/sitemap.js";
import type { AppDeps } from "../app.js";

vi.mock("@novel/db", () => ({
  query: vi.fn(), withTransaction: vi.fn(), getPool: vi.fn(), closePool: vi.fn(), fixtures: {},
}));
import { query } from "@novel/db";
const mockQuery = query as ReturnType<typeof vi.fn>;
const app = express();
app.use(sitemapRouter({} as AppDeps));

beforeEach(() => vi.clearAllMocks());

describe("GET /sitemap.xml", () => {
  it("emits urls for eligible category/food-type/theme rows", async () => {
    mockQuery
      .mockResolvedValueOnce({ rows: [{ slug: "adventurous" }] })  // categories
      .mockResolvedValueOnce({ rows: [{ slug: "italian" }] })      // food types
      .mockResolvedValueOnce({ rows: [{ slug: "midnight-jazz" }] }); // themes
    const res = await request(app).get("/sitemap.xml");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("xml");
    expect(res.text).toContain("/browse/category/adventurous");
    expect(res.text).toContain("/browse/food_type/italian");
    expect(res.text).toContain("/browse/theme/midnight-jazz");
  });
});
```

- [ ] **Step 2: Run it — expect FAIL**

Run: `pnpm --filter @novel/api test src/__tests__/sitemap.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement `sitemap.ts`**

Create `services/api/src/routes/sitemap.ts`:

```ts
import { Router, type IRouter } from "express";
import { query } from "@novel/db";
import type { AppDeps } from "../app.js";

const SITE_URL = (process.env["SITE_URL"] ?? "https://novelexperience.be").replace(/\/+$/, "");

/** A row is eligible when active, not noindex, has an image, and a description
 *  in at least one language. Keeps thin/unfinished pages out of the sitemap. */
const ELIGIBLE =
  `active AND NOT noindex AND image_url IS NOT NULL
     AND (description_nl IS NOT NULL OR description_en IS NOT NULL)`;

export function sitemapRouter(_deps: AppDeps): IRouter {
  const router = Router();

  router.get("/sitemap.xml", async (_req, res, next) => {
    try {
      const [cats, foods, themes] = await Promise.all([
        query<{ slug: string }>(`SELECT slug FROM activity_categories WHERE ${ELIGIBLE}`, []),
        query<{ slug: string }>(`SELECT slug FROM food_types WHERE ${ELIGIBLE}`, []),
        query<{ slug: string }>(`SELECT slug FROM themed_experiences WHERE ${ELIGIBLE}`, []),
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
```

- [ ] **Step 4: Mount it (unauthenticated) in `app.ts`**

In `services/api/src/app.ts`, import near the other routers:

```ts
import { sitemapRouter } from "./routes/sitemap.js";
```

And mount it at the ROOT (no `/admin`, no auth) near the other unauthenticated routers (e.g. after the `/unsubscribe` mount):

```ts
  app.use(sitemapRouter(deps));
```

Note: production hosting should rewrite `https://novelexperience.be/sitemap.xml` to the API origin (document this in the PR description; not a code change here). `robots.txt` already lives in `apps/web` — a follow-up can add a `Sitemap:` line.

- [ ] **Step 5: Run the test to verify it passes**

Run: `pnpm --filter @novel/api test src/__tests__/sitemap.test.ts`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add services/api/src/routes/sitemap.ts services/api/src/__tests__/sitemap.test.ts services/api/src/app.ts
git commit -m "feat(api): public /sitemap.xml for content-complete taxon pages

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

## Task 8: Shared `TaxonEditForm` component

**Files:**
- Create: `apps/web/src/components/ui/TaxonEditForm.tsx`
- Modify: `apps/web/src/i18n/locales/en.json` + `nl.json` (add `admin.taxon.*`)
- Test: `apps/web/src/components/ui/__tests__/TaxonEditForm.test.tsx` (create)

**Interfaces:**
- Produces:
  ```ts
  export interface TaxonDraft {
    key: string; slug: string;
    nameNl: string; nameEn: string;
    descriptionNl: string; descriptionEn: string;
    tags: string[];
    imageAssetId: string | null; imageUrl: string | null;
    seoTitleNl: string; seoTitleEn: string;
    seoDescriptionNl: string; seoDescriptionEn: string;
    ogImageUrl: string | null; noindex: boolean;
  }
  export interface TaxonEditFormProps {
    mode: "create" | "edit";
    initial: Partial<TaxonDraft> | null;
    urlPrefix: string;              // e.g. "/browse/category"
    lockKeyAndSlug?: boolean;       // true for themes (name-only, slug elsewhere)
    saving: boolean;
    error?: string | null;
    onSubmit: (draft: TaxonDraft) => void;
    onCancel: () => void;
  }
  export function TaxonEditForm(props: TaxonEditFormProps): JSX.Element;
  ```
- The form is presentational: it owns field state + the NL/EN toggle + image upload, and calls `onSubmit(draft)`. The parent owns the mutation and passes `saving`/`error`.

- [ ] **Step 1: Add i18n keys**

In BOTH `apps/web/src/i18n/locales/en.json` and `nl.json`, add an `admin.taxon` object under `admin` (place after `admin.themes`). English values:

```json
"taxon": {
  "nameField": "Name",
  "slugField": "URL slug",
  "descriptionField": "Description",
  "tagsField": "Tags (comma-separated)",
  "imageField": "Image",
  "uploadImage": "Upload image",
  "uploading": "Uploading…",
  "seoHeading": "SEO",
  "seoTitleField": "SEO title",
  "seoDescriptionField": "SEO description",
  "seoPreviewLabel": "Google preview",
  "noindexLabel": "Hide from Google (noindex)",
  "save": "Save",
  "cancel": "Cancel",
  "saved": "Saved",
  "saveError": "Could not save. Try again.",
  "slugTaken": "That slug is already taken."
}
```

Dutch values (same keys): `nameField:"Naam"`, `slugField:"URL-slug"`, `descriptionField:"Beschrijving"`, `tagsField:"Tags (komma-gescheiden)"`, `imageField:"Afbeelding"`, `uploadImage:"Afbeelding uploaden"`, `uploading:"Uploaden…"`, `seoHeading:"SEO"`, `seoTitleField:"SEO-titel"`, `seoDescriptionField:"SEO-beschrijving"`, `seoPreviewLabel:"Google-voorbeeld"`, `noindexLabel:"Verbergen voor Google (noindex)"`, `save:"Opslaan"`, `cancel:"Annuleren"`, `saved:"Opgeslagen"`, `saveError:"Opslaan mislukt. Probeer opnieuw."`, `slugTaken:"Deze slug is al in gebruik."`.

- [ ] **Step 2: Write the failing test**

Create `apps/web/src/components/ui/__tests__/TaxonEditForm.test.tsx`:

```tsx
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";

vi.mock("../../../lib/api", () => ({ api: { postRaw: vi.fn() } }));

import { TaxonEditForm } from "../TaxonEditForm";

describe("TaxonEditForm", () => {
  beforeEach(() => vi.clearAllMocks());

  it("submits a draft built from the fields", () => {
    const onSubmit = vi.fn();
    renderWithProviders(
      <TaxonEditForm
        mode="create" initial={null} urlPrefix="/browse/category"
        saving={false} onSubmit={onSubmit} onCancel={() => {}}
      />,
    );
    fireEvent.change(screen.getByTestId("taxon-key"), { target: { value: "cozy" } });
    fireEvent.change(screen.getByTestId("taxon-name"), { target: { value: "Cozy" } });
    fireEvent.click(screen.getByTestId("taxon-submit"));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const draft = onSubmit.mock.calls[0][0];
    expect(draft).toMatchObject({ key: "cozy", nameEn: "Cozy", slug: "cozy" });
  });

  it("switches the edited language with the NL/EN toggle", () => {
    const onSubmit = vi.fn();
    renderWithProviders(
      <TaxonEditForm
        mode="create" initial={null} urlPrefix="/browse/category"
        saving={false} onSubmit={onSubmit} onCancel={() => {}}
      />,
    );
    fireEvent.change(screen.getByTestId("taxon-name"), { target: { value: "Cozy" } });
    fireEvent.click(screen.getByTestId("taxon-lang-nl"));
    fireEvent.change(screen.getByTestId("taxon-name"), { target: { value: "Knus" } });
    fireEvent.change(screen.getByTestId("taxon-key"), { target: { value: "cozy" } });
    fireEvent.click(screen.getByTestId("taxon-submit"));
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ nameEn: "Cozy", nameNl: "Knus" });
  });
});
```

- [ ] **Step 3: Run it — expect FAIL**

Run: `pnpm --filter @novel/web exec vitest run src/components/ui/__tests__/TaxonEditForm.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 4: Implement `TaxonEditForm.tsx`**

Create `apps/web/src/components/ui/TaxonEditForm.tsx`:

```tsx
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../../lib/api";
import { Button } from "./Button";

const INPUT =
  "w-full rounded-novel border border-cream-deep px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-periwinkle";

export interface TaxonDraft {
  key: string;
  slug: string;
  nameNl: string;
  nameEn: string;
  descriptionNl: string;
  descriptionEn: string;
  tags: string[];
  imageAssetId: string | null;
  imageUrl: string | null;
  seoTitleNl: string;
  seoTitleEn: string;
  seoDescriptionNl: string;
  seoDescriptionEn: string;
  ogImageUrl: string | null;
  noindex: boolean;
}

export interface TaxonEditFormProps {
  mode: "create" | "edit";
  initial: Partial<TaxonDraft> | null;
  urlPrefix: string;
  lockKeyAndSlug?: boolean;
  saving: boolean;
  error?: string | null;
  onSubmit: (draft: TaxonDraft) => void;
  onCancel: () => void;
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function TaxonEditForm({
  mode, initial, urlPrefix, lockKeyAndSlug, saving, error, onSubmit, onCancel,
}: TaxonEditFormProps): JSX.Element {
  const { t } = useTranslation();
  const isEdit = mode === "edit";
  const [lang, setLang] = useState<"nl" | "en">("en");

  const [key, setKey] = useState(initial?.key ?? "");
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [slugTouched, setSlugTouched] = useState(isEdit);
  const [nameNl, setNameNl] = useState(initial?.nameNl ?? "");
  const [nameEn, setNameEn] = useState(initial?.nameEn ?? "");
  const [descNl, setDescNl] = useState(initial?.descriptionNl ?? "");
  const [descEn, setDescEn] = useState(initial?.descriptionEn ?? "");
  const [tags, setTags] = useState((initial?.tags ?? []).join(", "));
  const [imageAssetId, setImageAssetId] = useState<string | null>(initial?.imageAssetId ?? null);
  const [imageUrl, setImageUrl] = useState<string | null>(initial?.imageUrl ?? null);
  const [seoTitleNl, setSeoTitleNl] = useState(initial?.seoTitleNl ?? "");
  const [seoTitleEn, setSeoTitleEn] = useState(initial?.seoTitleEn ?? "");
  const [seoDescNl, setSeoDescNl] = useState(initial?.seoDescriptionNl ?? "");
  const [seoDescEn, setSeoDescEn] = useState(initial?.seoDescriptionEn ?? "");
  const [noindex, setNoindex] = useState(initial?.noindex ?? false);
  const [uploading, setUploading] = useState(false);

  const name = lang === "nl" ? nameNl : nameEn;
  const setName = (v: string) => {
    if (lang === "nl") setNameNl(v);
    else setNameEn(v);
    if (!isEdit && !slugTouched && !lockKeyAndSlug) {
      const s = slugify(v);
      setSlug(s);
      if (!key) setKey(s);
    }
  };
  const desc = lang === "nl" ? descNl : descEn;
  const setDesc = (v: string) => (lang === "nl" ? setDescNl(v) : setDescEn(v));
  const seoTitle = lang === "nl" ? seoTitleNl : seoTitleEn;
  const setSeoTitle = (v: string) => (lang === "nl" ? setSeoTitleNl(v) : setSeoTitleEn(v));
  const seoDesc = lang === "nl" ? seoDescNl : seoDescEn;
  const setSeoDesc = (v: string) => (lang === "nl" ? setSeoDescNl(v) : setSeoDescEn(v));

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const { asset } = await api.postRaw<{ asset: { id: string; url: string } }>(
        "/admin/media", file, file.type,
      );
      setImageAssetId(asset.id);
      setImageUrl(asset.url);
    } finally {
      setUploading(false);
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    onSubmit({
      key: key.trim(),
      slug: slug.trim(),
      nameNl: nameNl.trim(),
      nameEn: nameEn.trim(),
      descriptionNl: descNl.trim(),
      descriptionEn: descEn.trim(),
      tags: tags.split(",").map((s) => s.trim()).filter(Boolean),
      imageAssetId,
      imageUrl,
      seoTitleNl: seoTitleNl.trim(),
      seoTitleEn: seoTitleEn.trim(),
      seoDescriptionNl: seoDescNl.trim(),
      seoDescriptionEn: seoDescEn.trim(),
      ogImageUrl: null,
      noindex,
    });
  }

  return (
    <form onSubmit={submit} className="space-y-3 rounded-novel border border-cream-deep bg-white p-4">
      <div className="flex items-center justify-end gap-1" role="tablist" aria-label="NL / EN">
        {(["nl", "en"] as const).map((lng) => (
          <button
            key={lng}
            type="button"
            role="tab"
            aria-selected={lang === lng}
            data-testid={`taxon-lang-${lng}`}
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              lang === lng ? "bg-violet text-white" : "bg-cream-deep text-ink-soft"
            }`}
            onClick={() => setLang(lng)}
          >
            {lng.toUpperCase()}
          </button>
        ))}
      </div>

      <label className="block text-sm">
        <span className="mb-1 block font-semibold text-ink-soft">{t("admin.taxon.nameField")}</span>
        <input
          className={INPUT}
          data-testid="taxon-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
      </label>

      {!lockKeyAndSlug && (
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-ink-soft">key</span>
            <input
              className={INPUT}
              data-testid="taxon-key"
              value={key}
              disabled={isEdit}
              onChange={(e) => setKey(e.target.value)}
              required
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-semibold text-ink-soft">{t("admin.taxon.slugField")}</span>
            <input
              className={INPUT}
              data-testid="taxon-slug"
              value={slug}
              disabled={isEdit}
              onChange={(e) => { setSlug(e.target.value); setSlugTouched(true); }}
              required
            />
            <span className="mt-1 block text-[11px] text-ink-soft">{urlPrefix}/{slug || "…"}</span>
          </label>
        </div>
      )}

      <label className="block text-sm">
        <span className="mb-1 block font-semibold text-ink-soft">{t("admin.taxon.descriptionField")}</span>
        <textarea className={INPUT} rows={4} data-testid="taxon-desc" value={desc} onChange={(e) => setDesc(e.target.value)} />
      </label>

      <label className="block text-sm">
        <span className="mb-1 block font-semibold text-ink-soft">{t("admin.taxon.tagsField")}</span>
        <input className={INPUT} data-testid="taxon-tags" value={tags} onChange={(e) => setTags(e.target.value)} />
      </label>

      <div className="text-sm">
        <span className="mb-1 block font-semibold text-ink-soft">{t("admin.taxon.imageField")}</span>
        {imageUrl && <img src={imageUrl} alt="" className="mb-2 h-24 w-full rounded-novel object-cover" />}
        <input type="file" accept="image/png,image/jpeg" data-testid="taxon-image" onChange={handleFile} />
        {uploading && <span className="ml-2 text-[11px] text-ink-soft">{t("admin.taxon.uploading")}</span>}
      </div>

      <fieldset className="space-y-2 rounded-novel border border-cream-deep p-3">
        <legend className="px-1 text-xs font-semibold text-ink-soft">{t("admin.taxon.seoHeading")}</legend>
        <label className="block text-sm">
          <span className="mb-1 block text-ink-soft">{t("admin.taxon.seoTitleField")}</span>
          <input className={INPUT} data-testid="taxon-seo-title" value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-ink-soft">{t("admin.taxon.seoDescriptionField")}</span>
          <textarea className={INPUT} rows={2} data-testid="taxon-seo-desc" value={seoDesc} onChange={(e) => setSeoDesc(e.target.value)} />
        </label>
        <div className="rounded-novel bg-cream px-3 py-2">
          <div className="text-[11px] text-ink-soft">{t("admin.taxon.seoPreviewLabel")}</div>
          <div className="truncate text-sm text-periwinkle">{seoTitle || name}</div>
          <div className="truncate text-[11px] text-emerald-700">novelexperience.be{urlPrefix}/{slug || "…"}</div>
          <div className="line-clamp-2 text-xs text-ink-soft">{seoDesc || desc}</div>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" data-testid="taxon-noindex" checked={noindex} onChange={(e) => setNoindex(e.target.checked)} />
          {t("admin.taxon.noindexLabel")}
        </label>
      </fieldset>

      {error && <p className="text-sm text-red-500">{error}</p>}

      <div className="flex gap-2">
        <Button type="submit" variant="primary" size="sm" loading={saving} data-testid="taxon-submit">
          {t("admin.taxon.save")}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {t("admin.taxon.cancel")}
        </Button>
      </div>
    </form>
  );
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `pnpm --filter @novel/web exec vitest run src/components/ui/__tests__/TaxonEditForm.test.tsx`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/components/ui/TaxonEditForm.tsx apps/web/src/components/ui/__tests__/TaxonEditForm.test.tsx apps/web/src/i18n/locales/en.json apps/web/src/i18n/locales/nl.json
git commit -m "feat(web): shared bilingual TaxonEditForm (image, tags, SEO)

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

## Task 9: `CategoriesTab` + AdminPage wiring

**Files:**
- Create: `apps/web/src/components/ui/CategoriesTab.tsx`
- Test: `apps/web/src/components/ui/__tests__/CategoriesTab.test.tsx`
- Modify: `apps/web/src/pages/AdminPage.tsx`
- Modify: `apps/web/src/i18n/locales/en.json` + `nl.json` (`admin.tab.categories`, `admin.categories.*`)

**Interfaces:**
- Consumes: `TaxonEditForm`, `TaxonDraft` (Task 8); `api`, TanStack Query, shared UI primitives.
- Produces: `export function CategoriesTab(): JSX.Element` with two sub-tabs (`activity-categories`, `food-types`), each a list + create/edit form. A resource config object drives both sub-tabs (endpoints + query key + id field + url prefix).

- [ ] **Step 1: Add i18n keys**

In BOTH locale files, add `admin.tab.categories` (EN `"Categories"`, NL `"Categorieën"`) alongside the other `admin.tab.*` keys, and an `admin.categories` object (place after `admin.taxon`). EN:

```json
"categories": {
  "subtitle": "Manage activity categories and food types shown on public landing pages.",
  "subTabs": "Category type",
  "sub": { "activity-categories": "Activity categories", "food-types": "Food types" },
  "newItem": "New",
  "edit": "Edit",
  "archive": "Archive",
  "restore": "Restore",
  "archived": "archived",
  "count": "{{count}} linked",
  "empty": "Nothing here yet. Create the first one."
}
```

NL: `subtitle:"Beheer activiteitcategorieën en eettypes op de publieke landingspagina's."`, `subTabs:"Categorietype"`, `sub:{ "activity-categories":"Activiteitcategorieën", "food-types":"Eettypes" }`, `newItem:"Nieuw"`, `edit:"Bewerken"`, `archive:"Archiveren"`, `restore:"Herstellen"`, `archived:"gearchiveerd"`, `count:"{{count}} gekoppeld"`, `empty:"Nog niets. Maak de eerste aan."`.

- [ ] **Step 2: Write the failing test**

Create `apps/web/src/components/ui/__tests__/CategoriesTab.test.tsx`:

```tsx
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";

const mockUseQuery = vi.fn();
const mockUseMutation = vi.fn();
vi.mock("@tanstack/react-query", () => ({
  useQuery: (opts: unknown) => mockUseQuery(opts),
  useMutation: (opts: unknown) => mockUseMutation(opts),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("../../../lib/api", () => ({ api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn(), postRaw: vi.fn() } }));

import { CategoriesTab } from "../CategoriesTab";

beforeEach(() => {
  vi.clearAllMocks();
  mockUseMutation.mockReturnValue({ mutate: vi.fn(), isPending: false });
});

describe("CategoriesTab", () => {
  it("renders the list rows with associated count", () => {
    mockUseQuery.mockReturnValue({
      data: { items: [{ categoryId: 1, key: "adventurous", slug: "adventurous", nameEn: "Adventurous", nameNl: "Avontuurlijk", tags: [], active: true, associatedCount: 14 }] },
      isLoading: false, isError: false, refetch: vi.fn(),
    });
    renderWithProviders(<CategoriesTab />);
    expect(screen.getByText("Adventurous")).toBeInTheDocument();
    expect(screen.getByText(/14 linked/)).toBeInTheDocument();
  });

  it("shows the empty state when there are no items", () => {
    mockUseQuery.mockReturnValue({ data: { items: [] }, isLoading: false, isError: false, refetch: vi.fn() });
    renderWithProviders(<CategoriesTab />);
    expect(screen.getByText(/Nothing here yet/)).toBeInTheDocument();
  });
});
```

- [ ] **Step 3: Run it — expect FAIL**

Run: `pnpm --filter @novel/web exec vitest run src/components/ui/__tests__/CategoriesTab.test.tsx`
Expected: FAIL — module not found.

- [ ] **Step 4: Implement `CategoriesTab.tsx`**

Create `apps/web/src/components/ui/CategoriesTab.tsx`:

```tsx
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { Button } from "./Button";
import { Tag } from "./Tag";
import { QueryError } from "./QueryError";
import { Skeleton } from "./Skeleton";
import { TaxonEditForm, type TaxonDraft } from "./TaxonEditForm";

type SubKey = "activity-categories" | "food-types";

interface TaxonItem {
  key: string;
  slug: string;
  nameNl: string;
  nameEn: string;
  descriptionNl: string | null;
  descriptionEn: string | null;
  tags: string[];
  imageAssetId: string | null;
  imageUrl: string | null;
  seoTitleNl: string | null;
  seoTitleEn: string | null;
  seoDescriptionNl: string | null;
  seoDescriptionEn: string | null;
  ogImageUrl: string | null;
  noindex: boolean;
  active: boolean;
  associatedCount: number;
  categoryId?: number;
  foodTypeId?: number;
}

interface ResourceCfg {
  sub: SubKey;
  endpoint: string;   // "/admin/activity-categories"
  urlPrefix: string;  // "/browse/category"
  idOf: (it: TaxonItem) => number;
}

const RESOURCES: Record<SubKey, ResourceCfg> = {
  "activity-categories": {
    sub: "activity-categories",
    endpoint: "/admin/activity-categories",
    urlPrefix: "/browse/category",
    idOf: (it) => it.categoryId!,
  },
  "food-types": {
    sub: "food-types",
    endpoint: "/admin/food-types",
    urlPrefix: "/browse/food_type",
    idOf: (it) => it.foodTypeId!,
  },
};

function draftToBody(d: TaxonDraft, includeKeySlug: boolean) {
  const base = {
    nameNl: d.nameNl, nameEn: d.nameEn,
    descriptionNl: d.descriptionNl || null, descriptionEn: d.descriptionEn || null,
    tags: d.tags, imageAssetId: d.imageAssetId, imageUrl: d.imageUrl,
    seoTitleNl: d.seoTitleNl || null, seoTitleEn: d.seoTitleEn || null,
    seoDescriptionNl: d.seoDescriptionNl || null, seoDescriptionEn: d.seoDescriptionEn || null,
    ogImageUrl: d.ogImageUrl, noindex: d.noindex,
  };
  return includeKeySlug ? { ...base, key: d.key, slug: d.slug } : base;
}

function ResourcePanel({ cfg }: { cfg: ResourceCfg }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<TaxonItem | null | "new">(null);
  const [error, setError] = useState<string | null>(null);

  const listQuery = useQuery<{ items: TaxonItem[] }>({
    queryKey: ["admin", cfg.sub],
    queryFn: () => api.get(cfg.endpoint),
  });

  const saveMutation = useMutation<unknown, Error, TaxonDraft>({
    mutationFn: (draft) => {
      if (editing === "new") return api.post(cfg.endpoint, draftToBody(draft, true));
      return api.patch(`${cfg.endpoint}/${cfg.idOf(editing as TaxonItem)}`, draftToBody(draft, false));
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["admin", cfg.sub] });
      setEditing(null);
      setError(null);
    },
    onError: (err) =>
      setError(err.message.includes("slug_taken") ? t("admin.taxon.slugTaken") : t("admin.taxon.saveError")),
  });

  const archiveMutation = useMutation<unknown, Error, number>({
    mutationFn: (id) => api.delete(`${cfg.endpoint}/${id}`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin", cfg.sub] }),
  });
  const restoreMutation = useMutation<unknown, Error, number>({
    mutationFn: (id) => api.patch(`${cfg.endpoint}/${id}`, { active: true }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin", cfg.sub] }),
  });

  if (listQuery.isLoading) {
    return (
      <div role="status" className="space-y-2">
        <Skeleton radius="md" className="h-12 w-full" />
        <Skeleton radius="md" className="h-12 w-full" />
      </div>
    );
  }
  if (listQuery.isError) return <QueryError onRetry={() => void listQuery.refetch()} />;

  const items = listQuery.data?.items ?? [];

  if (editing !== null) {
    const initial: Partial<TaxonDraft> | null =
      editing === "new" ? null : {
        key: editing.key, slug: editing.slug,
        nameNl: editing.nameNl, nameEn: editing.nameEn,
        descriptionNl: editing.descriptionNl ?? "", descriptionEn: editing.descriptionEn ?? "",
        tags: editing.tags,
        imageAssetId: editing.imageAssetId, imageUrl: editing.imageUrl,
        seoTitleNl: editing.seoTitleNl ?? "", seoTitleEn: editing.seoTitleEn ?? "",
        seoDescriptionNl: editing.seoDescriptionNl ?? "", seoDescriptionEn: editing.seoDescriptionEn ?? "",
        ogImageUrl: editing.ogImageUrl, noindex: editing.noindex,
      };
    return (
      <TaxonEditForm
        mode={editing === "new" ? "create" : "edit"}
        initial={initial}
        urlPrefix={cfg.urlPrefix}
        saving={saveMutation.isPending}
        error={error}
        onSubmit={(d) => saveMutation.mutate(d)}
        onCancel={() => { setEditing(null); setError(null); }}
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button variant="primary" size="sm" onClick={() => setEditing("new")}>+ {t("admin.categories.newItem")}</Button>
      </div>
      {items.length === 0 ? (
        <p className="py-8 text-center text-sm text-ink-soft">{t("admin.categories.empty")}</p>
      ) : (
        <ul className="space-y-2">
          {items.map((it) => (
            <li key={cfg.idOf(it)} className="flex items-center gap-3 rounded-novel border border-cream-deep bg-white p-3">
              {it.imageUrl && <img src={it.imageUrl} alt="" className="h-10 w-10 rounded-novel object-cover" />}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-ink">{it.nameEn}</span>
                  {!it.active && <Tag>{t("admin.categories.archived")}</Tag>}
                </div>
                <div className="text-[11px] text-ink-soft">{t("admin.categories.count", { count: it.associatedCount })}</div>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setEditing(it)}>{t("admin.categories.edit")}</Button>
              {it.active ? (
                <Button variant="ghost" size="sm" className="text-red-500" onClick={() => archiveMutation.mutate(cfg.idOf(it))}>
                  {t("admin.categories.archive")}
                </Button>
              ) : (
                <Button variant="ghost" size="sm" className="text-green-600" onClick={() => restoreMutation.mutate(cfg.idOf(it))}>
                  {t("admin.categories.restore")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function CategoriesTab(): JSX.Element {
  const { t } = useTranslation();
  const [sub, setSub] = useState<SubKey>("activity-categories");

  return (
    <div className="space-y-4">
      <p className="text-sm text-ink-soft">{t("admin.categories.subtitle")}</p>
      <nav role="tablist" aria-label={t("admin.categories.subTabs")} className="flex gap-1 border-b border-cream-deep">
        {(["activity-categories", "food-types"] as const).map((s) => (
          <button
            key={s}
            role="tab"
            aria-selected={sub === s}
            id={`categories-subtab-${s}`}
            data-testid={`categories-subtab-${s}`}
            className={`px-4 py-2 text-sm font-semibold rounded-t-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle ${
              sub === s ? "bg-white border border-b-white border-cream-deep text-ink -mb-px" : "text-ink-soft hover:text-ink"
            }`}
            onClick={() => setSub(s)}
          >
            {t(`admin.categories.sub.${s}`)}
          </button>
        ))}
      </nav>
      <div role="tabpanel" aria-labelledby={`categories-subtab-${sub}`}>
        <ResourcePanel key={sub} cfg={RESOURCES[sub]} />
      </div>
    </div>
  );
}
```

- [ ] **Step 5: Wire the tab into `AdminPage.tsx`**

Add the import near the other tab imports (~line 13-17):

```tsx
import { CategoriesTab } from "../components/ui/CategoriesTab";
```

Extend the `AdminTab` union (line 21) and `TABS` array (line 23) to include `"categories"` (place after `"games"`):

```tsx
type AdminTab = "bookings" | "users" | "partners" | "conversations" | "flows" | "games" | "categories" | "marketing";

const TABS: AdminTab[] = ["bookings", "users", "partners", "conversations", "flows", "games", "categories", "marketing"];
```

Add a render branch in the ternary chain, immediately before the `activeTab === "marketing"` branch (~line 1384):

```tsx
) : activeTab === "categories" ? (
  <CategoriesTab />
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `pnpm --filter @novel/web exec vitest run src/components/ui/__tests__/CategoriesTab.test.tsx`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/components/ui/CategoriesTab.tsx apps/web/src/components/ui/__tests__/CategoriesTab.test.tsx apps/web/src/pages/AdminPage.tsx apps/web/src/i18n/locales/en.json apps/web/src/i18n/locales/nl.json
git commit -m "feat(web): Categories admin tab (activity-categories + food-types)

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

## Task 10: Upgrade `ThemesPanel` to use `TaxonEditForm`

**Files:**
- Modify: `apps/web/src/components/ui/ThemesPanel.tsx`
- Test: `apps/web/src/components/ui/__tests__/ThemesPanel.content.test.tsx` (create)

**Interfaces:**
- Consumes: `TaxonEditForm`, `TaxonDraft` (Task 8). Themes use `lockKeyAndSlug` (name via form, slug shown but immutable) — the form's `key` is unused for themes; the parent maps the draft to the theme body (`name`=`nameEn`||`nameNl`, `description`=`descriptionNl`, `descriptionEn`, `themeTags`=`tags`, image + SEO).
- Produces: the theme create/edit path now sends the full content body to `/admin/themes`.

- [ ] **Step 1: Write the failing test**

Create `apps/web/src/components/ui/__tests__/ThemesPanel.content.test.tsx`:

```tsx
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent } from "@testing-library/react";
import { renderWithProviders } from "../../../test/render";

const mockUseQuery = vi.fn();
const mockUseMutation = vi.fn();
const mockMutate = vi.fn();
vi.mock("@tanstack/react-query", () => ({
  useQuery: (o: unknown) => mockUseQuery(o),
  useMutation: (o: unknown) => mockUseMutation(o),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("../../../lib/api", () => ({ api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn(), postRaw: vi.fn() } }));

import { ThemesPanel } from "../ThemesPanel";

beforeEach(() => {
  vi.clearAllMocks();
  mockUseMutation.mockImplementation((o: { mutationFn: unknown }) => ({ mutate: (v: unknown) => mockMutate(o, v), isPending: false }));
  mockUseQuery.mockReturnValue({ data: { themes: [] }, isLoading: false, isError: false, refetch: vi.fn() });
});

describe("ThemesPanel uses TaxonEditForm", () => {
  it("renders the bilingual SEO form when creating", () => {
    renderWithProviders(<ThemesPanel />);
    fireEvent.click(screen.getByText(/New/i));
    expect(screen.getByTestId("taxon-seo-title")).toBeInTheDocument();
    expect(screen.getByTestId("taxon-image")).toBeInTheDocument();
  });
});
```

Adjust the "New" button matcher to the existing `admin.themes.newTheme` label if it differs from `/New/i`.

- [ ] **Step 2: Run it — expect FAIL**

Run: `pnpm --filter @novel/web exec vitest run src/components/ui/__tests__/ThemesPanel.content.test.tsx`
Expected: FAIL — the current `ThemeForm` has no `taxon-seo-title` field.

- [ ] **Step 3: Replace `ThemeForm`'s body with `TaxonEditForm`**

In `apps/web/src/components/ui/ThemesPanel.tsx`, import the shared form:

```tsx
import { TaxonEditForm, type TaxonDraft } from "./TaxonEditForm";
```

Replace the `ThemeForm` component's rendered markup with a `TaxonEditForm` wired to the theme endpoints. The mutation keeps the existing `["admin","themes"]` + `["browse","taxonomy"]` invalidation. Map the draft → theme body:

```tsx
function themeDraftToBody(d: TaxonDraft, isEdit: boolean) {
  return {
    name: (d.nameEn || d.nameNl).trim(),
    description: d.descriptionNl.trim() || (isEdit ? null : undefined),
    descriptionEn: d.descriptionEn.trim() || (isEdit ? null : undefined),
    themeTags: d.tags,
    imageAssetId: d.imageAssetId,
    imageUrl: d.imageUrl,
    seoTitleNl: d.seoTitleNl || null,
    seoTitleEn: d.seoTitleEn || null,
    seoDescriptionNl: d.seoDescriptionNl || null,
    seoDescriptionEn: d.seoDescriptionEn || null,
    noindex: d.noindex,
  };
}
```

Render inside `ThemeForm` (replacing the old field markup, keeping the mutation + feedback):

```tsx
  return (
    <TaxonEditForm
      mode={isEdit ? "edit" : "create"}
      lockKeyAndSlug
      urlPrefix="/browse/theme"
      initial={isEdit ? {
        key: theme!.slug, slug: theme!.slug,
        nameNl: theme!.name, nameEn: theme!.name,
        descriptionNl: theme!.description ?? "", descriptionEn: theme!.descriptionEn ?? "",
        tags: theme!.themeTags,
        imageAssetId: theme!.imageAssetId ?? null, imageUrl: theme!.imageUrl ?? null,
        seoTitleNl: theme!.seoTitleNl ?? "", seoTitleEn: theme!.seoTitleEn ?? "",
        seoDescriptionNl: theme!.seoDescriptionNl ?? "", seoDescriptionEn: theme!.seoDescriptionEn ?? "",
        ogImageUrl: theme!.ogImageUrl ?? null, noindex: theme!.noindex ?? false,
      } : null}
      saving={mutation.isPending}
      error={feedback && !feedback.ok ? feedback.msg : null}
      onSubmit={(d) => { setDraft(d); mutation.mutate(); }}
      onCancel={onDone}
    />
  );
```

Update the `mutation.mutationFn` to read the captured draft (add `const [draft, setDraft] = useState<TaxonDraft | null>(null);` and build the body from it):

```tsx
    mutationFn: () => {
      const body = themeDraftToBody(draft!, isEdit);
      return isEdit
        ? api.patch(`/admin/themes/${theme!.themeId}`, body)
        : api.post("/admin/themes", { ...body, slug: slugify(theme?.name ?? draft!.nameEn) });
    },
```

Note: for NEW themes the slug is still derived from the name via the existing `slugify` (the form has `lockKeyAndSlug`, so it doesn't collect a slug). Extend the `Theme` interface in this file to include the new optional fields (`descriptionEn`, `imageAssetId`, `imageUrl`, `seoTitleNl/En`, `seoDescriptionNl/En`, `ogImageUrl`, `noindex`) so the `initial` mapping type-checks.

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm --filter @novel/web exec vitest run src/components/ui/__tests__/ThemesPanel.content.test.tsx`
Expected: PASS.

- [ ] **Step 5: Run the full web suite to catch regressions in the old ThemesPanel test**

Run: `pnpm --filter @novel/web exec vitest run src/components/ui/__tests__`
Expected: PASS. If a pre-existing ThemesPanel test asserted the old field markup, update it to the `TaxonEditForm` fields.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/components/ui/ThemesPanel.tsx apps/web/src/components/ui/__tests__/ThemesPanel.content.test.tsx
git commit -m "feat(web): theme editor reuses TaxonEditForm (image, bilingual, SEO)

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

## Task 11: Per-entity, content-gated SEO

**Files:**
- Modify: `apps/web/src/components/Seo.tsx` (extend `useSeo`)
- Modify: `apps/web/src/lib/seo.ts` (no signature change needed; `SeoMeta` already carries `title/description/image/noindex`)
- Test: `apps/web/src/lib/__tests__/seo.test.ts` (extend) + `apps/web/src/components/__tests__/Seo.entity.test.tsx` (create)

**Interfaces:**
- Produces: an overloaded/extended `useSeo` that accepts optional per-entity metadata:
  ```ts
  export interface EntitySeo {
    title?: string | null;
    description?: string | null;
    image?: string | null;
    noindex?: boolean;
  }
  export function useSeo(route: RouteSeoKey, path?: string, entity?: EntitySeo): void;
  ```
  When `entity` is provided, its `title`/`description`/`image` override the i18n defaults (falling back to them when null/empty), and `noindex` is `entity.noindex ?? !ROUTE_SEO[route].index`.

- [ ] **Step 1: Write the failing test (builder-level gate)**

Add to `apps/web/src/lib/__tests__/seo.test.ts`:

```ts
import { buildSeoTags } from "../seo";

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
```

- [ ] **Step 2: Run it**

Run: `pnpm --filter @novel/web exec vitest run src/lib/__tests__/seo.test.ts`
Expected: PASS already (the builder honors `meta.noindex` today). This locks the gate behavior before wiring the hook.

- [ ] **Step 3: Write the failing hook test**

Create `apps/web/src/components/__tests__/Seo.entity.test.tsx`:

```tsx
import React from "react";
import { describe, it, expect, beforeEach } from "vitest";
import { renderWithProviders } from "../../test/render";
import { Seo } from "../Seo";

beforeEach(() => {
  document.head.querySelectorAll("[data-seo]").forEach((el) => el.remove());
  document.title = "";
});

describe("useSeo per-entity", () => {
  it("uses entity title + indexes when content present", () => {
    renderWithProviders(
      <Seo route="experienceDetail" path="/browse/category/adventurous"
           entity={{ title: "Adventurous date night", description: "Book it", image: "https://x/og.png", noindex: false }} />,
    );
    expect(document.title).toContain("Adventurous date night");
    const robots = document.head.querySelector('meta[name="robots"]');
    expect(robots?.getAttribute("content")).toBe("index,follow");
  });

  it("noindex when entity.noindex is true", () => {
    renderWithProviders(
      <Seo route="experienceDetail" path="/browse/category/thin"
           entity={{ title: null, description: null, image: null, noindex: true }} />,
    );
    const robots = document.head.querySelector('meta[name="robots"]');
    expect(robots?.getAttribute("content")).toBe("noindex,follow");
  });
});
```

- [ ] **Step 4: Run it — expect FAIL**

Run: `pnpm --filter @novel/web exec vitest run src/components/__tests__/Seo.entity.test.tsx`
Expected: FAIL — `Seo`/`useSeo` don't accept `entity`.

- [ ] **Step 5: Extend `useSeo` + `<Seo>` in `Seo.tsx`**

Replace the `useSeo` signature/body and the `<Seo>` wrapper with:

```tsx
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
      notifyCritical("web.seo", err, { route, path: canonicalPath });
    }
    return () => clearSeo();
  }, [t, lang, entry, canonicalPath, route, entTitle, entDesc, entImage, entNoindex]);
}

interface SeoProps {
  route: RouteSeoKey;
  path?: string;
  entity?: EntitySeo;
}

export function Seo({ route, path, entity }: SeoProps): null {
  useSeo(route, path, entity);
  return null;
}
```

- [ ] **Step 6: Run both SEO tests**

Run: `pnpm --filter @novel/web exec vitest run src/components/__tests__/Seo.entity.test.tsx src/lib/__tests__/seo.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/components/Seo.tsx apps/web/src/components/__tests__/Seo.entity.test.tsx apps/web/src/lib/__tests__/seo.test.ts
git commit -m "feat(web): per-entity content-gated SEO in useSeo

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

## Task 12: Airbnb-style `TaxonLayout` + consume new fields

**Files:**
- Modify: `apps/web/src/pages/TaxonPage.tsx`
- Modify: `apps/web/src/i18n/locales/en.json` + `nl.json` (`taxonPage.*` additions)
- Test: `apps/web/src/pages/__tests__/TaxonPage.airbnb.test.tsx` (create)

**Interfaces:**
- Consumes: extended browse responses (Task 6) — each page's `useQuery` data now carries `nameNl/En, descriptionNl/En, tags, imageUrl, seoTitleNl/En, seoDescriptionNl/En, ogImageUrl, noindex`; `useSeo(route, path, entity)` (Task 11).
- Produces: `TaxonLayout` renders the two-column Airbnb listing (hero image, kicker+H1, key-fact chips, description + "what to expect" tags + sealed-promise card, sticky booking rail) and threads per-entity SEO. No venue fields rendered.

- [ ] **Step 1: Add i18n keys**

In BOTH locale files, add under `taxonPage` (create the object if absent): EN `whatToExpect:"What to expect"`, `book:"Book this surprise"`, `sealedTitle:"The sealed promise"`, `sealedBody:"We pick the exact spot. You just show up — no venue is ever named."`. NL: `whatToExpect:"Wat je mag verwachten"`, `book:"Boek deze verrassing"`, `sealedTitle:"De verzegelde belofte"`, `sealedBody:"Wij kiezen de exacte plek. Jij komt gewoon opdagen — geen enkele locatie wordt ooit onthuld."`.

- [ ] **Step 2: Write the failing test**

Create `apps/web/src/pages/__tests__/TaxonPage.airbnb.test.tsx`:

```tsx
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithProviders } from "../../test/render";

const mockUseQuery = vi.fn();
vi.mock("@tanstack/react-query", () => ({ useQuery: (o: unknown) => mockUseQuery(o) }));
vi.mock("../../lib/api", () => ({ api: { get: vi.fn() } }));
vi.mock("../../auth/AuthContext", () => ({ useAuth: () => ({ user: null }) }));

import { CategoryPage } from "../TaxonPage";

beforeEach(() => vi.clearAllMocks());

describe("Airbnb TaxonLayout", () => {
  it("renders hero image, description, tags, and the booking CTA — no venue name", () => {
    mockUseQuery.mockReturnValue({
      data: {
        category: "adventurous", activities: 14, priceBands: ["€€", "€€€€"],
        nameEn: "Adventurous", nameNl: "Avontuurlijk",
        descriptionEn: "Heart-racing evenings.", descriptionNl: "Spannende avonden.",
        tags: ["hands-on", "outdoorsy"], imageUrl: "https://cdn.example.com/a.png",
        seoTitleEn: "Adventurous date night", seoDescriptionEn: "Book it",
        ogImageUrl: null, noindex: false,
      },
      isLoading: false, isError: false, refetch: vi.fn(),
    });
    renderWithProviders(<CategoryPage />, { route: "/browse/category/adventurous", lang: "en" });
    expect(screen.getByText("Adventurous")).toBeInTheDocument();
    expect(screen.getByText("Heart-racing evenings.")).toBeInTheDocument();
    expect(screen.getByText("hands-on")).toBeInTheDocument();
    expect(screen.getByRole("img")).toHaveAttribute("src", "https://cdn.example.com/a.png");
    expect(screen.getByText(/Book this surprise/i)).toBeInTheDocument();
  });
});
```

Note: this page reads the `:slug` route param — the `route` option in `renderWithProviders` sets the `MemoryRouter` entry, but the component uses `useParams`; if the existing tests wrap it in a `<Routes>`, mirror that wrapper here (check `TaxonPage`'s existing test if one exists; otherwise the component's `slug` will be `undefined` and the query is disabled — in that case render `<Routes><Route path="/browse/category/:slug" element={<CategoryPage/>}/></Routes>` and keep the `route` option).

- [ ] **Step 3: Run it — expect FAIL**

Run: `pnpm --filter @novel/web exec vitest run src/pages/__tests__/TaxonPage.airbnb.test.tsx`
Expected: FAIL — current `TaxonLayout` renders neither the image for categories nor the tags/description from the new fields.

- [ ] **Step 4: Update the page components to build a richer view + pass entity SEO**

In `apps/web/src/pages/TaxonPage.tsx`, extend the response types and each page's `TaxonView` to carry the new fields. Add to the shared view type:

```ts
interface TaxonView {
  title: string;
  chips: React.ReactNode;
  body: string;
  art?: string;             // hero image (theme art OR admin imageUrl)
  tags: string[];
  showsPairIcons: boolean;
  seo: { title: string | null; description: string | null; image: string | null; noindex: boolean };
}
```

For `CategoryPage`, resolve locale-aware fields from the query data (`const lng = i18n.language.startsWith("nl") ? "nl" : "en";`) and build the view:

```ts
    const lng = i18n.language.startsWith("nl") ? "nl" : "en";
    const view: TaxonView | null = data ? {
      title: (lng === "nl" ? data.nameNl : data.nameEn) || taxonLabel(t, "category", slug),
      chips: (/* existing statActivities + PriceBandChip */),
      body: (lng === "nl" ? data.descriptionNl : data.descriptionEn) ?? t("themePage.categoryBody", { name }),
      art: data.imageUrl ?? undefined,
      tags: data.tags ?? [],
      showsPairIcons: false,
      seo: {
        title: (lng === "nl" ? data.seoTitleNl : data.seoTitleEn),
        description: (lng === "nl" ? data.seoDescriptionNl : data.seoDescriptionEn),
        image: data.ogImageUrl ?? data.imageUrl,
        noindex: data.noindex,
      },
    } : null;
```

Apply the analogous mapping in `FoodTypePage` (`"food_type"` label, `statRestaurants`) and `ThemePresetPage` (keep `art: data.imageUrl ?? artForThemeTags(data.themeTags)`, `tags: data.themeTags`, body from `descriptionNl/En`). Extend each query's response type to include the new nullable fields.

- [ ] **Step 5: Rebuild `TaxonLayout` markup + thread entity SEO**

In `TaxonLayout`, change the `useSeo` call to pass the entity block:

```ts
  useSeo("experienceDetail", seoPath, view?.seo ?? undefined);
```

Replace the content section (hero → kicker/title → chips → body → sealed card → CTA) with the two-column Airbnb layout. Keep the existing not-found/loading/error branches unchanged. The success branch:

```tsx
        <div className="mx-auto max-w-4xl">
          <Link to="/browse" className="text-sm text-periwinkle underline">← {t("taxonPage.back")}</Link>

          {view.art && (
            <img src={view.art} alt="" className="mt-3 h-56 w-full rounded-novel-lg object-cover" />
          )}

          <div className="mt-4">
            <div className="text-xs font-semibold uppercase tracking-wide text-magenta">
              {t(`taxonPage.kicker.${kind}`)}
            </div>
            <h1 className="font-display text-3xl text-ink">{view.title}</h1>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">{view.chips}</div>

          <div className="mt-6 grid gap-6 md:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <div>
              <p className="whitespace-pre-line text-ink">{view.body}</p>

              {view.tags.length > 0 && (
                <>
                  <div className="mt-5 text-sm font-semibold text-ink-soft">{t("taxonPage.whatToExpect")}</div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {view.tags.map((tag) => (
                      <span key={tag} className="rounded-novel bg-periwinkle/10 px-3 py-1 text-xs text-periwinkle">{tag}</span>
                    ))}
                  </div>
                </>
              )}

              <Card variant="cream" className="mt-6">
                <div className="flex items-start gap-3">
                  <span aria-hidden className="text-xl">🔒</span>
                  <div>
                    <div className="font-semibold text-ink">{t("taxonPage.sealedTitle")}</div>
                    <p className="text-sm text-ink-soft">{t("taxonPage.sealedBody")}</p>
                  </div>
                </div>
              </Card>
            </div>

            <div className="h-max rounded-novel-lg border border-cream-deep bg-white p-4 md:sticky md:top-6">
              <Button variant="primary" className="w-full" onClick={addToBooking}>
                {t("taxonPage.book")}
              </Button>
            </div>
          </div>
        </div>
```

Add `taxonPage.kicker.{category,food_type,theme}` keys to both locale files (EN: `category:"Activity category"`, `food_type:"Food type"`, `theme:"Themed experience"`; NL: `category:"Activiteitcategorie"`, `food_type:"Eettype"`, `theme:"Thema-ervaring"`). `kind` is already a prop of `TaxonLayout` (`PendingIntentKind`); if its values differ from these keys, map them (`kind === "food_type" ? ...`). Ensure `Card` and `Button` are imported (they already are for the existing layout).

- [ ] **Step 6: Run the test to verify it passes**

Run: `pnpm --filter @novel/web exec vitest run src/pages/__tests__/TaxonPage.airbnb.test.tsx`
Expected: PASS.

- [ ] **Step 7: Run the full web suite**

Run: `pnpm --filter @novel/web exec vitest run`
Expected: PASS. Update any pre-existing `TaxonPage` test that asserted the old single-column markup.

- [ ] **Step 8: Commit**

```bash
git add apps/web/src/pages/TaxonPage.tsx apps/web/src/pages/__tests__/TaxonPage.airbnb.test.tsx apps/web/src/i18n/locales/en.json apps/web/src/i18n/locales/nl.json
git commit -m "feat(web): Airbnb-style taxon page with image, tags, per-entity SEO

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

---

## Task 13: Full verification pass

**Files:** none (verification only)

- [ ] **Step 1: Typecheck the whole repo**

Run: `pnpm -r typecheck` (or `pnpm turbo run typecheck`)
Expected: no errors. Fix any camel/snake or type mismatches surfaced.

- [ ] **Step 2: Lint (catch `amber-*` and unused symbols)**

Run: `pnpm -r lint`
Expected: no errors. If `CONTENT_COLUMNS` in `taxa.ts` is flagged unused, delete it.

- [ ] **Step 3: Run every test suite**

Run: `pnpm --filter @novel/shared test && pnpm --filter @novel/api test && pnpm --filter @novel/web exec vitest run`
Expected: all green.

- [ ] **Step 4: Manual smoke against the running stack**

With `:5176` (web-e2e, stub-auth) + `:8091` (api-e2e) up — restart api-e2e after backend edits (it runs `tsx` without watch). Verify in the preview browser:
- `/admin` → **Categories** tab shows, both sub-tabs list backfilled rows with a linked-count.
- Create a category, upload an image, fill NL + EN + SEO, save → row appears; edit persists.
- Public `/browse/category/<slug>` renders the Airbnb layout with the image + description; view-source shows `<meta name="robots" content="index,follow">` once content is present, `noindex,follow` before.
- `/sitemap.xml` (API origin `:8091/sitemap.xml`) lists the content-complete slugs only.

- [ ] **Step 5: Commit any fixes, then report**

```bash
git add -A
git commit -m "chore: typecheck/lint/test fixes for taxonomy feature

Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>"
```

Do NOT push — hand back to the user for per-push approval.

---

## Self-Review (completed by plan author)

**Spec coverage:** §4 data model → Task 1; §5 backfill → Task 1; §6 API (taxa CRUD → Tasks 3-4; theme extend → Task 5; browse extend → Task 6; sitemap → Task 7); §6.1 shared Zod → Task 2; §7 admin UI (TaxonEditForm → Task 8; CategoriesTab → Task 9; ThemesPanel → Task 10) → Tasks 8-10; §8 Airbnb page → Task 12; §9 SEO + gate + sitemap → Tasks 7, 11, 12; §9.1 indexing scope → Tasks 6 (`noindex` default true), 7, 11; §10 i18n → folded into Tasks 8, 9, 12; §11 testing → each task's test steps + Task 13; §12 rollout → Task 1 (migrate/backfill), Task 13 (verify). No uncovered spec sections.

**Placeholder scan:** No TBD/TODO; every code step carries full code; the one intentional documentation-only const (`CONTENT_COLUMNS`) is called out with removal guidance.

**Type consistency:** camel field names (`nameNl/nameEn/descriptionNl/descriptionEn/tags/imageAssetId/imageUrl/seoTitleNl/seoTitleEn/seoDescriptionNl/seoDescriptionEn/ogImageUrl/noindex/sortOrder`) are identical across Zod (Task 2), API map (Task 3), browse responses (Task 6), `TaxonDraft` (Task 8), `CategoriesTab` (Task 9), and `TaxonPage` (Task 12). Route id keys (`categoryId`/`foodTypeId`) match between the router (Task 3) and the tab config (Task 9). `useSeo(route, path, entity)` signature matches between Task 11 (definition) and Task 12 (call).
