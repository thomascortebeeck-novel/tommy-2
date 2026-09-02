-- ─────────────────────────────────────────────────────────────────────────────
-- 2026-07-22 — bookings.audience_type (operator: "for who is the evening?").
--
-- couple / friends / colleagues, couple default. Stored on every booking and
-- consumed by day-of comm-flow selection (audience × custom_shape; the flows
-- side lands in 2026-07-22-flow-audience-occasion.sql). Additive + idempotent;
-- existing rows become 'couple' (the universal fallback set by design).
--
-- Schema-canary: bookings.audience_type added to SCHEMA_CANARIES in the same PR.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE bookings
  ADD COLUMN IF NOT EXISTS audience_type TEXT NOT NULL DEFAULT 'couple';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bookings_audience_type_check'
  ) THEN
    ALTER TABLE bookings
      ADD CONSTRAINT bookings_audience_type_check
      CHECK (audience_type IN ('couple', 'friends', 'colleagues'));
  END IF;
END $$;
