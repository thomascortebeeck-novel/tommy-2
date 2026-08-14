#!/usr/bin/env node
// USER-LEVEL PreToolUse(Bash) guard — applies to ALL projects.
// Standing safety rules, enforced regardless of permission mode (hooks run even
// under bypassPermissions):
//   1) The AI never sends email .................. DENY
//   2) Prod is manual + admin-only ............... DENY
//        (push/merge to main|master|production, gh pr merge, releases)
//   3) Any other GitHub push / PR create ......... ASK (explicit per-push OK)
//   4) Deleting rows in a database ............... ASK
//        (SQL DELETE/TRUNCATE/DROP, ORM .delete()/.destroy(), redis DEL/FLUSH, ...)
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

// 1) EMAIL — never sent by the AI
const EMAIL = [
  /\bsendmail\b/, /\bssmtp\b/, /\bswaks\b/, /\bmailx\b/, /\bmutt\b/, /(^|[;&|]\s*)mail\s+-/,
  /\bnodemailer\b/, /\bsmtplib\b/, /smtp\.send/, /transporter\.send/,
  /api\.sendgrid\.com/, /api\.mailgun\.net/, /api\.postmarkapp\.com/, /api\.resend\.com/,
  /email-smtp\.[a-z0-9-]+\.amazonaws\.com/, /graph\.microsoft\.com\/.*sendmail/, /\/sendmail\b/,
  /\bsend[-_ ]?e?mail\b/, /\bemail[-_ ]?send\b/, /\bsend[-_ ]?campaign\b/,
  /\bcold[-_ ]?email\b[\s\S]*\b(send|run|trigger|blast|dispatch)\b/,
];
if (EMAIL.some((re) => re.test(c))) {
  decide("deny", "BLOCKED: the AI must never send email. Email flows are admin-only — configured and triggered manually by an admin.");
}

// 2) PROD — manual + admin-only
const gitPush = /\bgit\s+push\b/.test(c);
const prodBranch = /(^|[\s:\/])(main|master|production)(\b|$)/.test(c) || /:(main|master|production)\b/.test(c);
const ghMerge = /\bgh\s+pr\s+merge\b/.test(c);
const ghRelease = /\bgh\s+release\s+(create|edit|delete)/.test(c);
const ghPrCreate = /\bgh\s+pr\s+create\b/.test(c);
if ((gitPush && prodBranch) || ghMerge || ghRelease) {
  decide("deny", "BLOCKED: don't merge to prod or push directly to main/master/production. You MAY open a merge request instead (push a branch + `gh pr create` — allowed with confirmation); the admin then confirms the merge in the GitHub UI. (gh pr merge / direct main push / releases are admin-only.)");
}

// 4) DATABASE row deletion — always ask
const DBDEL = [
  /\bdelete\s+from\b/, /\btruncate\s+table\b/, /\bdrop\s+table\b/, /\bdrop\s+database\b/,
  /\b(psql|mysql|mariadb|sqlite3?|mongosh?|redis-cli|cockroach|usql|supabase|prisma|drizzle)\b[\s\S]*\b(truncate|delete|drop\s+(table|database))\b/,
  /\.delete(one|many)?\s*\(/, /\.deletemany\b/, /\.deleteone\b/, /\.destroy\s*\(/, /\.del\s*\(\s*\)/,
  /\bflushall\b/, /\bflushdb\b/,
];
if (DBDEL.some((re) => re.test(c))) {
  decide("ask", "Confirm: this looks like it DELETES rows from a database. Deleting database rows always requires your explicit approval.");
}

// 3) Any other GitHub push / PR create — require explicit OK
if (gitPush || ghPrCreate) {
  decide("ask", "Confirm this push to GitHub. Policy: every push needs your explicit OK; prod (main/master) is manual-only.");
}

allow();
