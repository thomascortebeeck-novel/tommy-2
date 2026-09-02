# Categories admin tab, shared taxon detail page, and public SEO

**Date:** 2026-07-11
**Status:** Approved design — ready for implementation plan
**Branch context:** `feat/comm-flows-tab` (novel-experience-comm-flows worktree)

## 1. Summary

Turn activity categories and food-types — which today exist only as free-text
tags scattered across join tables — into first-class, admin-managed records with
their own editable, Airbnb-style public landing pages. Give themes the same rich,
editable page structure (edited in their existing comm-flows location). Flip the
category / food-type / theme detail pages from `noindex` to indexable Google
landing pages with per-entity, bilingual SEO metadata, while keeping individual
venues structurally unpublishable so the surprise USP is never broken.

This is an **extend, not greenfield** effort: the three detail pages already
exist (`TaxonPage.tsx` → `CategoryPage` / `FoodTypePage` / `ThemePresetPage`
share one `TaxonLayout`), themes already carry an admin-authored `description`,
and a custom SEO system already emits hreflang/OG/JSON-LD per route.

## 2. Goals / non-goals

**Goals**
- Admins can CRUD activity categories and food-types from a new Categories tab.
- Every category / food-type / theme has an editable page: mood image, bilingual
  title + description, "important" tags, live associated-count, editable SEO.
- All three page kinds render through one shared Airbnb-style layout.
- Category / food-type / theme pages become indexable Google landing pages with
  per-entity bilingual meta, canonical, OG image, JSON-LD, and a sitemap.
- The mystery USP is preserved everywhere: never a venue name or photo.

**Non-goals**
- No changes to individual activity/restaurant public pages — they already
  redirect to `/browse` and stay unpublished. The sitemap never lists venues.
- No ORM introduction; continue raw parameterized SQL via `@novel/db`.
- No change to how bookings reference themes (`bookings.theme_id` FK stays).
- No automated content generation — admins author copy; pages that lack it stay
  effectively `noindex`.

## 3. Key decisions (locked)

1. **Two lookup tables + shared UI** (not a unified table, not a side-table).
   Categories and food-types become real records; themes keep their own table
   but gain the same fields; all three reuse one page layout and one edit form.
2. **Public Google landing pages** for category / food-type / theme only.
3. **Bilingual (NL + EN)** content and SEO, with a language toggle in the form.
4. **Associated-count is live/derived**, computed from the join tables and shown
   read-only. Never hand-maintained.
5. **Indexing is content-gated**: a page emits `index` only when it has an image
   *and* a description in that language; a per-row `noindex` override exists.

## 4. Data model

All migrations are applied manually to `novel-db`
(`podman exec novel-db psql -U novel -d novel`), following the repo convention
that `schema.sql` is not auto-run. Each migration is additive and idempotent
(`IF NOT EXISTS` / guarded `ALTER`).

### 4.1 New table `activity_categories`

| Column | Type | Notes |
|---|---|---|
| `category_id` | `BIGSERIAL PK` | |
| `key` | `TEXT UNIQUE NOT NULL` | Exact string used in `activity_has_category.category`; the link to existing data |
| `slug` | `TEXT UNIQUE NOT NULL` | URL segment for `/browse/category/:slug` |
| `name_nl` | `TEXT NOT NULL` | |
| `name_en` | `TEXT NOT NULL` | |
| `description_nl` | `TEXT` | Nullable until authored |
| `description_en` | `TEXT` | Nullable until authored |
| `tags` | `TEXT[] NOT NULL DEFAULT '{}'` | The "important tags" shown as "what to expect" |
| `image_asset_id` | `BIGINT REFERENCES media_assets(id)` | Nullable |
| `image_url` | `TEXT` | Denormalized convenience mirror of the asset URL |
| `seo_title_nl` | `TEXT` | |
| `seo_title_en` | `TEXT` | |
| `seo_description_nl` | `TEXT` | |
| `seo_description_en` | `TEXT` | |
| `og_image_url` | `TEXT` | Falls back to `image_url` when null |
| `noindex` | `BOOLEAN NOT NULL DEFAULT false` | Per-row override |
| `active` | `BOOLEAN NOT NULL DEFAULT true` | Soft delete |
| `sort_order` | `INT NOT NULL DEFAULT 0` | |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT now()` | |
| `updated_at` | `TIMESTAMPTZ NOT NULL DEFAULT now()` | |

### 4.2 New table `food_types`

Identical shape with `food_type_id` PK; `key` matches
`restaurant_has_food_type.food_type`; slug drives `/browse/food_type/:slug`.

### 4.3 Extend `themed_experiences`

- Existing `description` is re-designated as the **NL** copy; add
  `description_en TEXT`.
- Add `image_asset_id`, `image_url`, `seo_title_nl/_en`,
  `seo_description_nl/_en`, `og_image_url`, `noindex BOOLEAN NOT NULL DEFAULT false`.
- Existing `theme_tags TEXT[]` serves as the tags field (no new column).
- `slug`, `name`, `active` already exist.

### 4.4 Join tables unchanged

`activity_has_category` and `restaurant_has_food_type` keep storing the tag
string. Resolution continues to match on that string; the lookup row's `key`
equals it. New tags written through admin must reference an existing lookup row
(light app-level validation, not a hard FK, to avoid breaking existing writers).

## 5. Backfill

An idempotent SQL seed:
- Inserts one `activity_categories` row per distinct `activity_has_category.category`.
- Inserts one `food_types` row per distinct `restaurant_has_food_type.food_type`.
- `key` = the raw string; `slug` = slugified key; `name_nl` = `name_en` =
  humanized key; content/SEO columns left null; `active = true`.
- Re-runnable: `ON CONFLICT (key) DO NOTHING`.

Because content columns start null, the content-gate (Section 8) keeps every
backfilled page `noindex` until an admin fills in an image and description.

## 6. API

New admin CRUD routers mounted under `/admin`, following the existing themes
route pattern in `services/api/src/routes/admin.ts` (manual `.safeParse`, raw
SQL, `requireAuth` + `requireAdmin`, snake→camel mapping, unique-slug → 409):

- `/admin/activity-categories` — GET list, GET `:id`, POST, PATCH `:id`,
  DELETE `:id` (soft archive `active=false`).
- `/admin/food-types` — same shape.
- Extend existing `/admin/themes` POST/PATCH to accept the new fields.

Image upload reuses the existing `POST /admin/media` pipeline
(`media.ts` / `mediaStorage.ts`); the form stores the returned asset id + url.

Public read routes (`/browse/category/:slug`, `/browse/food_type/:slug`,
`/browse/theme/:slug`) are extended to return the new content fields
(bilingual description, tags, image, SEO block, `noindex`) plus the live
associated-count.

### 6.1 Shared Zod schemas (`packages/shared`)

A shared `TaxonContent` base (bilingual name/description/tags, image, SEO block,
`noindex`, `active`, `sortOrder`) specialized into:
- `CategoryCreate` / `CategoryUpdate`
- `FoodTypeCreate` / `FoodTypeUpdate`
- extend `ThemeCreate` / `ThemeUpdate` with the same content block.

Create requires name (both langs) + slug (kebab regex, immutable on update);
Update makes all fields optional/nullable following the existing theme pattern.

## 7. Admin UI

### 7.1 New Categories tab

- Add `"categories"` to the `AdminTab` union + `TABS` in `AdminPage.tsx`, an
  `admin.tab.categories` i18n key (EN + NL), and a render branch → `<CategoriesTab />`.
- `CategoriesTab` has two sub-tabs — **Activity categories** | **Food types** —
  mirroring the existing `FlowsTab` custom/theme sub-tab pattern.
- Each sub-tab: a list (thumbnail, both names, live associated-count,
  active/archived badge, edit + archive/restore) built on the existing
  `useQuery` / `useMutation` + `api` client conventions and shared `Skeleton` /
  `QueryError` primitives.

### 7.2 Shared `TaxonEditForm`

One component used by both category sub-tabs **and** the theme editor:
- Image upload via `api.postRaw("/admin/media", ...)`.
- NL/EN language toggle (same pattern as the comm-flows message field) for name,
  description, tags, and SEO title/description.
- A live Google-result SEO preview snippet.
- Client `slugify` for create; slug locked on edit.

### 7.3 Theme editor stays in comm-flows

`ThemesPanel` (comm flows → theme sub-tab) keeps its location but adopts
`TaxonEditForm`, so themes gain image + bilingual description + tags + SEO and
edit identically to categories.

## 8. Public detail page (shared Airbnb layout)

Upgrade `TaxonLayout` in `TaxonPage.tsx` from the current text column into the
two-column listing (see approved mockup):

1. Mood hero image (admin-uploaded; never a venue photo).
2. Uppercase kicker (page kind) + H1 title.
3. Key-facts chip row: live experience/venue count, price range `€€–€€€€`,
   typical duration, indoor/outdoor mix.
4. Left column: bilingual description (current locale), "what to expect" tags,
   sealed-promise mystery card.
5. Right column: sticky booking rail (price + primary CTA via existing
   `pendingIntent` flow); mobile collapses to a sticky bottom bar.

Same layout for all three kinds. **No venue name or photo anywhere** — enforced
by only ever rendering taxon-level fields.

## 9. SEO

- Extend `seo.ts` / `useSeo` to accept **per-entity** metadata rather than only
  static route config: localized `seo_title` / `seo_description` (falling back to
  name + a generated description), canonical, OG image
  (`og_image_url ?? image_url`), hreflang (already emitted), and per-page JSON-LD.
  JSON-LD type is `CollectionPage` linked to the existing brand `Organization`
  node — deliberately taxon-level, with no item/venue entries, so no venue leaks
  into structured data.
- **Indexability gate**: emit `index,follow` only when the row is `active`, not
  `noindex`, and has both an image and a description in the requested language;
  otherwise `noindex,follow`.
- Add a generated **sitemap** listing active, indexable category / food-type /
  theme URLs. Venues are structurally excluded (they redirect to `/browse`).

### 9.1 Indexing scope (explicit)

| Page | Indexed | Reason |
|---|---|---|
| `/browse/category/:slug` | Yes (when content-gated) | Generic, no venue revealed |
| `/browse/food_type/:slug` | Yes (when content-gated) | Generic, no venue revealed |
| `/browse/theme/:slug` | Yes (when content-gated) | Generic, no venue revealed |
| Individual activity/restaurant | Never | Redirects to `/browse`; would break the surprise |

## 10. i18n

Add `admin.tab.categories` and an `admin.categories.*` subtree (mirroring
`admin.themes.*`) to **both** `en.json` and `nl.json`. Public-page fallback copy
and SEO defaults get keys under the existing `seo.*` namespace.

## 11. Testing

- Zod schema tests for the new/extended create/update schemas.
- API CRUD tests for `/admin/activity-categories` and `/admin/food-types`
  (create, list, detail, update, archive, unique-slug 409, auth gating).
- `seo.ts` builder tests: per-entity meta, OG-image fallback, and the
  content-gate (image+description present → index; missing → noindex).
- Backfill idempotency test (re-run inserts nothing new).
- A `TaxonPage` render test asserting no venue-identifying field is ever shown.

## 12. Rollout

1. Apply migrations to `novel-db`; run the idempotent backfill.
2. Ship API + schemas, then admin UI, then the public page + SEO.
3. Pages stay `noindex` until admins add image + description, so nothing thin is
   indexed on day one. Submit the sitemap once the first pages are content-complete.

## 13. Out of scope / follow-ups

- Bulk category merge/rename tooling.
- Auto-suggesting SEO copy.
- Converting the string join keys to hard FKs (kept as soft validation for now).
