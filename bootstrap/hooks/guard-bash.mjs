#!/usr/bin/env node
// Claude Code PreToolUse guard for Bash. Reads hook JSON on stdin, inspects the
// command, and blocks catastrophic operations (or asks for confirmation on
// merely-dangerous ones). Allow = exit 0 with no output.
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

let payload = {};
try {
  payload = JSON.parse((await readStdin()) || "{}");
} catch {
  process.exit(0); // can't parse -> don't interfere
}

const cmd = String(payload?.tool_input?.command ?? "");
if (!cmd.trim()) process.exit(0);

// --- DENY: catastrophic / irreversible ---
const DENY = [
  { re: /\brm\s+-[a-z]*r[a-z]*f[a-z]*\s+(\/|~|\/\*|\$HOME)(\s|$)/i, why: "recursive force-delete of root/home" },
  { re: /\brm\s+-[a-z]*f[a-z]*r[a-z]*\s+(\/|~|\/\*|\$HOME)(\s|$)/i, why: "recursive force-delete of root/home" },
  { re: /:\s*\(\s*\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/, why: "fork bomb" },
  { re: /git\s+push\b[^\n]*(--force|--force-with-lease|\s-f\b|\s\+)[^\n]*\b(main|master|production|prod)\b/i, why: "force-push to a protected branch (main/master/prod)" },
  { re: /git\s+push\b[^\n]*\b(main|master|production|prod)\b[^\n]*(--force|--force-with-lease|\s-f\b)/i, why: "force-push to a protected branch (main/master/prod)" },
  { re: /drizzle-kit\s+drop\b/i, why: "drizzle-kit drop (destroys schema/data)" },
  { re: /\b(DROP\s+(DATABASE|SCHEMA|TABLE)|TRUNCATE\s+TABLE)\b/i, why: "destructive SQL (DROP/TRUNCATE)" },
  { re: /git\s+reset\s+--hard\s+(origin\/)?(main|master)\b/i, why: "hard reset onto main/master" },
];

// --- ASK: dangerous but sometimes intended ---
const ASK = [
  { re: /git\s+push\b[^\n]*(--force\b|--force-with-lease\b|\s-f\b|\s\+)/i, why: "force-push" },
  { re: /git\s+reset\s+--hard\b/i, why: "git reset --hard discards uncommitted work" },
  { re: /git\s+clean\s+-[a-z]*f/i, why: "git clean -f deletes untracked files" },
];

function emit(decision, reason) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: decision,
        permissionDecisionReason: reason,
      },
    })
  );
  process.exit(0);
}

for (const r of DENY) if (r.re.test(cmd)) emit("deny", `Blocked by guard-bash: ${r.why}.`);
for (const r of ASK) if (r.re.test(cmd)) emit("ask", `guard-bash wants confirmation: ${r.why}.`);

process.exit(0); // allow
