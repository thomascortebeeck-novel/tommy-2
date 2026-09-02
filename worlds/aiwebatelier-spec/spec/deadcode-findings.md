# Dead Code Audit — aiwebatelier monorepo

Repo audited (read-only): `C:/Users/ThomasCortebeeck/aiwebatelier-deadcode`
Date: 2026-05-27

## Tooling

- **Command that produced results:** `npx --yes knip@latest --no-progress` run from the worktree root. Ran clean zero-config (no `--no-config-hints` / ts-prune fallback needed). knip auto-detected all 6 workspaces (admin, agency-site, local-worker, @atelier/db, @atelier/shared, skills/atelier-design-system).
- **Config caveats:**
  - No `knip.json`, no `noUnusedLocals` in tsconfig — knip was the only signal.
  - knip emitted "Configuration hints" suggesting per-workspace config; ignored (zero-config output is sufficient and the hints are about suppressing the same findings).
  - **Major false-positive source:** knip's zero-config does NOT parse `apps/admin/next.config.mjs`'s `serverExternalPackages` array or the webpack `externals` regex list. Several deps it flagged as "unused" are actually referenced there defensively. Every candidate below was re-verified with ripgrep across the whole repo (excluding `node_modules`, `dist`, `pnpm-lock.yaml`).
  - Entrypoints excluded from "dead" by design: Next.js app-router files, `middleware.ts`, `instrumentation.ts`, `next.config.mjs`, the worker's `src/index.ts`, drizzle schema/migrations, `*.test.ts`, operator CLI scripts documented in READMEs / package.json.

## Findings

### HIGH confidence (safe to delete)

#### Unused files (orphaned — zero importers anywhere)

- `apps/admin/app/dashboard/components/FailedJobs.tsx` — orphaned dashboard component — the live dashboard is the route group `app/(admin)/dashboard/` which has its own `FailedJobsPanel`/`RetryButton`. `app/dashboard/` has **no `page.tsx`**, so it is not a route, and nothing imports these. — risk: none.
- `apps/admin/app/dashboard/components/RetryButton.tsx` — same as above; sibling of the orphaned `FailedJobs.tsx`, not the live `(admin)/dashboard/components/RetryButton.tsx`. — risk: none.
- `apps/admin/app/(admin)/approval/ResearchPreview.tsx` — exported async server component `ResearchPreview`; `approval/page.tsx` imports only `ApprovalTable`. No importer, no dynamic ref. — risk: none.
- `apps/admin/lib/psi.ts` — PageSpeed Insights wrapper; PSI now runs only in `apps/local-worker` (`src/lib/psi.ts`, which IS used by worker `research.ts`/`deploy.ts`). The admin copy has zero importers. — risk: none (orphaned duplicate).
- `apps/admin/lib/generated-sites-fs.ts` — exports `ensureProjectDir`/`cleanProjectDir`/`resetProjectDir`; generation moved to the worker (`local-worker/src/lib/generated-sites-fs.ts` is the live one, used by `generation.ts`). The admin copy has zero importers in admin. — risk: none (orphaned duplicate).

#### Dead internal symbols / unused exports (file is live, the symbol is not)

- `apps/local-worker/src/research.ts:179` — `runResearchWorker` — "legacy one-shot helper" per its own comment; zero references (not even its own tests; `index.ts` uses `processResearchJob` instead). NOTE: the *admin* twin `apps/admin/workers/research.ts:116` `runResearchWorker` is NOT dead — it's used by `scripts/probe/research.ts` + `workers/research.test.ts`. Only the worker copy is dead. — risk: low.
- `apps/admin/lib/cloudflare.ts` — `getPagesProject` (L73), `createPagesProject` (L98), `deployToPages` (L135) — admin's CF deploy path is superseded by the worker (`local-worker/src/lib/cloudflare.ts`). Only `deletePagesProject` from this file is still used (by `scripts/cron/teardown-declined.ts`). These three exports + `cloudflareBaseUrl` (L47, used only internally) are dead. — risk: low.

#### Unused dependencies

- `apps/admin` `sharp` (package.json:42) — no `import`/`require` of `sharp` anywhere in source. Listed only in `next.config.mjs` externals (defensive) + package.json. — risk: low; removing it requires also dropping the `sharp` line from `next.config.mjs` externals to stay tidy.
- `apps/admin` `node-cron` + `@types/node-cron` (package.json:21,38) — `lib/cron.ts` is now a documented no-op stub that imports nothing; node-cron has no import site. Listed only in `next.config.mjs` externals. — risk: low (same caveat: also referenced by string in next.config).

### MEDIUM (likely dead — verify intent before removing)

- `apps/admin/lib/gmail.ts:148` `createDraft` + `:173` `deleteDraft` (+ their types `CreateDraftArgs` L133, `CreateDraftResult` L139) — exported, zero importers. File header calls them a "smoke-test pattern" helper and a "cancel-before-30s safety net stub". The live gmail surface is `getThread`/`sendEmail`/`SENDER_ADDRESS`. — risk: deliberate future-use stubs; confirm with owner.
- `apps/admin/lib/gmail.ts:181` `GmailThreadMessage` interface — exported, no external importer. — risk: low if `createDraft`/`getThread` shapes stay internal.
- `apps/admin/lib/cron.ts:31` `stopCronJobs` — exported no-op; `instrumentation.ts` calls `registerCronJobs` but never `stopCronJobs`. Header explicitly keeps it as a no-op placeholder. — risk: intentional symmetry stub.
- `scripts/cron/backup-db.ts` (+ `backup-db.test.ts`, currently skipped) — header states it is DEFERRED / "no longer functional after the Postgres migration"; superseded by Cloud SQL automated backups. Documented as intentionally retained for a future rewrite. — risk: intentional; delete only if the rewrite is abandoned.
- `apps/admin` `lighthouse` (package.json:43) + root `lighthouse` devDep (package.json:26) — `lighthouse` is only dynamically imported in `skills/atelier-design-system/quality-checks.ts` (which has its own `lighthouse` dep). The admin listing is a defensive `next.config` external; the root listing isn't directly consumed by root scripts. — risk: low; verify the standalone build doesn't rely on the admin-level resolution before removing.
- root `node-vibrant` (package.json:16) — consumed by `apps/local-worker` and `apps/admin` via their own deps; the root-level listing isn't imported by any root script. — risk: low.
- `apps/admin/scripts/check-jobs.mjs`, `apps/admin/scripts/reset-research-jobs.mjs` — operator one-off `.mjs` diagnostics, not wired into any `package.json` script. Manually invoked. — risk: low; keep if operators still run them.

### LOW / needs judgment

- **Unnecessary exports** (symbol is used *inside its own file*, just doesn't need the `export` keyword — not dead logic, cosmetic):
  - `apps/admin/lib/site-crawler.ts:89` `fetchSitemapUrls`, `:109` `discoverLinksFromHome` — called internally (L155/L159), exported needlessly.
  - `apps/local-worker/src/lib/site-crawler.ts:100`/`:120` — same pair, called internally (L166/L170).
  - `apps/admin/lib/industry-classify.ts:310` `normalizeName` — used internally (L164/L214); the re-export adds nothing (tests import `loadSkillData`/`classifyIndustry`, not `normalizeName`).
  - `apps/{admin,local-worker}/.../site-crawler.ts` interfaces `PageSection`/`PageImage`/`PageCta`/`PageForm` — exported but only used as local type annotations; no external importer.
  - `apps/local-worker/src/logger.ts:52` `Logger` type — exported, used only internally.
  - `apps/agency-site/src/layouts/Base.astro:2` `Props` interface — Astro layout `Props` is framework convention; knip false positive, **do not remove**.
- `apps/admin/lib/auth.ts:11` `signIn` — destructured from `NextAuth({...})` but unused (the login page imports `signIn` from `next-auth/react`, the client helper). Standard NextAuth boilerplate; cosmetic at best. — risk: trivial; not worth touching.
- **Knip false positives — NOT dead (excluded from removal):**
  - `scripts/smoke-test.ts` — the root `smoke` npm script (`pnpm tsx scripts/smoke-test.ts`). Entrypoint.
  - `scripts/probe/{deploy,discovery,generation,gmail-oauth,maps,research}.ts` — operator probe CLIs documented in `scripts/probe/README.md`. Manually invoked entrypoints.
  - root `googleapis` devDep — used by `scripts/smoke-test.ts` + `scripts/probe/gmail-oauth.ts`.
  - root `@atelier/shared` devDep, `@playwright/test` (skills) — workspace/test wiring; knip workspace-mapping artifact.
  - Astro fixture/reference files (`skills/.../astro.config.mjs`, `tokens.css`, `global.css`) — fixtures + reference sites, intentionally standalone, not workspace-built.
  - "Unlisted dependencies" (`postcss-load-config`, `vitest` in scripts/cron tests) and "Unlisted binary" (`astro` in a GH workflow) — missing-declaration nits, not dead code.

## Summary

| Category | HIGH | MEDIUM | LOW/judgment |
|---|---|---|---|
| Unused files (orphaned) | 5 | 2 (.mjs ops scripts) | — |
| Dead internal symbols / unused exports | 4 (1 fn + 3 CF exports) | 4 (gmail/cron stubs) | ~10 (unnecessary `export`s) |
| Unused deps | 3 (sharp, node-cron, @types/node-cron) | 2 (lighthouse, node-vibrant) | — |
| Commented-out blocks | 0 | 0 | 0 |
| Knip false positives (excluded) | — | — | ~14 (Next/Astro/probe/CLI/workspace) |

**By confidence:** HIGH = 12 candidates (5 files + 4 symbols/exports + 3 deps). MEDIUM = 8. LOW/cosmetic = ~10 unnecessary exports + scattered nits.

**Honest take:** the codebase is fairly clean. There are no commented-out code blocks and almost no truly dead *logic*. The real dead code clusters in one place: **`apps/admin` retains orphaned duplicates of modules whose responsibility moved to `apps/local-worker`** (psi, generated-sites-fs, half of cloudflare, the dashboard component pair, ResearchPreview) plus the matching now-unused deps (sharp, node-cron). That migration left-over is the single highest-value cleanup. Most "unused exports" are just over-exported internal helpers (cosmetic), and most remaining knip hits are framework/CLI false positives.
