# Restriction & Recommendation Model — Design Spec (2026-07-24)

**Status:** APPROVED by operator (fork decisions 2026-07-24). Implements the Wave-1 P0 fixes from `docs/reviews/2026-07-24/REVIEW.md` (A1/A2/A3/A4/A7) as one coherent branch `feat/restriction-model`.

**Goal:** Make user restrictions actually enforced in matching, on the correct axis, with the correct hardness — grounded in industry practice (GetYourGuide/Airbnb exposures; OpenTable/Resy dietary-capability + allergy handling).

## The core principle
Restrictions are **not one kind of thing**. Four axes, each with its own enforcement and its own venue-side attribute. Never one overloaded column (the old `user_cuisine_blocklist`→`food_type` conflation is exactly what produced the inverted A2 bug).

| Axis | Meaning | Venue attribute | User rule | Operator decision |
|---|---|---|---|---|
| **1 Exposure** | hazard the **activity contains** | `activities.exposure_tags[]` | **HARD EXCLUDE** activity if it contains an exposure the user avoids | fear of heights → no aerial |
| **2 Accessibility** | accommodation the **venue provides** | `activities/restaurants.accessibility_flags[]` (exists) | **HARD GATE** — require the flag the user needs | wheelchair → step-free only |
| **3 Dietary** | diet the **venue can accommodate** | `restaurants.dietary_options[]` | **HARD REQUIRE** the option (ALL diets, incl. vegetarian) | "make sure they offer it" |
| **4 Allergy** | allergen the **venue declares it caters to** | `restaurants.allergy_accommodations[]` | **SOFT PREFER** venues that declared it (no exclude, no per-booking message) | restaurant declares at partnership setup |
| *Eligibility* | legal `min_age` | `activities/restaurants.min_age` (exists) | **HARD GATE** if the user's age (from `users.dob`) is below it | A7 |

**Explicitly rejected:** filtering on allergies (false "safe" = worse than no match), and per-booking allergy notes to the venue (operator: "we shouldn't communicate with the restaurant either").

**Known asymmetry (operator-accepted):** strict diets are HARD but severe allergies only SOFT — a nut-allergic user can still land at a venue that didn't declare nut-safety. Revisit later if desired.

## Two safety defaults (baked in, not asking)
1. **Untagged activity = no known exposure** → not excluded (can't gate on absent data). Mitigated by backfill + admin tagging.
2. **Zero-candidate fallback:** if a slot's hard gates (accessibility + dietary) leave **zero** candidates, that slot re-runs with accessibility+dietary relaxed to soft (exposure stays hard), so a booking never empties. The relaxed picks carry a `relaxed_constraints` rationale tag and the event is `log.warn`-ed for ops.

---

## The shared taxonomy (single source of truth)

New module `packages/shared/src/restriction-taxonomy.ts` classifies every stored user slug (from `user_restrictions` + `user_cuisine_blocklist`) into `{ axis, enforcement, venueRequirement }`, and exposes a splitter that turns a user's raw restriction set into the four typed lists the worker consumes.

```ts
export type RestrictionAxis = "exposure" | "accessibility" | "dietary" | "allergy";

export const EXPOSURE_TAGS = ["heights","water","enclosed_spaces","animals","loud_noise","darkness","crowds","needles_blood"] as const;
export const DIETARY_OPTIONS = ["vegetarian","vegan","halal","kosher","pescatarian","no_alcohol"] as const;
export const ALLERGY_OPTIONS = ["gluten","lactose","nuts","shellfish","fish","egg","soy","sesame","pork"] as const;
// accessibility venue flags reuse VENUE_ACCESSIBILITY_FLAGS + RESTRICTION_TO_VENUE_FLAG from restrictions.ts

export interface SplitRestrictions {
  avoidedExposures: string[];      // exposure_tags to exclude activities on
  accessibilityNeeds: string[];    // venue accessibility_flags to require
  dietaryRequirements: string[];   // dietary_options to require (restaurants)
  allergyPreferences: string[];    // allergy_accommodations to soft-prefer
}
// splitUserRestrictions(userRestrictions: string[], cuisineBlocklist: string[]): SplitRestrictions
```

Classification (from the existing vocab in `restrictions.ts`):
- `user_restrictions` phobias → **exposure** (heights, enclosed_spaces, darkness, water, loud_noise, animals, crowds, needles_blood); physical (wheelchair, stairs, long_walking, standing_long, low_light, pregnancy, hearing_impaired, vision_impaired) → **accessibility** (mapped via `RESTRICTION_TO_VENUE_FLAG`).
- `user_cuisine_blocklist` → **dietary** (vegetarian, vegan, halal, kosher, pescatarian, no_alcohol) — hard-require; **allergy** (gluten, lactose, nuts, shellfish, fish, egg, soy, sesame, pork) — soft-prefer.

---

## Task breakdown (TDD, bite-sized, independently testable)

### Task 1 — Shared taxonomy module + constant
- Create `packages/shared/src/restriction-taxonomy.ts` (above). Add `ALLERGY_ACCOMMODATION_BONUS` to `packages/shared/src/constants.ts` (small positive, e.g. 0.03, additive outside §6.2 core weights like the weather/diversity terms). Export from `packages/shared/src/index.ts`.
- Test `packages/shared/src/__tests__/restriction-taxonomy.test.ts`: every vocab slug classifies to the right axis; splitter routes a mixed set correctly; unknown slug is dropped (not crash).

### Task 2 — Migration + schema.sql mirror + backfill
- `services/api/src/db/migrations/2026-07-24-restriction-model.sql` (additive, no `DO` blocks — AI-path rule):
  - `ALTER TABLE activities ADD COLUMN IF NOT EXISTS exposure_tags TEXT[] NOT NULL DEFAULT '{}';`
  - `ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS dietary_options TEXT[] NOT NULL DEFAULT '{}';`
  - `ALTER TABLE restaurants ADD COLUMN IF NOT EXISTS allergy_accommodations TEXT[] NOT NULL DEFAULT '{}';`
  - **Backfill dietary_options** from the existing `restaurant_has_food_type` where a food_type is itself a diet slug (vegetarian/vegan/pescatarian/halal/kosher), PLUS broadly tag `vegetarian` on every restaurant (most can do a veg dish; operator reviews the rare exception — matches "other restaurants can also have vegetarian dishes"). `allergy_accommodations` + `exposure_tags` start empty → admin fills.
- Mirror the three columns into `services/api/src/db/schema.sql` at the activities/restaurants CREATE blocks AND the ALTER-idempotent section (match existing convention).
- **Replay verification:** double-apply on throwaway PG with `RUN_DB_TESTS=1` (memory gotcha — the api suite skips it otherwise) before requesting push.
- ⚠️ Operator applies to prod via guarded runner BEFORE deploy (the worker SELECTs will name the new columns). Note in the PR body + memory.

### Task 3 — filters.ts: correct hard gates
- Extend `EntityCandidate`: `exposureTags?: string[]`, `dietaryOptions?: string[]`, `minAge?: number | null`.
- Extend `FilterContext`: `avoidedExposures?: string[]`, `dietaryRequirements?: string[]`, `userAge?: number | null`. **Remove `cuisineBlocklist`** and the inverted block (lines 98-105).
- New gates: exposure hard-exclude (activities); dietary hard-require (restaurants — fail if a required option is absent); min_age hard-gate (fail only when `userAge != null && minAge != null && userAge < minAge`). Keep geo/budget/accessibility/group/weather.
- Tests `filters.test.ts`: **vegetarian user is KEPT for a vegetarian-tagged restaurant and EXCLUDED for one without the tag** (the A2 regression); heights-avoider excluded from a heights activity; wheelchair user excluded from a non-step-free venue; under-min_age user excluded; allergy is NOT a filter (present in ctx-less form). Delete/replace the old misleading `["meat"]` blocklist tests.

### Task 4 — score.ts: allergy soft-prefer
- Add optional `userAllergies?: string[]` + `venueAllergyAccommodations?: string[]` to `ScoreInput`; new `allergyBonus()` (count of matches × `ALLERGY_ACCOMMODATION_BONUS`, capped) added as an additive term (like weather/diversity, outside the 5 core weights). Add `allergyBonusVal` to `ScoreOutput`.
- Tests `score.test.ts`: bonus scales with matches; 0 when no overlap; core §6.2 score unchanged when no allergies (Gate G2 untouched).

### Task 5 — handleMatch wiring (app.ts, the A1 root-cause fix)
- Replace `profileNeedFlags` soft-only path: load `user_restrictions` + `user_cuisine_blocklist`, run `splitUserRestrictions`, and **feed the results into the filter/score context** (union accessibilityNeeds with booking-form `accessibility_needs`).
- Load user age from `users.dob` (already joined via booking? add to the booking/taste load).
- Activity query: add `a.exposure_tags`, `a.min_age`. Restaurant query: add `r.dietary_options`, `r.allergy_accommodations`, `r.min_age`.
- Pass `avoidedExposures`/`dietaryRequirements`/`accessibilityNeeds`/`userAge` to `filterCandidate`; pass `userAllergies`+`venueAllergyAccommodations` to `scoreMatch`.
- **Zero-candidate fallback** per slot (see safety default 2): second pass with accessibility+dietary relaxed, `relaxed_constraints` rationale tag, `log.warn`.
- Keep `deriveRationaleTags` working (it consumed `cuisineBlocklist`/`profileNeedFlags`; feed it the new split lists).
- Test: worker matching integration — a profile-only wheelchair need now excludes a stairs venue (proves the gate fires from PROFILE, not the empty booking array).

### Task 6 — Admin venue fields (PartnersTab + API + i18n)
- API (`services/api/src/routes/admin.ts` or partners route): accept + upsert `exposure_tags` (activities), `dietary_options` + `allergy_accommodations` (restaurants). Zod-validate against the shared vocab.
- Web `apps/web/src/components/ui/PartnersTab.tsx`: checkbox groups for the three new attributes (mirror the existing accessibility-flags checkboxes). i18n labels in `nl`/`en` bundles.
- Tests: API upsert round-trips the arrays; zod rejects out-of-vocab values.

### Task 7 — Profile UI clarity (light)
- Regroup the profile restriction chips under the 4 axis headings so the user understands what each does (vocab unchanged). i18n. Keep it minimal — no behavior change.

### Task 8 — Verify
- `pnpm -w turbo run typecheck test` green; targeted worker matching + filters + taxonomy suites; bundle budget unaffected. Author the PR body (migration-first ordering, the accepted allergy-asymmetry note). Request per-push OK.

## Out of scope (Wave 2, separate branch)
- Post-booking revalidation sweep + partner-edit re-match hook (A5/A6) — needs its own design.
- Outbox unification (C2), external-call timeouts (F1), FK/discriminator hardening (B1/B2), god-file splits.
