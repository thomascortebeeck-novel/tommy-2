---
name: partner-extraction
description: Use when deep-researching a single approved venue (restaurant or activity) to fill every catalog field for the Novel discovery pipeline — address/geo, hours, price, cuisine, images, accessibility/dietary flags, booking channel, fun fact, menu-roulette dishes, and the five AI axis scores with confidence — then writing it back to a venue_suggestions row for admin review.
---

# Partner Extraction

## Overview

Deep-research ONE venue and produce a validated `extracted_payload` + `axis_scores`
for a `venue_suggestions` row, moving it to `needs_review`. An admin then edits and
publishes. You fill fields; the human gates them. Never publish — only write
`needs_review`.

**Core principle:** every token you emit must match the app's exact vocabulary
(below) or the hard-gate matcher silently breaks. When unsure, omit and note it for
the human — never guess a flag.

## When to use

- A `venue_suggestions` row is `approved` (or an admin gives you a name + URL to
  extract ad-hoc).
- One venue per run. For a batch, run once per venue (delegate each to a subagent so
  main context stays lean — see Token efficiency).

## Inputs

- `suggestionId` (preferred) — fetch it via `GET /admin/suggestions/:id`; OR a
  `{ name, url, kind }` for ad-hoc extraction.
- Runtime config (env): `NOVEL_API_BASE` (default `http://localhost:8080`),
  `NOVEL_ADMIN_TOKEN`. Dev auth = `Authorization: Bearer e2e-uid:<ADMIN_UID>` when the
  API runs with E2E test mode on and `ADMIN_UID` ∈ `ADMIN_UIDS`.

## Procedure

1. **Load the row** (`GET /admin/suggestions/:id`) to get `name`, `kind`, `city`,
   `source_url`.
2. **Research the venue deeply** from its official site, Google Maps/Business,
   reservation page, and 1–2 reputable sources. Gather every field in the Output
   contract. Cite nothing in the payload; put uncertainty in `notes`.
3. **Verify the booking constraint** (mandatory): the venue must be **bookable online
   with no upfront payment**. Detect the channel + provider (see Booking channel). If
   it requires prepayment/ticket-only, set `upfront_payment: true` and flag it in
   `notes` — do NOT fabricate a booking path.
4. **Map to exact vocabulary** (see Vocabulary). Cuisine → `food_types`; dietary
   capability the venue offers → `food_types` too; physical accommodations →
   `accessibility_flags`. Unknown ⇒ omit.
5. **Infer the 5 axis scores**, each `{ value ∈ [-1,1], confidence ∈ [0,1],
   rationale }` (see Axis rubric). Confidence reflects evidence strength, not vibe.
6. **Capture menu-roulette dishes** (`gameMenu`: starter/main/dessert candidates) and
   a `funFact` (venue/building/street history) when available. These are captured but
   NOT persisted at publish yet (deferred) — still include them.
7. **Booking feasibility & availability (REQUIRED — see section below).** Capture
   `groupSize`, `bookingLeadTime`, and `availability`. For activities set the
   activity's `capacityMin`/`capacityMax` too. If the venue can't take a party of 2,
   or needs booking weeks ahead, say so loudly in `notes` and set the flags — an
   admin must see it before publishing.
8. **Write back**: `PATCH /admin/suggestions/:id` with `{ extractedPayload,
   axisScores, bookableOnline, upfrontPayment, bookingChannel, bookingChannelDetails,
   status: "needs_review" }`.

## Output contract (`extracted_payload` = `VenueExtraction`)

Match `packages/shared/src/venue-extraction.ts` exactly (camelCase):

```json
{
  "partner": { "companyName": "...", "phone": "...", "whatsapp": "...", "email": "...",
               "website": "https://...", "description": "...",
               "bookingChannel": "web_widget",
               "bookingChannelDetails": { "provider": "zenchef", "bookingUrl": "https://..." } },
  "restaurant": { "name": "...", "lat": 51.21, "lng": 4.40, "priceTier": 2,
                  "capacityMax": 40, "address": "...", "descriptionNl": "...",
                  "descriptionEn": "...", "foodTypes": ["spanish","tapas"],
                  "accessibilityFlags": ["wheelchair"], "themeTags": ["cozy"] },
  "imageSourceUrls": ["https://.../hero.jpg"],
  "funFact": "...", "priceBand": "€€",
  "openingHours": { "mon": "18:00-23:00" },
  "gameMenu": { "starter": [{ "name": "Pan con tomate", "dietary": ["vegan"] }],
                "main": [{ "name": "..." }], "dessert": [{ "name": "..." }] },
  "googleRating": { "value": 4.5, "count": 320 },
  "groupSize": { "min": 2, "max": 40, "couplesOk": true, "note": "à la carte takes 2" },
  "bookingLeadTime": { "minNoticeHours": 0, "shortNoticeOk": true, "note": "same-day online" },
  "availability": { "type": "opening_hours", "openHours": { "tue": "18:00-23:00" } },
  "notes": "anything uncertain / needing a human"
}
```

## Booking feasibility & availability (REQUIRED — the app books couples/small groups)

A venue that exists but can't actually take a 2-person booking on reasonable notice is
useless to us. Always capture and, on failure, flag in `notes`:

1. **`groupSize`** — capture accurate **min AND max** bookable party (activities may
   serve 1 up to ~10+). Set `activity.capacityMin` / `capacityMax` — the matcher
   hard-gates the booking's party size against capacity, so the app only offers an
   activity when the booking size fits `[min, max]`. **A min above 2 is NOT a
   disqualifier** — it just limits the activity to larger group bookings; keep the venue
   and set `couplesOk` to whether a party of 2 fits. **Check for exceptions:** an
   advertised group-workshop minimum often coexists with a walk-in / individual /
   open-session path (e.g. a perfume shop you can also walk into alone or as a pair) —
   record the smallest real option in `min`.
2. **`bookingLeadTime`** — how far ahead you must book. If it requires days/weeks of
   notice (e.g. "book 4 weeks ahead"), set `shortNoticeOk: false` + `minNoticeHours` and
   flag — operationally near-impossible for spontaneous bookings.
3. **`availability`** — **when the activity actually runs**, so matching only offers it
   inside the participant's booking window. Determine the `type`:
   - `on_demand` / `opening_hours` → capture `openHours` (bookable any time in those hours).
   - `fixed_timeslots` → capture `days` + `timeslots` (e.g. dance class Tue/Thu 19:00).
   - `scheduled_sessions` → capture `sessionCalendarUrl` and, if listed, concrete
     `upcomingSessions` (dated events with spots). **If a public calendar of upcoming
     sessions exists, record its URL — this is essential data.**
   If you cannot determine availability, set `availability.type: "unknown"` and flag it;
   do not leave it out silently.

For activities use `"activity"` instead of `"restaurant"` (fields:
`durationMin, capacityMin, capacityMax, indoorOutdoor(indoor|outdoor|both),
weatherSensitive, language, categories:[{category,weight}]`, plus
`phobiaAttributes` for heights/water/darkness/crowds/enclosed_spaces/loud_noise).

`axis_scores` (separate PATCH field):

```json
{ "active_calm": { "value": 0.3, "confidence": 0.7, "rationale": "buzzy tapas bar, music" },
  "handson_spectator": { "value": 0.6, "confidence": 0.6, "rationale": "served, no participation" },
  "novelty_comfort": { "value": -0.1, "confidence": 0.5, "rationale": "familiar Spanish menu" },
  "heady_sensory": { "value": 0.5, "confidence": 0.6, "rationale": "flavour-forward, indulgent" },
  "lively_intimate": { "value": -0.4, "confidence": 0.7, "rationale": "loud, social" } }
```

## Vocabulary (exact — do not invent tokens)

Canonical source: `docs/design-reference/venue-flag-vocabulary.md`.

- **`food_types`** (restaurants): keep BROAD (region/style level). Cuisine (pick 1–2):
  `belgian, french, italian, spanish, mediterranean, middle_eastern, asian, indian,
  american, latin_american, african`; cross-cut style: `seafood, tapas, fine_dining,
  street_food`; dietary capability: `vegetarian, vegan, halal, kosher`. **Fold narrow
  cuisines into broad** — japanese/korean/thai/vietnamese/chinese/ramen/sushi/nikkei →
  `asian`, mexican/peruvian → `latin_american`, greek/turkish → `mediterranean`,
  burger → `american`. Add a new broad token only if nothing fits. Full mapping:
  `docs/design-reference/venue-flag-vocabulary.md`.
- **`accessibility_flags`**: `wheelchair, stairs, long_walking, standing_long,
  low_light` — a venue carries the flag when it ACCOMMODATES that need (same token the
  user sets). Omit unless confirmed.
- **`booking_channel`**: `api | web_widget | email | phone | walk_in`. Providers:
  TheFork, Zenchef, Formitable, Resengo, OpenTable, Guestplan, Google Reserve, direct.
  Widget/provider present ⇒ `web_widget` (or `api` if a real API integration exists);
  else reservation email ⇒ `email`; else `phone`.
- **axis keys**: `active_calm, handson_spectator, novelty_comfort, heady_sensory,
  lively_intimate`. `priceTier` 1–5, `priceBand` `€`–`€€€€`.

## Axis rubric (value −1 … +1)

| axis | −1 | +1 |
|---|---|---|
| active_calm | active/high-energy | calm/relaxed |
| handson_spectator | hands-on/participatory | spectator/served |
| novelty_comfort | novel/experimental | comfort/familiar |
| heady_sensory | cerebral/heady | sensory/indulgent |
| lively_intimate | lively/buzzy | intimate/quiet |

**Restaurants: score ONLY `lively_intimate` + `novelty_comfort`** (operator decision
2026-07-27 — the other three barely discriminate for dining); leave `active_calm`,
`handson_spectator`, `heady_sensory` at neutral `0`. Activities score all five.

Confirm pole orientation against `services/worker/src/matching/score.ts` if signs
seem inverted for the matcher.

## Token efficiency

When extracting many venues, the caller runs ONE subagent per venue and keeps only
the returned validated payload in main context (per repo CLAUDE.md). A single
extraction is one focused research pass — do not load the whole catalog.

## Common mistakes

- Inventing an `accessibility_flags`/`food_types` token → silent hard-gate break. Omit
  + note instead.
- Axis value out of `[-1,1]`, or missing `confidence`/`rationale` → PATCH validation
  (422). All three keys required per axis.
- Publishing / setting `status: "published"` — NOT your job. Only `needs_review`.
- Passing a venue that needs upfront payment as `bookableOnline: true`. Set
  `upfront_payment: true` and flag it.
- Dropping `gameMenu`/`funFact` because "publish won't persist them" — still capture;
  the human sees them and later phases persist them.

## Red flags — STOP

- About to write `status: "published"` → wrong; use `needs_review`.
- A flag/token not in the Vocabulary lists above → omit it, add to `notes`.
- No confidence or rationale on an axis → incomplete; fill all three.
