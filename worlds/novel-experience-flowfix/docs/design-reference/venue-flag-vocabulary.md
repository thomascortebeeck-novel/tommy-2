# Venue flag vocabulary (canonical tokens for extraction)

**Date:** 2026-07-26
**Why this exists:** the partner-extraction skill (pipeline Phase 3) must fill a
venue's hard-gate flags using the *exact* tokens the matcher compares against.
A typo or a mirror-token silently breaks the hard gate (a venue is wrongly
included/excluded and no error is raised). This is the single source of truth for
those tokens.

## How the hard gates actually compare (source of truth)

`services/worker/src/matching/filters.ts`:

- **Accessibility gate** (lines ~73-78): for every `need` in `ctx.accessibilityNeeds`,
  the candidate is rejected unless `candidate.accessibilityFlags.includes(need)`.
  → **Same token string on both sides.** The venue flag is not negated/mirrored:
  a user need `stairs` requires the venue to carry the literal flag `stairs`
  (meaning "this venue accommodates a guest who can't do stairs").
- **Cuisine blocklist gate** (lines ~98-105, restaurants only): candidate rejected
  if any `candidate.foodTypes` element is in `ctx.cuisineBlocklist`.
  → venue `food_types` are **cuisine** tokens, compared against the user's blocked list.

`ctx.accessibilityNeeds` are stored per user as `user_restrictions` rows prefixed
`a11y:` (`services/api/src/routes/quiz.ts:93-98`).

## Canonical token lists

Source of the user-facing option values: `apps/web/src/pages/ProfilePage.tsx:39-66`.

### Accessibility flags a venue may carry (`restaurants.accessibility_flags`, `activities.accessibility_flags`)

Use these exact strings — they equal the user `PHYSICAL_OPTIONS`
(`ProfilePage.tsx:48-54`). A venue carries a flag when it **accommodates** that need.

| token | venue means | example |
| --- | --- | --- |
| `wheelchair`   | step-free / wheelchair accessible entrance + toilet | ground-floor venue, accessible WC |
| `stairs`       | reachable without stairs | no stairs to the dining room |
| `long_walking` | minimal walking required | parking/drop-off adjacent, compact layout |
| `standing_long`| seating available, no long standing | seated service, not standing-only |
| `low_light`    | not a dark/dim environment (for low-vision guests) | well-lit interior |

### Phobia tokens (`PHOBIA_OPTIONS`, `ProfilePage.tsx:39-46`)

`heights`, `enclosed_spaces`, `crowds`, `darkness`, `water`, `loud_noise`.

Mostly relevant to **activities** (a restaurant rarely triggers these). Extraction
records phobia-relevant venue attributes as structured tags in
`extracted_payload.phobia_attributes` for activities. **Note:** confirm the exact
phobia-gate wiring against `filters.ts` before relying on it — as of 2026-07-26 the
accessibility gate is token-exact but there is no dedicated phobia gate in
`filters.ts`; phobia exclusion is handled elsewhere (theme/category). Treat phobia
tags as advisory until the gate is confirmed.

### Food / dietary tokens (`FOOD_OPTIONS`, `ProfilePage.tsx:56-66`)

`gluten`, `lactose`, `nuts`, `shellfish`, `pork`, `vegan`, `vegetarian`, `halal`, `kosher`.

**Two distinct concepts — do not conflate:**
- **`cuisineBlocklist` (user side):** on the profile page these `FOOD_OPTIONS` are
  saved into `cuisineBlocklist` (`ProfilePage.tsx:782-783`), compared against a
  restaurant's `food_types`.
- **`food_types` (venue side):** cuisine/style/dietary tags on the restaurant
  (`restaurant_has_food_type`, free text; the `food_types` admin table is seeded
  DISTINCT from whatever restaurants use). A venue may carry several.

### Canonical BROAD food_types (operator preference: keep categories broad)

Keep cuisine categories at **region/style level**, not per-country. Pick 1–2 cuisine
tokens per venue, plus any cross-cut/dietary tags.

- **Cuisine (broad, pick 1–2):** `belgian`, `french`, `italian`, `spanish`,
  `mediterranean`, `middle_eastern`, `asian`, `indian`, `american`, `latin_american`,
  `african`.
- **Cross-cut style (combine as applicable):** `seafood`, `tapas`, `fine_dining`,
  `street_food`.
- **Dietary capability (combine where genuinely offered):** `vegetarian`, `vegan`,
  `halal`, `kosher`.

**Narrow → broad mapping** (fold these; add a NEW broad token only if nothing fits):

| narrow / seen token | broad token |
|---|---|
| japanese, korean, thai, vietnamese, chinese, ramen, sushi, nikkei | `asian` |
| indian | `indian` |
| mexican, peruvian, argentinian | `latin_american` |
| greek, turkish | `mediterranean` |
| lebanese, moroccan, syrian | `middle_eastern` |
| burger, burgers, smashburger, bbq | `american` (+ `street_food` if a stall) |
| congolese, ethiopian, senegalese | `african` |

Note: some existing fixtures/browse still expose narrower tokens (`japanese`,
`vietnamese`, `ramen`, `tapas`). `tapas` stays as a cross-cut style; the East-Asian
specifics remain in the DB from old data but new extraction folds them to `asian`.
An admin can merge the legacy narrow tokens in the taxonomy UI later.

## ⚠️ Pre-existing discrepancy to resolve (flagged, not fixed here)

The **profile page** writes `PHYSICAL_OPTIONS` selections into plain `restrictions[]`
(`ProfilePage.tsx:768-769`, saved via `PATCH /me/restrictions`), **without** the
`a11y:` prefix. But the **matcher** reads accessibility needs from `a11y:`-prefixed
rows (`quiz.ts:93-98` writes them; `filters.ts` consumes `ctx.accessibilityNeeds`).
If the profile-saved physical needs never become `a11y:`-prefixed `accessibilityNeeds`
at match time, the accessibility hard gate does nothing for profile-edited users.

**Action:** verify the read path that builds `ctx.accessibilityNeeds` before trusting
the accessibility gate in production. This is independent of the pipeline work — it is
an existing data-flow gap in the profile→matcher path. Do not let extraction quality
mask it: a venue can be flagged perfectly and still never be gated if the user's needs
aren't surfaced as `accessibilityNeeds`.

## Extraction mapping rules (Phase 3 will consume this)

1. `accessibility_flags` ← only tokens from the table above, only when the venue
   genuinely accommodates that need. Unknown ⇒ omit (never guess-include).
2. `food_types` ← cuisine tokens (reuse existing values above) + dietary-capability
   tokens the venue offers.
3. Phobia attributes ← structured, advisory (`extracted_payload.phobia_attributes`).
4. Never invent tokens. If a real venue trait has no token, note it in
   `extracted_payload.notes` for a human, do not coin a new flag.
