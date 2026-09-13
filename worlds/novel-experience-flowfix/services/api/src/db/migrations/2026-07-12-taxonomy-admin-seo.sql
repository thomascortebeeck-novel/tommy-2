-- ============================================================================
-- PRODUCTION MIGRATION — Taxonomy admin + SEO
-- Date: 2026-07-12
--
-- Feature: promotes free-text activity category / restaurant food_type tags
-- into first-class, admin-editable records with bilingual content + SEO
-- fields for public /browse landing pages, and gives themed_experiences the
-- same content/SEO surface (edited in comm-flows admin) plus a bilingual
-- name_en column.
--
-- Source of truth: this DDL is copied verbatim from the corresponding blocks
-- in services/api/src/db/schema.sql (search "Taxonomy admin + SEO" and
-- "Bilingual theme name"). schema.sql remains the dev source of truth,
-- applied via `pnpm --filter @novel/db seed` — but that script ALSO upserts
-- Antwerp dev fixtures (packages/db/src/seed.ts), so it must NEVER be run
-- against the production database. This file contains ONLY this feature's
-- DDL + backfill. No fixture/seed data.
--
-- Prerequisites (must already exist in prod — all predate this feature):
--   media_assets, activity_has_category, restaurant_has_food_type,
--   activities, restaurants, themed_experiences
--
-- Idempotent: every statement uses IF NOT EXISTS / ADD COLUMN IF NOT EXISTS /
-- ON CONFLICT DO NOTHING, so re-running this file is always safe. No DROP,
-- no DELETE, no TRUNCATE.
--
-- Apply to production:
--   psql "$DATABASE_URL" -f services/api/src/db/migrations/2026-07-12-taxonomy-admin-seo.sql
--
-- Run this once, before deploying the taxonomy-admin-SEO release.
-- ============================================================================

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
WHERE ahc.category IS NOT NULL AND ahc.category <> ''
ON CONFLICT (key) DO NOTHING;

INSERT INTO food_types (key, slug, name_nl, name_en)
SELECT DISTINCT rft.food_type,
       rft.food_type,
       initcap(replace(rft.food_type, '-', ' ')),
       initcap(replace(rft.food_type, '-', ' '))
FROM restaurant_has_food_type rft
WHERE rft.food_type IS NOT NULL AND rft.food_type <> ''
ON CONFLICT (key) DO NOTHING;

-- Bilingual theme name (2026-07-12): themed_experiences.name is the NL name;
-- add name_en so themes match categories/food-types (bilingual). Idempotent.
ALTER TABLE themed_experiences ADD COLUMN IF NOT EXISTS name_en TEXT;
