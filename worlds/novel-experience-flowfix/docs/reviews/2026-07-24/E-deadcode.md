# E — Dead / Unneeded Code Review

**Repo:** `novel-experience-flowfix` · branch `docs/claude-md-2026-07-24`
**Date:** 2026-07-24 · **Scope:** apps/web, services/api, services/worker, packages/*, infra
**Mode:** READ-ONLY. Nothing edited or deleted. Triaged candidates only.
**Tooling:** `knip@5` (via npx — `pnpm dlx` bin-resolution is broken on this Windows box) run from repo root with NO knip config, plus manual grep verification. No knip config exists, so knip over-reports script/CLI/service-worker entrypoints; every item below was hand-verified.

---

## Executive summary

- Codebase is **remarkably clean**: **zero** TODO/FIXME/HACK/XXX markers in any TS/JS source; **no** `if (false)` branches, commented-out route mounts, or dead imports; the three >30-line comment blocks are all legit JSDoc file headers.
- **Delete-safe now (high confidence):** a dead re-export shim (`worker …/__fixtures__/antwerp.ts`), a zero-importer UI barrel (`apps/web …/components/ui/index.ts`), 3 unused deps (`cors` + `@types/cors` in worker, `@axe-core/playwright` in web), one dead const (`CHANNEL_FILTERS`), and ~9 dead SVG assets (incl. a 330 KB `novel-logo-gradient.svg`).
- **Removed-feature checks all came back CLEAN:** `/quiz` is only a `<Navigate>` redirect (no dead quiz components); the removed WhatsApp-surprises toggle left **no** dead flag gate — `whatsapp_enabled` is still a live consent column read by the worker.
- **Big false-positive buckets:** 27 k6 load-test scripts (DoD-required, run manually / CI `stress.yml`), operator ops scripts (`stripe-setup.ts`, `venue-image-pipeline.ts`), the FCM service worker (`firebase-messaging-sw.js`, registered in `push.ts`), the vibe-art generator, and `paperclip/*` agent tooling.
- **Cosmetic over-export (P3, not dead code):** 12 exported symbols + 90 exported types are consumed only inside their own file — safe to drop the `export`, but the code lives.
- **Deprecate-after-verify:** **6 zero-reader DB tables** — 5 are an unfinished `content_*` engine never wired to persistence, plus a schema-only `engagement_sessions` (operator approval required per hard rails, NO drop proposed); also `CasMascot` orphaned component, redundant root `tsx` devDep, 4 regenerable dead vibe SVGs. Note DDL drift: `schema.sql` baseline + a separate `migrations/` dir.
- Meme/stock/doodle onboarding variants: **all three reachable & verified** — and none live under `public/` (memes+stock are remote GCS WebP; doodle is inline SVG), so no meme asset can be a local dead file.

---

## Delete-safe now (high confidence)

| ID | Item | Evidence | Confidence |
|----|------|----------|------------|
| **E1** | **Dead re-export shim** `services/worker/src/matching/__fixtures__/antwerp.ts` (10 lines) | Pure `export { … } from "@novel/db"` re-export. **Zero importers** — worker tests import `@novel/db/fixtures/antwerp` directly (`score.test.ts:15`, `filters.test.ts:4`). Superseded duplicate. | High |
| **E2** | **Dead UI barrel** `apps/web/src/components/ui/index.ts` | Re-exports Button/Pill/Chip/etc. **No file imports the barrel path** (`from ".../ui"` → 0 hits); components are imported directly per-file. No `import.meta.glob` consumes it. | High |
| **E3** | **Unused deps** `cors` + `@types/cors` in `services/worker/package.json` | No `cors` reference anywhere in `services/worker/src`. (api DOES use cors in `app.ts` — worker does not.) | High |
| **E4** | **Unused devDep** `@axe-core/playwright` in `apps/web/package.json` | The a11y e2e (`e2e/a11y.spec.ts`) injects raw `axe-core/axe.min.js` via `require.resolve` — never imports `@axe-core/playwright` (`AxeBuilder` → 0 hits). | High |
| **E5** | **Dead const** `CHANNEL_FILTERS` `apps/web/src/components/admin/marketing/MarketingFilterBar.tsx:22` | Only the definition line exists; no other reference in repo, no import. Fully orphaned. | High |
| **E7** | **Dead brand/logo assets** under `apps/web/public/brand/` (5 files, ~347 KB) | `novel-logo-gradient.svg` (**330 KB**), `novel-wordmark.svg` (wordmark is inlined as `WORDMARK_PATHS` in Logo.tsx), `Logo-full-bright-orange.svg`, `Logo-full-fresh white.svg`, `Logo-full-soft black.svg` — each only appears in a Logo.tsx doc-comment; no URL/import/CSS/manifest reference. | High |

**Notes on E5/E6:** these are single-symbol removals. `CHANNEL_FILTERS` (E5) is fully dead. `__resetIdentityTokenCache` (E6, `services/api/src/lib/gcpIdentity.ts:60`) is an orphaned test-reset hook — no test imports it; safe to remove, but harmless if kept (P3). Listed under deprecate-after-verify as a judgment call.

---

## Deprecate-after-verify (needs a verification window / operator sign-off)

| ID | Item | Why not delete-now | Action |
|----|------|--------------------|--------|
| **E6** | Orphaned test hook `__resetIdentityTokenCache` (`services/api/src/lib/gcpIdentity.ts:60`) | Deliberate test seam pattern; may be intended for a not-yet-written test. | Confirm no upcoming test needs it, then de-export/remove. |
| **E8** | 4 dead vibe SVGs `apps/web/public/vibes/{dining,candlelit,cosy,wine}.svg` | Generator `apps/web/scripts/gen-vibe-art.mjs` emits 11 vibe SVGs; only 7 are wired (`GenreFanCarousel.tsx:11-12` fixed `ART` array). Dead at runtime but **regenerable** — decide whether to trim the generator's output list too. | Trim generator list + delete, or leave as generator artifacts. |
| **E11** | Orphaned component `CasMascot` (`apps/web/src/components/ui/Logo.tsx:131`) | Exported React component, **no renderer / no import**. Comment says "standalone Cas artwork for reveal screens, onboarding" — may be recently-added-not-yet-wired rather than truly dead. | Verify it isn't pending wiring; if abandoned, remove. |
| **E12** | Redundant root devDep `tsx` (`package.json:31`) | `api`, `worker`, and `db` each declare their own `tsx`; no root-level script or husky hook uses it. Redundant, but removal relies on pnpm hoisting behavior. | Confirm no root script needs it, then drop. |
| **E14** | `/quiz` redirect (`apps/web/src/App.tsx:221`) | **Intentional** legacy-URL guard (`<Route path="/quiz" element={<Navigate to="/profile" replace />} />`); old page removed 2026-07-07. NOT dead — a deliberate redirect. Listed only as an eventual cleanup once inbound `/quiz` traffic is confirmed zero. | Keep for now; remove after analytics show no `/quiz` hits. |
| **E15** | **DB zero-reader tables/columns** — see §DB below | Per project hard rails, dropping any DB object is **operator-approval-only**. No DROP proposed. | Operator verifies before any deprecation. |

---

## False positives (tools flagged — actually used; do NOT chase)

| Flagged | Reality |
|---------|---------|
| **27 k6 scripts** `services/api/k6/*.js` (knip: "unused files") | DoD-required load-test suite (CLAUDE.md §quality gates). Run by the `k6` CLI, not imported. CI `.github/workflows/stress.yml` currently auto-runs only `template.js` (public endpoints); the rest run manually before prod merge. Keep all. |
| `services/api/src/scripts/stripe-setup.ts` | Operator ops script, run via `npx tsx …/stripe-setup.ts` (CLAUDE.md:1065-1071; H5/G4 Stripe work). Entrypoint, not imported. |
| `services/api/src/scripts/venue-image-pipeline.ts` | Photo-swap ops pipeline (CLAUDE.md:55). Manual entrypoint. |
| `apps/web/public/firebase-messaging-sw.js` | **Critical — keep.** FCM service worker, registered by URL in `apps/web/src/lib/push.ts:21,76` (`navigator.serviceWorker.register`). Deleting breaks web push. |
| `apps/web/scripts/gen-vibe-art.mjs` | Build-time SVG generator (produces `public/vibes/*`). CLI script, not imported. |
| `paperclip/ceo.mjs`, `paperclip/set-token.mjs` | Paperclip agent orchestration tooling (CEO heartbeat driver, PRD §19). Not product code — out of scope. |
| `whatsapp_enabled` column / `whatsappEnabled` | **NOT dead.** Only the playful WhatsApp-**surprises toggle** was removed (spec H1). `whatsapp_enabled` remains the live per-user consent gate: written in `me.ts` + `bookings.ts`, read by the worker before any WhatsApp send. |
| "Duplicate exports" `CategoryCreate` / `FoodTypeCreate` (= `TaxonCreate`) `packages/shared/src/schemas.ts:946,948` | Intentional semantic aliases (Category & FoodType are Taxa). Both imported by `services/api/src/routes/taxa.ts`. Not dead. |
| Per-workspace `tsx` (api/worker/db) | Actively used by each package's `dev`/`start`/`eval`/`seed`/`migrate` scripts. (Only the *root* `tsx` is redundant — E12.) |
| `ratingBonus` also appearing in `match-weights.ts` / `content-engine.ts` | Those are an object **property key** named `ratingBonus`, unrelated to the exported function in `match-score.ts`. |

---

## Over-export smell (P3 — cosmetic, code is NOT dead)

These are exported but consumed **only inside their own file** (no cross-file importer). Safe to drop the `export` keyword; the code stays. Very low priority. **E9** (symbols) and **E10** (types).

**E9 — 12 symbols used internally / over-exported:**
`FcmSendError` (push-sender.ts, thrown internally), `MAGENTA` (doodleScenes.tsx, 29 internal refs), `AXIS_KEYS` (AxisSliders.tsx), `DATE_RULES_BYPASS_KEY` (app-settings.ts), `E2E_BOOKING_EVENT` (e2e.ts — part of the signed-in e2e seam; keep), `ratingBonus` (match-score.ts:66→105), `createCaptureMailer` (mailer.ts:109→217), `normalizeWaPhone` (webhooks.ts:128→309), `PARTNER_TOKEN_TTL_MS` (partnerToken.ts:12→25), `nodesHaveTokenIssues` (GamesTab.tsx:428→681), `THEME_ART` (themeArt.ts:7→18), `RATIONALE_TAGS` (rationale.ts:13→23).

**E10 — ~90 exported types with no external consumer** (knip "Unused exported types"). All are in `services/api`, `services/worker`, and `apps/web` — **none in `packages/*`**, so none are part of a published package's public API. Removing `export` (or leaving them) has zero runtime impact. Recommend leaving unless a lint rule enforces it; knip without config over-reports type-only exports, so spot-verify any before touching. Not enumerated here — see `knip` "Unused exported types (90)".

---

## Other minor findings

| ID | Item | Severity | Note |
|----|------|----------|------|
| **E13** | `tailwindcss` unlisted dependency in `packages/config` (`src/tailwind-preset.cjs:1`) | P3 hygiene | `@novel/config` has empty `dependencies`; the preset requires `tailwindcss` but doesn't declare it (works via hoist from `apps/web`). Add as a `peerDependency`. Not dead code. |

---

## TODO / FIXME inventory

**None.** Ripgrep for `\b(TODO|FIXME|HACK|XXX)\b` across all `*.{ts,tsx,js,jsx,mjs,cjs,sql}` (flowfix root, gitignored dirs excluded) returned **zero** genuine markers. The only near-hit is a test placeholder string `"GIFT-XXXX-XXXX"` in `services/api/src/__tests__/vouchers.test.ts:128` (not a real marker). Nothing to inventory.

---

## Commented-out blocks > 30 lines

**None dead.** Three files have leading comment blocks >30 lines, all legitimate JSDoc/module headers (not commented-out code):
- `apps/web/src/lib/md5.ts:1-37` — vendored MD5 attribution header (file IS used: `hash.ts` imports `md5Hex`).
- `services/worker/src/push-sender.ts:1-35` — module doc header.
- `packages/shared/src/messaging-policy.ts:1-35` — messaging-governance doc header.

---

## DB tables / columns — zero-reader candidates (REVIEW ONLY)

> **Hard rail:** dropping any DB object is operator-approval-only. Nothing below proposes a DROP — these are **review candidates only, verify before deprecating.** `services/api/src/db/schema.sql` (61 `CREATE TABLE`) is the canonical baseline; incremental prod changes live in `services/api/src/db/migrations/` (15 dated files, applied via `packages/db/src/sync/`).

**Source-of-truth drift (worth noting):** the DDL is split — `schema.sql` (canonical, all 61 tables) **plus** `services/api/src/db/migrations/*.sql` (15 incremental files, 2026-07-12 → 2026-07-23). The zero-reader tables below appear in `schema.sql` only and in **no** migration, i.e. they were baked into the baseline and never touched again.

### Zero-reader / zero-writer tables — 6 (no INSERT/SELECT/UPDATE/DELETE/FROM/JOIN anywhere in app code, no seed, no test, no migration)

| Table | schema.sql | Only other mention | Assessment |
|-------|-----------|--------------------|------------|
| `engagement_sessions` | `:785` (+ index `:800`) | none | Schema-only; no reader/writer at all. |
| `content_item` | `:635` | `packages/shared/src/content-engine.ts:158,501` (docstring + error string) | Part of unfinished content-engine. |
| `content_rule_set` | `:661` | `content-engine.ts:145` (comment) | ″ |
| `content_predicate` | `:674` | `content-engine.ts:137,145` (comments) | ″ |
| `content_delivery` | `:695` | `content-engine.ts:24` (comment) | ″ |
| `content_feedback` | `:719` | `content-engine.ts:546` (comment) | ″ |

**Root cause — unfinished feature:** the `content_*` family (5 tables) belongs to a content-engine that was never wired to persistence. `packages/shared/src/content-engine.ts` is a pure-logic module operating on in-memory objects passed as arguments; it names these tables only in comments/docstrings — **no loader or persistence layer was ever built.** `engagement_sessions` is a lone schema-only table with no code touching it at all. All 6 are **deprecate-after-verify (E15)** — operator confirms no external/analytics/manual reader before any deprecation.

### NOT dead — write-only audit tables (real INSERT, no reader; expected for audit logs)
- `booking_slot_audit` — INSERT at `services/api/src/routes/admin.ts:1219,1279`.
- `admin_impersonation_log` — INSERT at `services/api/src/routes/admin-impersonation.ts:31`.

### Active tables — 55 (genuine runtime DML; not listed individually)
All remaining tables have real readers/writers in `services/api`, `services/worker`, or seed/test paths. No seed/migration/test-only "phantom" tables were found beyond the 6 above.
