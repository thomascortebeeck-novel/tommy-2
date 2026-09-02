// Orchestrates the AI skills by spawning the LOCAL `claude` CLI headlessly. Per ADR-0008.
// Two scopes (ADR-0010): "account" (Work + Market Intelligence) and "market" (Market only).
// Each run spawns `claude -p` as a detached background job, tracks lifecycle in the scope's
// status.json, and logs to the scope's <kind>.log. Non-blocking: returns immediately.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ROOT, paths, ensureDir } from "./paths.mjs";
import { setStatus as setAccountStatus, STATUS } from "./subscriptions.mjs";
import { setMarketStatus } from "./markets.mjs";

const MODEL = process.env.CLAUDE_MODEL || "sonnet";
const TIMEOUT_MS = Number(process.env.CLAUDE_JOB_TIMEOUT_MS || 720000); // 12 min
const IS_WIN = process.platform === "win32";

const SCOPES = {
  account: {
    outDir: (slug) => paths.output(slug),
    setStatus: setAccountStatus,
    clear: ["email.md", "account-page.html", "account-image.png", "review.json", "approved.json", "email.eml", "learn-summary.md"],
  },
  market: {
    outDir: (slug) => paths.marketOutput(slug),
    setStatus: setMarketStatus,
    clear: ["landing-page.html", "linkedin-post.md", "market-image.png", "review.json", "approved.json", "learn-summary.md"],
  },
};

const FAST = `You are running headlessly to execute a project skill. Do not ask questions; complete autonomously, then stop. Work FAST: single pass, do not explore the codebase, read only what the skill names.`;

function prompt(scope, kind, name, slug) {
  if (scope === "account") {
    if (kind === "analyse") {
      return `${FAST} Use the analyse-account skill at .claude/skills/analyse-account/SKILL.md to analyse the company "${name}". Run scripts/fetch-work-intelligence.mjs (Source 2), read the Market Intelligence file (Source 1), then write output/${slug}/insight-brief.md and insight-brief.json. Use only the exact links the skill names. Obey brand/voice.md + claim discipline.`;
    }
    return `${FAST} Use the asset-account skill at .claude/skills/asset-account/SKILL.md for "${name}" (slug "${slug}"). Write output/${slug}/email.md (UTM-tagged links), output/${slug}/account-page.html, and output/${slug}/seo.json. Make the image with Higgsfield: run node scripts/generate-base-image.mjs --company "${name}" --slug ${slug} (skip if the base PNG is already cached), then node scripts/composite-image.mjs --company "${name}" --slug ${slug} --stat "<lead augmentable stat from Source 2>". Run the review gate into output/${slug}/review.json. Do NOT write approved.json.`;
  }
  // market — slug (e.g. "banking") differs from the label "${name}" (e.g. "US Banking").
  if (kind === "analyse") {
    return `${FAST} Use the analyse-market skill at .claude/skills/analyse-market/SKILL.md for the market "${name}" (slug "${slug}"). Source 1 is data/${slug}-market-intelligence.md — the ONLY source (NO Work Intelligence). Write output/market/${slug}/market-brief.md and market-brief.json with the most interesting publishable insights. Obey brand/voice.md + claim discipline (directional; exclude 2026; do not print "2026" in published assets).`;
  }
  return `${FAST} Use the asset-market skill at .claude/skills/asset-market/SKILL.md for "${name}" (slug "${slug}"). Write output/market/${slug}/landing-page.html (branded sector page from the brief), output/market/${slug}/linkedin-post.md (a LinkedIn post that LINKS to http://localhost:3000/market/${slug}), output/market/${slug}/seo.json, and output/market/${slug}/keywords.json (Google Ads plan). Make the image with Higgsfield: run node scripts/generate-base-image.mjs --scope market --company "${name}" --slug ${slug} (skip if cached), then node scripts/composite-image.mjs --scope market --company "${name}" --slug ${slug} --stat "<lead market stat>". Run the review gate into output/market/${slug}/review.json. Do NOT write approved.json.`;
}

function spawnJob(scope, slug, kind, name) {
  const cfg = SCOPES[scope];
  const dir = cfg.outDir(slug);
  ensureDir(dir);
  const log = fs.openSync(path.join(dir, `${kind}.log`), "a");
  const argv = ["-p", "--permission-mode", "bypassPermissions", "--model", MODEL, "--add-dir", JSON.stringify(ROOT)];
  const child = IS_WIN
    ? spawn(`claude ${argv.join(" ")}`, { cwd: ROOT, shell: true, stdio: ["pipe", log, log], windowsHide: true })
    : spawn("claude", argv, { cwd: ROOT, stdio: ["pipe", log, log] });

  child.stdin.write(prompt(scope, kind, name, slug));
  child.stdin.end();

  const timer = setTimeout(() => {
    try { child.kill(); } catch {}
    cfg.setStatus(slug, STATUS.ERROR, { error: `${kind} timed out after ${TIMEOUT_MS}ms`, job: kind });
  }, TIMEOUT_MS);

  child.on("error", (err) => {
    clearTimeout(timer);
    cfg.setStatus(slug, STATUS.ERROR, { error: `failed to spawn claude: ${err.message}`, job: kind });
  });

  child.on("exit", (code) => {
    clearTimeout(timer);
    try { fs.closeSync(log); } catch {}
    if (code === 0) {
      cfg.setStatus(slug, kind === "analyse" ? STATUS.ANALYSED : STATUS.ASSETS_READY, { job: kind });
      return;
    }
    // Surface the common failure modes with an actionable hint instead of a bare code.
    let tail = "";
    try { tail = fs.readFileSync(path.join(dir, `${kind}.log`), "utf8").slice(-2000); } catch {}
    let error = `${kind} exited with code ${code} (see ${kind}.log)`;
    if (/401|invalid authentication|authenticate|not logged in|unauthorized/i.test(tail)) {
      error = `The local "claude" CLI is not authenticated (401). The app runs skills through it (ADR-0008) — open a terminal, run "claude", and /login (or "claude setup-token"), then retry.`;
    } else if (/credit|quota|rate limit/i.test(tail)) {
      error = `${kind} failed: the claude CLI reported a credit/quota/rate limit. Check the account, then retry.`;
    }
    cfg.setStatus(slug, STATUS.ERROR, { error, job: kind });
  });

  child.unref();
  return child.pid;
}

function clearDownstream(scope, slug) {
  const cfg = SCOPES[scope];
  const dir = cfg.outDir(slug);
  for (const f of cfg.clear) {
    try { fs.rmSync(path.join(dir, f)); } catch {}
  }
}

// ---- Account (unchanged API) ----
export function runAnalyse(slug, company) {
  clearDownstream("account", slug);
  setAccountStatus(slug, STATUS.ANALYSING, { job: "analyse", startedAt: new Date().toISOString() });
  return { ok: true, pid: spawnJob("account", slug, "analyse", company), status: STATUS.ANALYSING };
}
export function runAssets(slug, company) {
  setAccountStatus(slug, STATUS.ASSETS_BUILDING, { job: "assets", startedAt: new Date().toISOString() });
  return { ok: true, pid: spawnJob("account", slug, "assets", company), status: STATUS.ASSETS_BUILDING };
}

// ---- Market ----
export function runAnalyseMarket(slug, name) {
  clearDownstream("market", slug);
  setMarketStatus(slug, STATUS.ANALYSING, { job: "analyse", startedAt: new Date().toISOString() });
  return { ok: true, pid: spawnJob("market", slug, "analyse", name), status: STATUS.ANALYSING };
}
export function runAssetsMarket(slug, name) {
  setMarketStatus(slug, STATUS.ASSETS_BUILDING, { job: "assets", startedAt: new Date().toISOString() });
  return { ok: true, pid: spawnJob("market", slug, "assets", name), status: STATUS.ASSETS_BUILDING };
}
