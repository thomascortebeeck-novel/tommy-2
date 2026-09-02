#!/usr/bin/env node
// Claude Code PostToolUse hook (Write|Edit). When a TypeScript file is edited,
// runs `pnpm --filter <owning-package> typecheck` and, on failure, blocks so the
// errors are fed back to Claude to fix. Silent on success / non-TS files.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// repo root = two levels up from <repo>/.claude/hooks/
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

function readStdin() {
  return new Promise((resolve) => {
    let data = "";
    if (process.stdin.isTTY) return resolve("");
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (c) => (data += c));
    process.stdin.on("end", () => resolve(data));
    setTimeout(() => resolve(data), 800);
  });
}

function ok() { process.exit(0); }

let payload = {};
try { payload = JSON.parse((await readStdin()) || "{}"); } catch { ok(); }

const filePath = payload?.tool_input?.file_path || payload?.tool_response?.filePath;
if (!filePath) ok();
if (!/\.(ts|tsx|mts|cts)$/i.test(filePath)) ok();

const abs = path.resolve(filePath);
if (!abs.startsWith(REPO_ROOT)) ok(); // edited file outside this repo

// Walk up from the file to the nearest package.json that defines a `typecheck`
// script, without leaving the repo.
let dir = path.dirname(abs);
let pkgName = null;
while (dir.startsWith(REPO_ROOT)) {
  const pj = path.join(dir, "package.json");
  if (existsSync(pj)) {
    try {
      const json = JSON.parse(readFileSync(pj, "utf8"));
      if (json.scripts && json.scripts.typecheck) { pkgName = json.name; break; }
    } catch { /* ignore malformed */ }
  }
  if (dir === REPO_ROOT) break;
  dir = path.dirname(dir);
}
if (!pkgName) ok(); // no typecheck script owns this file (e.g. agency-site, shared)

try {
  execFileSync("pnpm", ["--filter", pkgName, "typecheck"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    shell: true, // pnpm is a .cmd shim on Windows
  });
  ok(); // typecheck passed
} catch (e) {
  const out = `${e.stdout || ""}${e.stderr || ""}`.trim().slice(-4000);
  process.stdout.write(
    JSON.stringify({
      decision: "block",
      reason: `Typecheck failed for package "${pkgName}" after editing ${path.basename(abs)}:\n\n${out}`,
    })
  );
  process.exit(0);
}
