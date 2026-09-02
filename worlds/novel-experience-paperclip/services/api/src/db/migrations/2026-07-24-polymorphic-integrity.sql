-- Polymorphic-ref integrity (review B1/B2). A single-column FK on the polymorphic
-- entity columns (activity OR restaurant) is impossible, so the schema-level
-- hardening is: (a) CHECK the un-CHECKed type discriminators so a wrong/ambiguous
-- type tag can never be written, and (b) add the one plain (non-polymorphic)
-- missing FK. NOT VALID: enforces every new/updated row immediately without a
-- validated ADD failing the deploy on a legacy row; run VALIDATE CONSTRAINT later
-- to confirm history. Additive + idempotent (DROP IF EXISTS + ADD).
--
-- B1 note: the polymorphic *_id columns themselves stay FK-less by necessity
-- (two target tables); catalog rows are soft-deleted (active=false), never hard-
-- deleted, which is the operational mitigation. A full exclusive-arc split
-- (activity_id/restaurant_id) is deferred (large refactor).

-- B2: discriminator CHECKs (match_candidates.slot_type + user_experience_history.entity_type were bare TEXT).
ALTER TABLE match_candidates DROP CONSTRAINT IF EXISTS match_candidates_slot_type_valid;
ALTER TABLE match_candidates ADD CONSTRAINT match_candidates_slot_type_valid
  CHECK (slot_type IN ('activity','restaurant')) NOT VALID;

ALTER TABLE user_experience_history DROP CONSTRAINT IF EXISTS user_experience_history_entity_type_valid;
ALTER TABLE user_experience_history ADD CONSTRAINT user_experience_history_entity_type_valid
  CHECK (entity_type IN ('activity','restaurant')) NOT VALID;

-- B (plain missing FK): user_experience_history.partner_id is non-polymorphic and should reference partners.
ALTER TABLE user_experience_history DROP CONSTRAINT IF EXISTS user_experience_history_partner_id_fkey;
ALTER TABLE user_experience_history ADD CONSTRAINT user_experience_history_partner_id_fkey
  FOREIGN KEY (partner_id) REFERENCES partners(partner_id) NOT VALID;
