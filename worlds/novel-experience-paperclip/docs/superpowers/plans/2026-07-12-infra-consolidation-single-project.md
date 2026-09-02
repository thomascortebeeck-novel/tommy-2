# Infra Consolidation → Single Project Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Consolidate Novel's cloud infra into one project (`novel-experience-c405f`) with a single always-on Cloud SQL, make dev fully-local ($0), and ship safe bidirectional data-sync tooling whose destructive/prod-write paths are structurally impossible for AI to execute.

**Architecture:** The AI-implementable work is all **code** — TypeScript sync tooling in `@novel/db` (guarded by pure, unit-tested safety functions), plus CI/IaC collapse and a documented runbook. The **cloud mutations** (create Cloud SQL, move data, DNS cutover, teardown) are executed afterward from the runbook, each labeled AI-ok-with-approval or OPERATOR-ONLY. No task auto-mutates production.

**Tech Stack:** GCP (Cloud Run, Cloud SQL Postgres 15, Secret Manager, Artifact Registry, Firebase Hosting/Auth), Terraform, GitHub Actions (WIF), Node 20 + TypeScript, `pg`, `tsx`, `vitest`, podman/docker Postgres locally, Cloud SQL Auth Proxy.

## Global Constraints

- **Single project:** `novel-experience-c405f`; billing account `0155AA-FEDD40-21180F`.
- **Prod DB:** exactly one Cloud SQL instance `novel-pg` (POSTGRES_15, db-f1-micro, ALWAYS-ON), database `novel`, region `europe-west1`.
- **Dev:** fully local (podman Postgres, container `novel-db`, db/user `novel`). No cloud dev tier.
- **AI may only READ prod and WRITE local.** Never AI: `gcloud sql import` into prod, `local→prod` sync, `DELETE`/`TRUNCATE`/`DROP`/`DROP COLUMN` on prod, deleting the prod instance/database/project, Phase 4 teardown.
- **AI-ok (with per-run approval):** create additive cloud resources; `gcloud sql export` (read-only on prod); pull prod→local; apply **additive idempotent** migrations to prod.
- Secrets always in Secret Manager. Prod merges/deploys stay human-only (AI opens PR with per-push approval; human merges + triggers deploy).
- `schema.sql` lives at `services/api/src/db/schema.sql`; prod migrations at `services/api/src/db/migrations/*.sql`.
- No local `psql`/`pg_dump` on Windows; podman cannot reach host-loopback proxy — move data via GCS export/import and pipe dumps into the container over stdin.

## File Structure

**New:**
- `packages/db/src/sync/config.ts` — resolve project/instance/bucket/local names from env (pure).
- `packages/db/src/sync/guards.ts` — pure safety functions (destructive-SQL detection, operator confirmation). **The safety core.**
- `packages/db/src/sync/shell.ts` — thin `run()` wrapper over `child_process.execFileSync` with echo.
- `packages/db/src/sync/apply-migration-prod.ts` — CLI: apply additive migration to prod (AI-ok).
- `packages/db/src/sync/pull-prod-to-local.ts` — CLI: prod→local (AI-ok, read-only prod).
- `packages/db/src/sync/push-local-to-prod.ts` — CLI: local→prod (OPERATOR-ONLY).
- `packages/db/src/sync/__tests__/guards.test.ts`
- `packages/db/src/sync/__tests__/config.test.ts`

**Modified:**
- `packages/db/package.json` — add `sync:pull`, `sync:push`, `migrate:prod` scripts.
- `package.json` (root) — add `db:pull-prod`, `db:push-prod`, `db:migrate-prod` aliases.
- `.github/workflows/deploy.yml` — remove dev jobs + `push: develop` trigger; single c405f-targeted manual deploy; unsuffixed resource names.
- `infra/main.tf`, `infra/variables.tf` — collapse 2-env model → single project.
- `infra/README.md` — the cutover + data-sync runbook (create if absent).
- `CLAUDE.md` (repo) — update the infra block to the consolidated reality.

---

### Task 1: Safety core — config + guards (pure, TDD)

**Files:**
- Create: `packages/db/src/sync/config.ts`
- Create: `packages/db/src/sync/guards.ts`
- Test: `packages/db/src/sync/__tests__/config.test.ts`
- Test: `packages/db/src/sync/__tests__/guards.test.ts`

**Interfaces:**
- Produces:
  - `resolveSyncConfig(env?): SyncConfig` where `SyncConfig = { prodProject, prodInstance, prodDb, region, bucket, localContainer, localDb, localUser, containerCmd }` (all `string`).
  - `stripSqlComments(sql: string): string`
  - `findDestructiveStatements(sql: string): string[]`
  - `assertAdditiveMigration(sql: string): void` (throws `Error` if destructive)
  - `assertOperatorConfirmed(input: OperatorGuardInput): void` where `OperatorGuardInput = { requiredToken: string; providedToken: string | undefined; isInteractive: boolean; operatorEnv: string | undefined }` (throws on any failed check)

- [ ] **Step 1: Write the failing tests**

`packages/db/src/sync/__tests__/config.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import { resolveSyncConfig } from "../config";

describe("resolveSyncConfig", () => {
  it("uses locked defaults when env is empty", () => {
    const c = resolveSyncConfig({});
    expect(c.prodProject).toBe("novel-experience-c405f");
    expect(c.prodInstance).toBe("novel-pg");
    expect(c.prodDb).toBe("novel");
    expect(c.region).toBe("europe-west1");
    expect(c.localContainer).toBe("novel-db");
    expect(c.containerCmd).toBe("podman");
  });

  it("lets env override every field", () => {
    const c = resolveSyncConfig({
      NOVEL_PROD_PROJECT: "p", NOVEL_PROD_INSTANCE: "i", NOVEL_PROD_DB: "d",
      NOVEL_PROD_REGION: "r", NOVEL_SYNC_BUCKET: "b", NOVEL_LOCAL_CONTAINER: "lc",
      NOVEL_LOCAL_DB: "ld", NOVEL_LOCAL_USER: "lu", NOVEL_CONTAINER_CMD: "docker",
    });
    expect(c).toEqual({
      prodProject: "p", prodInstance: "i", prodDb: "d", region: "r", bucket: "b",
      localContainer: "lc", localDb: "ld", localUser: "lu", containerCmd: "docker",
    });
  });
});
```

`packages/db/src/sync/__tests__/guards.test.ts`:
```ts
import { describe, expect, it } from "vitest";
import {
  assertAdditiveMigration,
  assertOperatorConfirmed,
  findDestructiveStatements,
  stripSqlComments,
} from "../guards";

describe("stripSqlComments", () => {
  it("removes line and block comments", () => {
    expect(stripSqlComments("SELECT 1; -- DROP TABLE x\n/* DELETE FROM y */ SELECT 2;"))
      .not.toMatch(/DROP TABLE|DELETE FROM/);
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
  it("flags DELETE FROM", () => {
    expect(findDestructiveStatements("DELETE FROM users WHERE id = 1;")).toContain("DELETE FROM");
  });
  it("flags TRUNCATE", () => {
    expect(findDestructiveStatements("TRUNCATE bookings;")).toContain("TRUNCATE");
  });
  it("flags DROP TABLE / DROP COLUMN", () => {
    expect(findDestructiveStatements("DROP TABLE foo;")).toContain("DROP object");
    expect(findDestructiveStatements("ALTER TABLE foo DROP COLUMN bar;")).toContain("DROP object");
  });
  it("ignores destructive keywords inside comments", () => {
    expect(findDestructiveStatements("-- DROP TABLE foo\nCREATE TABLE foo (id int);")).toEqual([]);
  });
});

describe("assertAdditiveMigration", () => {
  it("does not throw for additive SQL", () => {
    expect(() => assertAdditiveMigration("CREATE TABLE t (id int);")).not.toThrow();
  });
  it("throws for destructive SQL", () => {
    expect(() => assertAdditiveMigration("DROP TABLE t;")).toThrow(/destructive/i);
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
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd C:/Users/ThomasCortebeeck/novel-experience-comm-flows && pnpm --filter @novel/db test -- sync`
Expected: FAIL — cannot resolve `../config` / `../guards`.

- [ ] **Step 3: Implement `config.ts`**

```ts
export interface SyncConfig {
  prodProject: string;
  prodInstance: string;
  prodDb: string;
  region: string;
  bucket: string;
  localContainer: string;
  localDb: string;
  localUser: string;
  containerCmd: string;
}

/** Resolve data-sync targets. Defaults encode the single-project prod topology. */
export function resolveSyncConfig(env: Record<string, string | undefined> = process.env): SyncConfig {
  return {
    prodProject: env.NOVEL_PROD_PROJECT ?? "novel-experience-c405f",
    prodInstance: env.NOVEL_PROD_INSTANCE ?? "novel-pg",
    prodDb: env.NOVEL_PROD_DB ?? "novel",
    region: env.NOVEL_PROD_REGION ?? "europe-west1",
    bucket: env.NOVEL_SYNC_BUCKET ?? "novel-experience-c405f-sql-sync",
    localContainer: env.NOVEL_LOCAL_CONTAINER ?? "novel-db",
    localDb: env.NOVEL_LOCAL_DB ?? "novel",
    localUser: env.NOVEL_LOCAL_USER ?? "novel",
    containerCmd: env.NOVEL_CONTAINER_CMD ?? "podman",
  };
}
```

- [ ] **Step 4: Implement `guards.ts`**

```ts
/**
 * Safety core for prod data-sync (spec §6). These functions are the structural
 * reason the AI cannot delete or overwrite production data:
 *  - assertAdditiveMigration blocks destructive DDL/DML in the AI-ok migration path.
 *  - assertOperatorConfirmed blocks every non-interactive (AI/CI) caller from the
 *    local→prod push path.
 */

const COMMENT_RE = /--[^\n]*|\/\*[\s\S]*?\*\//g;

/** Remove SQL line/block comments so keyword scanning ignores commented text. */
export function stripSqlComments(sql: string): string {
  return sql.replace(COMMENT_RE, " ");
}

// Precise patterns: "DELETE FROM" (not the FK action "ON DELETE CASCADE"),
// TRUNCATE, and DROP of a real object (not e.g. "DROP DEFAULT").
const DESTRUCTIVE: { name: string; re: RegExp }[] = [
  { name: "DELETE FROM", re: /\bDELETE\s+FROM\b/i },
  { name: "TRUNCATE", re: /\bTRUNCATE\b/i },
  {
    name: "DROP object",
    re: /\bDROP\s+(TABLE|COLUMN|DATABASE|SCHEMA|INDEX|CONSTRAINT|VIEW|SEQUENCE|TYPE|MATERIALIZED\s+VIEW)\b/i,
  },
];

/** Names of destructive statement classes present in `sql` (comments ignored). */
export function findDestructiveStatements(sql: string): string[] {
  const clean = stripSqlComments(sql);
  return DESTRUCTIVE.filter((d) => d.re.test(clean)).map((d) => d.name);
}

/** Throw unless the migration is purely additive/idempotent. */
export function assertAdditiveMigration(sql: string): void {
  const hits = findDestructiveStatements(sql);
  if (hits.length > 0) {
    throw new Error(
      `Refusing to apply migration to prod: destructive statement(s) detected [${hits.join(", ")}]. ` +
        `Deleting prod data is operator-only — apply this by hand.`,
    );
  }
}

export interface OperatorGuardInput {
  requiredToken: string;
  providedToken: string | undefined;
  isInteractive: boolean;
  operatorEnv: string | undefined;
}

/** Gate for operator-only prod writes. Any AI/CI caller fails the TTY check. */
export function assertOperatorConfirmed(input: OperatorGuardInput): void {
  if (input.operatorEnv !== "1") {
    throw new Error(
      "Operator-only command. Set NOVEL_OPERATOR=1 to acknowledge you are a human operator.",
    );
  }
  if (!input.isInteractive) {
    throw new Error(
      "Operator-only command must be run interactively (no TTY detected). AI/CI execution is blocked.",
    );
  }
  if (input.providedToken !== input.requiredToken) {
    throw new Error(
      `Confirmation failed. Re-run with --confirm ${input.requiredToken} to prove intent to write prod.`,
    );
  }
}
```

- [ ] **Step 5: Run tests to verify they pass**

Run: `pnpm --filter @novel/db test -- sync`
Expected: PASS (all config + guards tests green).

- [ ] **Step 6: Typecheck**

Run: `pnpm --filter @novel/db typecheck`
Expected: no errors.

- [ ] **Step 7: Commit**

```bash
git add packages/db/src/sync/config.ts packages/db/src/sync/guards.ts packages/db/src/sync/__tests__
git commit -m "feat(db-sync): safety core — config + destructive-SQL + operator guards"
```

---

### Task 2: `apply-migration-prod` CLI (AI-ok, additive-only)

**Files:**
- Create: `packages/db/src/sync/shell.ts`
- Create: `packages/db/src/sync/apply-migration-prod.ts`
- Modify: `packages/db/package.json` (add `migrate:prod` script)

**Interfaces:**
- Consumes: `assertAdditiveMigration` (Task 1); `pg` `Client`.
- Produces: `run(cmd: string, args: string[]): void` (from `shell.ts`); CLI entry runnable as `tsx src/sync/apply-migration-prod.ts <migration.sql>`.

**Context:** The operator brings up the Cloud SQL Auth Proxy and sets `DATABASE_URL` to the proxied prod URL (`postgres://novel:…@127.0.0.1:5433/novel`) — see runbook. This script refuses any file containing destructive SQL, then applies it in one transaction.

- [ ] **Step 1: Implement `shell.ts`**

```ts
import { execFileSync } from "node:child_process";

/** Run a command, streaming stdio to the console. Throws on non-zero exit. */
export function run(cmd: string, args: string[]): void {
  console.log(`$ ${cmd} ${args.join(" ")}`);
  execFileSync(cmd, args, { stdio: "inherit" });
}
```

- [ ] **Step 2: Implement `apply-migration-prod.ts`**

```ts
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
  if (!/127\.0\.0\.1|localhost/.test(connectionString)) {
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
```

- [ ] **Step 3: Add package script**

In `packages/db/package.json` `"scripts"`, add:
```json
    "migrate:prod": "tsx src/sync/apply-migration-prod.ts"
```

- [ ] **Step 4: Guard-path smoke test (no DB needed)**

Run: `cd C:/Users/ThomasCortebeeck/novel-experience-comm-flows && printf 'DROP TABLE bookings;' > /tmp/bad.sql && DATABASE_URL=postgres://x@127.0.0.1:5433/novel pnpm --filter @novel/db exec tsx src/sync/apply-migration-prod.ts /tmp/bad.sql; echo "exit=$?"`
Expected: prints "destructive statement(s) detected [DROP object]" and `exit=1` — never connects.

- [ ] **Step 5: Typecheck + commit**

```bash
pnpm --filter @novel/db typecheck
git add packages/db/src/sync/shell.ts packages/db/src/sync/apply-migration-prod.ts packages/db/package.json
git commit -m "feat(db-sync): apply-migration-prod CLI (additive-only, proxy-pinned)"
```

---

### Task 3: `pull-prod-to-local` CLI (AI-ok, read-only prod → local)

**Files:**
- Create: `packages/db/src/sync/pull-prod-to-local.ts`
- Modify: `packages/db/package.json` (add `sync:pull`)

**Interfaces:**
- Consumes: `resolveSyncConfig` (Task 1), `run` (Task 2).
- Produces: CLI runnable as `tsx src/sync/pull-prod-to-local.ts`.

**Context:** `gcloud sql export` is read-only on the instance. Local `novel` DB is dropped+recreated first (LOCAL disposable — allowed), then the dump is piped into the container over stdin (podman can't reach the host proxy). Requires the prod instance's service account to have `objectAdmin` on the sync bucket (runbook step).

- [ ] **Step 1: Implement `pull-prod-to-local.ts`**

```ts
/**
 * Pull prod data INTO the local podman DB (spec §7, AI-ok).
 * Read-only on prod (gcloud sql export). Overwrites the disposable LOCAL db only.
 */
import { execSync } from "node:child_process";
import { resolveSyncConfig } from "./config";
import { run } from "./shell";

function main(): void {
  const c = resolveSyncConfig();
  const stamp = new Date().toISOString().replace(/[^0-9]/g, "").slice(0, 14);
  const objectUri = `gs://${c.bucket}/pull-${stamp}.sql`;

  // 1. Export prod → GCS (READ-ONLY on the instance).
  run("gcloud", ["sql", "export", "sql", c.prodInstance, objectUri,
    `--project=${c.prodProject}`, `--database=${c.prodDb}`, "--offload"]);

  // 2. Download the dump locally.
  const localFile = `./.sync-pull-${stamp}.sql`;
  run("gsutil", ["cp", objectUri, localFile]);

  // 3. Recreate the LOCAL database (local is disposable — never prod).
  run(c.containerCmd, ["exec", c.localContainer, "psql", "-U", c.localUser, "-d", "postgres",
    "-c", `DROP DATABASE IF EXISTS ${c.localDb}; CREATE DATABASE ${c.localDb};`]);

  // 4. Load the dump into the LOCAL container over stdin.
  execSync(`${c.containerCmd} exec -i ${c.localContainer} psql -U ${c.localUser} -d ${c.localDb} < ${localFile}`,
    { stdio: "inherit", shell: "/bin/bash" });

  console.log(`Pulled prod → local ${c.localContainer}/${c.localDb}. Dump: ${objectUri}`);
}

main();
```

- [ ] **Step 2: Add package script**

In `packages/db/package.json` `"scripts"`, add:
```json
    "sync:pull": "tsx src/sync/pull-prod-to-local.ts"
```

- [ ] **Step 3: Typecheck**

Run: `pnpm --filter @novel/db typecheck`
Expected: no errors. (Live run is a runbook step — it needs cloud auth + a running local container.)

- [ ] **Step 4: Commit**

```bash
git add packages/db/src/sync/pull-prod-to-local.ts packages/db/package.json
git commit -m "feat(db-sync): pull-prod-to-local CLI (read-only prod, overwrites local)"
```

---

### Task 4: `push-local-to-prod` CLI (OPERATOR-ONLY) + script aliases

**Files:**
- Create: `packages/db/src/sync/push-local-to-prod.ts`
- Modify: `packages/db/package.json` (add `sync:push`)
- Modify: `package.json` (root — add `db:pull-prod`, `db:push-prod`, `db:migrate-prod`)

**Interfaces:**
- Consumes: `resolveSyncConfig`, `assertOperatorConfirmed` (Task 1), `run` (Task 2).
- Produces: CLI runnable as `tsx src/sync/push-local-to-prod.ts --confirm novel-pg`.

- [ ] **Step 1: Implement `push-local-to-prod.ts`**

```ts
/**
 * ⚠️ OPERATOR-ONLY — NEVER run as AI/CI (spec §6). Pushes LOCAL data INTO prod,
 * which can overwrite production. Blocked unless: NOVEL_OPERATOR=1, an interactive
 * TTY, and --confirm <prod-instance-name>.
 */
import { execSync } from "node:child_process";
import { resolveSyncConfig } from "./config";
import { assertOperatorConfirmed } from "./guards";
import { run } from "./shell";

function argValue(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function main(): void {
  const c = resolveSyncConfig();

  assertOperatorConfirmed({
    requiredToken: c.prodInstance,
    providedToken: argValue("--confirm"),
    isInteractive: Boolean(process.stdin.isTTY),
    operatorEnv: process.env.NOVEL_OPERATOR,
  });

  const stamp = new Date().toISOString().replace(/[^0-9]/g, "").slice(0, 14);
  const localFile = `./.sync-push-${stamp}.sql`;
  const objectUri = `gs://${c.bucket}/push-${stamp}.sql`;

  // 1. Dump LOCAL container → file.
  execSync(`${c.containerCmd} exec ${c.localContainer} pg_dump -U ${c.localUser} -d ${c.localDb} --no-owner --clean --if-exists > ${localFile}`,
    { stdio: "inherit", shell: "/bin/bash" });

  // 2. Upload to GCS.
  run("gsutil", ["cp", localFile, objectUri]);

  // 3. Import into prod (OVERWRITES — operator has confirmed).
  run("gcloud", ["sql", "import", "sql", c.prodInstance, objectUri,
    `--project=${c.prodProject}`, `--database=${c.prodDb}`, "--quiet"]);

  console.log(`Pushed local → prod ${c.prodInstance}/${c.prodDb}.`);
}

main();
```

- [ ] **Step 2: Add package + root scripts**

`packages/db/package.json` `"scripts"`, add:
```json
    "sync:push": "tsx src/sync/push-local-to-prod.ts"
```
Root `package.json` `"scripts"`, add:
```json
    "db:pull-prod": "pnpm --filter @novel/db sync:pull",
    "db:push-prod": "pnpm --filter @novel/db sync:push",
    "db:migrate-prod": "pnpm --filter @novel/db migrate:prod"
```

- [ ] **Step 3: Verify the operator gate blocks non-interactive callers**

Run: `cd C:/Users/ThomasCortebeeck/novel-experience-comm-flows && pnpm --filter @novel/db exec tsx src/sync/push-local-to-prod.ts --confirm novel-pg < /dev/null; echo "exit=$?"`
Expected: fails with "Operator-only command. Set NOVEL_OPERATOR=1 …" (or the TTY message), `exit=1`. **This proves AI/CI cannot push to prod.**

- [ ] **Step 4: Typecheck + commit**

```bash
pnpm --filter @novel/db typecheck
git add packages/db/src/sync/push-local-to-prod.ts packages/db/package.json package.json
git commit -m "feat(db-sync): push-local-to-prod CLI (operator-only) + script aliases"
```

---

### Task 5: Collapse CI deploy to single-project, prod-only

**Files:**
- Modify: `.github/workflows/deploy.yml`

**Context:** Today the workflow auto-deploys dev on push to `develop` and has separate dev/prod jobs against different projects. Target: dev never deploys to cloud; one manual, human-gated deploy to c405f with unsuffixed names.

- [ ] **Step 1: Remove the `develop` push trigger + `changes` job**

Edit the `on:` block to drop the `push:` branch trigger, leaving only `workflow_dispatch`. Delete the `changes` job and every `needs: changes` / `if: github.event_name == 'push' …` dev job (`deploy-web-dev`, `deploy-api-dev`, `deploy-worker-dev`).

- [ ] **Step 2: Retarget the prod jobs at c405f with unsuffixed names**

In `deploy-web-prod` / `deploy-api-prod` / `deploy-worker-prod`:
- `FIREBASE_PROJECT_ID` stays `novel-experience-c405f`.
- Replace `novel-prod-images` → `novel-images`, `novel-prod-api` → `novel-api`, `novel-prod-worker` → `novel-worker`, and `…:novel-prod-pg` → `…:novel-pg`.
- WIF/project/region secrets: use the c405f-project values (`WIF_PROVIDER_PROD`, `WIF_SERVICE_ACCOUNT_PROD`, `GCP_PROJECT_ID_PROD=novel-experience-c405f`, `GCP_REGION_PROD=europe-west1`). Keep the `production` GitHub Environment gate.
- `--add-cloudsql-instances=novel-experience-c405f:europe-west1:novel-pg`.

- [ ] **Step 3: Validate workflow YAML**

Run: `cd C:/Users/ThomasCortebeeck/novel-experience-comm-flows && python -c "import yaml,sys; yaml.safe_load(open('.github/workflows/deploy.yml')); print('yaml ok')"`
Expected: `yaml ok`. Confirm by search that no `-dev` job or `push:` trigger remains: `grep -nE 'deploy-.*-dev|push:' .github/workflows/deploy.yml` → only comments, if any.

- [ ] **Step 4: Commit**

```bash
git add .github/workflows/deploy.yml
git commit -m "ci: collapse deploy to single c405f project, prod-only manual deploy"
```

---

### Task 6: Collapse Terraform to single project (edit + plan only — no apply)

**Files:**
- Modify: `infra/variables.tf`, `infra/main.tf`

**Context:** IaC must describe the single-project reality. **AI does not `terraform apply`** (that mutates prod) — this task edits config and validates with `plan`. Apply is an operator runbook step.

- [ ] **Step 1: Pin single-project defaults in `variables.tf`**

Set defaults: `project_id = "novel-experience-c405f"`, `env = "prod"`, `region = "europe-west1"`, `db_name = "novel"`, `db_tier = "db-f1-micro"`. Keep `api_custom_domain = "api.novel-experience.com"`.

- [ ] **Step 2: Remove 2-env branching in `main.tf`**

- Cloud SQL: instance name → `novel-pg` (drop `${local.name_prefix}` if it yields `novel-prod`; set `name = "novel-pg"`). Keep `lifecycle { ignore_changes = [settings, root_password] }` (imported instance).
- Delete the now-unused dev secret resources (`google_secret_manager_secret.api_dev`/`worker_dev` + their `*_init` versions) and the `api_prod`/`worker_prod` split — the deploy mounts named secrets (`database-url`, `worker-shared-secret`, `whatsapp-*`, `resend-*`) created out-of-band, not TF placeholders. Leave a comment pointing to `infra/README.md` for the manual secret list.
- Cloud Run service names → `novel-api`, `novel-worker`; registry repo → `novel-images`.

- [ ] **Step 3: Validate**

Run: `cd C:/Users/ThomasCortebeeck/novel-experience-comm-flows/infra && terraform fmt -check && terraform validate`
Expected: formatted + "Success! The configuration is valid." (If `terraform` isn't installed locally, note it and defer `validate` to the runbook; still run `terraform fmt -check` if available.)

- [ ] **Step 4: Commit**

```bash
git add infra/variables.tf infra/main.tf
git commit -m "infra(tf): collapse to single project (novel-experience-c405f), one Cloud SQL"
```

---

### Task 7: Cutover + data-sync runbook and CLAUDE.md update

**Files:**
- Modify/Create: `infra/README.md`
- Modify: `CLAUDE.md` (repo)

- [ ] **Step 1: Write the runbook in `infra/README.md`**

Document, with exact commands and a **WHO** label on every step:

Phase 1 (AI-ok, per-run approval):
```bash
# Enable APIs on c405f
gcloud services enable run.googleapis.com sqladmin.googleapis.com secretmanager.googleapis.com \
  artifactregistry.googleapis.com compute.googleapis.com servicenetworking.googleapis.com \
  cloudscheduler.googleapis.com --project novel-experience-c405f
# Create the ONE Cloud SQL instance (always-on, smallest tier)
gcloud sql instances create novel-pg --project novel-experience-c405f \
  --database-version=POSTGRES_15 --tier=db-f1-micro --region=europe-west1 \
  --storage-size=10 --availability-type=zonal
gcloud sql databases create novel --instance novel-pg --project novel-experience-c405f
# Sync bucket + grant the instance SA object access
gsutil mb -p novel-experience-c405f -l europe-west1 gs://novel-experience-c405f-sql-sync
SA=$(gcloud sql instances describe novel-pg --project novel-experience-c405f --format='value(serviceAccountEmailAddress)')
gsutil iam ch serviceAccount:$SA:roles/storage.objectAdmin gs://novel-experience-c405f-sql-sync
# Artifact Registry
gcloud artifacts repositories create novel-images --repository-format=docker \
  --location=europe-west1 --project novel-experience-c405f
# Copy secrets from novel-exp-dev → c405f (repeat per secret name)
for S in database-url worker-shared-secret whatsapp-api-token whatsapp-app-secret \
  whatsapp-phone-id whatsapp-verify-token; do
  gcloud secrets versions access latest --secret=$S --project novel-exp-dev \
    | gcloud secrets create $S --project novel-experience-c405f --data-file=- ; done
# NOTE: update the database-url secret value to the new novel-pg socket path.
```

Phase 2 (mixed):
```bash
# AI-ok: export old DB (read-only)
gcloud sql export sql novel-dev-pg gs://novel-experience-c405f-sql-sync/cutover.sql \
  --project novel-exp-dev --database novel --offload
# OPERATOR-ONLY: import into the new prod instance
gcloud sql import sql novel-pg gs://novel-experience-c405f-sql-sync/cutover.sql \
  --project novel-experience-c405f --database novel
# AI-ok: confirm schema current (proxy + additive migration)
cloud-sql-proxy novel-experience-c405f:europe-west1:novel-pg --port 5433 --token "$(gcloud auth print-access-token)" &
DATABASE_URL='postgres://novel:<pw>@127.0.0.1:5433/novel' pnpm db:migrate-prod services/api/src/db/schema.sql
```

Phase 3 (human-gated): trigger the manual `Deploy` workflow (`environment=prod`); add DNS `CNAME api.novel-experience.com → ghs.googlehosted.com`; verify `curl -sS https://api.novel-experience.com/healthz`; confirm Firebase Hosting live channel.

Phase 4 (OPERATOR-ONLY): teardown novel-exp-dev resources + novel-exp-prod project (exact `gcloud … delete` commands, each prefixed `# OPERATOR-ONLY`).

Also document the data-sync commands: `pnpm db:pull-prod` (AI-ok), `NOVEL_OPERATOR=1 pnpm db:push-prod --confirm novel-pg` (operator-only), `pnpm db:migrate-prod <file>` (additive-only).

- [ ] **Step 2: Update `CLAUDE.md` infra block**

Replace the "Prod & DB reality — VERIFIED 2026-07-12" runbook's project topology with the consolidated target: one project `novel-experience-c405f`, one instance `novel-pg` (always-on), local-only dev, the safety split (AI reads prod / writes local; operator-only for prod writes + teardown), and pointers to `infra/README.md` + `pnpm db:*-prod` scripts. Mark novel-exp-dev / novel-exp-prod as "being decommissioned (Phase 4)".

- [ ] **Step 3: Commit**

```bash
git add infra/README.md CLAUDE.md
git commit -m "docs(infra): single-project cutover + data-sync runbook; update CLAUDE.md"
```

---

### Task 8: Guided cloud cutover (OPERATIONAL — executed from the runbook, gated)

**Not a code task. No TDD.** Execute `infra/README.md` Phases 1–4 in order, honoring every WHO label:
- Phase 1 provisioning + Phase 2 export + schema-migration: AI-ok, each with your per-run approval.
- Phase 2 import into prod + Phase 4 teardown: **you run these** (operator-only).
- Phase 3 deploy + DNS: human-gated deploy; verify `api.` + `app.` resolve before any teardown.

Stop after Phase 3 and verify the live site end-to-end before scheduling Phase 4. Nothing here is auto-run by the plan executor.

---

## Self-Review

**Spec coverage:** §2 goals → Tasks 1–8; §3 target arch → Tasks 5–7 + runbook; §5 phases → Task 7 runbook + Task 8; §6 safety model → Task 1 guards + Tasks 2/4 gates (verified by Step tests); §7 data-sync tooling → Tasks 2–4; §8 IaC/CI → Tasks 5–6; §9 cost → realized by single always-on instance (Task 7 Phase 1); §10 risks → additive phasing (Task 8 ordering); §11 operator prereqs → Task 7 runbook. No gaps.

**Placeholder scan:** `<pw>` in the runbook is an intentional operator-supplied secret (never hardcode a prod password); all code steps carry full code. No TBD/TODO.

**Type consistency:** `SyncConfig`, `OperatorGuardInput`, `resolveSyncConfig`, `assertAdditiveMigration`, `assertOperatorConfirmed`, `run` names are identical across the tasks that define and consume them. `--confirm <prodInstance>` token = `novel-pg` consistently.
