/**
 * Apply an ADDITIVE, idempotent migration to prod (spec §6/§7, AI-ok path).
 * Requires DATABASE_URL to point at the proxied prod instance (127.0.0.1:5433).
 * Rejects any file containing DROP/DELETE/TRUNCATE before touching the DB.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import pg from "pg";
import { assertAdditiveMigration } from "./guards";

async function main(): Promise<void> {
  const file = process.argv[2];
  if (!file) throw new Error("usage: apply-migration-prod <path-to-migration.sql>");
  const sql = readFileSync(resolve(file), "utf8");

  assertAdditiveMigration(sql); // hard stop on destructive SQL

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL not set (point it at the proxied prod instance)");
  // Pin to the local Cloud SQL Auth Proxy by parsed hostname (not a substring
  // scan — "127.0.0.1"/"localhost" can appear in a password/db name and slip a
  // real remote host past a naive test). A malformed URL fails closed.
  let host: string | undefined;
  try {
    host = new URL(connectionString).hostname;
  } catch {
    host = undefined;
  }
  if (host !== "127.0.0.1" && host !== "localhost") {
    throw new Error("Refusing: DATABASE_URL must go through the local Cloud SQL Auth Proxy (127.0.0.1).");
  }

  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query(sql);
    await client.query("COMMIT");
    console.log(`Applied ${file} to prod (transactional).`);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(String(err instanceof Error ? err.message : err));
  process.exit(1);
});
