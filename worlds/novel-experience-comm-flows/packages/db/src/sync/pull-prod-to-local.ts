/**
 * Pull prod data INTO the local podman DB (spec §7, AI-ok).
 * Read-only on prod (gcloud sql export). Overwrites the disposable LOCAL db only.
 */
import { execFileSync } from "node:child_process";
import { closeSync, openSync, unlinkSync } from "node:fs";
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

  // 4. Load the dump into the LOCAL container over stdin (no shell — argv only).
  const fd = openSync(localFile, "r");
  try {
    execFileSync(c.containerCmd, ["exec", "-i", c.localContainer, "psql", "-U", c.localUser, "-d", c.localDb],
      { stdio: [fd, "inherit", "inherit"] });
  } finally {
    closeSync(fd);
  }

  // 5. Clean up the downloaded prod dump now that it's loaded.
  unlinkSync(localFile);

  console.log(`Pulled prod → local ${c.localContainer}/${c.localDb}. Dump: ${objectUri}`);
}

main();
