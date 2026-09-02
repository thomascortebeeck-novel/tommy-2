# packages/db — data access

> Auto-loaded by Claude Code when working in `packages/db/`. Root rules still apply:
> [`../../CLAUDE.md`](../../CLAUDE.md).

## The layer (review C1, 2026-08-06)

- `src/pool.ts` — `getPool()`, `query()`, `withTransaction()`, `closePool()`.
- `src/executor.ts` — the **`Executor`** contract every repository takes.
- `src/rows.ts` — canonical persisted-row types (review C8). One per table, mirroring
  `services/api/src/db/schema.sql`. Change a column in a migration → change it here, and the
  compiler then points at every affected call site. That is the whole point.
- `src/repositories/*.ts` — one module per table, namespaced out of `index.ts`
  (`pushSubscriptions.listActiveIds(db, userId)`).

Design + rollout: [`../../docs/superpowers/specs/2026-07-30-c1-data-access-layer-design.md`](../../docs/superpowers/specs/2026-07-30-c1-data-access-layer-design.md).

## Rules for writing a repository

1. **Executor first, always.** `fn(db: Executor, …)` — the CALLER owns the transaction scope:

   ```ts
   await pushSubscriptions.revokeById(getPool(), id);                 // standalone
   await withTransaction((c) => pushSubscriptions.revokeById(c, id)); // inside a txn
   ```

   Never call `getPool()` inside a repository — it would silently escape a caller's
   transaction, which is worse than the hand-SQL this layer replaces.

2. **Never depend on `rowCount`.** The worker injects executors that return `{ rows }` only.
   Derive emptiness from `rows.length` (see `hasActive`). `Executor`'s result type is
   deliberately narrowed to `{ rows, rowCount? }` so all three shapes — `pg.Pool`,
   `pg.PoolClient`, and the worker's `DbClient` / `{ query: dbQuery }` — satisfy it.

3. **Repositories are dumb.** Parameters in, rows out. No business rules, no policy checks,
   no logging, no alerting — those stay in the services.

4. **Return domain values, not `QueryResult`.** Callers never see `pg` types.

5. **Per-table completeness.** Convert a table wholly or not at all: half-adoption means two
   sources of truth, which is worse than none. *Documented exception:* a query whose PRIMARY
   table is another table may still JOIN yours — that belongs to the driving table's
   repository. A table is "done" when its own reads/writes are converted, not when its name
   stops appearing in the codebase.

Converted: `push_subscriptions`. Remaining phases, by drift risk:
`match_candidates` → `booking_slots` → `whatsapp_messages` (last, coordinate with C2).

## Testing

Repositories are unit-tested against a **fake executor** that records `(text, params)` and
replays canned rows — no live Postgres, so they stay in the offline `pnpm verify` gate.
SQL validity against the real schema is covered by the api integration suite
(`RUN_DB_TESTS=1`) and the `/readyz` canary.

## Prod data movement

`pnpm db:pull-prod` (prod → local) is AI-safe. 🔒 `db:push-prod` **OVERWRITES PROD** and is
AI/automation-blocked — human interactive TTY only (`src/sync/guards.ts`; do not weaken).
