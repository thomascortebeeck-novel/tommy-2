-- WhatsApp outbox dedupe (review C2). whatsapp_messages guarded its idempotent
-- enqueues with a non-atomic `WHERE NOT EXISTS(booking_id, step_key)` over a
-- non-unique index — two concurrent sweeps/retries could both pass and insert a
-- duplicate → double WhatsApp send. This adds the same atomic `dedupe_key UNIQUE
-- + ON CONFLICT` mechanism email_messages/push_messages already use. Additive.
--
-- (partner_messages has no idempotency guard to make atomic — its inserts are
--  unconditional; that duplicate risk is review F5, a separate add-a-guard fix.)
ALTER TABLE whatsapp_messages ADD COLUMN IF NOT EXISTS dedupe_key TEXT;

-- Backfill so dedup holds ACROSS the migration boundary: the EARLIEST existing
-- row per (booking_id, step_key) gets the SAME natural key the converted inserts
-- now produce ('wa:<step_key>:<booking_id>'), so a post-deploy re-sweep of a
-- booking that already received a message hits ON CONFLICT instead of
-- re-inserting. Older duplicates + step_key-less rows fall back to a unique
-- 'legacy:<id>' sentinel so the UNIQUE index can still be created.
UPDATE whatsapp_messages w
   SET dedupe_key = 'wa:' || w.step_key || ':' || w.booking_id
 WHERE w.dedupe_key IS NULL
   AND w.step_key IS NOT NULL
   AND w.id = (SELECT min(w2.id) FROM whatsapp_messages w2
                WHERE w2.booking_id = w.booking_id AND w2.step_key = w.step_key);
UPDATE whatsapp_messages SET dedupe_key = 'legacy:' || id WHERE dedupe_key IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_messages_dedupe_key
  ON whatsapp_messages (dedupe_key);
