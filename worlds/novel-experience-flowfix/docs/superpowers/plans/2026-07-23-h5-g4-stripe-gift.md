# H5+G4 — 5.99 fix · Stripe catalog · gift = 3 products Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Home shows €5,99; Stripe gets a real 3-product catalog (lookup_keys, idempotent setup script, checkouts by price ref with inline fallback); gift vouchers become exactly those 3 products with type-aware redemption.

**Architecture:** Stripe client + both checkout builders live in `services/api/src/index.ts` — the catalog cache goes there; `CheckoutParams`/`VoucherCheckoutParams` (app.ts:46-66) stay the injection seam so all existing tests keep working. Vouchers gain `booking_type` (budget_tier goes nullable, legacy rows backfilled 1→single 2→multi 3,4→themed). Webhook flow untouched (`checkout.session.completed` + `metadata.type==='voucher'` keys preserved).

**Branch:** `feat/h5-g4-stripe-gift` stacked on `feat/h4-essentials-24h` (schema.sql EOF appends collide otherwise).

## Global Constraints
- Spec §H5 + G4 sections of the two 2026-07-23 specs.
- Checkout must NEVER block on catalog resolution — inline price_data fallback stays.
- Migration additive + DO-free + schema.sql mirror + double-apply replay.
- Voucher price = SERVICE_FEE price (3.99/4.99/5.99) — `VOUCHER_AMOUNTS_EUR` deleted.

### Task 1: 5.99 + delete VOUCHER_AMOUNTS_EUR blockers noted
- constants.ts L7 `themed: 5.9` → `5.99`; worker integration.test.ts:48 pin → 5.99; PricingCards.test comment 5,90 → 5,99. (VOUCHER_AMOUNTS_EUR deletion lands in Task 3 with its consumers.)

### Task 2: vouchers.booking_type migration + schema.sql
`services/api/src/db/migrations/2026-07-23-voucher-booking-type.sql`:
```sql
ALTER TABLE vouchers ADD COLUMN IF NOT EXISTS booking_type TEXT;
UPDATE vouchers SET booking_type = CASE WHEN budget_tier <= 1 THEN 'single' WHEN budget_tier = 2 THEN 'multi' ELSE 'themed' END WHERE booking_type IS NULL;
ALTER TABLE vouchers DROP CONSTRAINT IF EXISTS vouchers_booking_type_valid;
ALTER TABLE vouchers ADD CONSTRAINT vouchers_booking_type_valid CHECK (booking_type IS NULL OR booking_type IN ('single','multi','themed'));
ALTER TABLE vouchers ALTER COLUMN budget_tier DROP NOT NULL;
```
Mirror at schema.sql EOF; replay-verify (double apply + RUN_DB_TESTS).

### Task 3: API vouchers → 3 products
- VoucherCreateBody: `bookingType: z.enum(["single","multi","themed"])` replaces budgetTier; `amountEur = SERVICE_FEE_EUR[bookingType]`; INSERT `(code, buyer_user_id, booking_type, gift_message, amount_eur)`; `createVoucherCheckoutSession` gains `bookingType`; redeem + preview responses return `bookingType` (legacy rows: map budget_tier 1→single 2→multi else themed when booking_type NULL). Delete VOUCHER_AMOUNTS_EUR from constants + import sites. Tests: vouchers.test.ts updated for new payload/response; junk type 422.

### Task 4: Stripe catalog — setup script + price-ref checkouts
- `services/api/src/scripts/stripe-setup.ts` (model: venue-image-pipeline.ts; `import "dotenv/config"`, `new Stripe(process.env.STRIPE_SECRET_KEY)`): for each `{lookup_key: novel_fee_single|multi|themed, name, amount}` — `stripe.prices.list({lookup_keys:[k]})`; missing → `stripe.products.create` + `stripe.prices.create({lookup_key, transfer_lookup_key: true, currency:'eur', unit_amount})`; existing-but-wrong-amount → create new price with `transfer_lookup_key` and deactivate old. Prints table; safe to re-run; run once per test/live env (ops step).
- index.ts: boot-time `resolveStripeCatalog(stripe)` → `Map<bookingType, priceId>` from one `prices.list({lookup_keys:[...3]})`; failure → empty map + console.warn (checkout falls back). Both session builders: cached price → `line_items:[{price, quantity:1}]` else existing inline price_data. Metadata/idempotency untouched.

### Task 5: GiftPage 3 products + RedeemPage deep link + BookingPage ?type=
- GiftPage: TIERS → `["single","multi","themed"]` product cards, price from SERVICE_FEE_EUR, payload `{bookingType}`; i18n gift.product* keys replace tier1-4 keys.
- RedeemPage: success → `navigate(bookingType === "themed" ? "/book?type=themed" : "/book?type="+bookingType)` (replaces the DEAD `/quiz?budgetTier=` link).
- BookingPage: consume `?type=` once at mount — `themed` → mode "theme"; `multi` → custom with 2 slots; `single` → custom 1 slot.
- Tests: GiftPage product tiles + payload; RedeemPage navigation; BookingPage ?type= init.

### Task 6: Full verification + docs
- turbo lint/typecheck/test; targeted e2e gift.spec + funnel; CLAUDE.md + memory update; ops note: run stripe-setup against live once before/at deploy.
