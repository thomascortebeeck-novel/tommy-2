/**
 * Apply an ADDITIVE, idempotent migration to prod (spec §6/§7, AI-ok path).
 * Requires DATABASE_URL to point at the proxied prod instance (127.0.0.1:5433).
 * Rejects any file containing DROP/DELETE/TRUNCATE before touching the DB.
 */
import { existsSync, readFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import pg from "pg";
import { assertAdditiveMigration } from "./guards";

/** The port the Cloud SQL Auth Proxy listens on for prod (infra/README). */
const PROXY_PORT = "5433";

/**
 * Resolve the migration path the way the OPERATOR meant it.
 *
 * `pnpm db:migrate-prod <file>` fans out to `pnpm --filter @novel/db migrate:prod`,
 * which runs with cwd = packages/db — so a repo-root-relative path (the one the
 * runbook and every migration doc prints) resolved against the wrong directory
 * and died with ENOENT. pnpm exports INIT_CWD = the directory the human actually
 * typed the command in, so try that first, then cwd, then the workspace root.
 */
export function resolveMigrationPath(
  file: string,
  env: NodeJS.ProcessEnv = process.env,
  cwd: string = process.cwd(),
): string {
  if (isAbsolute(file)) return file;

  const workspaceRoot = resolve(cwd, "..", "..");
  const candidates = [
    env["INIT_CWD"] ? resolve(env["INIT_CWD"], file) : null,
    resolve(cwd, file),
    resolve(workspaceRoot, file),
  ].filter((c): c is string => c !== null);

  const hit = candidates.find((c) => existsSync(c));
  if (hit) return hit;

  throw new Error(
    `Migration file not found: "${file}". Looked in:\n` +
      candidates.map((c) => `  - ${c}`).join("\n") +
      `\nPass a path relative to the repo root, or an absolute path.`,
  );
}

/**
 * Fail unless DATABASE_URL is the PROXIED PROD instance.
 *
 * Hostname alone is not enough: the local dev Postgres also lives on
 * 127.0.0.1, differing only by port (5432 vs the proxy's 5433). Checking the
 * host but not the port meant a stale dev DATABASE_URL would write to the
 * laptop and still print "Applied … to prod" — a silent wrong-target, which is
 * the worst failure this script can have. Override with MIGRATE_PROD_PORT if
 * the proxy is ever bound elsewhere.
 */
export function assertProxiedProdUrl(
  connectionString: string,
  env: NodeJS.ProcessEnv = process.env,
): void {
  let url: URL | undefined;
  try {
    url = new URL(connectionString);
  } catch {
    url = undefined;
  }
  // A malformed URL fails closed.
  if (!url) throw new Error("Refusing: DATABASE_URL is not a valid URL.");

  if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") {
    throw new Error(
      "Refusing: DATABASE_URL must go through the local Cloud SQL Auth Proxy (127.0.0.1).",
    );
  }

  const expected = env["MIGRATE_PROD_PORT"] ?? PROXY_PORT;
  if (url.port !== expected) {
    throw new Error(
      `Refusing: DATABASE_URL points at port ${url.port || "(default)"}, not the Cloud SQL ` +
        `Auth Proxy port ${expected}. Port ${url.port} is almost certainly your LOCAL dev ` +
        `database — applying there would silently succeed while prod stayed unmigrated. ` +
        `Start the proxy and set DATABASE_URL to 127.0.0.1:${expected}, or set ` +
        `MIGRATE_PROD_PORT if the proxy is bound elsewhere.`,
    );
  }
}

async function main(): Promise<void> {
  const file = process.argv[2];
  if (!file) throw new Error("usage: apply-migration-prod <path-to-migration.sql>");

  const path = resolveMigrationPath(file);
  const sql = readFileSync(path, "utf8");

  assertAdditiveMigration(sql); // hard stop on destructive SQL

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL not set. Start the Cloud SQL Auth Proxy, then point DATABASE_URL at " +
        `127.0.0.1:${PROXY_PORT} (the proxied prod instance).`,
    );
  }
  assertProxiedProdUrl(connectionString);

  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query(sql);
    await client.query("COMMIT");
    console.log(`Applied ${path} to prod (transactional).`);
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    await client.end();
  }
}

// Only run when invoked as a script, so the unit tests can import the helpers.
if (process.argv[1] && /apply-migration-prod/.test(process.argv[1])) {
  main().catch((err) => {
    console.error(String(err instanceof Error ? err.message : err));
    process.exit(1);
  });
}
