# Profile Overhaul (G3) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Executed inline by the session that wrote it; line refs come from the 2026-07-23 explorer report.

**Goal:** Ship spec section G3 of `docs/superpowers/specs/2026-07-23-gift-budget-profile-design.md` as one PR on `feat/profile-overhaul` (base develop, independent of PR #82's files).

**Architecture:** ProfilePage slims down (remove stats/referral/interests/Woonplaats/Supporter punten) and gains avatar upload, archetype-badged taste section with quiz-redo mode, expanded shared-vocabulary restrictions, purchase history, actionable Profielsterkte chips, and a legal section. API gains `POST /me/avatar` (raw-body upload through the existing MediaStorage abstraction, new `avatars/` prefix), `GET /me/purchases` (vouchers ∪ billing_ledger), and `avatar_url` on users. Worker gains a SOFT profile-accessibility rationale signal (hard gate stays booking-form-only — catalog is untagged). Admin partner forms get accessibility checkboxes from the new shared vocabulary.

## Global Constraints
- Hard rails as ever: per-push OK; additive-only AI migrations (no DO); schema.sql double-apply verification before push.
- Avatar: `POST /me/avatar`, auth'd, image/jpeg|png, ≤5 MB raw body, stored `<env>/avatars/<uuid>.<ext>`, public URL, unguessable name; size/type check only (no sharp — not a dependency, spec allows).
- Taste redo: `/onboarding?step=taste-redo` — quiz screens only; PATCHes `/me/taste-profile`; never re-POSTs `/quiz`, never re-records consent, no phone step; returns to /profile.
- New restriction options (spec, verbatim slugs): allergies `vis ei soja sesam` + diets `pescotarisch geen-alcohol` → cuisine-blocklist path; fears `dieren naalden-bloed` + physical `zwangerschap slechthorend slechtziend` → user_restrictions + venue accessibility vocabulary.
- Profielsterkte: 4×25 = foto · smaakquiz · restricties · telefoon, rendered as actionable chips.
- Legal links: Algemene voorwaarden, FAQ, Contact (mailto hello@novel-experience.com).
- Interests: UI section removed; `PATCH /me/interests` endpoint + users.interests column stay (export still returns them) — document as UI-retired.

## Tasks
1. **Branch** `feat/profile-overhaul` off origin/develop.
2. **Shared vocab** — new `packages/shared/src/restrictions.ts`: `PHOBIA_OPTIONS`, `PHYSICAL_OPTIONS`, `FOOD_RESTRICTION_OPTIONS` (existing page-local lists + new slugs), `VENUE_ACCESSIBILITY_FLAGS` (accommodation-direction slugs incl. `geen-dieren`, `geen-naalden-bloed`, `zwangerschap-vriendelijk`, `slechthorend-vriendelijk`, `slechtziend-vriendelijk`, plus current free-text conventions `wheelchair`, `step_free`); export from index.
3. **DB** — migration `2026-07-23-avatar-url.sql`: `ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;` + schema.sql mirror (base table comment + appended block); double-apply verification per memory rule.
4. **API avatar** — extend `mediaStorage.ts` save path (prefix param, default flow-assets so admin path unchanged); `POST /me/avatar` in me.ts with `express.raw({type:["image/jpeg","image/png"], limit:"5mb"})`, uuid name under `avatars/`, `UPDATE users SET avatar_url`; add `avatarUrl` to `GET /me` and `GET /me/profile` responses; vitest coverage (401, wrong type 415, happy path).
5. **API purchases** — `GET /me/purchases`: vouchers (buyer_user_id; code label, amount_eur, paid_at status) UNION billing_ledger (type/amount/booking_id) ordered created_at DESC LIMIT 50; camelCased rows; vitest coverage.
6. **Onboarding taste-redo** — `tasteRedoOnly` mode from `?step=taste-redo`: skip consent gate + phone screen; submit → `api.patch("/me/taste-profile", {axes})` → navigate `/profile`; unit/e2e coverage mirrors `consentOnly` tests.
7. **ProfilePage overhaul** — removals (StatsSection, ReferralSection, InterestsSection, city field, loyalty points); header avatar upload (file input → POST /me/avatar, img else initials); TasteSection archetype badge (`tasteArchetype` from lib/archetype) + "Pas aan" (sliders, existing) + "Doe de quiz opnieuw" CTA; RestrictionsSection reads shared lists (+new options); CompletenessSection → 4×25 foto/smaakquiz/restricties/telefoon actionable chips; PurchasesSection (bottom); LegalSection; extend client ProfileData type (add avatarUrl, memberSince, venuesVisited it already receives). Update unit + profile e2e specs.
8. **Navbar avatar** — small round `avatarUrl` img next to Profile link when present (from extended GET /me).
9. **Worker soft signal** — app.ts: read `user_restrictions` rows matching PHOBIA+PHYSICAL slugs → `profileAccessibilityNeeds`; rationale.ts: new tag `accessibility-matched` when candidate flags cover all profile needs (needs.length>0); NO filter change. Tests.
10. **Admin checkboxes** — PartnersTab both forms: checkbox grid from `VENUE_ACCESSIBILITY_FLAGS` + preserve unknown existing tags (still shown, still saved); i18n labels. Tests.
11. **Verify** — turbo suites, i18n, bundle, targeted e2e (profile, onboarding-quiz, admin-partners), schema double-apply.
12. **Push + PR** (per-push OK), then post-merge: deploy → `pnpm db:migrate-prod` avatar migration → live smoke.
