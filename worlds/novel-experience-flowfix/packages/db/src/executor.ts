/**
 * The data-access layer's executor contract (review C1).
 *
 * Every repository function takes an `Executor` as its first argument instead of
 * reaching for the pool itself, so the CALLER owns the transaction scope:
 *
 *   await pushSubscriptions.revokeById(getPool(), id);                        // standalone
 *   await withTransaction((c) => pushSubscriptions.revokeById(c, id));        // inside a txn
 *
 * A repository that called `getPool()` internally would silently run OUTSIDE a
 * caller's transaction; that is why the executor is explicit and never optional.
 *
 * The result type is deliberately the NARROW shape a repository actually reads,
 * not `pg.QueryResult` — so all three executor shapes in this monorepo satisfy
 * it structurally, with no adapter and no `pg` types leaking to call sites:
 *   - `pg.Pool` / `pg.PoolClient`            (api, and the worker's real wiring)
 *   - the worker's injected `DbClient`       (services/worker/src/deps.ts)
 *   - `{ query: dbQuery }` around `DbQuery`  (the worker's injected query fn)
 *
 * NOTE `rowCount` is optional: the worker's injected shapes return `{ rows }`
 * only. Repositories must therefore derive emptiness from `rows.length`, never
 * from `rowCount` — see `hasActive` in ./repositories/push-subscriptions.ts.
 */

/** The subset of a pg result that repositories are allowed to depend on. */
export interface QueryLike<T> {
  rows: T[];
  rowCount?: number | null;
}

export interface Executor {
  query<T extends Record<string, unknown> = Record<string, unknown>>(
    text: string,
    params?: ReadonlyArray<unknown>
  ): Promise<QueryLike<T>>;
}
