# Big Code Review — Plan (2026-07-24)

**Goal:** Full-codebase review of the Novel Experience monorepo answering six questions: (1) unneeded code, (2) folder structure, (3) architecture, (4) code quality, (5) database relational integrity, (6) recommendation logic vs preferences/restrictions — with a severity-ranked findings report and a PR-sized remediation roadmap.

**Repo:** pnpm + Turborepo monorepo — `apps/web` (Vite/React), `services/api` (Express/Zod), `services/worker` (matching + sweeps), `packages/shared|db|scheduling|config`, `infra` (Terraform).

**Method:** One workstream per question, executed by a dedicated subagent with a written charter (keeps main context lean). Every HIGH-severity finding gets an adversarial verify pass (a second agent tries to refute it with code evidence) before it lands in the report. Findings land in `docs/reviews/2026-07-24/` — one file per workstream + a synthesized `REVIEW.md`.

**Severity scheme:** `P0` = user-facing correctness/safety bug (e.g. a vegetarian matched to a steakhouse) · `P1` = data-integrity or architecture risk that will cause P0s later · `P2` = maintainability/cost · `P3` = cosmetic.

---

## Pre-seeded findings (from reconnaissance, to be verified — not assumed)

The recon pass already surfaced concrete suspects. The review starts from these instead of a cold sweep:

| # | Suspect | Where | Likely severity |
|---|---------|-------|-----------------|
| S1 | Profile fears/physical needs (`user_restrictions`) are only a **soft** rationale signal in matching, not a hard gate — comment at `services/worker/src/app.ts:1136-1139` says so explicitly ("catalog is not broadly flag-tagged yet"). A user with a heights fear in their profile can be matched to a climbing activity if they didn't re-enter it on the booking form. | `app.ts:1144-1146`, `matching/filters.ts` | **P0** |
| S2 | Dietary semantics may be inverted: `user_cuisine_blocklist` stores `vegetarian/vegan` as *blocked food types*, and `filterCandidate` excludes restaurants whose `food_types` **contain** the blocked value. For accommodation-style diets that logic is backwards — "vegetarian" should REQUIRE the venue to offer vegetarian food, not exclude venues that list it. | `packages/shared/src/restrictions.ts`, `matching/filters.ts:98-105` | **P0** (verify with real data semantics first) |
| S3 | **No post-booking revalidation of restrictions.** `handleContingency` re-checks weather only. Nothing re-runs restriction gates when (a) a user edits preferences after matching, or (b) a partner changes `accessibility_flags` / `min_age` / food types after a booking exists. This is exactly the flow the operator expects to exist. | `app.ts:3299`, `matching/contingency.ts` | **P0/P1** |
| S4 | **Partner/venue side has no restriction model.** `partners` carries zero restriction columns; venues only have `accessibility_flags TEXT[]` + `min_age`. There is no relational "this venue cannot accommodate X" table mirroring `user_restrictions`. | `services/api/src/db/schema.sql` (L57, L70, L89) | **P1** |
| S5 | Venue `min_age` is never enforced in matching — only surfaced in the T-24h message copy. | `dayof/essentials.ts:101-106` | **P1** |
| S6 | `packages/shared/src/restrictions.ts` (the restriction vocabulary + `RESTRICTION_TO_VENUE_FLAG` map) has **zero tests**. No test asserts profile fears are/aren't enforced; no min_age test; no post-booking revalidation test. | `packages/shared/__tests__/` | **P1** |
| S7 | God files: `services/worker/src/app.ts` (3603 LOC, ~15 handlers), `apps/web/src/components/ui/PartnersTab.tsx` (1871), `services/api/src/routes/admin.ts` (1702), `GamesTab.tsx` (1527), `AdminPage.tsx` (1394), `me.ts` (1342). | — | **P2** |
| S8 | Taste/preference data is JSONB/array blobs (`category_vector JSONB`, `preferred_theme_tags TEXT[]`) while restrictions are relational — inconsistent modeling; blobs can't be FK-validated or joined. | `schema.sql` L19-28 | **P2** |
| S9 | `packages/config` has zero tests. | — | **P3** |

---

## Workstream A — Restrictions & recommendation correctness (question 6) — **run first**

The highest business risk: a mismatch here reaches a real customer at a real venue.

**Charter:**
1. **Trace the full data path** for each restriction class, end to end: onboarding/profile input → table (`user_restrictions`, `user_cuisine_blocklist`, `bookings.accessibility_needs`) → `handleMatch` load (`app.ts:1108-1154`) → `filterCandidate` hard gates vs `scoreMatch` soft signals → `match_candidates.excluded_reason` → T-24h essentials copy. Produce a table: *restriction class × where enforced (hard/soft/not) × where merely displayed*.
2. **Verify S1:** write a failing-style repro — user with profile-level fear, booking form without it, venue with the conflicting flag — does `filterCandidate` pass it? Document the exact gate that should have fired.
3. **Verify S2:** determine the intended semantics of `user_cuisine_blocklist` values (blocklist "won't eat X" vs requirement "needs X available") by reading `restrictions.ts` vocab, onboarding UI copy (`apps/web/src/pages` onboarding/profile), and seed data (`packages/db/src/seed`). Then check `filters.ts:98-105` implements those semantics. Check `restaurant_has_food_type` weights are actually consulted.
4. **Verify S3:** enumerate every worker sweep pass (`app.ts` handlers + Cloud Scheduler jobs in `infra/main.tf`) and confirm none revalidates existing `booking_slots.matched_entity_id` against current restrictions. Specify where a revalidation pass would slot in (the contingency sweep is the natural host).
5. **Verify S4/S5:** confirm the venue-side restriction model gap and the min_age non-enforcement; sketch the minimal relational fix (e.g. `venue_restrictions(entity_type, entity_id, restriction)` mirroring `user_restrictions`, populated from admin UI, consumed as a hard gate + post-booking recheck trigger on partner edit).
6. **Admin edit hooks:** find where partners/admin edit venue flags (`routes/admin.ts`, `PartnersTab.tsx`) and confirm whether any edit triggers downstream re-matching or notification. Expected: none → document the missing hook.

**Deliverable:** `docs/reviews/2026-07-24/A-restrictions.md` — enforcement matrix, verified findings with repro evidence, and a proposed target architecture (relational model + enforcement points + revalidation trigger) ready to become its own design spec.

## Workstream B — Database relational integrity (question 5)

**Charter (against `services/api/src/db/schema.sql`, 65 tables, + `migrations/`):**
1. FK audit: every `*_id` column — does it carry a real `REFERENCES`? List orphan-risk columns (e.g. `booking_slots.matched_entity_id` is polymorphic activity-or-restaurant with no FK — verify and assess).
2. JSONB/array audit: for each blob column (`category_vector`, `axis_scores`, `breakdown`, `dayof_plan`, `filter_expr`, `value`), is it read-only telemetry (fine) or queried/joined logic data (should be relational)?
3. Cascade/delete behavior: what happens to bookings, match_candidates, whatsapp/email/push outbox rows when a user or partner is deleted?
4. Index audit vs the hot queries in `handleMatch` and the sweep SQL (the per-slot full-table loads of `activities`/`restaurants` — measure whether that scales past a few hundred venues).
5. Migration hygiene: schema.sql vs migrations replay parity (RUN_DB_TESTS=1 double-apply on throwaway PG — existing memory gotcha), naming/ordering conventions.

**Deliverable:** `docs/reviews/2026-07-24/B-database.md` — FK/blob/cascade/index tables + verified findings.

## Workstream C — Architecture (question 3)

**Charter:**
1. Boundary map: what does each package own; where do boundaries leak (e.g. worker SQL inline in `app.ts` vs api's db layer; duplicated types between shared and services).
2. God-file decomposition proposals for the S7 list — concrete split plans (per-handler modules for worker `app.ts`; admin route split by resource), each sized as an independent PR.
3. Outbox/dispatch pattern review: push/email/WhatsApp share the dedupe-key outbox idea — is it one abstraction or three copies?
4. Dependency direction: import graph (madge or equivalent) — cycles, web importing server-only code, shared importing downward.
5. Config/env handling: how env vars flow (deploy.yml secrets → boot-time resolution) — single pattern or ad hoc per service?

**Deliverable:** `docs/reviews/2026-07-24/C-architecture.md` — boundary map + ranked refactor proposals with effort estimates.

## Workstream D — Folder structure (question 2)

**Charter:** Evaluate against "files that change together live together":
1. `apps/web/src/components/ui/` holds 89 files including 1500+ LOC admin tabs — should admin be its own feature folder (`features/admin/`)?
2. `services/worker/src` is flat at the top (app.ts + 8 root modules) with only `matching/` and `dayof/` foldered — propose the target tree.
3. `services/api/src/lib` (26 files) — grab-bag check: which belong in routes/domain modules?
4. e2e specs (48) organization vs page structure.
5. Verify `package.json` script targets exist (`scripts/*.mjs`: run-full-journey, check-bundle-budget, check-i18n).

**Deliverable:** `docs/reviews/2026-07-24/D-structure.md` — current vs proposed tree, move list (mechanical, git-mv-able).

## Workstream E — Unneeded code (question 1)

**Charter:**
1. Run `knip` (or `ts-prune` + `depcheck` fallback) across the workspace — unused exports, files, and dependencies. Triage output by hand: monorepos produce false positives (worker script entrypoints, e2e helpers, Vite magic imports).
2. Unused assets sweep: `apps/web/public` files never referenced (there are 25 onboarding meme WebPs + stock/doodle variants — confirm all three variants are still reachable via `?variant=`).
3. Dead flags/branches: grep for feature-flag style conditionals whose flag is now constant (e.g. removed WhatsApp-surprises toggle remnants, old `whatsapp_enabled` gates).
4. Unused DB tables/columns: cross-reference the 65 tables against actual query sites — flag tables with zero readers (candidates, NOT delete actions; any drop needs operator approval per hard rail).
5. Commented-out blocks > 30 lines; TODO/FIXME inventory with age.

**Deliverable:** `docs/reviews/2026-07-24/E-deadcode.md` — delete list (safe now) vs deprecate list (needs verification window), each with evidence.

## Workstream F — Code quality (question 4)

Targeted at hotspots, not a whole-repo lint (CI already runs lint/tsc):

**Charter:**
1. Deep-read the 6 god files (S7) + `matching/*.ts` for: duplicated logic, error-handling gaps (swallowed catches, missing timeouts on external calls — Meta/Stripe/Maps/FCM), `any`/type-assertion density, N+1 query patterns.
2. Zod coverage: every route input validated? Every external API response parsed or trusted blind?
3. Concurrency/idempotency in worker sweeps: dedupe keys, transaction boundaries (H1 made day-of transactional — verify the pattern is applied uniformly across the other sweeps).
4. Frontend: state-management consistency across the 27 pages, i18n coverage (check-i18n exists — are admin surfaces exempt on purpose?).

**Deliverable:** `docs/reviews/2026-07-24/F-quality.md` — findings with `file:line` + failure scenario each.

---

## Execution order & phases

| Phase | What | Why this order |
|-------|------|----------------|
| 0 | Baseline: confirm `turbo build/test` green on `develop`; install knip/madge dev-side only | Findings must be attributable to code, not a broken baseline |
| 1 | **Workstream A** (restrictions) + adversarial verify of its P0s | Highest business risk; its outcome likely spawns a design spec + migration |
| 2 | Workstreams B + E in parallel (both are mechanical/data-driven) | B feeds A's target architecture; E is independent |
| 3 | Workstreams C + D in parallel | C consumes B's schema findings; D is cheap |
| 4 | Workstream F | Targets are known by now (hotspots confirmed by C) |
| 5 | Synthesis → `docs/reviews/2026-07-24/REVIEW.md`: all findings deduped, severity-ranked, mapped to a remediation roadmap of PR-sized chunks (each ≤ 1 day, independently mergeable, ordered P0 → P3) | One document the operator can act on |

**Estimated shape of the remediation roadmap** (to be confirmed by the review itself):
1. P0 fixes: restriction hard-gate + dietary semantics + tests (Workstream A outputs) — likely 2-3 PRs incl. one migration.
2. P1: venue restriction model + post-booking revalidation sweep + partner-edit hook — a brainstorm/spec cycle first (this is a feature, not a fix).
3. P2/P3: decompositions and cleanups, batched behind the correctness work.

## Rules of engagement

- **Read-only review.** No fixes during the review itself — findings first, remediation as separate approved PRs. (Exception: a one-line test proving a P0 may be written to `docs/reviews/` as evidence, not committed to src.)
- Every finding needs `file:line` + a concrete failure scenario. "Could be cleaner" without a consequence is not a finding.
- HIGH/P0 findings must survive an adversarial verify (second agent, prompted to refute) before entering REVIEW.md.
- All subagent output stays in `docs/reviews/2026-07-24/` files; main session context holds conclusions only.
- Hard rails apply throughout: no pushes without per-push OK, no merges, no row deletion, no email.

## Verification of the review itself

- Completeness check at synthesis: every one of the 6 operator questions must map to ≥ 1 workstream deliverable section; every pre-seeded suspect S1-S9 must have a verdict (confirmed / refuted / needs-data).
- Spot-audit: operator picks any 2 findings; we re-demonstrate the evidence live.
