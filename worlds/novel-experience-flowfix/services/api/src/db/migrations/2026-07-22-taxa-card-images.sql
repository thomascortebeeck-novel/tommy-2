-- ─────────────────────────────────────────────────────────────────────────────
-- 2026-07-22 — Taxon card images (discovery lanes on landing/home/browse).
--
-- 23 Pexels-licensed stock photos (free commercial use, provenance in the
-- session review manifest / PR description), re-hosted on the public prod
-- assets bucket, 1200x600 center-crop JPGs:
--   prod/taxa/category/<key>.jpg    (7 activity categories)
--   prod/taxa/food-type/<key>.jpg   (13 food types)
--   prod/taxa/theme/<slug>.jpg      (3 themed experiences)
--
-- Generic stock imagery only — NEVER venue photos (mystery-safe; venue
-- identity stays sealed). og_image_url gets the same file (1200x600 is a
-- valid og:image size).
--
-- Guard: WHERE image_url IS NULL — a later admin upload always wins over this
-- backfill (same pattern as the 2026-07-17 venue photo backfill). EXCEPTION:
-- halloween-2026 deliberately REPLACES its current image, which borrowed the
-- WhatsApp flow asset (be0f…0001.jpg) as a stopgap for sitemap eligibility;
-- the dedicated card image supersedes it (flow keeps its own asset untouched).
--
-- No DDL — no schema-canary changes needed. Idempotent / re-runnable.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── activity_categories (7) ──────────────────────────────────────────────────
UPDATE activity_categories SET
  image_url    = 'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/taxa/category/' || key || '.jpg',
  og_image_url = 'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/taxa/category/' || key || '.jpg'
WHERE key IN ('adventure','art','creative','culture','food','music','outdoor')
  AND image_url IS NULL;

-- ── food_types (13) ──────────────────────────────────────────────────────────
UPDATE food_types SET
  image_url    = 'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/taxa/food-type/' || key || '.jpg',
  og_image_url = 'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/taxa/food-type/' || key || '.jpg'
WHERE key IN ('asian','belgian','fine_dining','french','italian','japanese','ramen',
              'seafood','spanish','tapas','vegan','vegetarian','vietnamese')
  AND image_url IS NULL;

-- ── themed_experiences: artists-evening + riverside-adventure (guarded) ─────
UPDATE themed_experiences SET
  image_url    = 'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/taxa/theme/' || slug || '.jpg',
  og_image_url = 'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/taxa/theme/' || slug || '.jpg'
WHERE slug IN ('artists-evening','riverside-adventure')
  AND image_url IS NULL;

-- ── themed_experiences: halloween-2026 (deliberate replace, see header) ─────
-- image_asset_id is cleared: it pointed at the borrowed FLOW asset's ledger
-- row (be0f…), which stays in place for the WhatsApp story flow itself.
UPDATE themed_experiences SET
  image_asset_id = NULL,
  image_url    = 'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/taxa/theme/halloween-2026.jpg',
  og_image_url = 'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/taxa/theme/halloween-2026.jpg'
WHERE slug = 'halloween-2026'
  AND image_url IS DISTINCT FROM 'https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/taxa/theme/halloween-2026.jpg';
