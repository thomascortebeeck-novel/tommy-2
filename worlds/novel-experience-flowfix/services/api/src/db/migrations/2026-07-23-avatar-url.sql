-- ─── 2026-07-23: user avatar (operator, spec G3) ─────────────────────────────
-- Public CDN URL of the user's uploaded avatar (unguessable uuid name under
-- <env>/avatars/ in the assets bucket, written by POST /me/avatar).
-- Additive + idempotent; NULL = no avatar (web falls back to initials).
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;
