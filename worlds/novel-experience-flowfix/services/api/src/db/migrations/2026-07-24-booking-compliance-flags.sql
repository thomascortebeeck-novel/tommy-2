-- Post-booking restriction revalidation (Wave 2, review A5/A6). When a partner
-- edits a venue's restriction attributes or a user edits their profile
-- restrictions, the worker re-checks affected future confirmed bookings and
-- records any that became non-compliant here for ops to resolve. Additive.
CREATE TABLE IF NOT EXISTS booking_compliance_flags (
  id           BIGSERIAL PRIMARY KEY,
  booking_id   BIGINT NOT NULL REFERENCES bookings(booking_id),
  slot_id      BIGINT NOT NULL REFERENCES booking_slots(slot_id),
  entity_type  TEXT   NOT NULL,
  entity_id    BIGINT NOT NULL,
  reasons      TEXT[] NOT NULL,
  trigger      TEXT   NOT NULL,          -- 'venue' | 'user'
  detected_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at  TIMESTAMPTZ,
  resolved_by  TEXT
);

-- Fire-once per OPEN conflict: at most one unresolved flag per booking slot, so
-- repeated edits (ON CONFLICT DO NOTHING) never spam ops. Once resolved, a later
-- re-break can open a fresh flag.
CREATE UNIQUE INDEX IF NOT EXISTS booking_compliance_flags_open
  ON booking_compliance_flags (booking_id, slot_id) WHERE resolved_at IS NULL;

-- Admin "open flags" list orders by newest.
CREATE INDEX IF NOT EXISTS booking_compliance_flags_unresolved
  ON booking_compliance_flags (detected_at DESC) WHERE resolved_at IS NULL;
