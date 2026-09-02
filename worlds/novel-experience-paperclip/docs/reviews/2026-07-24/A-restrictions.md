# Workstream A — Restrictions & Recommendation Correctness

Read-only review, repo `novel-experience-flowfix`, 2026-07-24. Highest-business-risk area:
a mismatch here sends a real customer to a venue that cannot accommodate them.

**Headline:** the restriction system is largely non-functional in the matching path.
The one hard accessibility gate that exists is fed a permanently-empty input; the dietary
gate is semantically inverted for the values the UI actually collects and inert for the
rest; fears and `min_age` are not modelled in matching at all; and nothing re-validates an
existing match when preferences or venue flags change. Three P0s reach real customers today.

---

## Enforcement matrix

| Restriction class | Input surface | Storage | Enforcement in matching | Where surfaced |
|---|---|---|---|---|
| **Phobias** — heights, enclosed_spaces, crowds, darkness, water, loud_noise | Profile page (`PHOBIA_OPTIONS`) | `user_restrictions` (unprefixed) | **NONE** — no `RESTRICTION_TO_VENUE_FLAG` entry, no venue attribute represents the exposure | nothing (never even a soft tag) |
| **Phobias** — animals, needles_blood | Profile page | `user_restrictions` | **SOFT** — mapped→`no_animals`/`no_needles_blood`, rationale tag only | `accessibility-matched` chip |
| **Physical needs** — wheelchair, stairs, long_walking, standing_long, low_light, pregnancy, hearing_impaired, vision_impaired | Profile page (`PHYSICAL_OPTIONS`) | `user_restrictions` (unprefixed) | **SOFT** — mapped to venue flag, rationale tag only, never a filter | `accessibility-matched` chip |
| **Accessibility needs (booking-form)** | `BookingPage` → `bookings.accessibility_needs` | `bookings.accessibility_needs TEXT[]` | **HARD gate** in `filterCandidate` — but input is hard-coded `[]` (dead) | — |
| **Accessibility needs (onboarding quiz)** | Quiz → `user_restrictions` **`a11y:`-prefixed** | `user_restrictions` | **NONE** — prefixed slugs don't match the (unprefixed) flag map | nothing |
| **Dietary / allergen** — vegetarian, vegan, halal, kosher, pescatarian, no_alcohol, gluten, lactose, nuts, shellfish, pork, fish, egg, soy, sesame | Profile page (`FOOD_RESTRICTION_OPTIONS`) | `user_cuisine_blocklist` | **HARD gate** in `filterCandidate` — but **inverted** for diet-offering values and **inert** for allergen values | `dietary-matched` chip (fires whenever list non-empty) |
| **min_age** | Admin partner form | `activities.min_age` / `restaurants.min_age` | **NONE** in matching (no filter/score reference) | T-24h essentials copy only |
| **Category / cuisine pick** (not a restriction, for contrast) | Booking detail pick | `booking_slots.chosen_category` | **HARD** — works correctly (`app.ts:1269`, `:1384`) | — |

---

## Findings

### A1 — Profile accessibility/physical needs are never hard-gated; the only hard gate is fed a permanently-empty array — P0
**Claim:** A user whose wheelchair/step-free need lives in their PROFILE (the normal path) can be
matched to a venue that lacks the flag. The booking-form hard gate that should protect them is dead.

**Evidence:**
- Hard gate keys strictly on `ctx.accessibilityNeeds`, which is loaded only from `booking.accessibility_needs`:
  `services/worker/src/matching/filters.ts:74-78`
  ```ts
  for (const need of ctx.accessibilityNeeds) {
    if (!candidate.accessibilityFlags.includes(need)) {
      return { pass: false, reason: `missing accessibility flag: ${need}` };
    }
  }
  ```
  wired at `services/worker/src/app.ts:1257` and `:1373` → `accessibilityNeeds: booking.accessibility_needs ?? []`.
- The web booking flow hard-codes it empty — `apps/web/src/pages/BookingPage.tsx:494`:
  ```ts
  accessibilityNeeds: [],
  ```
  So `ctx.accessibilityNeeds` is **always `[]`** for real bookings → the accessibility loop never executes.
- Profile restrictions are loaded separately and used **only** as a soft rationale signal — `app.ts:1136-1146`:
  ```ts
  // ... SOFT rationale signal only: the hard gate stays keyed on the booking-form
  // accessibility_needs, because the catalog is not broadly flag-tagged yet ...
  const profileNeedFlags = profileRestrRows
    .map((r) => RESTRICTION_TO_VENUE_FLAG[r.restriction])
    .filter((f): f is string => typeof f === "string");
  ```
  `profileNeedFlags` flows only into `deriveRationaleTags` (`app.ts:1305`, `:1433`); `rationale.ts:92-102`
  adds a tag and explicitly "never an exclusion".

**Failure scenario:** A wheelchair user sets "wheelchair" in their profile. They book. `booking.accessibility_needs = []`
→ hard gate no-op. A top-ranked activity with `accessibility_flags = []` (e.g. antwerp fixture rows at
`packages/db/src/fixtures/antwerp.ts:110,138`) passes every filter and is matched. The venue simply earns no
`accessibility-matched` chip. Customer is sent up a flight of stairs.

**Confidence:** CONFIRMED.

### A2 — Dietary blocklist semantics are inverted for the values the UI actually collects — P0
**Claim:** For diet-*offering* values (vegetarian/vegan/halal/kosher/pescatarian) the filter excludes exactly the
restaurants that suit the user, and passes the ones that don't.

**Evidence:**
- Filter excludes a restaurant when any of its `food_type`s is in the blocklist — `filters.ts:98-105`:
  ```ts
  if (candidate.slotType === "restaurant" && candidate.foodTypes && ctx.cuisineBlocklist) {
    for (const ft of candidate.foodTypes) {
      if (ctx.cuisineBlocklist.includes(ft)) {
        return { pass: false, reason: `cuisine ${ft} in blocklist` };
      }
    }
  }
  ```
- The profile UI writes diet requirements INTO that same blocklist — `apps/web/src/pages/ProfilePage.tsx:655-658`
  (`FOOD_RESTRICTION_OPTIONS` → `cuisineBlocklist` → PATCH `/me/restrictions`), persisted at
  `services/api/src/routes/quiz.ts:86-91` into `user_cuisine_blocklist`.
- `food_type` on restaurants stores diet OFFERINGS, not "contains meat" — seed `packages/db/src/fixtures/antwerp.ts:221`:
  `foodTypes: ["vegetarian", "vegan"]` for a fully-vegetarian restaurant (De Vitrine).
- i18n intent copy: `apps/web/src/i18n/locales/en.json:1416` `"food_vegetarian": "Vegetarian"` (a requirement label),
  vs `:1412` `"food_nuts": "No nuts"` (an avoidance label) — opposite intents sharing one column.
- The test suite encodes the *avoid-cuisine* model using values the UI never emits (`meat`, `steakhouse`,
  `shellfish`, `dairy`) — `services/worker/src/__tests__/filters.test.ts:221-236`. There is no `meat` option in
  `FOOD_RESTRICTION_OPTIONS`, so a real vegetarian cannot express "avoid meat"; they can only pick "Vegetarian".

**Failure scenario:** Vegetarian user selects the "Vegetarian" chip → `user_cuisine_blocklist = ['vegetarian']`.
De Vitrine (`food_type ∈ {vegetarian,vegan}`) is **rejected** ("cuisine vegetarian in blocklist"), while a
steakhouse tagged `{steakhouse,meat}` passes (blocklist has no `meat`). The vegetarian is matched to the
steakhouse and denied the one veg restaurant. Identical inversion for a Muslim user picking "Halal" vs a
`{halal,middle_eastern}` restaurant. And `rationale.ts:78` still shows the reassuring `dietary-matched` chip
because the blocklist is non-empty.

**Confidence:** CONFIRMED.

### A3 — Allergen restrictions are inert — no restaurant is tagged with an allergen, so the gate never fires — P0
**Claim:** Allergy avoidance (nuts, gluten, lactose, shellfish, pork…) provides zero protection because
`food_type` is a cuisine/diet axis, never an allergen axis.

**Evidence:** Every seeded restaurant `food_type` is a cuisine/diet tag — `packages/db/src/fixtures/antwerp.ts:199,210,221,233,244,255`:
`belgian/french`, `japanese/ramen`, `vegetarian/vegan`, `belgian/seafood/fine_dining`, `vietnamese/asian`,
`spanish/tapas`. None of `nuts/gluten/lactose/shellfish/pork/egg/soy/sesame/fish` appear. The `filters.ts:101`
membership test can therefore never match an allergen blocklist entry. Even the near-miss fails: a
shellfish-allergic user blocks `shellfish`, but the seafood venue is tagged `seafood` (`:233`), not `shellfish`.

**Failure scenario:** Nut-allergic user sets "No nuts" → `user_cuisine_blocklist = ['nuts']`. No restaurant carries
`food_type = 'nuts'`, so the filter is a no-op and the user is routed normally — a silent safety failure with no
warning surfaced. This is the more dangerous half of the S2 conflation: A2 sends the wrong venue loudly, A3 fails
to protect silently.

**Confidence:** CONFIRMED.

### A4 — Fears (heights, water, crowds, …) are not modelled anywhere in matching — P1
**Claim:** The marquee example (heights fear → climbing wall) is completely unenforced — not even soft.

**Evidence:** `RESTRICTION_TO_VENUE_FLAG` (`packages/shared/src/restrictions.ts:82-93`) maps only
animals/needles_blood plus the physical needs. The six core phobias — `heights, enclosed_spaces, crowds, darkness,
water, loud_noise` (`restrictions.ts:14-23`) — have **no** entry, and `VENUE_ACCESSIBILITY_FLAGS`
(`:67-77`) contains no attribute representing "this venue involves heights/water/etc." So a heights entry produces
an empty `profileNeedFlags` (filtered out at `app.ts:1146`): no hard gate, no soft tag, no data model at all.

**Failure scenario:** User sets "heights" in profile. Booking matches the highest-scoring activity, which is an
indoor climbing wall (`theme_tags`/axes say "active, hands-on"). Nothing in the pipeline knows the venue exposes
the user to heights. Customer is sent to the exact experience they fear.

**Confidence:** CONFIRMED.

### A5 — No post-booking restriction revalidation on any sweep — P1
**Claim:** Once `booking_slots.matched_entity_id` is set, no pass re-checks it against current restrictions when the
user edits preferences or a partner changes flags/min_age. Only weather is re-checked.

**Evidence:** Enumerated every worker handler (`app.ts`): `handleDispatch` (:553), `handleDispatchEmail` (:719),
`handleDispatchPush` (:866), `handleMatch` (:1015), `handleOrchestrate` (:1540), `handleFeedbackCapture` (:1985),
`handleEscalate` (:2133), `handleDayOf` (:2386), `handleContingency` (:3299), `handleRetention` (:3461).
`filterCandidate` is imported and called **only** inside `handleMatch` (`app.ts:1239,1357`; grep confirms no other
call site in `services/worker/src` outside the eval harness).
- `handleContingency` re-checks weather only — `contingency.ts:52-66` (`assessContingency` looks at
  `indoorOutdoor`/`weatherSensitive`/forecast); the alternative it picks is filtered purely on indoor/weather at
  `contingency.ts:81-89`. No restriction/dietary/accessibility/min_age check.
- `handleEscalate` re-points `matched_entity_id` to the next candidate straight from the stored ranking with **no**
  re-filter — `app.ts:2324-2331` (`UPDATE booking_slots SET matched_entity_id = $1 …`), candidates sourced from
  `match_candidates … excluded_reason IS NULL ORDER BY rank` (`:2242-2257`).
- `handleOrchestrate` likewise selects `match_candidates` by rank (`app.ts:1577-1589`) — no re-validation.

**Failure scenario:** User matches Tuesday, then Thursday updates their profile to add "wheelchair" (or the partner
edits the venue to drop `wheelchair`). The booking still points at the now-unsuitable venue; the T-24h essentials go
out; no sweep ever notices. **Where a revalidation pass belongs:** a dedicated sweep (or an extension of the
day-of/contingency sweep) that re-runs `filterCandidate` for each active `matched_entity_id` against freshly-loaded
restrictions and flags, flagging mismatches for admin like the contingency note already does.

**Confidence:** CONFIRMED.

### A6 — Admin venue-flag / min_age edits trigger no re-match and no notification — P1
**Claim:** Editing `accessibility_flags`, `min_age`, or `food_type` on a live venue does not re-evaluate existing bookings.

**Evidence:** The partner PATCH builds a column map and issues a plain `UPDATE` — `services/api/src/routes/partners.ts:423`
(`colMap["accessibility_flags"] = d.accessibilityFlags`), `:433` (`min_age`), committed at `:447-454`
(`UPDATE activities SET … WHERE activity_id`). No enqueue of `/tasks/match`, no lookup of affected bookings, no
notification. Combined with A5 (no revalidation sweep), a flag correction never propagates to bookings already
matched against the old flags.

**Confidence:** CONFIRMED (by absence).

### A7 — min_age is display-only; matching ignores it — P1
**Claim:** Age limits are never enforced in matching; they only appear in the T-24h essentials copy, after booking.

**Evidence:** grep of `min_age`/`minAge` across `services/worker` + `services/api` shows references only in:
day-of essentials query `app.ts:2929-2968` (inside `handleDayOf`), essentials copy `dayof/essentials.ts:56,69,103-105`,
and admin persistence `partners.ts:433,657`. **No** reference in `filters.ts`, `score.ts`, or `match-score.ts`.

**Failure scenario:** A booking is matched to an 18+ activity (`min_age = 18`). Matching never checks it; the user
first learns of the limit as a note in the day-of essentials (`essentials.ts:69` "minimum age…"). (Full enforcement
also needs a user-age input, which does not appear to be captured — noted as a design gap.)

**Confidence:** CONFIRMED.

### A8 — Split storage convention fragments accessibility data — P2
**Claim:** The same accessibility need is stored two different ways depending on entry surface, and one of them
carries no signal at all.

**Evidence:** The onboarding quiz writes accessibility needs **`a11y:`-prefixed** — `services/api/src/routes/quiz.ts:95-99`:
```ts
for (const need of accessibilityNeeds) {
  await client.query(`INSERT INTO user_restrictions (user_id, restriction) VALUES ($1, $2) …`,
    [userId, `a11y:${need}`]);
}
```
while the profile page writes physical needs **unprefixed**. `RESTRICTION_TO_VENUE_FLAG` keys on unprefixed slugs,
and `restrictions.ts:80-81` even admits "quiz-era a11y: rows carry no venue signal." So a wheelchair need entered via
the quiz (`a11y:wheelchair`) is dropped entirely — not even the soft tag from A1 fires.

**Confidence:** CONFIRMED.

### A9 — Misleading reassurance chip + mislabelled test hide the gaps — P2
**Claim:** UI and tests present false confidence. The `dietary-matched` chip fires on any non-empty blocklist
(`rationale.ts:77-79`) regardless of whether the match is actually correct (see A2). The filter test suite is titled
"accessibility needs (profile-level hard gate)" (`filters.test.ts:265`) even though the code keys on the
booking-form field, not the profile — cementing the wrong mental model that led to A1.

**Confidence:** CONFIRMED.

---

## Verdicts on pre-seeded suspects

- **S1 (profile fears/needs not hard-gated): CONFIRMED — and worse than described.** Not merely "soft instead of
  hard": the hard gate's sole input (`bookings.accessibility_needs`) is hard-coded `[]` by the web app
  (`BookingPage.tsx:494`), so it is *dead code* in production. Fears additionally have no venue model at all (A4),
  and quiz-origin needs are silently dropped (A8). See A1.
- **S2 (dietary semantics inverted): CONFIRMED.** Inverted for diet-offering values (A2) and inert for allergen
  values (A3); the single `user_cuisine_blocklist` column conflates require-style and avoid-style intents with one
  exclusion comparison. The conflation is a real, shipped bug, not a theoretical one.
- **S3 (no post-booking revalidation): CONFIRMED.** Only `handleContingency` re-checks, and only weather (A5).
  `handleEscalate` re-points the match with no re-filter. No trigger on preference or venue-flag change (A6).
- **S4 (venue restriction model gap): CONFIRMED.** Venues carry only `accessibility_flags TEXT[]` + `min_age`;
  `partners` has no restriction columns; there is no relational model of exposures (heights/water/etc.) or of
  dietary capability separate from cuisine. `food_type` doubles as both cuisine and diet-offering, which is the root
  of A2/A3.
- **S5 (min_age not enforced in matching): CONFIRMED.** Display-only in essentials copy; no filter/score reference
  (A7).

---

## Proposed target architecture (sketch — input to a future design spec)

1. **Split the overloaded column.** Give venues three relational sets: `venue_accessibility_flags` (accommodations
   it provides), `venue_exposures` (hazards it *contains* — heights, water, animals, loud_noise, needles), and
   `venue_dietary_capabilities` (offers vegetarian/vegan/halal/kosher) — the last distinct from `food_type` (cuisine).
2. **One requirement model, correct direction.** User restrictions become typed requirements: `needs_accommodation`
   (require the venue flag), `avoid_exposure` (exclude venues whose `venue_exposures` intersect), `requires_diet`
   (require capability), `avoid_allergen` (exclude venues whose allergen set intersects). Kill the single
   blocklist-with-mixed-semantics.
3. **Make the gate hard by default, at one surface.** Load requirements from the profile inside `handleMatch` and
   pass them straight into `filterCandidate`; stop routing them through `accessibilityNeeds`-from-booking-form.
   Keep a per-booking override, but default it from the profile instead of `[]`.
4. **Enforce min_age** in `filterCandidate` against a captured party age (add the age input).
5. **Post-booking revalidation trigger.** On (a) profile-restriction edit and (b) admin venue-flag/min_age/dietary
   edit, enqueue a revalidation sweep that re-runs the hard filter for every active `matched_entity_id`; on
   mismatch, raise an admin `booking_contingency`-style note (reuse that table/flow) and, if unresolvable, escalate
   to the next valid candidate.
6. **Data migration + backfill** of `a11y:`-prefixed rows into the new typed model; retire the prefix hack.
