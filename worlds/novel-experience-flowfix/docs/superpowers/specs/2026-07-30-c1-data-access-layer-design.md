# C1 — Data-access layer design

Date: 2026-07-30 · Addresses review finding **C1** (P1) + **C8** (P3) from `docs/reviews/2026-07-24/`.

## Problem

`services/api` owns `schema.sql` + `migrations/`, yet `services/worker` writes the same tables through
hand-written SQL. The review counted ~129 raw SQL sites (api 73 / worker 56). The only shared abstraction is
`@novel/db`'s `query(text, params)` — there is no repository, no canonical row types, no schema contract.

**Failure mode:** an api migration renames or retypes a column; the worker's hand-SQL still names the old
column and fails at runtime inside a sweep, with no compile-time signal. Compounds the schema-drift class of
incident this repo has already hit twice (`/readyz` canary, `booking_compliance_flags`).

**Proof the risk is real, not theoretical:** `push_subscriptions` "active subscription ids for a user" exists
as **byte-identical SQL in both services** — `services/api/src/lib/marketing/enqueue.ts` and
`services/worker/src/handlers/essentials.ts`. Two copies, one schema, no contract.

## Decision

**Repository functions in `packages/db`, each taking an explicit executor as its first argument, returning
canonical shared row types.**

Rejected alternatives:
- *Thin typed query module* (centralize row types only, SQL stays at call sites) — fixes C8 but not C1: the
  SQL stays duplicated, so cross-service drift survives.
- *Query builder (Kysely)* — strongest guarantee, but a new dependency plus a ~129-site migration and a
  learning curve; disproportionate to the problem and impossible to CI-gate while the Actions budget is out.

### The executor contract

The one hard design constraint is transaction threading: a repository function must work **both** standalone
(against the pool) and **inside `withTransaction`** (against that transaction's `PoolClient`) — otherwise
callers inside a transaction would silently run outside it, which is worse than hand-SQL.

Solved by passing the executor explicitly. `pg.Pool` and `pg.PoolClient` both structurally satisfy:

```ts
export interface Executor {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: ReadonlyArray<unknown>,
  ): Promise<QueryResult<T>>;
}
```

So every repository function reads `fn(db: Executor, …)` and the call site decides the scope:

```ts
await revokeById(getPool(), id);                       // standalone
await withTransaction((client) => revokeById(client, id)); // inside a transaction
```

The worker's injected `DbQuery`/`DbClient` deps (`services/worker/src/deps.ts`) already match this shape, so
handler tests keep injecting fakes exactly as they do today.

### Scope rule — per-table completeness

"Half-adoption is worse than none": a table with some callers on the DAL and some on hand-SQL has **two**
sources of truth and is strictly worse than one. So the unit of adoption is **one whole table at a time** —
when a table is converted, *every* reader and writer in both services goes through its repository.

Rollout order is by drift risk, highest first (tables written by **both** services):

| # | Table | Sites | Why this order |
|---|-------|-------|----------------|
| 1 | `push_subscriptions` | 8 (api 5 / worker 3) | Both services write it; already has literal duplicate SQL. Smallest complete proof of the pattern. |
| 2 | `match_candidates` | api 3 / worker 4 files | Both services write; feeds the matching path (review workstream A). |
| 3 | `booking_slots` | api 4 / worker 12 files | Both services write; largest blast radius — do once the pattern is settled. |
| 4 | `whatsapp_messages` | api 5 / worker 11 files | Both services write; **coordinate with C2** (outbox unification) so the two refactors don't collide. |

Single-service tables are out of scope for C1 — they carry no cross-service drift risk. They can adopt the
pattern opportunistically when a file is touched for other reasons.

## Layout

```
packages/db/src/
├── executor.ts                       # Executor interface (the contract above)
├── rows.ts                           # canonical persisted-row types (addresses C8)
├── repositories/
│   └── push-subscriptions.ts         # phase 1
└── __tests__/repositories/
    └── push-subscriptions.test.ts    # fake-executor unit tests, no live PG
```

Exported from `packages/db/src/index.ts` under a namespace per table so call sites read
`pushSubscriptions.listActiveIds(db, userId)` — the table is visible at the call site, which keeps the SQL's
locality of reasoning without duplicating the SQL itself.

## Conventions

1. **SQL lives only in the repository — per PRIMARY table.** Every read/write whose primary table is `X` lives
   in `repositories/x.ts`. This is the invariant that makes the layer worth having.
   *Documented exception:* a query driven by another table may still JOIN `X` (e.g. the dispatch-push drain
   selects `push_messages LEFT JOIN push_subscriptions` for the token). Those belong to the **driving** table's
   repository, not the joined one — hoisting them would move the coupling, not remove it. So a table is "done"
   when its own reads/writes are converted, not when its name stops appearing in the codebase.
2. **Executor first, always.** Never call `getPool()` inside a repository — the caller owns the scope.
3. **Repositories are dumb.** No business rules, no policy checks, no logging, no alerting. They map
   parameters to rows. Consent gates, messaging policy, and idempotency decisions stay in the services.
4. **Return domain-shaped values, not `QueryResult`.** `listActiveIds` returns `number[]`; mutations return
   affected-row counts or the `RETURNING` rows. Callers never see `pg` types.
5. **Behaviour-preserving.** Phase 1 moves SQL verbatim (including `ON CONFLICT` clauses and the
   `COALESCE(revoked_at, now())` semantics). Improvements are separate commits with their own reasoning.

## Testing

Repositories are unit-tested against a **fake executor** that records `(text, params)` and returns canned
rows — no live Postgres, so they run in the offline `pnpm verify` gate like every other unit test. This
asserts the parameter mapping and the returned shape; the SQL's correctness against a real schema stays the
job of the api integration suite (`RUN_DB_TESTS=1`, `.github/workflows/integration.yml`) and the `/readyz`
schema canary.

Every converted call site keeps its existing service-level tests unchanged — that is the regression proof
that the conversion was behaviour-preserving.

## Out of scope

- The remaining ~121 SQL sites (phases 2-4 + single-service tables).
- Generated row types from `schema.sql` — hand-maintained for now; revisit if drift appears.
- C2 outbox unification — related but independently scoped; sequence it before `whatsapp_messages` (phase 4).
