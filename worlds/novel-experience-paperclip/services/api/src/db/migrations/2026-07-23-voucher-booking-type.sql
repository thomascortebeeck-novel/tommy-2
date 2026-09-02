-- G4 (2026-07-23): gift vouchers become the three SERVICE_FEE products.
-- booking_type drives voucher pricing + type-aware redemption deep links.
-- Legacy amount-tier vouchers are backfilled by generosity: tier 1 → single,
-- 2 → multi, 3-4 → themed. budget_tier goes nullable (new vouchers no longer
-- carry a tier); the column stays for historical rows (append-only posture).
ALTER TABLE vouchers ADD COLUMN IF NOT EXISTS booking_type TEXT;
UPDATE vouchers
   SET booking_type = CASE WHEN budget_tier <= 1 THEN 'single'
                           WHEN budget_tier = 2 THEN 'multi'
                           ELSE 'themed' END
 WHERE booking_type IS NULL AND budget_tier IS NOT NULL;
ALTER TABLE vouchers DROP CONSTRAINT IF EXISTS vouchers_booking_type_valid;
ALTER TABLE vouchers ADD CONSTRAINT vouchers_booking_type_valid
  CHECK (booking_type IS NULL OR booking_type IN ('single','multi','themed'));
ALTER TABLE vouchers ALTER COLUMN budget_tier DROP NOT NULL;
