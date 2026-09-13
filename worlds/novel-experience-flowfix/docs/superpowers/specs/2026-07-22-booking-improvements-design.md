# Booking-page improvements + audience-driven comm flows — design

Date: 2026-07-22 · Status: approved by operator (chat) · Branch: `feat/booking-improvements` (stacked on `feat/discovery-card-polish`)

Operator decisions captured during brainstorming:
- (f) fallback model: **couple is the default** — existing flows become the couple set; friends/colleagues override incrementally; audience applies to **both** custom and theme flows.
- (b) address: **Google Places autocomplete, required**, saved to profile + booking.
- (c) time picker: **scrollable 30-min time chips**, 14:00–22:00.

## a) Budget tiers — label-only clarification

Keep 5 tiers (the integer is load-bearing: browse filters `price_tier <= tier`, worker gates `|venue.price_tier − budget_tier| ≤ 1`). Relabel `book.budget1..5`:

| Tier | NL | EN |
|---|---|---|
| 1 | € · tot €10 p.p. | € · up to €10 p.p. |
| 2 | €€ · €10–25 p.p. | €€ · €10–25 p.p. |
| 3 | €€€ · €25–50 p.p. | €€€ · €25–50 p.p. |
| 4 | €€€€ · €50–100 p.p. | €€€€ · €50–100 p.p. |
| 5 | €€€€€ · €100+ p.p. | €€€€€ · €100+ p.p. |

Ops note (no code): venue `price_tier` data should be curated to match these bands. Gift-voucher €-map (`VOUCHER_AMOUNTS_EUR`) is unrelated — untouched.

## b) Address — Google Places autocomplete (required)

- New booking-form field "Waar komen jullie vandaan?" using Google Places Autocomplete (`VITE_MAPS_API_KEY`, BE-restricted, lazy-loaded script).
- On place select: store `home_address` + geocoded `home_lat/home_lng` → `PATCH /me` (new fields, profile prefill) and included on the booking (columns already exist and are read everywhere with Antwerp-center fallback — populating them activates real distance filtering).
- Graceful degradation: if the Maps script fails/key absent, fall back to a plain text input (address saved without coords; Antwerp fallback continues).
- **Ops dependency:** enable Places API + billing on the Maps key; add `VITE_MAPS_API_KEY` to `deploy.yml` web env.

## c) Start time — chips, 14:00–22:00 every 30 min

- Widen `StartTimePref` enum (packages/shared) from 3 to 17 values (`14:00`…`22:00`).
- No DB migration (`start_time_pref` is TEXT); worker `startInstant` parses any HH:MM; slot inventory auto-creates per `(date,start_time)`.
- Widen `EVENING_SLOT_WINDOWS` to mirror the enum (its documented invariant).
- UI: horizontal snap-scroll chip row (like lanes), default 19:00.

## d) Max distance — fixed 20 km

Remove the slider; always send `maxDistanceKm: 20` (schema already allows; server reads per-booking value). Distance becomes a product parameter.

## e) Occasion — remove from booking UI, archive backend, add to flow builder

- Remove the "Gelegenheid (optioneel)" select + state + submit field from BookingPage. Backend stays dormant and safe when absent (nullable column, scorer bonus no-ops, `{{occasion}}` token resolves empty). i18n taxonomy labels kept.
- Flow builder gains an optional **Gelegenheid** association: nullable `whatsapp_flows.occasion_id` (FK occasions) + dropdown in the flow editor. Stored only — **not** wired into dispatch selection yet (future seam).

## f) Audience type — couple / friends / colleagues (new selection axis)

Composition is already a selection axis (`whatsapp_flows.custom_shape` ∈ activity | restaurant | activity_restaurant | restaurant_activity; dispatcher picks by it at worker app.ts ~2515-2525). Audience becomes the parallel axis:

1. **Booking**: required "Voor wie is dit?" selector (couple default) → `bookings.audience_type TEXT NOT NULL DEFAULT 'couple' CHECK IN ('couple','friends','colleagues')`. `BookingCreate.audienceType` zod enum with `.default("couple")` (old clients stay valid).
2. **Flows**: `whatsapp_flows.audience_type TEXT NOT NULL DEFAULT 'couple' CHECK (...)` on every day-of flow (custom + theme). Existing rows backfill to `couple`.
3. **Dispatch selection** (single query change): match `audience_type IN (booking.audience, 'couple')`, `ORDER BY theme-first, exact-audience-first, LIMIT 1` → exact audience wins, couple is the universal fallback, every booking always dispatches.
4. **Uniqueness**: widen `uq_one_active_dayof_custom_shape` → `(audience_type, custom_shape)`; add the missing equivalent for theme flows `(audience_type, theme_id) WHERE kind='dayof_theme' AND active` (fixes latent nondeterminism).
5. **Builder**: audience chip selector (3) above the existing 4 shape tiles (custom) and above theme flow association; editor create/re-version carries `audience_type` (immutable per family, like kind).
6. **Out of scope phase 1**: audience-specific games (games ride inside the selected flow; matcher unchanged).

Rejected alternative: separate audience→flow mapping table — fights the existing `custom_shape` pattern; parallel column keeps one selection query.

## Phasing / PRs

- **PR-A — booking form**: (a) labels, (c) chips + enum widening, (d) fixed distance, (e) remove occasion UI, (f-1) audience field + bookings migration.
- **PR-B — address**: (b) Places autocomplete + `/me` persistence + booking wiring. Gated on Maps key (buildable behind fallback).
- **PR-C — comm-flow engine**: (f-2..5) flows migration (audience_type + occasion_id + indexes + backfill), dispatch selection, builder UI; (e) occasion association.

Migrations: `2026-07-22-booking-audience.sql` (PR-A), `2026-07-22-flow-audience-occasion.sql` (PR-C). Both additive/idempotent + schema-canary entries. Every new prod migration adds its columns to SCHEMA_CANARIES (repo rule).

## Testing

- Shared: enum widening compile-time; BookingCreate default audience.
- API: booking insert stores audience_type (+default path); flows CRUD carries audience/occasion; contract tests updated.
- Worker: dispatch selection unit tests — exact-audience match, couple fallback, theme preferred over custom, per-(audience,shape) uniqueness.
- Web: BookingPage tests (audience default + pick rides into payload; chips render 17 times; occasion gone; no distance slider); e2e journey untouched paths keep passing.
- Live verify per repo pattern (local stack :8095/:5179 + readyz canary after deploy).
