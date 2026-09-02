# services/api — backend guide

> Auto-loaded by Claude Code when working in `services/api/`. Root rules still apply:
> [`../../CLAUDE.md`](../../CLAUDE.md).

Express + Zod on **:8080**. Composition root: `src/index.ts` → `src/app.ts` (`AppDeps`).

## Routes

- `src/routes/*.ts` — one module per surface (`me`, `bookings`, `browse`, `billing`,
  `marketing`, `partners`, `webhooks`, `discovery-jobs`, …).
- **`routes/admin.ts` is a THIN aggregator (~43 LOC)** — auth + admin middleware, `/check`,
  then `registerXRoutes(router[, deps])` calls. Each admin domain is its own module in
  **`src/routes/admin/`**: `themes`, `settings`, `bookings`, `ops-lists`, `compliance`,
  `conversations`, `broadcast`, `users`. **Add new admin routes to the matching sub-module,
  never back into `admin.ts`.**
- ⚠️ **Mount order matters.** A router that needs its own auth (e.g. the service-token
  `serviceOrAdmin` path on `discovery-jobs`) must be mounted BEFORE the blanket-auth admin
  router, or the blanket `requireAuth` swallows it — this cost a live prod debug in 2026-07-29.

## Libraries

- `src/lib/marketing/` — the marketing subsystem (`enqueue`, `email`, `push`,
  `audience-filter`, `email-templates`). Not flat in `lib/`.
- `src/lib/` — genuine cross-cutting utils only (mediaStorage, geo, notifySlack,
  svix-verify, phone-otp, schema-canary, partnerToken, …).

## Database access

Prefer the `@novel/db` data-access layer over new hand-written SQL — see
[`../../packages/db/CLAUDE.md`](../../packages/db/CLAUDE.md). Converted tables must be used
through their repository; a table with half its callers on the DAL has two sources of truth.

`query()` for pool work, `withTransaction((client) => …)` when you need atomicity or
`SELECT … FOR UPDATE`. Never interpolate user input into SQL (PRD §15.4) — parameterize.

## Migrations + the schema canary

`schema.sql` is **dev-only and NOT prod-appliable**. Prod changes ship as standalone
idempotent files in `src/db/migrations/`, applied with `pnpm db:migrate-prod <file>`.
Every PR adding a migration must also register its new columns in
`src/lib/schema-canary.ts` — `/readyz` fails the deploy on drift.

⚠️ Before pushing any `schema.sql` change: double-apply it on a throwaway Postgres with
`RUN_DB_TESTS=1`. The api suite silently skips replay otherwise.

## Testing

`pnpm --filter @novel/api test` (~764 tests; the DB is mocked so `pnpm verify` is green
without Postgres). DB-backed state-machine tests run in the Integration workflow with
`RUN_DB_TESTS=1`.

⚠️ If a test stubs `@novel/db` with `vi.mock("@novel/db", () => ({ … }))`, it breaks as soon
as a module imports a repository. Spread `importOriginal` instead: stub the pool, keep the
(pure) repositories real.
