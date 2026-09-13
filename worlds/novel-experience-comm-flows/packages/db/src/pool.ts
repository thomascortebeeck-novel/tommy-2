/**
 * Postgres connection pool + transaction helper (PRD §11, §15.4).
 * All callers use parameterized queries ($1, $2, …). withTransaction supports
 * `FOR UPDATE` row locking for transactional billing debits (PRD §11).
 */
import pg from "pg";

const { Pool } = pg;

let _pool: pg.Pool | null = null;

export function getPool(): pg.Pool {
  if (!_pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL is not set");
    }
    _pool = new Pool({ connectionString, max: 10 });
  }
  return _pool;
}

/** Parameterized query. NEVER interpolate user input into `text` (PRD §15.4). */
export async function query<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params: ReadonlyArray<unknown> = []
): Promise<pg.QueryResult<T>> {
  return getPool().query<T>(text, params as unknown[]);
}

/**
 * Run `fn` inside a transaction. Commits on success, rolls back on throw.
 * The client is passed so callers can issue `SELECT ... FOR UPDATE`.
 */
export async function withTransaction<R>(
  fn: (client: pg.PoolClient) => Promise<R>
): Promise<R> {
  const client = await getPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function closePool(): Promise<void> {
  if (_pool) {
    await _pool.end();
    _pool = null;
  }
}
