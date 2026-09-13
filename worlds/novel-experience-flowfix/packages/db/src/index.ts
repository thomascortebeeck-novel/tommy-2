export { getPool, query, withTransaction, closePool } from "./pool";
export * as fixtures from "./fixtures/antwerp";
export * from "./data-quality";

// Data-access layer (review C1). Repositories are namespaced per table so the
// table stays visible at the call site — `pushSubscriptions.listActiveIds(db, id)`
// — without the SQL being duplicated across services. See
// docs/superpowers/specs/2026-07-30-c1-data-access-layer-design.md.
export type { Executor, QueryLike } from "./executor";
export type { PushSubscriptionRow } from "./rows";
export * as pushSubscriptions from "./repositories/push-subscriptions";
