import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  assertAdditiveMigration,
  assertOperatorConfirmed,
  findDestructiveStatements,
  stripSqlComments,
} from "../guards";

const here = dirname(fileURLToPath(import.meta.url));
// packages/db/src/sync/__tests__ → repo root → services/api/src/db/schema.sql
const SCHEMA_PATH = resolve(here, "../../../../../services/api/src/db/schema.sql");

describe("stripSqlComments", () => {
  it("removes line and block comments", () => {
    expect(stripSqlComments("SELECT 1; -- DROP TABLE x\n/* DELETE FROM y */ SELECT 2;"))
      .not.toMatch(/DROP TABLE|DELETE FROM/);
  });
  it("blanks the CONTENT of string literals and dollar-quoted bodies", () => {
    expect(stripSqlComments("SELECT 'DROP TABLE x';")).not.toMatch(/DROP TABLE/);
    expect(stripSqlComments("CREATE FUNCTION f() RETURNS void AS $$ DELETE FROM y; $$ LANGUAGE sql;"))
      .not.toMatch(/DELETE FROM/);
  });
});

describe("findDestructiveStatements", () => {
  it("allows additive DDL including FK ON DELETE CASCADE", () => {
    const sql = `
      CREATE TABLE IF NOT EXISTS foo (id int, parent int REFERENCES bar(id) ON DELETE CASCADE);
      ALTER TABLE foo ADD COLUMN IF NOT EXISTS name text;
      INSERT INTO foo (id) VALUES (1) ON CONFLICT DO NOTHING;
      UPDATE foo SET name = 'x' WHERE name IS NULL;`;
    expect(findDestructiveStatements(sql)).toEqual([]);
  });
  it("allows deleted_at identifiers", () => {
    expect(
      findDestructiveStatements("ALTER TABLE foo ADD COLUMN IF NOT EXISTS deleted_at timestamptz;"),
    ).toEqual([]);
  });
  it("allows idempotent DROP … IF EXISTS forms used by schema.sql", () => {
    expect(findDestructiveStatements("DROP INDEX IF EXISTS my_idx;")).toEqual([]);
    expect(
      findDestructiveStatements("ALTER TABLE foo DROP COLUMN IF EXISTS legacy_col;"),
    ).toEqual([]);
    expect(
      findDestructiveStatements("ALTER TABLE foo DROP CONSTRAINT IF EXISTS foo_chk;"),
    ).toEqual([]);
    expect(
      findDestructiveStatements("ALTER TABLE foo ALTER COLUMN c DROP NOT NULL;"),
    ).toEqual([]);
  });
  it("flags DELETE FROM", () => {
    expect(findDestructiveStatements("DELETE FROM users WHERE id = 1;").join(" ")).toMatch(
      /DELETE FROM/,
    );
  });
  it("flags TRUNCATE", () => {
    expect(findDestructiveStatements("TRUNCATE bookings;").join(" ")).toMatch(/TRUNCATE/);
  });
  it("flags DROP TABLE and an unguarded ALTER … DROP COLUMN", () => {
    expect(findDestructiveStatements("DROP TABLE foo;").join(" ")).toMatch(/DROP TABLE/);
    expect(findDestructiveStatements("ALTER TABLE foo DROP COLUMN bar;").join(" ")).toMatch(
      /DROP COLUMN/,
    );
  });
  it("flags DROP OWNED BY … CASCADE (role-owned cascade drop)", () => {
    expect(findDestructiveStatements("DROP OWNED BY novel CASCADE;").join(" ")).toMatch(
      /DROP OWNED/,
    );
  });
  it("flags a MERGE … WHEN MATCHED THEN DELETE (Postgres 15)", () => {
    expect(
      findDestructiveStatements(
        "MERGE INTO t USING s ON a=b WHEN MATCHED THEN DELETE;",
      ).join(" "),
    ).toMatch(/MERGE INTO/);
  });
  it("flags DROP FUNCTION / PROCEDURE / TRIGGER / POLICY / ROLE / EXTENSION", () => {
    expect(findDestructiveStatements("DROP FUNCTION f();").length).toBeGreaterThan(0);
    expect(findDestructiveStatements("DROP PROCEDURE p();").length).toBeGreaterThan(0);
    expect(findDestructiveStatements("DROP TRIGGER t ON foo;").length).toBeGreaterThan(0);
    expect(findDestructiveStatements("DROP ROLE novel;").length).toBeGreaterThan(0);
    expect(findDestructiveStatements("DROP EXTENSION pgcrypto CASCADE;").length).toBeGreaterThan(0);
  });
  it("ignores destructive keywords inside comments", () => {
    expect(findDestructiveStatements("-- DROP TABLE foo\nCREATE TABLE foo (id int);")).toEqual([]);
  });
  it("does not let a '--' inside a string literal hide a real destructive statement", () => {
    expect(
      findDestructiveStatements("INSERT INTO foo (note) VALUES ('caution --'); DROP TABLE bar;").join(" "),
    ).toMatch(/DROP TABLE/);
  });
  it("does not flag a destructive keyword that only appears inside a string literal", () => {
    expect(
      findDestructiveStatements("INSERT INTO log (msg) VALUES ('please DROP TABLE x now');"),
    ).toEqual([]);
  });
  it("does not flag a destructive keyword inside a dollar-quoted function body", () => {
    expect(
      findDestructiveStatements(
        "CREATE FUNCTION f() RETURNS void AS $$ BEGIN DELETE FROM y; END $$ LANGUAGE plpgsql;",
      ),
    ).toEqual([]);
  });
  it("handles escaped quotes ('') inside a string literal without losing statement boundaries", () => {
    expect(
      findDestructiveStatements("INSERT INTO foo VALUES ('it''s fine'); DELETE FROM bar;").join(" "),
    ).toMatch(/DELETE FROM/);
  });
  it("fails safe (still flags) when a string literal is left unterminated", () => {
    expect(
      findDestructiveStatements("INSERT INTO foo (note) VALUES ('caution); DROP TABLE bar;").join(" "),
    ).toMatch(/DROP TABLE/);
  });
  it("fails safe (still flags) when a block comment is left unterminated", () => {
    expect(
      findDestructiveStatements("/* oops never closed DROP TABLE x;").length,
    ).toBeGreaterThan(0);
  });
  it("still ignores a keyword inside a properly terminated string literal", () => {
    expect(
      findDestructiveStatements("INSERT INTO log (msg) VALUES ('please DROP TABLE x now');"),
    ).toEqual([]);
  });
});

describe("assertAdditiveMigration", () => {
  it("does not throw for additive SQL", () => {
    expect(() => assertAdditiveMigration("CREATE TABLE t (id int);")).not.toThrow();
  });
  it("throws for destructive SQL", () => {
    expect(() => assertAdditiveMigration("DROP TABLE t;")).toThrow(/non-additive|destructive/i);
  });
  it("throws for the newly-closed holes (DROP OWNED / MERGE / DROP FUNCTION)", () => {
    expect(() => assertAdditiveMigration("DROP OWNED BY novel CASCADE;")).toThrow();
    expect(() =>
      assertAdditiveMigration("MERGE INTO t USING s ON a=b WHEN MATCHED THEN DELETE;"),
    ).toThrow();
    expect(() => assertAdditiveMigration("DROP FUNCTION f();")).toThrow();
  });
  it("REJECTS the real schema.sql (DO $$ block; prod gets targeted migrations only)", () => {
    // Policy since 2026-07-17: schema.sql is the DEV source of truth and is no
    // longer prod-appliable on the AI path — it carries a DO $$ index guard
    // (~L1030, flows v2) plus dev seed INSERTs we do not want on prod. Prod
    // schema changes ship as standalone idempotent files under
    // services/api/src/db/migrations/ instead (see 2026-07-17-flow-engine-ddl-sync.sql).
    const schema = readFileSync(SCHEMA_PATH, "utf8");
    expect(() => assertAdditiveMigration(schema)).toThrow(/DO/);
  });
});

describe("assertOperatorConfirmed", () => {
  const ok = { requiredToken: "novel-pg", providedToken: "novel-pg", isInteractive: true, operatorEnv: "1" };
  it("passes when all checks satisfied", () => {
    expect(() => assertOperatorConfirmed(ok)).not.toThrow();
  });
  it("blocks when NOVEL_OPERATOR unset (AI/CI path)", () => {
    expect(() => assertOperatorConfirmed({ ...ok, operatorEnv: undefined })).toThrow(/NOVEL_OPERATOR/);
  });
  it("blocks non-interactive (no TTY)", () => {
    expect(() => assertOperatorConfirmed({ ...ok, isInteractive: false })).toThrow(/interactively|TTY/i);
  });
  it("blocks wrong confirmation token", () => {
    expect(() => assertOperatorConfirmed({ ...ok, providedToken: "oops" })).toThrow(/--confirm/);
  });
});
