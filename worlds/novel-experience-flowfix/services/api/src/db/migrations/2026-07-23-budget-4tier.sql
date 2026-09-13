-- ─── 2026-07-23: budget/price tiers 5 → 4 (operator decision, spec G2) ───────
-- New bands: 1 = € 0–25 · 2 = €€ 25–50 · 3 = €€€ 50–100 · 4 = €€€€ 100+ p.p.
-- Data remap old→new: 1,2→1 · 3→2 · 4→3 · 5→4  (old ≥ 2 ⇒ new = old − 1).
--
-- Idempotency WITHOUT DO blocks (AI-path additive guard rejects DO): each
-- UPDATE only runs while the *_1_4 CHECK this file adds afterwards is absent.
-- On re-apply (schema.sql replay contract) the constraint exists → remap skips.
-- Statement order matters: remap BEFORE the new CHECK (tier-5 rows would
-- violate it), and each UPDATE's guard is evaluated before its own DROP/ADD pair.

UPDATE activities SET price_tier = price_tier - 1
 WHERE price_tier BETWEEN 2 AND 5
   AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'activities_price_tier_1_4');
ALTER TABLE activities DROP CONSTRAINT IF EXISTS activities_price_tier_1_4;
ALTER TABLE activities ADD CONSTRAINT activities_price_tier_1_4 CHECK (price_tier BETWEEN 1 AND 4);

UPDATE restaurants SET price_tier = price_tier - 1
 WHERE price_tier BETWEEN 2 AND 5
   AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'restaurants_price_tier_1_4');
ALTER TABLE restaurants DROP CONSTRAINT IF EXISTS restaurants_price_tier_1_4;
ALTER TABLE restaurants ADD CONSTRAINT restaurants_price_tier_1_4 CHECK (price_tier BETWEEN 1 AND 4);

UPDATE bookings SET budget_tier = budget_tier - 1
 WHERE budget_tier BETWEEN 2 AND 5
   AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'bookings_budget_tier_1_4');
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_budget_tier_check;   -- inline 1..5 (auto-named)
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_budget_tier_1_4;     -- re-apply safety
ALTER TABLE bookings ADD CONSTRAINT bookings_budget_tier_1_4 CHECK (budget_tier BETWEEN 1 AND 4);

UPDATE vouchers SET budget_tier = budget_tier - 1
 WHERE budget_tier BETWEEN 2 AND 5
   AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'vouchers_budget_tier_1_4');
ALTER TABLE vouchers DROP CONSTRAINT IF EXISTS vouchers_budget_tier_check;   -- inline 1..5 (auto-named)
ALTER TABLE vouchers DROP CONSTRAINT IF EXISTS vouchers_budget_tier_1_4;     -- re-apply safety
ALTER TABLE vouchers ADD CONSTRAINT vouchers_budget_tier_1_4 CHECK (budget_tier BETWEEN 1 AND 4);
