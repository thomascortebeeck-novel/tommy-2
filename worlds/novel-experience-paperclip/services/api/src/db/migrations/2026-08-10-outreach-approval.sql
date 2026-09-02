-- ============ 2026-08-10: explicit approval step for outreach drafts ============
-- Operator: "I have to accept the drafts from within the admin panel — I see the
-- template in the UI and accept it there." So `drafted` is no longer sendable.
--
--   drafted ──(admin reads it and accepts)──► approved ──(admin sends)──► sent
--
-- Two distinct human acts: approving the CONTENT, then dispatching it. Before
-- this, one click could both approve and send in the same motion.
--
-- No DO blocks (the AI-path runner rejects them). Idempotent; safe to
-- double-apply. Apply to prod BEFORE the api deploy (see OPS-RUNBOOK):
--   pnpm db:migrate-prod services/api/src/db/migrations/2026-08-10-outreach-approval.sql

ALTER TABLE outreach_drafts DROP CONSTRAINT IF EXISTS outreach_drafts_status_check;
ALTER TABLE outreach_drafts ADD CONSTRAINT outreach_drafts_status_check
  CHECK (status IN ('drafted','approved','queued','sent','bounced','replied','skipped'));

-- Who accepted the content, and when. Distinct from sent_by/sent_at: the same
-- person usually does both, but they are different decisions and the audit
-- trail should be able to tell them apart.
ALTER TABLE outreach_drafts ADD COLUMN IF NOT EXISTS approved_by TEXT;
ALTER TABLE outreach_drafts ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;

-- A sent row must carry BOTH acts. Replaces the sent_by-only check: sending
-- without a recorded approval is now a constraint violation, not just a bug.
ALTER TABLE outreach_drafts DROP CONSTRAINT IF EXISTS outreach_drafts_sent_by_check;
ALTER TABLE outreach_drafts ADD CONSTRAINT outreach_drafts_sent_by_check
  CHECK (status <> 'sent' OR (sent_by IS NOT NULL AND sent_at IS NOT NULL
                              AND approved_by IS NOT NULL AND approved_at IS NOT NULL));

-- The one-live-draft-per-venue index must now cover 'approved' too, or
-- re-drafting would insert a SECOND row alongside an approved one and an admin
-- could dispatch both.
DROP INDEX IF EXISTS idx_outreach_drafts_pending_unique;
CREATE UNIQUE INDEX IF NOT EXISTS idx_outreach_drafts_pending_unique
  ON outreach_drafts(suggestion_id, kind)
  WHERE status IN ('drafted','approved','queued');
