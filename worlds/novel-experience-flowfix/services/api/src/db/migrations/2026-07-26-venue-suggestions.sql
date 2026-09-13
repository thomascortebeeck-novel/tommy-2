-- ============ 2026-07-26: Partner discovery/extraction pipeline ============
-- venue_suggestions = admin review queue for discovered/manual venues.
-- Publishing a suggestion creates the real partners + restaurants/activities
-- rows via the existing admin CRUD, then records published_* ids here.
-- Idempotent; safe to double-apply. Apply to prod with:
--   psql "$DATABASE_URL" -f 2026-07-26-venue-suggestions.sql
ALTER TABLE partners ADD COLUMN IF NOT EXISTS booking_channel TEXT
  CHECK (booking_channel IN ('api','web_widget','email','phone','walk_in'));
ALTER TABLE partners ADD COLUMN IF NOT EXISTS booking_channel_details JSONB;

CREATE TABLE IF NOT EXISTS venue_suggestions (
  suggestion_id           BIGSERIAL PRIMARY KEY,
  kind                    TEXT NOT NULL CHECK (kind IN ('restaurant','activity')),
  name                    TEXT NOT NULL,
  city                    TEXT NOT NULL DEFAULT 'Antwerp',
  source_type             TEXT NOT NULL CHECK (source_type IN
                            ('instagram','blog','press','maps','curator','manual')),
  source_url              TEXT,
  dedupe_key              TEXT NOT NULL UNIQUE,
  status                  TEXT NOT NULL DEFAULT 'suggested' CHECK (status IN
                            ('suggested','approved','extracting','needs_review',
                             'published','rejected','archived')),
  bookable_online         BOOLEAN,
  upfront_payment         BOOLEAN,
  booking_channel         TEXT CHECK (booking_channel IN
                            ('api','web_widget','email','phone','walk_in')),
  booking_channel_details JSONB,
  discovery_notes         TEXT,
  extracted_payload       JSONB,
  axis_scores             JSONB,
  reviewer_notes          TEXT,
  published_partner_id    BIGINT REFERENCES partners(partner_id),
  published_restaurant_id BIGINT REFERENCES restaurants(restaurant_id),
  published_activity_id   BIGINT REFERENCES activities(activity_id),
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at             TIMESTAMPTZ,
  published_at            TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_venue_suggestions_status ON venue_suggestions(status);
CREATE INDEX IF NOT EXISTS idx_venue_suggestions_kind   ON venue_suggestions(kind);
