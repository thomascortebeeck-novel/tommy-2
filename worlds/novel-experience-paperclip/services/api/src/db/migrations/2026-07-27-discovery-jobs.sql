-- ============ 2026-07-27: Phase 6 discovery automation ============
-- discovery_jobs = queue for discovery runs. Admin "Discover 10 …" buttons and
-- the weekly Monday cron enqueue a 'pending' row; a scheduled Claude routine
-- drains pending jobs (runs the partner-discovery skill, POSTs finds to
-- venue_suggestions, marks the job done/failed). The app never runs the skill.
-- Idempotent; safe to double-apply. Apply to prod with:
--   psql "$DATABASE_URL" -f 2026-07-27-discovery-jobs.sql
CREATE TABLE IF NOT EXISTS discovery_jobs (
  job_id        BIGSERIAL PRIMARY KEY,
  kind          TEXT NOT NULL CHECK (kind IN ('restaurant','activity')),
  count         INT  NOT NULL DEFAULT 10 CHECK (count BETWEEN 1 AND 25),
  city          TEXT NOT NULL DEFAULT 'Antwerp',
  status        TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending','running','done','failed')),
  trigger       TEXT NOT NULL DEFAULT 'manual' CHECK (trigger IN ('manual','cron')),
  requested_by  TEXT,
  result        JSONB,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at    TIMESTAMPTZ,
  finished_at   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_discovery_jobs_status ON discovery_jobs(status);
