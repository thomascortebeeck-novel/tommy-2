/**
 * ⚠️ OPERATOR-ONLY — NEVER run as AI/CI (spec §6). Pushes LOCAL data INTO prod,
 * which can overwrite production. Blocked unless: NOVEL_OPERATOR=1, an interactive
 * TTY, and --confirm <prod-instance-name>.
 */
import { execFileSync } from "node:child_process";
import { closeSync, openSync, unlinkSync } from "node:fs";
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

  // 1. Dump LOCAL container → file (no shell — argv only, stdout redirected via fd).
  const fd = openSync(localFile, "w");
  try {
    execFileSync(c.containerCmd,
      ["exec", c.localContainer, "pg_dump", "-U", c.localUser, "-d", c.localDb, "--no-owner", "--clean", "--if-exists"],
      { stdio: ["inherit", fd, "inherit"] });
  } finally {
    closeSync(fd);
  }

  // 2. Upload to GCS.
  run("gsutil", ["cp", localFile, objectUri]);

  // 3. Import into prod (OVERWRITES — operator has confirmed).
  run("gcloud", ["sql", "import", "sql", c.prodInstance, objectUri,
    `--project=${c.prodProject}`, `--database=${c.prodDb}`, "--quiet"]);

  // 4. Remove the local dump now that the push succeeded (mirrors
  // pull-prod-to-local.ts). Left on disk only if a step above threw, for
  // inspection. The dump is a full local DB snapshot — never keep it around.
  unlinkSync(localFile);

  console.log(`Pushed local → prod ${c.prodInstance}/${c.prodDb}.`);
}

main();
