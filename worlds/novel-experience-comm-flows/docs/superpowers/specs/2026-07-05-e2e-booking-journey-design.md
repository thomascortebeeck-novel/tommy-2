# End-to-End Booking Journey — Design Spec

Date: 2026-07-05 · Status: approved goal (operator /goal directive)
Repo: novel-experience-paperclip · Branch: feat/web-landing-design-overhaul

## Goal

A new anonymous visitor can go from the home page all the way to day-of WhatsApp
messages, fully testable same-day via a test-mode config, with a scripted E2E
test proving the whole journey. Nine stages (operator's numbering kept).

## What already exists (gap analysis 2026-07-05)

- Firebase Auth (email/password + Google) on /signin,/signup; `requireAuth`
  verifies ID tokens; `requireAdmin` allowlist.
- /browse page + `GET /browse` API with category filters. No detail pages.
- Booking machine (10 statuses, `assertTransition`), `POST /bookings` with
  slot capacity locking, match task → ranked `match_candidates`, admin
  approve/reject, orchestrate task → partner outreach + HMAC confirm tokens
  (72h, single-use), `POST /partner/confirm` accept/decline, day-of sweep
  (`POST /tasks/dayof`, `asOf`-controllable) enqueuing `whatsapp_messages`.
- Stripe TEST checkout (`POST /billing/checkout`), signature-verified webhook,
  append-only `billing_ledger` with `provider_ref` idempotency.
- Resend mailer (no-ops without key), NL/EN partner outreach templates.
- Playwright E2E with VITE_E2E seam (30+ specs, API mocked).

## Design decisions

### D1 — Detail pages + add-to-booking (stage 1)
- New public routes `/browse/activity/:id` and `/browse/restaurant/:id`
  (component `ExperienceDetailPage`), reached from BrowsePage cards.
- New public API `GET /browse/:kind/:id` (kind ∈ activity|restaurant):
  name, description, images, price tier, categories, fun_fact teaser. No
  partner contact data leaks.
- CTA "Voeg toe aan mijn boeking" opens a scope chooser (D2's bookingType)
  then routes: guest → /signup (intent saved), user → /book/new preloaded.

### D2 — Guest intent persistence (stages 3–4)
- localStorage key `novel.pendingIntent`:
  `{ entityId, entityKind, bookingType: 'single'|'multi'|'themed', savedAt }`.
- Scope chooser lives on the detail page and is usable while logged out.
- SignupPage/OnboardingPage leave the key untouched; after onboarding
  completes, if the key exists → redirect to the booking flow with the intent
  preloaded (entity pinned + type preselected), then clear the key.
- `POST /bookings` gains optional `preferredEntity { slotType, entityId }`;
  the match task pins an eligible preferred entity at rank 1 (score bonus is
  NOT faked — it is placed first with `breakdown.pinned=true`). Admin still
  approves; ineligible preferred entities fall back to normal ranking.

### D3 — Signup verification email (stage 2)
- After `createUserWithEmailAndPassword`, call Firebase
  `sendEmailVerification` (Firebase sends it; nothing custom). Non-blocking:
  a dismissible "check your inbox" banner; the journey continues regardless.
- E2E seam (VITE_E2E) stubs it. No custom SMTP anywhere.

### D4 — Payment confirmation UI (stage 5)
- `/bookings/:id?payment=success` renders a confirmation panel (paid fee from
  ledger via existing booking detail endpoint, next-steps copy).
- `?payment=cancelled` renders a retry panel re-opening checkout.

### D5 — Partner escalation + auto user confirmation (stages 6–7)
- New worker task `POST /tasks/escalate` (also folded into the dayof cron):
  bookings in `contacting` whose newest unused confirm token is older than
  `PARTNER_CONFIRM_TIMEOUT_MS` (prod 24h) → mark that candidate exhausted,
  mint token + outreach for the next ranked candidate; if none left →
  `no_availability` + user notification. Decline (`partner_decline`) also
  escalates to the next candidate instead of hard-cancelling, same rule.
- On transition to `confirmed` (partner accept of the last open slot), the
  user confirmation email is rendered automatically through the existing
  send-confirmation path (admin manual button stays as fallback).

### D6 — Message capture transports (rails-safe testing)
- New table `email_outbox` (append-only: to, subject, html, template_id,
  booking_id, created_at). Mailer gains `MAIL_TRANSPORT=capture|resend|none`:
  capture writes rows instead of calling Resend. Real sends remain
  admin-configured (RESEND_API_KEY) — the AI/tests never send real email.
- Worker `sendWhatsApp` gains a capture transport: marks `sent_at` and stores
  the rendered body on the existing `whatsapp_messages` row. E2E asserts rows.

### D7 — Day-of variable sequencing (stage 8)
- Sequence builder orders legs by `booking_slots.confirmed_time` (restaurant-
  first or activity-first both work). Per leg: a directions message, plus
  N interstitial fact/game messages before/after per an admin-editable
  per-booking plan (default: 1 fact before leg 1, game offer after leg 1).
  Plan stored as JSONB `dayof_plan` on bookings (nullable → default plan).
- Offsets come from config so test mode can compress them.

### D8 — Test mode (stage 9)
- Env flag `E2E_TEST_MODE=1` on api + worker enables, in one place
  (`packages/shared` or service config):
  - `MIN_LEAD_DAYS` 3 → 0 (same-day booking allowed),
  - partner confirm timeout 24h → 30s,
  - day-of message offsets compressed to seconds,
  - `MAIL_TRANSPORT=capture`, WhatsApp capture transport,
  - API auth bypass: `Authorization: Bearer e2e-uid:<uid>` accepted ONLY when
    the flag is set (never in prod builds; flag refused when NODE_ENV=production).
- Stripe stays on the real test (sandbox) account; the journey script can
  either drive hosted Checkout via Playwright or POST a signed test webhook
  event (both acceptable; script uses the webhook simulation with the real
  webhook secret from .env).

### D9 — Scripted full-journey E2E (stage 9)
- `apps/web/e2e/full-journey.spec.ts` (Playwright, tagged, run explicitly)
  driving REAL services (api + worker + Postgres via `pnpm db:up`, E2E_TEST_MODE=1):
  1. guest browses /browse → opens detail page → picks scope → signup
  2. onboarding (5 doodle scales) → lands in booking flow with intent preloaded
  3. completes booking (date = today, allowed in test mode) → pays
     (webhook-simulated) → payment confirmation panel
  4. admin approves booking (admin UI or API) → partner outreach captured
  5. partner path A: confirm via signed token → booking `confirmed` → user
     confirmation email in `email_outbox`
  6. partner path B (separate test): let the 30s timeout pass → escalation to
     candidate #2 verified
  7. day-of sweep invoked with `asOf` stepping through the compressed
     timeline → directions + interstitial messages captured in order for both
     restaurant-first and activity-first plans.
- A `scripts/e2e-journey.md` runbook documents how to run it locally.

## Rails
- No real email ever sent by tests/AI (capture transport; Resend key not used).
- No prod merge/push without operator approval; commits stay local until OK'd.
- All queries parameterized + user-scoped; ledger append-only; templates only
  toward customers.

## Out of scope
- Real Meta WhatsApp Cloud API sending, partner dashboards, inbound reply
  parsing, refund UI, search — not needed to prove the journey.
