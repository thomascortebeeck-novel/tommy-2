# services/worker — sweeps & dispatch guide

> Auto-loaded by Claude Code when working in `services/worker/`. Root rules still apply:
> [`../../CLAUDE.md`](../../CLAUDE.md).

Task runner on **:8081**, driven by Cloud Scheduler / Cloud Tasks. Entry: `src/index.ts`.

## Layout (review C3 — app.ts went 3930 → ~370 LOC)

- **`src/app.ts` is a THIN factory** — `createApp` + route wiring only. Don't grow it.
- **`src/handlers/*.ts`** — one module per task: `dispatch-whatsapp`, `dispatch-email`,
  `dispatch-push`, `match`, `revalidate`, `orchestrate`, `escalate`, `feedback`,
  `essentials`, `day-of`, `contingency`, `retention`, plus shared `venues` / `partner`.
- **`src/deps.ts`** — the injected `WorkerDeps` contract, `Db*` types, `workerAuth`, `sleep`.
  ⚠️ `app.ts` **re-exports** these; tests, `flow-engine.ts` and `dayof/token-params.ts` import
  them from `../app.js`. **Keep those re-exports** when editing app.ts.
- **Naming is kebab-case** (review D5): `flow-engine.ts`, `game-matcher.ts`,
  `dayof/flow-sequence.ts`, `dayof/token-params.ts`. Don't reintroduce camelCase filenames.
- `src/matching/` — the matching pipeline (score/rank/filters/geo/weather/pairing + `eval/`).

## Dependency injection is the testing model

Handlers never reach for the pool: everything arrives via `WorkerDeps`
(`dbQuery`, `dbWithTransaction`, `fetchImpl`, transports, offsets…) so tests run with no
Postgres and no network. Keep new handlers on that contract.

Note the shapes: **`dbQuery` is a FUNCTION**, `dbWithTransaction` hands you a `DbClient`
object, and neither returns `rowCount` — only `{ rows }`. When calling an `@novel/db`
repository, pass `{ query: dbQuery }` or the client directly, and never branch on `rowCount`.

## Lint catches what typecheck doesn't

⚠️ Worker `tsc` runs with `noUnusedLocals` off, so it does **NOT** flag unused imports —
only ESLint does. After moving or extracting worker code run:

```bash
pnpm --filter @novel/worker lint
```

## Sending rules

The prod worker is the **only** service allowed to message customers (WhatsApp/email/push).
Transports are capture-gated everywhere else. Respect `@novel/shared`'s messaging policy and
`assertOutboundAllowed` — never bypass a consent or dedupe guard. Outbox writes are idempotent
via `dedupe_key UNIQUE + ON CONFLICT`; keep that pattern for any new channel.

## Testing

`pnpm --filter @novel/worker test` (~501 tests). If a test stubs `@novel/db` with
`vi.mock("@novel/db", () => ({ … }))` it breaks once a module imports a repository — spread
`importOriginal` instead so the pool stays stubbed and the pure repositories stay real.
