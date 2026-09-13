#!/usr/bin/env node
/**
 * Convenience: store the Claude Max token in .env and verify the CEO LLM layer.
 *
 * Usage (after `claude setup-token` prints a token):
 *   node paperclip/set-token.mjs <token>
 *   # or:  echo <token> | node paperclip/set-token.mjs
 *
 * Writes CLAUDE_CODE_OAUTH_TOKEN into .env (gitignored), then runs the CEO
 * driver so you immediately see "claudeLlm":true.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..");
const envPath = resolve(repoRoot, ".env");

let token = (process.argv[2] || "").trim();
if (!token) {
  try { token = readFileSync(0, "utf8").trim(); } catch { /* no stdin */ }
}
if (!token) {
  console.error("No token provided. Run `claude setup-token`, then: node paperclip/set-token.mjs <token>");
  process.exit(1);
}
if (token.length < 20) {
  console.error("That doesn't look like a token (too short). Aborting without writing.");
  process.exit(1);
}

let env = existsSync(envPath) ? readFileSync(envPath, "utf8") : "";
const line = `CLAUDE_CODE_OAUTH_TOKEN=${token}`;
if (/^CLAUDE_CODE_OAUTH_TOKEN=.*$/m.test(env)) {
  env = env.replace(/^CLAUDE_CODE_OAUTH_TOKEN=.*$/m, line);
} else {
  env += (env.endsWith("\n") || env === "" ? "" : "\n") + line + "\n";
}
writeFileSync(envPath, env);
console.log("Wrote CLAUDE_CODE_OAUTH_TOKEN to .env (gitignored). Verifying...");

const r = spawnSync("node", ["paperclip/ceo.mjs"], {
  cwd: repoRoot,
  encoding: "utf8",
  shell: true,
  windowsHide: true
});
process.stdout.write(r.stdout || "");
process.stderr.write(r.stderr || "");
