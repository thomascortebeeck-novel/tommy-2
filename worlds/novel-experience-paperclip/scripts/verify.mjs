#!/usr/bin/env node
/**
 * Verifier (PRD §18) — deterministic, no LLM. Runs the gate commands and
 * emits a single-line JSON verdict the CEO reads. Spends $0 Max quota.
 */
import { spawnSync } from "node:child_process";

const steps = [
  ["lint", ["pnpm", "lint"]],
  ["typecheck", ["pnpm", "typecheck"]],
  ["test", ["pnpm", "test:coverage"]],
  ["i18n", ["pnpm", "--filter", "@novel/web", "i18n:check"]]
];

const results = {};
let ok = true;

for (const [name, [cmd, ...args]] of steps) {
  const r = spawnSync(cmd, args, {
    stdio: ["ignore", "pipe", "pipe"],
    shell: process.platform === "win32",
    encoding: "utf8"
  });
  const passed = r.status === 0;
  ok = ok && passed;
  results[name] = { passed, code: r.status ?? -1 };
  if (!passed) {
    process.stderr.write(`\n[verify:${name}] FAILED\n${r.stdout ?? ""}${r.stderr ?? ""}\n`);
  }
}

process.stdout.write(JSON.stringify({ ok, results }) + "\n");
process.exit(ok ? 0 : 1);
