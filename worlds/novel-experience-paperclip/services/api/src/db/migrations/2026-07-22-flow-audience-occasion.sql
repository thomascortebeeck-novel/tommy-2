-- ─────────────────────────────────────────────────────────────────────────────
-- 2026-07-22 — whatsapp_flows audience axis + occasion association (operator).
--
-- audience_type (couple/friends/colleagues) becomes a second day-of flow
-- selection axis parallel to custom_shape. Existing flows backfill to
-- 'couple' — the universal fallback set: dispatch prefers the booking's exact
-- audience and falls back to couple, so bookings always dispatch while
-- friends/colleagues variants are authored incrementally.
--
-- occasion_id is a stored association only (builder can set it; dispatch does
-- NOT select on it yet — future seam per the 2026-07-22 design spec).
--
-- Index changes:
--  * one-active-per-shape widens to one-active-per-(audience, shape);
--  * dayof_theme gains the equivalent guard it never had (fixes latent
--    nondeterminism when two active theme flows share a theme_id).
--
-- Additive + idempotent. Schema-canary: whatsapp_flows gains audience_type +
-- occasion_id in the same PR.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE whatsapp_flows
  ADD COLUMN IF NOT EXISTS audience_type TEXT NOT NULL DEFAULT 'couple';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'whatsapp_flows_audience_type_check'
  ) THEN
    ALTER TABLE whatsapp_flows
      ADD CONSTRAINT whatsapp_flows_audience_type_check
      CHECK (audience_type IN ('couple', 'friends', 'colleagues'));
  END IF;
END $$;

ALTER TABLE whatsapp_flows
  ADD COLUMN IF NOT EXISTS occasion_id BIGINT REFERENCES occasions(occasion_id);

-- One active custom flow per (audience, shape).
DROP INDEX IF EXISTS uq_one_active_dayof_custom_shape;
CREATE UNIQUE INDEX IF NOT EXISTS uq_one_active_dayof_custom_audience_shape
  ON whatsapp_flows (audience_type, custom_shape)
  WHERE kind = 'dayof_custom' AND active;

-- One active theme flow per (audience, theme).
CREATE UNIQUE INDEX IF NOT EXISTS uq_one_active_dayof_theme_audience
  ON whatsapp_flows (audience_type, theme_id)
  WHERE kind = 'dayof_theme' AND active;
