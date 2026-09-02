-- ============================================================================
-- 2026-07-17 — Flow-engine DDL sync: bring prod up to schema.sql for the
--              NOVA-315 venue-image block (the only gap found by the
--              read-only prod column inventory of 2026-07-16).
--
-- Source of truth: services/api/src/db/schema.sql (NOVA-315 block, ~L1740).
-- DDL copied verbatim. schema.sql itself must NEVER be applied to prod: it
-- contains DO $$ blocks (rejected by the additive guard) and dev seed
-- INSERTs (starter flows, placeholder media) we intentionally do not ship —
-- the 2026-07-17 content-catalog and dayof-flows migrations replace them.
--
-- Verified already present on prod (2026-07-16 inventory): whatsapp_flows
-- kind/family_id/custom_shape/theme_id/reveal_time; whatsapp_flow_nodes
-- segment/offset_min/slot_mode/pinned_flow_family_id/media_asset_id/
-- media_spoiler_safe/directions_target; taxonomy tables; themed_experiences
-- SEO columns; game_profiles; media_assets; occasions;
-- uq_one_active_dayof_custom_shape.
--
-- Idempotent: ADD COLUMN IF NOT EXISTS only. No DROP, no DELETE, no data.
--
-- Apply order: FIRST of the three 2026-07-17 migrations (content-catalog
-- updates venue image_url; dayof-flows inserts media_source nodes).
--
-- Apply: DATABASE_URL=... pnpm db:migrate-prod services/api/src/db/migrations/2026-07-17-flow-engine-ddl-sync.sql
-- ============================================================================

ALTER TABLE activities  ADD COLUMN IF NOT EXISTS image_asset_id UUID REFERENCES media_assets(id);
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS image_asset_id UUID REFERENCES media_assets(id);
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS image_url TEXT;
ALTER TABLE partners    ADD COLUMN IF NOT EXISTS image_asset_id UUID REFERENCES media_assets(id);
ALTER TABLE partners    ADD COLUMN IF NOT EXISTS image_url TEXT;

-- Dynamic venue photo in day-of flows: a node whose media is "the matched
-- venue's image", resolved per booking in the sweep (twin of directions_target).
ALTER TABLE whatsapp_flow_nodes
  ADD COLUMN IF NOT EXISTS media_source TEXT
  CHECK (media_source IN ('first_venue','second_venue','next_venue'));
