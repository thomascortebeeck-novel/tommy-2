/**
 * `push_subscriptions` data access (review C1, phase 1).
 *
 * BOTH services write this table — api registers/revokes device tokens on the
 * /me routes, the worker revokes on an invalid-token FCM reply and nulls tokens
 * in the retention sweep. Before this module the "active subscription ids for a
 * user" query existed as BYTE-IDENTICAL SQL in api marketing/enqueue.ts and
 * worker handlers/essentials.ts — two copies, one schema, no contract.
 *
 * INVARIANT: every read and write whose PRIMARY table is push_subscriptions
 * lives here — that is what turns an api column rename into one edit in one
 * file instead of a runtime failure mid-sweep in the other service.
 *
 * Documented exception: a query whose primary table is something else may still
 * JOIN push_subscriptions (e.g. the dispatch-push outbox drain selects
 * push_messages LEFT JOIN push_subscriptions for the token). Those belong to the
 * DRIVING table's repository — push_messages, a later C1 phase — not here;
 * hoisting them would just move the coupling, not remove it.
 *
 * Every function takes an Executor first (see ../executor.ts) so the caller owns
 * the transaction scope. SQL here is verbatim from the sites it replaced —
 * behaviour-preserving by construction.
 */
import type { Executor } from "../executor.js";

/**
 * Active device-subscription ids for a user, oldest first.
 * Active = `revoked_at IS NULL`. Returns [] when the user has no live device.
 */
export async function listActiveIds(db: Executor, userId: number): Promise<number[]> {
  const { rows } = await db.query<{ id: number }>(
    `SELECT id FROM push_subscriptions
      WHERE user_id = $1 AND revoked_at IS NULL ORDER BY id`,
    [userId]
  );
  return rows.map((r) => r.id);
}

/**
 * True when the user still has at least one active device token.
 *
 * Derived from `rows.length`, NOT `rowCount`: the worker's injected executors
 * return `{ rows }` only, so a rowCount-based check would silently read as
 * "no active devices" there (see ../executor.ts).
 */
export async function hasActive(db: Executor, userId: number): Promise<boolean> {
  const { rows } = await db.query(
    `SELECT 1 FROM push_subscriptions
      WHERE user_id = $1 AND revoked_at IS NULL LIMIT 1`,
    [userId]
  );
  return rows.length > 0;
}

/**
 * Register (or re-activate) a device token. Keyed on the token's UNIQUE
 * constraint: re-registering an existing token refreshes `last_seen_at`,
 * CLEARS `revoked_at` (a re-subscribe un-revokes), and re-points the row at the
 * current user/user-agent.
 */
export async function upsert(
  db: Executor,
  params: { userId: number; fcmToken: string; userAgent?: string | null }
): Promise<void> {
  await db.query(
    `INSERT INTO push_subscriptions (user_id, fcm_token, user_agent)
     VALUES ($1, $2, $3)
     ON CONFLICT (fcm_token) DO UPDATE
       SET last_seen_at = now(),
           revoked_at   = NULL,
           user_id      = EXCLUDED.user_id,
           user_agent   = EXCLUDED.user_agent`,
    [params.userId, params.fcmToken, params.userAgent ?? null]
  );
}

/** Revoke one device by token (no-op when already revoked). */
export async function revokeByToken(
  db: Executor,
  userId: number,
  fcmToken: string
): Promise<void> {
  await db.query(
    `UPDATE push_subscriptions SET revoked_at = now()
      WHERE user_id = $1 AND fcm_token = $2 AND revoked_at IS NULL`,
    [userId, fcmToken]
  );
}

/** Revoke every active device for a user (the "unsubscribe all" path). */
export async function revokeAllForUser(db: Executor, userId: number): Promise<void> {
  await db.query(
    `UPDATE push_subscriptions SET revoked_at = now()
      WHERE user_id = $1 AND revoked_at IS NULL`,
    [userId]
  );
}

/**
 * Revoke a single subscription by id — the worker's path when FCM reports the
 * token invalid on dispatch. Guarded on `revoked_at IS NULL` so a re-delivered
 * task does not overwrite the original revocation timestamp.
 */
export async function revokeById(db: Executor, subscriptionId: number): Promise<void> {
  await db.query(
    `UPDATE push_subscriptions
        SET revoked_at = NOW()
      WHERE id = $1
        AND revoked_at IS NULL`,
    [subscriptionId]
  );
}

/**
 * GDPR retention scrub (NOVA-313): null the device identifier for users already
 * anonymized, keeping the row. Returns the scrubbed ids.
 *
 * Idempotent via the `fcm_token IS NOT NULL` guard — once nulled the row no
 * longer matches, so re-runs are no-ops. COALESCE preserves an earlier
 * (invalid-token) revocation timestamp when one is already set.
 */
export async function anonymizeForAnonymizedUsers(db: Executor): Promise<number[]> {
  const { rows } = await db.query<{ id: number }>(
    `UPDATE push_subscriptions
        SET fcm_token = NULL, revoked_at = COALESCE(revoked_at, now())
      WHERE user_id IN (SELECT user_id FROM users WHERE anonymized_at IS NOT NULL)
        AND fcm_token IS NOT NULL
      RETURNING id`,
    []
  );
  return rows.map((r) => r.id);
}
