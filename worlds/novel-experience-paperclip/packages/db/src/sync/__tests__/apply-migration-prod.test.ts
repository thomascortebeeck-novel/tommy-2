/**
 * The two ways this script can silently target the wrong thing (2026-08-10, from
 * a real prod incident): a path resolved against the wrong cwd, and a
 * DATABASE_URL pointing at the local dev DB instead of the proxy.
 */
import { describe, it, expect } from "vitest";
import { resolve } from "node:path";
import { resolveMigrationPath, assertProxiedProdUrl } from "../apply-migration-prod";

const REPO_ROOT = resolve(__dirname, "..", "..", "..", "..", "..");
const REL = "services/api/src/db/migrations/2026-08-07-partner-outreach.sql";
const PKG_DB = resolve(REPO_ROOT, "packages", "db");

describe("resolveMigrationPath", () => {
  it("resolves a repo-root-relative path even though pnpm --filter sets cwd to packages/db", () => {
    // The actual 2026-08-10 failure: ENOENT on
    // packages/db/services/api/src/db/migrations/… because cwd was packages/db.
    const got = resolveMigrationPath(REL, { INIT_CWD: REPO_ROOT }, PKG_DB);
    expect(got).toBe(resolve(REPO_ROOT, REL));
  });

  it("falls back to the workspace root when INIT_CWD is absent", () => {
    const got = resolveMigrationPath(REL, {}, PKG_DB);
    expect(got).toBe(resolve(REPO_ROOT, REL));
  });

  it("passes an absolute path straight through", () => {
    const abs = resolve(REPO_ROOT, REL);
    expect(resolveMigrationPath(abs, {}, PKG_DB)).toBe(abs);
  });

  it("names every path it tried when the file is missing", () => {
    expect(() => resolveMigrationPath("nope.sql", { INIT_CWD: REPO_ROOT }, PKG_DB)).toThrow(
      /Migration file not found[\s\S]*nope\.sql/,
    );
  });
});

describe("assertProxiedProdUrl", () => {
  it("accepts the proxied prod instance", () => {
    expect(() =>
      assertProxiedProdUrl("postgres://u:p@127.0.0.1:5433/novel", {}),
    ).not.toThrow();
  });

  it("REFUSES the local dev database on 5432", () => {
    // The silent wrong-target: same host, different port. Without this it would
    // write to the laptop and still print "Applied … to prod".
    expect(() => assertProxiedProdUrl("postgres://novel:novel@localhost:5432/novel", {})).toThrow(
      /not the Cloud SQL Auth Proxy port 5433/,
    );
  });

  it("refuses a remote host outright", () => {
    expect(() => assertProxiedProdUrl("postgres://u:p@10.1.2.3:5433/novel", {})).toThrow(
      /must go through the local Cloud SQL Auth Proxy/,
    );
  });

  it("fails closed on a malformed URL", () => {
    expect(() => assertProxiedProdUrl("not a url", {})).toThrow(/not a valid URL/);
  });

  it("honours MIGRATE_PROD_PORT when the proxy is bound elsewhere", () => {
    expect(() =>
      assertProxiedProdUrl("postgres://u:p@127.0.0.1:6000/novel", { MIGRATE_PROD_PORT: "6000" }),
    ).not.toThrow();
  });
});
