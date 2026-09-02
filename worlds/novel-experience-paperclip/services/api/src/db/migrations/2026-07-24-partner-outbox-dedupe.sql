-- Partner outbox dedupe (review F5). partner_messages outreach inserts in
-- handleOrchestrate are UNCONDITIONAL — a second orchestrate on a 'contacting'
-- booking re-sends the same partner the same outreach (double partner contact).
-- Same atomic dedupe_key UNIQUE + ON CONFLICT fix as whatsapp_messages (C2).
-- Additive.
ALTER TABLE partner_messages ADD COLUMN IF NOT EXISTS dedupe_key TEXT;

-- Backfill so dedup holds ACROSS the deploy boundary: the earliest existing row
-- per (booking_id, slot_id, partner_id, channel) gets the SAME natural key the
-- converted inserts now produce; older duplicates + any keyless rows fall back
-- to a unique 'legacy:<id>' sentinel so the UNIQUE index can be created.
UPDATE partner_messages m
   SET dedupe_key = 'partner:' || m.booking_id || ':' || m.slot_id || ':' || m.partner_id || ':' || m.channel
 WHERE m.dedupe_key IS NULL
   AND m.slot_id IS NOT NULL AND m.partner_id IS NOT NULL
   AND m.id = (SELECT min(m2.id) FROM partner_messages m2
                WHERE m2.booking_id = m.booking_id
                  AND m2.slot_id = m.slot_id
                  AND m2.partner_id = m.partner_id
                  AND m2.channel = m.channel);
UPDATE partner_messages SET dedupe_key = 'legacy:' || id WHERE dedupe_key IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS partner_messages_dedupe_key
  ON partner_messages (dedupe_key);
