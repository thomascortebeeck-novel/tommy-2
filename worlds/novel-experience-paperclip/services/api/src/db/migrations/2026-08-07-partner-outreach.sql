-- ============ 2026-08-07: partner outreach + booking-funnel probe ============
-- Spec: docs/superpowers/specs/2026-08-06-partner-outreach-and-booking-probe-design.md
--
-- Three things:
--   1. venue_suggestions.booking_profile — what a venue's reservation funnel
--      actually ASKS for, produced by the partner-booking-probe skill (which
--      walks the funnel read-only and never submits). Distinct from the existing
--      booking_channel_details, which is a guess from widget presence.
--   2. venue_suggestions.partnership_status — the recruit-before-publish
--      lifecycle. Independent of `status` (the extraction pipeline): the two
--      advance separately, and a self-service venue skips straight to 'agreed'.
--   3. outreach_drafts — STAGING for auto-drafted partner emails. The send goes
--      through the existing outbound path so allowlist checks + logging stay in
--      one place; this table only holds what an admin has yet to dispatch.
--
-- No DO blocks: the AI-path prod migration runner rejects them (CLAUDE.md).
-- Idempotent; safe to double-apply. Apply to prod with:
--   psql "$DATABASE_URL" -f 2026-08-07-partner-outreach.sql

ALTER TABLE venue_suggestions ADD COLUMN IF NOT EXISTS booking_profile JSONB;
ALTER TABLE venue_suggestions ADD COLUMN IF NOT EXISTS booking_profile_at TIMESTAMPTZ;
ALTER TABLE venue_suggestions ADD COLUMN IF NOT EXISTS reservation_email TEXT;
ALTER TABLE venue_suggestions
  ADD COLUMN IF NOT EXISTS partnership_status TEXT NOT NULL DEFAULT 'unknown';

-- Named CHECK, added the idempotent way (drop-if-exists then add) rather than a
-- DO block, so the AI-path runner accepts it.
ALTER TABLE venue_suggestions DROP CONSTRAINT IF EXISTS venue_suggestions_partnership_status_check;
ALTER TABLE venue_suggestions ADD CONSTRAINT venue_suggestions_partnership_status_check
  CHECK (partnership_status IN ('unknown','pitching','agreed','declined','unreachable'));

CREATE INDEX IF NOT EXISTS idx_venue_suggestions_partnership
  ON venue_suggestions(partnership_status);

-- Staged outreach. One row per drafted email; `status` tracks it up to dispatch.
-- `skip_reason` is how the admin finds the ones that need a human (no address).
CREATE TABLE IF NOT EXISTS outreach_drafts (
  outreach_id   BIGSERIAL PRIMARY KEY,
  suggestion_id BIGINT REFERENCES venue_suggestions(suggestion_id) ON DELETE CASCADE,
  partner_id    BIGINT REFERENCES partners(partner_id),
  booking_id    BIGINT REFERENCES bookings(booking_id),
  kind          TEXT NOT NULL CHECK (kind IN ('pitch','booking_request')),
  to_email      TEXT,
  template_id   TEXT NOT NULL,
  language      TEXT NOT NULL DEFAULT 'nl',
  params        JSONB NOT NULL DEFAULT '{}'::jsonb,
  status        TEXT NOT NULL DEFAULT 'drafted'
                  CHECK (status IN ('drafted','queued','sent','bounced','replied','skipped')),
  skip_reason   TEXT,
  -- Admin uid of whoever pressed send. NOT NULL once status = 'sent'; the app
  -- never sends on its own (messaging-policy: partner sends are initiator:'admin').
  sent_by       TEXT,
  sent_at       TIMESTAMPTZ,
  reply_at      TIMESTAMPTZ,
  reply_summary TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_outreach_drafts_status ON outreach_drafts(status);
CREATE INDEX IF NOT EXISTS idx_outreach_drafts_suggestion ON outreach_drafts(suggestion_id);

-- One live draft per (suggestion, kind): re-running the drafter must update the
-- pending draft, never pile up duplicates an admin could bulk-send twice.
CREATE UNIQUE INDEX IF NOT EXISTS idx_outreach_drafts_pending_unique
  ON outreach_drafts(suggestion_id, kind)
  WHERE status IN ('drafted','queued');

-- A sent row must record who sent it. This is the DB-level half of the
-- admin-initiated rail; the API half is the requireAdmin gate on the dispatch route.
ALTER TABLE outreach_drafts DROP CONSTRAINT IF EXISTS outreach_drafts_sent_by_check;
ALTER TABLE outreach_drafts ADD CONSTRAINT outreach_drafts_sent_by_check
  CHECK (status <> 'sent' OR (sent_by IS NOT NULL AND sent_at IS NOT NULL));

-- ── 2026-08-07 (later): opt-out suppression ─────────────────────────────────
-- partner_pitch is categorised MARKETING (the venue is not a partner yet, so it
-- is unsolicited B2B promotion). Marketing must be opt-out-able; this is that
-- opt-out. An address here is never written to again, by any outreach path.
CREATE TABLE IF NOT EXISTS outreach_suppressions (
  email       TEXT PRIMARY KEY,
  reason      TEXT NOT NULL CHECK (reason IN ('declined','bounced','complaint','manual')),
  note        TEXT,
  created_by  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
