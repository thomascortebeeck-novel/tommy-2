import { Pool, PoolClient } from 'pg';

let pool: Pool;

export function initPool(connectionString: string): Pool {
  // Cloud SQL db-f1-micro caps max_connections at ~25. We currently run 8
  // prod + 8 dev Cloud Run services against the same database, so per-service
  // pool size must stay small or admin/stats-style burst queries hit
  // "remaining connection slots are reserved" errors. max:4 gives each service
  // enough headroom for its own parallelism while leaving the instance-level
  // sum (≈ warm_services × 4) well under 25.
  pool = new Pool({
    connectionString,
    max: 4,
    idleTimeoutMillis: 30_000,     // Release idle sockets so other services can acquire slots
    connectionTimeoutMillis: 10_000,
    keepAlive: true,                // Prevent Cloud SQL proxy from dropping in-use connections
    keepAliveInitialDelayMillis: 10_000,
  });

  pool.on('error', (err) => {
    console.error('Unexpected database pool error:', err);
    // Best-effort alert — note we lazy-require to avoid a circular import
    // between db.ts and slack.ts (slack.ts doesn't depend on db but TS resolves
    // the whole index when you top-level import).
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { sendSlackAlert } = require('./slack') as typeof import('./slack');
      sendSlackAlert({
        severity: 'critical',
        title: 'Database pool error',
        fields: {
          Error: err.message,
          Code: (err as any).code || 'unknown',
          Note: 'This usually means connection exhaustion (max_connections hit) — check Cloud SQL and pool config.',
        },
      }).catch(() => { /* never cascade */ });
    } catch {
      // Slack module not available — fine, keep going
    }
  });

  return pool;
}

export function getPool(): Pool {
  if (!pool) {
    throw new Error('Database pool not initialized. Call initPool() first.');
  }
  return pool;
}

// Helper to run a query with automatic client management
export async function query<T = any>(text: string, params?: any[]): Promise<T[]> {
  const result = await getPool().query(text, params);
  return result.rows as T[];
}

// Helper to get a single row
export async function queryOne<T = any>(text: string, params?: any[]): Promise<T | null> {
  const result = await getPool().query(text, params);
  return (result.rows[0] as T) || null;
}

// Helper for transactions
export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
