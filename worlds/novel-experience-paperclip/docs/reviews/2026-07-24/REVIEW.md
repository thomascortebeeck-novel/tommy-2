# Big Code Review — Synthesized Report (2026-07-24)

**Repo:** `novel-experience-flowfix` · **Mode:** READ-ONLY review, no source edited.
**Inputs:** six workstream reports (`A-restrictions`, `B-database`, `C-architecture`, `D-structure`, `E-deadcode`, `F-quality`) + plan `docs/superpowers/plans/2026-07-24-big-code-review.md`.
**Severity:** `P0` user-facing correctness/safety · `P1` integrity/architecture risk that breeds P0s · `P2` maintainability/cost · `P3` cosmetic.

---

## 1. Executive summary

**69 findings: 3 P0 · 9 P1 · 21 P2 · 36 P3.**

The repo is, in most respects, **healthy and disciplined** — clean monorepo split, one DB pool (no divergent data layers), single-sourced wire types, no import cycles, idempotency discipline across sweeps, zero TODO/FIXME debt, and a genuinely clean dead-code profile. The architecture is *sound at the seams*.

**The one broken system is the one that matters most: the restriction / recommendation path is largely non-functional.** The safety promise the product makes to customers — "we won't send you somewhere you can't be" — is not kept. Three P0s reach real customers today, all independently adversarially verified:

| P0 | What breaks | One-line fix direction |
|----|-------------|------------------------|
| **A1** — accessibility gate fed empty array | The *only* hard accessibility gate keys on `bookings.accessibility_needs`, which the web app hard-codes `[]` (`BookingPage.tsx:494`). Profile wheelchair/step-free needs are soft rationale only → a wheelchair user is matched to a stairs-only venue. | Feed profile-derived accessibility needs into `filterCandidate` instead of the dead `[]`; keep per-booking override defaulting from profile. |
| **A2** — dietary filter inverted | Profile diet chips write into `user_cuisine_blocklist`; the filter *excludes* venues whose `food_type` is in that list. A vegetarian picking "Vegetarian" is rejected from the veg restaurant and passed to the steakhouse (`filters.ts:98-105`). | Diet-offering values must *require* the venue to offer, not exclude it; stop the false `dietary-matched` chip. |
| **A3** — allergen filter inert | `food_type` is a cuisine axis; no restaurant is tagged with any allergen. "No nuts" → blocklist `['nuts']` → matches nothing → silent no-op, zero protection (`filters.ts:101`). | Model allergens as venue data; until then surface an explicit "can't verify allergens" warning instead of silent pass. |

Around those three sit six P1s that are the same failure viewed from other angles: fears/exposures aren't modelled at all (**A4**), `min_age` is display-only (**A7**), nothing re-validates a booking after preferences or venue flags change (**A5/A6**), and the venue side has no restriction data model (root of A2/A3). The database's polymorphic entity columns have no FK and inconsistent discriminators (**B1/B2**); the messaging outbox is three copies with a non-atomic WhatsApp dedupe race (**C2**); and **not one external call has a timeout** (**F1**) — one hung provider socket stalls an entire dispatch sweep.

**Verdict:** ship-blocking correctness work is concentrated in one subsystem (restrictions). Everything else is architecture-quality debt that is real but not on fire. Fix the restriction path first — it needs a small data-model decision, not just a code patch — then the P1 integrity work, then cleanups.

---

## 2. The six questions — answered

**Q1 — Is there unneeded code?** *Barely.* The codebase is remarkably clean: zero TODO/FIXME/HACK markers, no `if(false)` branches or commented-out code, no dead flag gates (the removed WhatsApp-surprises toggle left `whatsapp_enabled` live). Delete-safe items are minor: a dead re-export shim (E1), an unused UI barrel (E2), 3 unused deps (E3/E4), one dead const (E5), ~9 dead SVG assets incl. a 330 KB logo (E7). Six zero-reader DB tables (E15 — 5 unfinished `content_*` + `engagement_sessions`) are deprecate-after-verify only (no drop; operator approval per hard rails). Over-export smell (E9/E10) is cosmetic.

**Q2 — Is the folder structure optimal?** *Broadly good, two clear offenders.* Workspace layout, `__tests__/` convention, and package wiring are clean (all `package.json` script targets resolve — D §5 PASS). The two problems: `components/ui/` mixes admin CMS (incl. the app's two biggest files, `PartnersTab` 1871 / `GamesTab` 1527 LOC) into generic primitives (**D1**), and `services/worker/src/` is a near-flat root dominated by the 3603-LOC `app.ts` god-file (**D2**). Grab-bag `lib/` folders (**D3/D8**) and cosmetic naming/organization issues (**D4–D11**) are P3.

**Q3 — Is the architecture optimal?** *Sound skeleton, three structural liabilities.* Import direction is clean (web→shared only, no cycles), one DB pool, single-sourced wire types — the DAG is correct (C §1c/1b, positive). But: two independently-deployed services hand-write SQL against one physical schema with **no data-access layer** (**C1**), so an api migration can silently break a worker SQL string; the messaging outbox is **three duplicated pipelines with two incompatible idempotency conventions** and a non-atomic WhatsApp dedupe (**C2**); and there is **no validated env/config** anywhere — secrets fail late at first use, not at boot (**C5**). God files (C3/C4) and marooned types (C6) block clean extraction.

**Q4 — Is the code optimally written?** *Disciplined, one systemic gap.* Type safety is good (typed `dbQuery<>`, zod on almost every route, external responses read defensively), and idempotency discipline held across every sweep (the H1 transaction pattern is applied uniformly). The dominant issue is **P1 F1: not a single external call (WhatsApp/FCM/Resend/Open-Meteo/Slack/webhooks) has a timeout** — a hung socket blocks a whole dispatch sweep indefinitely. Secondary: dispatch sweeps are at-least-once (F4), one unvalidated `PATCH /me` phone write (F9), a silent-failure image upload (F11), and `BookingPage` is a ~1000-line monolith (F12) while `ProfilePage` is the exemplar.

**Q5 — Is the database logic well connected?** *Mostly, with a real polymorphic gap.* 77/~87 relational `*_id` columns carry a real `REFERENCES`; delete behaviour is deliberately conservative (75/77 NO ACTION + anonymize-never-delete). The genuine risk is the **polymorphic entity columns** (activity-OR-restaurant): seven columns have no FK and are hard-delete-orphanable (**B1**), and their discriminators are un-CHECKed or absent — `booking_slot_audit` has none at all (**B2**). Secondary: the match hot-path full-scans the catalog per slot (B3), schema.sql is not replay-equivalent to `migrations/` (B4), and filter/tag logic lives in un-indexed blobs (B5/B6).

**Q6 — Is the recommendation logic optimal & based on related DB objects?** *(the question the operator cares most about) — No. It is the weakest system in the codebase and actively ships wrong, sometimes unsafe, matches.* End-to-end tracing (A, enforcement matrix) shows the restriction pipeline is broken at every layer:

- **Preferences/restrictions are not enforced.** The one hard gate (accessibility) is fed a permanently-empty array (**A1** — dead in production); dietary is semantically **inverted** for the values the UI collects (**A2**) and **inert** for allergens (**A3**); fears/exposures (heights, water, crowds) have no data model and no enforcement — not even soft (**A4**); `min_age` is enforced nowhere in matching, only printed in day-of copy (**A7**). Profile needs entered via the onboarding quiz are silently dropped by an `a11y:` prefix mismatch (**A8**).
- **Venue restrictions are NOT checked after booking.** No sweep re-validates an existing `matched_entity_id` against current restrictions — only weather is re-checked (**A5**). `handleEscalate` re-points the match straight from stored ranking with no re-filter. Editing a venue's `accessibility_flags`/`min_age`/`food_type` triggers no re-match and no notification (**A6**).
- **User-level restrictions aren't modelled coherently.** The single `user_cuisine_blocklist` column conflates require-style ("needs vegetarian available") and avoid-style ("no nuts") intents behind one exclusion comparison; the venue side has no relational restriction model at all (S4). This modelling error is the root cause of A2 and A3.

The recommendation *scoring* (taste vectors, theme tags, geo, weather) is competent; the **restriction gating layer around it is the defect.** A's target-architecture sketch (§ end of A) — split the overloaded `food_type` into accessibility-flags / exposures / dietary-capabilities, one correctly-directed requirement model, a hard gate loaded from the profile, min_age enforcement, and a post-booking revalidation trigger — is the fix and should become a design spec.

---

## 3. Master findings table (all 69, severity-sorted)

| ID | Sev | Area | Summary | File:line | Fix |
|----|-----|------|---------|-----------|-----|
| **A1** | P0 | Restrictions | Accessibility hard gate fed permanently-empty array; profile needs are soft-only | `filters.ts:74-78`, `BookingPage.tsx:494`, `app.ts:1136-1146` | M |
| **A2** | P0 | Restrictions | Dietary blocklist inverted for diet-offering values (veg→steakhouse) | `filters.ts:98-105`, `ProfilePage.tsx:655` | M |
| **A3** | P0 | Restrictions | Allergen filter inert — no venue tagged with any allergen | `filters.ts:101`, `antwerp.ts:199-255` | L |
| **A4** | P1 | Restrictions | Fears/exposures (heights, water, crowds) modelled nowhere in matching | `restrictions.ts:82-93`, `app.ts:1146` | L |
| **A5** | P1 | Restrictions | No post-booking restriction revalidation on any sweep (weather only) | `contingency.ts:52-89`, `app.ts:2324-2331` | M |
| **A6** | P1 | Restrictions | Admin venue-flag/min_age/food_type edits trigger no re-match/notify | `partners.ts:423-454` | M |
| **A7** | P1 | Restrictions | `min_age` display-only; matching ignores it | `essentials.ts:56,69,103-105`; absent in `filters.ts` | M |
| **B1** | P1 | Database | 7 polymorphic entity columns have no FK; catalog rows hard-delete-orphanable | `schema.sql:177,187,336-337,948,48,984` | M |
| **B2** | P1 | Database | Polymorphic discriminators un-CHECKed or absent (`booking_slot_audit` has none) | `schema.sql:186,46,944-952` vs `172` | S |
| **C1** | P1 | Architecture | Two services share one physical schema via hand-written SQL, no DAL | `worker/index.ts:6`, `admin.ts:7`; 56+73 SQL sites | L |
| **C2** | P1 | Architecture | Outbox = 3 duplicated pipelines, 2 idempotency conventions; WA dedupe non-atomic | `schema.sql:1383,1717,1332`, `app.ts:1732-1737` | L |
| **F1** | P1 | Quality | No timeout on any external fetch (WA/FCM/Resend/weather/Slack/webhook) | `whatsapp.ts:140`, `push-sender.ts:240,270`, `mailer.ts:162`, `weather.ts:58`, `app.ts:675,1522,1873` | M |
| **A8** | P2 | Restrictions | Quiz writes `a11y:`-prefixed needs; profile writes unprefixed → quiz needs dropped | `quiz.ts:95-99`, `restrictions.ts:80-81` | M |
| **A9** | P2 | Restrictions | False `dietary-matched` chip + mislabelled "profile-level" filter test | `rationale.ts:77-79`, `filters.test.ts:265` | S |
| **B3** | P2 | Database | `handleMatch` full-scans entire catalog per slot per booking; zero indexes | `app.ts:1210-1218,1334`; no `CREATE INDEX` | M |
| **B4** | P2 | Database | schema.sql not replay-equivalent to `migrations/`; drift unguarded | `schema.sql` inline ALTERs; `migrations/` = 3 CREATE TABLE | M |
| **B5** | P2 | Database | `audiences.filter_expr` JSONB drives marketing targeting; opaque/unvalidated | `schema.sql:861` | M |
| **B6** | P2 | Database | Match/filter tag data as un-indexed `TEXT[]`/JSONB (causes B3) | `schema.sql:83-86,105-106` | M |
| **B12** | P2 | Database | Unindexed FK columns on join/scrub paths | `schema.sql:456,698,723,1371,1707-1716,896,197,72,91` | S |
| **C3** | P2 | Architecture | Worker `app.ts` = 3603-LOC god file (HTTP + 10 handlers + helpers) | `app.ts` | L |
| **C4** | P2 | Architecture | Api `admin.ts` = 1702-LOC single router across 8 domains | `admin.ts:28-1638` | M |
| **C5** | P2 | Architecture | No validated env/config; secrets fail late; 110 api / 48 worker `process.env` reads | (no `config.ts`/`env.ts`) | M |
| **C6** | P2 | Architecture | Injectable types (`AppDeps`/`DbQuery`) marooned in god files → upward type imports | `admin.ts:9`…`webhooks.ts:16`, `flowEngine.ts:20` | S |
| **D1** | P2 | Structure | Admin CMS mixed into `components/ui/` (incl. 2 biggest web files) | `components/ui/PartnersTab.tsx`, `GamesTab.tsx` | S |
| **D2** | P2 | Structure | Worker god-file + near-flat root | `services/worker/src/app.ts` | L |
| **D3** | P2 | Structure | `api/src/lib` grab-bag mixes marketing domain + utils | `api/src/lib/marketing-*.ts` | S |
| **F2** | P2 | Quality | `getForecastSafe` "graceful degradation" doesn't cover a hung fetch (needs F1) | `weather.ts:156,58` | S |
| **F4** | P2 | Quality | Dispatch WA/email/push are at-least-once (send-then-mark; crash re-sends) | `app.ts:644-666,773,925` | M |
| **F5** | P2 | Quality | `handleOrchestrate` partner-outreach inserts lack dedupe guard | `app.ts:1760,1775` | S |
| **F6** | P2 | Quality | Email sweep runs one suppression SELECT per row (N+1) | `app.ts:744-751` | S |
| **F9** | P2 | Quality | `PATCH /me` writes 5 profile cols unvalidated; phone bypasses E.164 | `me.ts:216` | S |
| **F11** | P2 | Quality | `PartnersTab` image upload try/finally, no catch → silent failure | `PartnersTab.tsx:240-252` | S |
| **F12** | P2 | Quality | `BookingPage` ~1000-line monolith (2 fetches + 15 useState + submit + render) | `BookingPage.tsx` | L |
| **B7** | P3 | Database | WA/partner `delivery_status` no CHECK; WA poll index predicate mismatch | `schema.sql:819,821,217` | S |
| **B8** | P3 | Database | Two 2026-07-22 migrations use `DO $$` blocks the additive guard rejects | `2026-07-22-booking-audience.sql:15`, `-flow-audience-occasion.sql:25` | S |
| **B9** | P3 | Database | `CASCADE` flow→nodes aborts on NO-ACTION grandchildren | `schema.sql:589,1159,610` | S |
| **B10** | P3 | Database | Blanket NO ACTION, zero SET NULL; no intentional delete policy | Table 3 | M |
| **B11** | P3 | Database | `email_events`↔`email_messages` linked by string, not FK | `schema.sql:1404-1405` | S |
| **C7** | P3 | Architecture | `packages/shared` reads ambient `process.env` | `alerting.ts:41,66,73`, `test-mode.ts:34` | S |
| **C8** | P3 | Architecture | Persisted row shapes re-typed inline at every SQL site | `app.ts:564,1950,1996` (+56 sites) | M |
| **D4** | P3 | Structure | 48 e2e specs flat in `apps/web/e2e/` | `apps/web/e2e/` | S |
| **D5** | P3 | Structure | Inconsistent worker file naming (camelCase vs kebab) | `flowEngine.ts` vs `push-sender.ts` | S |
| **D6** | P3 | Structure | Worker `__tests__/` (31 files) flat, doesn't mirror source | `worker/src/__tests__/` | S |
| **D7** | P3 | Structure | Single-file folders (`auth/`, `i18n/`) — ad hoc | `api/src/auth/`, `web/src/{auth,i18n}/` | S |
| **D8** | P3 | Structure | `web/src/lib` grab-bag (hooks+analytics+api+utils); possible dup `md5`/`hash` | `web/src/lib/` (27) | S |
| **D9** | P3 | Structure | `web/src/routes/` holds route *guards*, not routes | `routes/{OnboardingGuard,ProtectedRoute}.tsx` | S |
| **D10** | P3 | Structure | Parallel messaging modules across services with divergent names | worker `mailer.ts` vs api `lib/mailer.ts` | S |
| **D11** | P3 | Structure | Orphan script `gen-vibe-art.mjs` (not in any package.json) — informational | `apps/web/scripts/gen-vibe-art.mjs` | S |
| **E1** | P3 | Dead code | Dead re-export shim, zero importers | `worker/src/matching/__fixtures__/antwerp.ts` | S |
| **E2** | P3 | Dead code | Dead UI barrel, no importer | `apps/web/src/components/ui/index.ts` | S |
| **E3** | P3 | Dead code | Unused deps `cors` + `@types/cors` in worker | `services/worker/package.json` | S |
| **E4** | P3 | Dead code | Unused devDep `@axe-core/playwright` | `apps/web/package.json` | S |
| **E5** | P3 | Dead code | Dead const `CHANNEL_FILTERS` | `MarketingFilterBar.tsx:22` | S |
| **E6** | P3 | Dead code | Orphaned test hook `__resetIdentityTokenCache` | `gcpIdentity.ts:60` | S |
| **E7** | P3 | Dead code | ~5 dead brand/logo SVGs (~347 KB incl. 330 KB gradient) | `apps/web/public/brand/` | S |
| **E8** | P3 | Dead code | 4 dead but regenerable vibe SVGs | `apps/web/public/vibes/{dining,candlelit,cosy,wine}.svg` | S |
| **E9** | P3 | Dead code | 12 over-exported symbols (used only in own file) | various | S |
| **E10** | P3 | Dead code | ~90 over-exported types (no external consumer) | api/worker/web (none in `packages/*`) | S |
| **E11** | P3 | Dead code | Orphaned component `CasMascot` (no renderer) | `Logo.tsx:131` | S |
| **E12** | P3 | Dead code | Redundant root devDep `tsx` | `package.json:31` | S |
| **E13** | P3 | Dead code | `tailwindcss` unlisted dep in `packages/config` | `src/tailwind-preset.cjs:1` | S |
| **E14** | P3 | Dead code | `/quiz` redirect — intentional legacy guard, keep | `App.tsx:221` | S |
| **E15** | P3 | Dead code | 6 zero-reader DB tables (5 `content_*` + `engagement_sessions`) — verify, no drop | `schema.sql:635,661,674,695,719,785` | S |
| **F3** | P3 | Quality | `void enqueue…()` in try/catch — async rejection escapes | `billing.ts:135,193` | S |
| **F7** | P3 | Quality | `handleMatch` loads whole catalog tables per match (fine at current scale) | `app.ts:1212,1330,1341,1059` | M |
| **F8** | P3 | Quality | `handleMatch` per-candidate single-row INSERT loop | `app.ts:1454-1460` | S |
| **F10** | P3 | Quality | `/me/restrictions` + `/me/interests` cast array elements blind | `me.ts:786,823` | S |
| **F13** | P3 | Quality | `BookingPage` taxonomy query `retry:false`, no error state | `BookingPage.tsx:272` | S |
| **F14** | P3 | Quality | `BookingPage` useEffect deps `[taxonomy]` omit `intent`/`themeId` | `BookingPage.tsx:349-357` | S |

*Note: C3 and D2 are the same worker `app.ts` god-file from architecture vs structure angles; F12 overlaps the god-file theme for `BookingPage`. IDs preserved as reported.*

---

## 4. S1–S9 suspect verdicts

| # | Suspect | Verdict | Resolved by |
|---|---------|---------|-------------|
| **S1** | Profile fears/needs only soft, not hard-gated | **CONFIRMED — worse** | A1 (gate is *dead*, not just soft), A4 (fears have no model at all), A8 (quiz needs dropped) |
| **S2** | Dietary semantics inverted | **CONFIRMED** | A2 (inverted for diet-offering), A3 (inert for allergens) |
| **S3** | No post-booking revalidation | **CONFIRMED** | A5 (weather only; escalate re-points with no re-filter), A6 (no partner-edit hook) |
| **S4** | Venue side has no restriction model | **CONFIRMED** | A §target-arch (root of A2/A3/A4), B1 (polymorphic, no FK) |
| **S5** | `min_age` not enforced in matching | **CONFIRMED** | A7 (display-only) |
| **S6** | `restrictions.ts` has zero tests | **PARTIAL** | A9 (filter tests are mislabelled and encode the *wrong* avoid-cuisine model using values the UI never emits); no dedicated coverage audit of the `restrictions.ts` vocab/map was produced — the qualitative gap is confirmed, the literal "zero tests" count was not independently enumerated |
| **S7** | God files | **CONFIRMED** | C3 (worker `app.ts` 3603), C4 (`admin.ts` 1702), D1/D2 (PartnersTab/GamesTab), F12 (BookingPage) |
| **S8** | Taste data JSONB while restrictions relational — inconsistent modelling | **CONFIRMED** | B Table 2 + B5/B6 (blob classification); A adds that the "relational" restriction side is itself half-broken |
| **S9** | `packages/config` has zero tests | **CONFIRMED — benign** | E13/D: `packages/config` holds only brand-tokens CSS + tailwind preset (no testable logic), so zero tests is expected, not a defect |

A1/A2/A3 were independently adversarially verified — all **CONFIRMED**.

---

## 5. Remediation roadmap

Ordered, PR-sized, independently mergeable where possible. Migrations are **operator-applied** and **additive only** (no row deletes, per hard rails).

### Wave 1 — P0 correctness (do first)

The three P0s are entangled with one missing design decision: **the venue-restriction data model** (S4). Split into a blocking spec, the direct fixes that ship *without* the model, and the model-dependent fixes.

| Chunk | What | Closes | Effort | Type / dependency |
|-------|------|--------|--------|-------------------|
| **1.0 — Venue-restriction model spec** | Brainstorm/spec: split overloaded `food_type` into `venue_accessibility_flags` / `venue_exposures` / `venue_dietary_capabilities` + allergen set; corrected user-requirement model (needs_accommodation / avoid_exposure / requires_diet / avoid_allergen); enforcement point (profile→`filterCandidate`); min_age + party-age capture. Output: design doc + migration plan. | — (enables A1/A3/A4/A7) | M | **BRAINSTORM/SPEC cycle** — blocks 1.2/1.3/1.4. Use `superpowers:brainstorming`. |
| **1.1 — Stop the loud mis-send (direct)** | Invert-fix the dietary gate so diet-offering blocklist values no longer *exclude* venues that offer them; gate the `dietary-matched` chip to only fire on a validated match. No migration. | A2 (loud half), A9 | S | **DIRECT FIX** — ships immediately, no model needed. |
| **1.2 — Wire accessibility gate to profile** | Replace dead `accessibilityNeeds: []` (`BookingPage.tsx:494`) with profile-derived needs fed into `filterCandidate`; per-booking override defaults from profile. Backfill `a11y:`-prefixed quiz rows (A8). | A1, A8 | M | **DIRECT + migration** (a11y: backfill). Tagging-completeness policy comes from 1.0. |
| **1.3 — Venue dietary/exposure/allergen model + backfill** | Implement the 1.0 model; admin UI to tag venues; additive migration; backfill. Makes A2's *correct* half (require diet capability) work, gives allergens real data, models fears/exposures. Interim before it lands: A3 surfaces an explicit "can't verify allergens" warning rather than silent pass. | A3, A2 (correct half), A4 | L | Needs 1.0 + **migration**. Largest P0-adjacent chunk. |
| **1.4 — Enforce `min_age` + capture party age** | Enforce `min_age` in `filterCandidate`; add age input (frontend + booking column). | A7 | M | Needs 1.0 + **migration** (age column). |

*Sequencing:* 1.0 first → 1.1 in parallel (independent) → 1.2 → 1.3 → 1.4.

### Wave 2 — P1 integrity / architecture

| Chunk | What | Closes | Effort | Dependency |
|-------|------|--------|--------|------------|
| **2.1 — Post-booking revalidation sweep + partner-edit hook** | New sweep re-runs `filterCandidate` for each active `matched_entity_id` against fresh restrictions/flags; raises a `booking_contingency`-style admin note on mismatch, escalates if unresolvable. Partner PATCH enqueues revalidation for affected bookings. | A5, A6 | M | Needs Wave 1 model (validates against it). |
| **2.2 — External-call timeouts** | Wrap every provider `fetch` with `AbortSignal.timeout(ms)` (or global undici dispatcher). Fixes the sweep-hang. | F1, F2 | M | Independent — can start now. |
| **2.3 — Outbox unification** | One `dedupe_key UNIQUE` convention (add to `whatsapp_messages`/`partner_messages`, backfill from `booking_id:step_key`, replace `NOT EXISTS` with `ON CONFLICT`); one `Outbox` port + `Transport` adapter + generic dispatch loop. Closes the WA double-send race; add `delivery_status` CHECK. Fold in F4 (provider idempotency key) and F5 (orchestrate guard). | C2, B7, F4, F5 | L | **Migration** (dedupe_key + CHECK). Do alongside worker `dispatch/*` split (3.1). |
| **2.4 — FK/discriminator hardening** | Add CHECK constraints to `match_candidates.slot_type` / `user_experience_history.entity_type`; add a discriminator to `booking_slot_audit`; add app-level or trigger guards for polymorphic orphan risk; add `partners` FK on `user_experience_history.partner_id`. | B1, B2 | M | **Migration** (additive constraints). |
| **2.5 — Data-access layer** | Typed repository/query module both services consume, returning shared DB-row types; make schema changes go through it. Reconcile schema.sql↔migrations replay parity. | C1, C8, B4 | L | Large; can trail 2.1–2.4. Reduces future drift. |

### Wave 3 — P2 / P3 cleanups

| Chunk | What | Closes | Effort |
|-------|------|--------|--------|
| **3.1 — Worker `app.ts` split** | Extract `deps.ts` (unblocks C6) → `dispatch/*` (host for 2.3) → `sweeps/*` → thin `createApp`; group `messaging/`, move `gameMatcher` (git mv). ~12 independent PRs. | C3, D2, C6, D5, D6 | L |
| **3.2 — Api `admin.ts` split** | 7 domain sub-routers behind unchanged `adminRouter(deps)`. | C4 | M |
| **3.3 — Web admin out of `ui/` + folder moves** | git mv admin tabs to `components/admin/*`; `api/src/lib/marketing/`; e2e grouping; guards rename; single-file-folder cleanup. | D1, D3, D4, D7, D8, D9 | S–M |
| **3.4 — Validated config** | One `config.ts` per service, `z.parse(process.env)` at boot, injected via deps; lint-ban `process.env` elsewhere; pass alert config into shared. | C5, C7 | M |
| **3.5 — DB perf/hygiene** | Add pre-filter WHERE (active/city) + indexes to match hot path; GIN indexes on tag arrays; index FK join/scrub columns; validate `filter_expr` shape; SET NULL policy; fix `DO $$` migrations. | B3, B6, B12, B5, B10, B8, B9, B11 | M |
| **3.6 — Quality fixes** | Validate `PATCH /me`; add catch to PartnersTab upload; decompose `BookingPage` toward `ProfilePage` pattern; email-sweep suppression batch; `.catch()` on fire-and-forget; misc N+1/deps. | F9, F11, F12, F6, F3, F7, F8, F10, F13, F14 | M |
| **3.7 — Dead-code sweep** | Delete-safe items (E1–E5, E7); deprecate-after-verify (E6, E8, E11, E12); add missing deps (E13); over-export cleanup optional. DB zero-reader tables (E15) — operator verifies, **no drop**. | E1–E13 | S |

---

## 6. Completeness check

**All six questions map to ≥1 finding:** Q1→E1–E15; Q2→D1–D11; Q3→C1–C8; Q4→F1–F14; Q5→B1–B12; Q6→A1–A9. ✔

**All S1–S9 have a verdict:** S1–S5 CONFIRMED, S6 PARTIAL, S7/S8 CONFIRMED, S9 CONFIRMED-benign. ✔

**Honest gaps in what the review covered:**
- **No Postgres was executed** (B, C static-only). B4's per-column prod-drift and the schema↔migrations replay parity need a live `RUN_DB_TESTS=1` double-apply to confirm (existing project gotcha) — flagged, not asserted.
- **`madge` could not run** on this Windows host; the "no import cycles" conclusion (C §4) is from targeted back-edge greps, not a full graph walk — sufficient to rule out likely cycle sites, not exhaustive.
- **S6 not fully closed:** the review confirmed the restriction *tests are misleading* (A9) but did not produce a dedicated test-coverage audit enumerating tests on `packages/shared/src/restrictions.ts` itself.
- **No runtime/perf profiling:** B3/B6/F7 scale claims are reasoned from query shape, not measured — "fine at current catalog size" is a judgment, not a benchmark.
- **`knip` ran without config** (E), so type-over-export (E10, ~90) is over-reported; each was hand-triaged but the type list wasn't individually enumerated.
- **Frontend review was lighter-touch** (F charter) — 27 pages were not each audited; findings concentrate on `BookingPage`/`ProfilePage`/`PartnersTab`.
