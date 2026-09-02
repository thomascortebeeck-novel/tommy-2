-- Spec H4 (2026-07-23): partner-provided essentials for the T-24h send.
-- Surfaced venue-anonymously 24h before start (dress code, practical
-- must-knows, minimum age). Additive; app-level zod bounds are the guard.
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS dress_code TEXT;
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS essentials_nl TEXT;
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS essentials_en TEXT;
ALTER TABLE activities  ADD COLUMN IF NOT EXISTS min_age INT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS dress_code TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS essentials_nl TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS essentials_en TEXT;
ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS min_age INT;
