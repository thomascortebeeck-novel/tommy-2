# Comms simplification · booking city · landing steps · T-24h essentials · Stripe — design (2026-07-23)

Operator request (5 items, H1–H5). Plan-first; each H is independently shippable. Suggested phasing at the end.

## H1 — Communicatievoorkeuren: three marketing toggles, games ALWAYS sent

**Finding (VERIFIED at the line):** `services/worker/src/app.ts:2657` — `if (whatsappEnabled && b.date === today && …)` gates the ENTIRE J6 day-of sequence (per-leg directions/handover, fun-fact interstitials, the game offer) on `user_channel_prefs.whatsapp_enabled`, which DEFAULTS FALSE and is set by nothing in onboarding. Every user who never found the profile toggle gets NO day-of sequence. Scope nuance: the audience comm-FLOW dispatch (dayof_custom/dayof_theme engine) does NOT check the pref — it already always-sends; the fix is precisely this one gate (grep confirms app.ts:2475/2481/2657 are the only non-test reads).

**Design:**
- Remove the `whatsappEnabled` condition at app.ts:2657 (day-of sequence = transactional; the pref lookup at 2475-2481 can go entirely if no other consumer remains). Marketing-class sends (campaign/broadcast enqueues) keep respecting `marketing_opt_in`. **Acceptance criterion:** the existing day-of simulation test run with `whatsapp_enabled=false` (or no prefs row) still enqueues the full sequence.
- Profile section reduces to THREE toggles:
  1. **Updates from Novel** (`marketing_opt_in`, existing) — copy: "Nieuwtjes van Novel — nieuwe ervaringen en inspiratie, via e-mail of WhatsApp" / "News from Novel — new experiences and inspiration, by email or WhatsApp". One toggle covers both channels (channel fan-out stays an internal concern).
  2. **Third parties** (`advertising_opt_in`, existing — repurposed copy): "Relevante aanbiedingen via partners en advertenties" / "Relevant offers via partners and ads". Still hydrates the cookie store (existing behavior).
  3. **Push notifications** (`push_enabled` via enable/disablePush, existing).
- The "Speelse WhatsApp-verrassingen" toggle is REMOVED from the UI. `whatsapp_enabled` column stays (append-only posture) but nothing user-facing writes it; PATCH /me/consent keeps accepting it for compat. A transactional note stays: "Boekingsbevestigingen en je dag-programma worden altijd verstuurd."
- Tests: worker flow tests assert day-of sends fire with `whatsapp_enabled=false`; profile tests assert 3 toggles.

## H2 — Booking steps: city (Antwerp-only launch) + experience language

- **City** — new required field on /book, FIRST in the form: a single selectable city card "Antwerpen 📍" (pattern of the audience cards), preselected and sole option — communicates scope now, becomes a real selector at city #2.
  - Persistence: additive `bookings.city TEXT NOT NULL DEFAULT 'antwerp'` (+ schema.sql mirror + double-apply check). `BookingCreate.city` zod enum `["antwerp"]` (widened later). Worker/matching unchanged (all venues are Antwerp; the 20 km home-distance gate already localizes).
- **Language** (operator 2026-07-23) — an explicit picker on /book: two chips "Nederlands / English", defaulted to the current UI locale. This is the language of the EXPERIENCE communication (day-of WhatsApp sequence, comm flows, essentials — the worker already reads `bookings.language` for all of it), labeled so: "Taal voor jullie berichten tijdens de ervaring" / "Language for your messages during the experience".
  - NO migration and NO schema change: `BookingCreate.language` already exists (schemas.ts:139, default "nl") and the insert already persists it — today the form just never surfaces the choice. Verify at build time what the web form currently sends (silent UI locale vs nothing) and make the picker the single explicit source.
- i18n `book.cityLabel` / `book.cityAntwerp` / `book.languageLabel` / `book.languageNl` / `book.languageEn`. E2E: funnel asserts the city card is preselected, the language chip defaults to the active locale, and the payload carries `city: "antwerp"` + the picked `language`.

## H3 — Landing "Zo werkt het" → three steps

Replace the current four steps (Vertel ons jullie smaak / Kies een budget / Kies een datum / Wij regelen de rest) with three (title stays "Hoe werkt het?" / "How it works"):
1. **"Vertel ons over jullie"** / "Tell us about you" — body: "Doe de korte smaakquiz en deel wat we moeten weten — zo kennen we jullie stijl." / "Take the short taste quiz and share what we should know — so we know your style."
2. **"Boek jullie ervaring"** / "Book your experience" — body: "Kies datum, budget en het soort avond — activiteit, restaurant of thema. Wij doen de rest." / "Pick a date, budget and the kind of experience — activity, restaurant or theme. We do the rest."
3. **"De grote onthulling"** / "The Big Reveal" — body: "Onze curatoren stellen de perfecte ervaring samen. 24 uur vooraf ontvang je alle essentiële info." / "Our expert curators design the perfect experience — you get all the essentials 24 hours before."
- Copy avoids 'avond'-only framing per the 2026-07-22 rule where possible. i18n keys `landing.how.*` rewritten (delete step-4 keys); update landing e2e assertions that pin this section — KNOWN pins: `palette-guard.spec.ts` asserts `#how .bg-novel-01` count **4 → becomes 3**; grep brand-voice/deploy-smoke/a11y for step-copy pins before shipping.
- NOTE: step 3's "24 hours before" promise depends on H4 shipping — ship H3+H4 in the same release train.

## H4 — T-24h essential-info send + partner "essentials" data

**Current state:** comm flows fire DAY-OF (sweep triggers on the booking date; reveal_time et al.). No dress-code/practical fields exist on activities/restaurants.

**Partner data (additive columns on BOTH activities and restaurants, + admin form fields, + VenueUpsert zod):**
- `dress_code TEXT` — free text ("smart casual", "sportief, dichte schoenen").
- `essentials_nl TEXT` / `essentials_en TEXT` — practical must-knows (bring/wear/arrive-early/parking), mirroring the existing description_nl/_en bilingual pattern.
- `min_age INT` (nullable) — surfaced in essentials when set.
- (Fears/physical coverage is ALREADY modeled via `accessibility_flags` + the shared vocabulary from G3 — no new column; the T-24h message includes a reassurance line when the venue covers the user's profile needs.)
- Admin: PartnersTab activity+restaurant forms gain the three fields; catalog curation is ops follow-up.

**Send mechanism:** a new pass in the existing scheduled worker sweep, "essentials-24h": for confirmed bookings, fire on the FIRST sweep at/after T-24h (T = `start_time_exact ?? date+startTimePref ?? 19:00`) — idempotent per booking (unique (booking_id, kind)), so sweep cadence/downtime only delays, never duplicates. Compose ONE message per booking from the matched venues' dress_code + essentials (language-matched), venue-anonymous so the mystery holds ("voor jullie eerste stop: dichte schoenen"). Friendly generic fallback while partner fields are empty.
- **Governance + delivery constraints (found in review):**
  - The messaging policy (packages/shared/src/messaging-policy.ts) is a template-only allowlist per system_event — `essentials_24h` needs a new allowlist entry + seeded template (a governance change, same pattern as booking_approved).
  - **WhatsApp 24h service window**: at T-24h the user has typically NOT messaged us within 24h, so a free-form send is not deliverable — this message must be a **Meta-approved utility template** (same external dependency class as the OTP "Authentication" template). Ship order: **web push + the existing system lifecycle-email rail first** (no Meta dependency; email templates are seeded/admin-configured, system-triggered — nobody hand-sends), add the WhatsApp template once Meta approves it.
- Explicitly transactional → sends regardless of any pref (H1 rule).
- Tests: sweep unit tests (first-sweep-after-T-24h math incl. DST-safe date handling, idempotency, empty-fields fallback, language pick, channel selection).

## H5 — Pricing: 5.99 fix + real Stripe catalog

- `SERVICE_FEE_EUR.themed` 5.9 → **5.99** (packages/shared/src/constants.ts). Landing PricingCards + BookingStatusPage read the constant → home shows €5,99 automatically. Update the worker integration test that pins 5.9 and the PricingCards test comment.
- **Stripe best practice** (replaces inline ad-hoc `price_data` on every checkout):
  1. Three **Products** with fixed **Prices** in Stripe: `novel_fee_single` €3.99, `novel_fee_multi` €4.99, `novel_fee_themed` €5.99 (EUR, one-time). Created ONCE via an idempotent setup script `services/api/scripts/stripe-setup.ts` (uses lookup_keys; safe to re-run; run per environment test+live) — not by hand, so test/live stay in sync.
  2. Checkout sessions reference `price` (lookup key → price id, cached at boot) instead of inline `price_data`; metadata/webhook/idempotency flow unchanged. Fallback to inline price_data when lookup fails (never block checkout).
  3. Booking fee checkout AND gift checkout (G4) use the same three Prices — "the only 3 products" holds across the board, and Stripe reporting groups revenue by product.
  4. Env: STRIPE_SECRET_KEY already present; no new secrets. Ops step: run the setup script against live once (operator or AI-with-key at deploy time).
- G4 (gift = 3 products, vouchers.booking_type, redemption deep links) SHOULD ship together with H5 — same surface, avoids re-touching Stripe twice.

## Phasing
- **PR-H1** (comms + always-send logic; worker + profile + tests) — highest product risk today, ship first.
- **PR-H2+H3** (booking city + landing steps; small, user-visible).
- **PR-H4** (partner essentials columns + admin + T-24h sweep) — needs the H3 promise live soon after.
- **PR-H5+G4** (pricing constant + Stripe catalog + gift products).
- Migrations per PR with schema.sql mirror + double-apply verification; per-push OKs as always.
