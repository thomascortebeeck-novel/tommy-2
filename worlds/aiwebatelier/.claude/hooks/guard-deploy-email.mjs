#!/usr/bin/env node
// Claude Code PreToolUse(Bash) guard. Enforces two standing rules REGARDLESS of
// permission mode (hooks run even under bypassPermissions):
//
//   1) PROD is manual-only. Pushing/merging to `main`, PR merges/releases, and
//      prod Firebase deploys/rollouts are DENIED. Dev work goes to `develop`
//      (the dev env). An admin promotes to prod by hand.
//   2) The AI never sends email. Email-send commands are DENIED. Email flows are
//      admin-only: an admin sets them up and triggers them manually.
//
//   Any other GitHub push / PR create is gated with ASK (explicit per-push OK),
//   so nothing reaches GitHub automatically.
//
// Decisions use PreToolUse hookSpecificOutput.permissionDecision.
import process from "node:process";

function readStdin() {
  return new Promise((resolve) => {
    let d = "";
    if (process.stdin.isTTY) return resolve("");
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (c) => (d += c));
    process.stdin.on("end", () => resolve(d));
    setTimeout(() => resolve(d), 800);
  });
}
function decide(permissionDecision, permissionDecisionReason) {
  process.stdout.write(JSON.stringify({
    hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision, permissionDecisionReason },
  }));
  process.exit(0);
}
const allow = () => process.exit(0);

let p = {};
try { p = JSON.parse((await readStdin()) || "{}"); } catch { allow(); }
if (p.tool_name !== "Bash") allow();
const cmd = String(p?.tool_input?.command || "");
if (!cmd.trim()) allow();
const c = cmd.toLowerCase();

// ---------- 1. EMAIL: never sent by the AI ----------
const EMAIL = [
  /\bsendmail\b/, /\bssmtp\b/, /\bswaks\b/, /\bmailx\b/, /\bmutt\b/,
  /(^|[;&|]\s*)mail\s+-/,
  /\bnodemailer\b/, /\bsmtplib\b/, /smtp\.send/, /transporter\.send/,
  /api\.sendgrid\.com/, /api\.mailgun\.net/, /api\.postmarkapp\.com/, /api\.resend\.com/,
  /email-smtp\.[a-z0-9-]+\.amazonaws\.com/,
  /graph\.microsoft\.com\/.*sendmail/, /\/sendmail\b/,
  /\bsend[-_ ]?e?mail\b/, /\bemail[-_ ]?send\b/, /\bsend[-_ ]?campaign\b/,
  /\bcold[-_ ]?email\b[\s\S]*\b(send|run|trigger|blast|dispatch)\b/,
];
if (EMAIL.some((re) => re.test(c))) {
  decide("deny",
    "BLOCKED by policy: the AI must never send email. Email flows are admin-only — an admin sets them up and triggers them manually. (.claude/hooks/guard-deploy-email.mjs)");
}

// ---------- 2. PROD deploys: never automatic ----------
const isGitPush = /\bgit\s+push\b/.test(c);
const isGhMerge = /\bgh\s+pr\s+merge\b/.test(c);
const isGhRelease = /\bgh\s+release\s+(create|edit|delete)/.test(c);
const isGhPrCreate = /\bgh\s+pr\s+create\b/.test(c);
const touchesMain = /(^|[\s:\/])main(\b|$)/.test(c) || /:main\b/.test(c);
const isFirebaseDeploy = /\bfirebase\b/.test(c) && /(deploy|rollouts:create)\b/.test(c);
const mentionsProd = /(agency-site-prod|\bprod\b|\bmain\b)/.test(c);

if ((isGitPush && touchesMain) || isGhMerge || isGhRelease || (isFirebaseDeploy && mentionsProd)) {
  decide("deny",
    "BLOCKED by policy: prod is manual-only. Pushing/merging to `main`, PR merges/releases, and prod Firebase deploys must be done by an admin by hand. Dev work targets the `develop` branch (dev env). (.claude/hooks/guard-deploy-email.mjs)");
}

// ---------- 3. Any other GitHub push / PR create: require explicit OK ----------
if (isGitPush || isGhPrCreate || isFirebaseDeploy) {
  decide("ask",
    "Confirm before this reaches GitHub/hosting. Policy: every push needs your explicit OK, and only to `develop` (dev env) — never `main`/prod automatically.");
}

allow();
