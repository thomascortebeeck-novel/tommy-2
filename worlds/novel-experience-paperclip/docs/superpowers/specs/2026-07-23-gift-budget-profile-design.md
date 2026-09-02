# Gift products · 4-tier budget · browse filters · profile overhaul — design (2026-07-23)

Operator-approved decisions: gift = exactly three products at €3.99 / €4.99 / €5.99; budget remap confirmed; avatars per market best practice.

## G1 — Browse filter fix
- Kind chips filter WITHIN lanes (never hide a lane wholesale): Populair keeps only matching cards.
- Theme cards count as BOTH activity and restaurant (they contain both) → visible under either chip; only pure other-kind cards drop. Thema's chip shows themes only.
- Remove the € chips from /browse entirely (`filterBudget`, the `budgetTier` query param stays server-side for other callers).

## G2 — Budget: 5 tiers → 4, app-wide
New bands: € 0–25 · €€ 25–50 · €€€ 50–100 · €€€€ 100+ (activities AND restaurants).
Data remap (bands align exactly): old 1,2→1 · 3→2 · 4→3 · 5→4.
Touchpoints (all mapped): `BookingCreate.budgetTier` max 5→4 (schemas.ts:126), browse param (schemas.ts:86), `VenueUpsert.priceTier` (559/592), `bookings.budget_tier` CHECK 1..5→1..4 (schema.sql:146), `vouchers.budget_tier` CHECK (833), worker gate |price−budget|≤1 unchanged (filters.ts:66), browse `price_tier <=` unchanged, i18n `book.budget1..4` (+ delete 5), booking €-pills ×4, admin "Price tier (1–4)", gift labels.
Migration (additive-guard friendly): UPDATE venues/bookings/vouchers remap + drop/re-add named CHECKs. UPDATEs are data writes → apply via guarded twins if the allow-list permits UPDATE, else operator psql (decide at build time). `VOUCHER_AMOUNTS_EUR` map is DELETED (superseded by G4).

## G3 — Profile overhaul
Remove: stats "Jouw ervaringen", referral block, interests section (feeds no matching — confirmed), Woonplaats field, Supporter punten.
Add/change:
1. **Avatar upload** — market standard (Airbnb/Booking pattern): public CDN URL, unguessable name. `POST /me/avatar` (auth, image/jpeg|png, ≤5 MB, server strips metadata via sharp if available else size-check only) → prod assets bucket `prod/avatars/<uuid>.<ext>` → `users.avatar_url` (additive migration + canary). Navbar/profile render it; initials remain the fallback.
2. **Taste section**: archetype badge (lib/archetype) + two CTAs — "Pas aan" (existing sliders) and "Doe de quiz opnieuw" → `/onboarding?step=taste-redo`: quiz-only mode, PATCHes /me/taste-profile, never re-records consent, never POSTs /quiz.
3. **Restrictions audit** — add: allergies vis/ei/soja/sesam; diets pescotarisch/geen alcohol; fears dieren/naalden-bloed; physical zwangerschap/slechthorend/slechtziend. Move option lists to packages/shared (page-local today). Matching: dietary → existing cuisine-blocklist path; new fears/physical added to the venue `accessibility_flags` vocabulary (admin partner form checkboxes) so the existing hard gate (filters.ts:73) enforces them once venues are tagged; untagged venues → soft rationale signal (rationale.ts).
4. **Purchase history** (bottom): new `GET /me/purchases` = union of the user's vouchers (bought/paid) + booking service-fee charges from billing_ledger, newest first; simple list rows (date, label, amount, status).
5. **Profielsterkte**: show the missing steps as actionable chips (foto, smaakquiz, restricties, telefoon) — same 4×25 scoring, now explainable.
6. **Legal section**: links Algemene voorwaarden, FAQ, Contact (mailto hello@novel-experience.com) — static links footer-style.
7. Communicatievoorkeuren: unchanged (item 7 had no change request).

## G4 — Gift: exactly three products
- Products = the three service fees (aligns with `SERVICE_FEE_EUR`): **1 stop €3.99 · Volledige ervaring €4.99 · Thema-avond €5.99**. Also fixes `SERVICE_FEE_EUR.themed` 5.9 → 5.99 (booking checkout and gift then charge identical prices — "the only 3 products").
- GiftPage: budget tiles → three product cards (home-card style, kind icons); personal note stays.
- Voucher: additive `booking_type TEXT CHECK (single|multi|themed)` (+canary); POST /vouchers takes `bookingType` (amount = SERVICE_FEE_EUR server-side, never client-trusted); Stripe flow unchanged (inline price_data, webhook paid_at, idempotency) with type-aware product name.
- Redemption: RedeemPage → `/book?...` deep link per type (themed → theme mode; multi → two slots; single → one slot); legacy tier-only vouchers keep the old quiz path.

## Phasing & ship
PR-G1+G2 together (browse + budget touch the same filter surface), then PR-G3, then PR-G4. Migrations: budget remap (G2), users.avatar_url (G3), vouchers.booking_type (G4) — each with schema.sql mirror + canary + throwaway-PG double-apply check (see memory rule). Full suites + targeted e2e per PR.
