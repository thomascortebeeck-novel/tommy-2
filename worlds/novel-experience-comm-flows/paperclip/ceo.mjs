#!/usr/bin/env node
/**
 * Novel Experience - CEO driver (PRD section 19).
 *
 * The command a Paperclip `process` agent runs each heartbeat. Mirrors
 * trader-paperclip: the agent is a process adapter and the process uses the
 * local `claude` CLI (ANTHROPIC_MODE=claude_cli) for reasoning.
 *
 * Every heartbeat it does DETERMINISTIC CEO work with zero LLM cost:
 *   1. runs the Verifier (`pnpm verify`) and records the gate verdict,
 *   2. reads git + backlog state,
 *   3. writes a standup to paperclip/standups/.
 * If a valid Claude (Max) login is present it ALSO asks the CEO model for next
 * actions, and reports the EXACT reason when it is not (401 / not-found / timeout).
 *
 * Auth resolution order for the LLM layer:
 *   1. CLAUDE_CODE_OAUTH_TOKEN from the environment,
 *   2. CLAUDE_CODE_OAUTH_TOKEN from .env (loaded below),
 *   3. the stored `claude` CLI login (~/.claude). Mint a fresh one with
 *      `claude setup-token` if headless calls 401.
 *
 * Run manually:  node paperclip/ceo.mjs
 * Via Paperclip: paperclipai agent heartbeat:invoke <ceoAgentId>
 */
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "..");
const standupDir = resolve(here, "standups");
const isWin = process.platform === "win32";

/** Minimal .env loader (no dependency) - only fills vars not already set. */
function loadDotEnv() {
  const envPath = resolve(repoRoot, ".env");
  if (!existsSync(envPath)) return;
  for (const raw of readFileSync(envPath, "utf8").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (key && process.env[key] === undefined) process.env[key] = val;
  }
}
loadDotEnv();

/** Strip harness ANTHROPIC_ and CLAUDE env vars (PRD section 17 - they cause 401),
 *  but keep a CLAUDE_CODE_OAUTH_TOKEN if the operator provided one. */
function maxEnv() {
  const token = process.env.CLAUDE_CODE_OAUTH_TOKEN;
  const env = { ...process.env };
  for (const k of Object.keys(env)) {
    if (/^ANTHROPIC_/i.test(k) || /^CLAUDE/i.test(k)) delete env[k];
  }
  env.ANTHROPIC_MODE = "claude_cli";
  if (token) env.CLAUDE_CODE_OAUTH_TOKEN = token;
  return env;
}

/** Run a shell command STRING (no args array -> no DEP0190 warning). */
function run(cmd, { input, env, timeout } = {}) {
  return spawnSync(cmd, {
    cwd: repoRoot,
    encoding: "utf8",
    shell: true,
    windowsHide: true,
    input,
    env,
    timeout
  });
}

/** 1) Verifier - deterministic gate verdict. */
function runVerify() {
  const r = run("pnpm verify");
  const out = `${r.stdout ?? ""}`;
  const line = out.split("\n").reverse().find((l) => l.trim().startsWith("{"));
  try {
    return { ok: r.status === 0, verdict: line ? JSON.parse(line) : null };
  } catch {
    return { ok: r.status === 0, verdict: null };
  }
}

/** 2) Git state (branch name works even on an unborn branch). */
function gitState() {
  const branch =
    run("git branch --show-current").stdout?.trim() ||
    run("git rev-parse --abbrev-ref HEAD").stdout?.trim() ||
    "(none)";
  const dirty = run("git status --porcelain").stdout?.trim() || "";
  return { branch, dirtyFiles: dirty ? dirty.split("\n").length : 0 };
}

/** Call the CEO model. Returns {ok, text, error} with a precise failure reason. */
function ceoPlan(state) {
  const promptPath = resolve(here, "ceo-prompt.md");
  const charter = existsSync(promptPath) ? readFileSync(promptPath, "utf8") : "";
  const prompt =
    `${charter}\n\n## Current state (machine-gathered)\n${JSON.stringify(state, null, 2)}\n\n` +
    `Produce a terse standup: (a) gate status, (b) done vs outstanding, ` +
    `(c) the next 3 concrete actions toward the Definition of Done. ` +
    `Do not write code. Max 200 words.`;
  const r = run("claude -p --model opus", { input: prompt, env: maxEnv(), timeout: 240000 });
  const text = (r.stdout ?? "").trim();
  const err = `${r.stderr ?? ""}${r.error ? " " + r.error.message : ""}`.trim();

  if (r.error && r.error.code === "ENOENT") {
    return { ok: false, text: "", error: "claude CLI not found on PATH" };
  }
  if (r.signal === "SIGTERM" || (r.error && /ETIMEDOUT|timed out/i.test(err))) {
    return { ok: false, text: "", error: "claude call timed out (240s)" };
  }
  if (/401|authenticate|invalid auth|unauthor/i.test(text + " " + err)) {
    return { ok: false, text: "", error: "claude auth failed (401) - run `claude setup-token`" };
  }
  if (r.status !== 0 || !text) {
    return { ok: false, text: "", error: err ? err.slice(0, 200) : `exit ${r.status}, empty output` };
  }
  return { ok: true, text, error: null };
}

function main() {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const verify = runVerify();
  const git = gitState();
  const tokenSource = process.env.CLAUDE_CODE_OAUTH_TOKEN ? "CLAUDE_CODE_OAUTH_TOKEN" : "stored ~/.claude login";

  const state = { verify: verify.verdict, gatesGreen: verify.ok, git, tokenSource };
  const plan = ceoPlan(state);

  const analysis = plan.ok
    ? `## CEO analysis\n${plan.text}`
    : `## CEO analysis (deterministic - LLM disabled)\n` +
      `LLM planning is off: **${plan.error}**.\n` +
      `Enable it (one-time, operator):\n` +
      "```\nclaude setup-token   # then put CLAUDE_CODE_OAUTH_TOKEN=... in .env\n```\n" +
      `The company still runs: the Verifier gates every heartbeat and this standup tracks state. ` +
      `Gates are currently ${verify.ok ? "GREEN" : "RED"}; ` +
      `next: finish DoD #7 - push branch \`${git.branch}\` and open the PR (human-gated).`;

  const md = [
    `# CEO standup - ${stamp}`,
    ``,
    `**Gate (pnpm verify):** ${verify.ok ? "GREEN" : "RED"} - \`${JSON.stringify(verify.verdict)}\``,
    `**Branch:** ${git.branch} - uncommitted files: ${git.dirtyFiles}`,
    `**Claude (Max) LLM layer:** ${plan.ok ? "available (" + tokenSource + ")" : "disabled - " + plan.error}`,
    ``,
    analysis,
    ``
  ].join("\n");

  mkdirSync(standupDir, { recursive: true });
  const file = resolve(standupDir, `standup-${stamp}.md`);
  writeFileSync(file, md);

  console.log(JSON.stringify({
    ok: true,
    gatesGreen: verify.ok,
    claudeLlm: plan.ok,
    llmError: plan.ok ? null : plan.error,
    branch: git.branch,
    standup: file
  }));
}

main();
