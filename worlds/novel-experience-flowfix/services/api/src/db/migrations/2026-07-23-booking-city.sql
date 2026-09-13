-- Spec H2 (2026-07-23): city scope on bookings — Antwerp-only launch.
-- Additive; the app-level zod enum (["antwerp"]) is the write-path guard, so
-- the column carries no CHECK — it widens to a real selector at city #2.
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS city TEXT NOT NULL DEFAULT 'antwerp';
