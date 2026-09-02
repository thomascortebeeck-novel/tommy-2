/**
 * Canonical persisted-row types (review C8).
 *
 * One type per table, mirroring `services/api/src/db/schema.sql`. Before this,
 * the same row was re-typed anonymously at every `query<T>()` site, so a column
 * change meant hunting every inline shape and drift between two shapes of the
 * same row went uncaught.
 *
 * Hand-maintained: when a migration changes a column, change it here too — the
 * repositories in ./repositories consume these, so the compiler then points at
 * every affected call site (which is the entire point of C1).
 */

/**
 * `push_subscriptions` — per-device FCM tokens (NOVA-313).
 * No hard delete (§24.2): revoke = stamp `revoked_at`; active = `revoked_at IS NULL`.
 * `fcm_token` is NOT NULL at creation but made nullable by migration so the GDPR
 * retention scrub can null it for anonymized users while keeping the row.
 */
export interface PushSubscriptionRow {
  id: number;
  user_id: number;
  fcm_token: string | null;
  user_agent: string | null;
  created_at: Date;
  last_seen_at: Date;
  revoked_at: Date | null;
}
