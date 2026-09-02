# Design: CI Auto-Fix (free/local) + Local Safety Hooks

**Date:** 2026-05-27
**Repo:** `thomas-aiwebatelier/aiwebatelier` (pnpm monorepo)
**Status:** Awaiting user review before implementation plan

## 1. Goal

The user wants Claude to automatically open a PR with a fix when errors/alerts
occur. The original idea ("channels" → always-on instance) does not fit:
channels only pipe Telegram/Discord/iMessage messages into a session that must
stay open. This design delivers the real intent within the user's constraints.

## 2. Key constraint (decided)

The user has a **Claude Max subscription** and wants to avoid metered API cost.

Researched reality (2026-05-27):
- Max covers **interactive** Claude Code use only.
- From **2026-06-15**, all *programmatic* use (GitHub Actions, headless
  `claude -p`, Agent SDK) is billed from a separate "Agent SDK credit pool" at
  API rates — **not** Max quota.
- The `CLAUDE_CODE_OAUTH_TOKEN` (`claude setup-token`) route for GitHub Actions
  is unreliable (tokens expire ~daily, issue #727) **and** post-June-15 is not
  free anyway.

**Conclusion:** truly always-on + free does not exist. The free path is work
done *inside the interactive session the user already pays for*. The user chose
the **free/local** path for auto-fix; the paid always-on Action is documented
as a future upgrade only.

## 3. Scope

**In scope**
- Part 1: a local `/fix-ci` slash command (runs in interactive Claude Code).
- Part 2: three local hooks in the repo's `.claude/settings.json`.

**Out of scope (future upgrade, §8)**
- GitHub Actions auto-fix with `ANTHROPIC_API_KEY` (paid, always-on).
- Auto-fixing deploy workflows (Firebase/Cloudflare) — too risky.
- Auto-merge — every fix is a PR for human review.

## 4. Part 1 — `/fix-ci` local command

**What:** a project slash command at `.claude/commands/fix-ci.md`. When the user
runs `/fix-ci` (optionally `/loop 10m /fix-ci` to poll while working), Claude:

1. Finds the latest **failed** CI run for the current branch via
   `gh run list --branch <branch> --status failure --limit 5 --json ...`.
2. Pulls failing logs: `gh run view <id> --log-failed`.
3. Reproduces locally: `pnpm install --frozen-lockfile`, then re-runs the
   failing check (`tsc --noEmit` and/or `vitest run` for the affected package).
4. Fixes **minimally** (debugging discipline; no unrelated changes).
5. Re-runs the checks until green.
6. Creates branch `claude-autofix/<short-slug>` off the failing branch, commits,
   pushes, and `gh pr create` targeting the original branch.

**CI facts it targets** (`.github/workflows/ci.yml`): vitest across
`@atelier/db`, `@atelier/shared`, `admin`; typecheck via `tsc --noEmit`.

**Guardrails baked into the command prompt**
- Only fix test / typecheck / build failures.
- Never push to `main`; never edit deploy workflows or secrets.
- Always open a PR; never auto-merge.
- If the failure is non-code (flaky infra, missing secret), report instead of
  forcing a fix.

**Cost:** runs in interactive session → covered by Max → $0 extra.
**Limitation (accepted):** only runs while Claude Code is open on the machine —
not always-on.

## 5. Part 2 — Local hooks (`.claude/settings.json` in the repo)

Project-level hooks are **additive** to the user's existing global hooks
(SessionStart, gsd-workflow-guard, gsd-validate-commit) — no clobbering.
Hook scripts live in `.claude/hooks/`.

### 5.1 Notify when done/stuck → Slack
- Triggers: `Stop` (turn finished) + `Notification` (Claude needs input/perm).
- Action: `notify-slack.js` reads hook JSON from stdin, POSTs a short message to
  a Slack **incoming-webhook** URL.
- Secret handling: webhook URL is **not** committed. Read from env
  `SLACK_WEBHOOK_URL` or an untracked `.claude/hooks/.slack-webhook` file
  (added to `.gitignore`).

### 5.2 Auto typecheck/format on edit
- Trigger: `PostToolUse` matcher `Write|Edit`.
- Action: `typecheck-on-edit.js` — if the edited file is `.ts`/`.tsx` under
  `apps/admin`, `apps/local-worker`, or `packages/db`:
  - `prettier --write <file>` (fast, always).
  - `tsc --noEmit` for that package; surface any errors back to Claude as hook
    output so they're fixed immediately.
- Perf note: package-level `tsc` per edit may feel slow. Fallback if so: keep
  prettier-on-file immediate, move typecheck to the `Stop` hook (once per turn).

### 5.3 Guard risky commands
- Trigger: `PreToolUse` matcher `Bash`.
- Action: `guard-risky.js` inspects the command string and **blocks** (deny) if
  it matches, printing why + how to override:
  - DB schema vs prod: `pnpm db:migrate`, `tsx src/migrate.ts`,
    `drizzle-kit push`, `drizzle-kit drop`.
  - Prod deploy: `firebase apphosting:rollouts:create … --force`,
    Cloudflare/`wrangler pages deploy …`.
  - `git push --force` / `-f` targeting `main`/`master`.
- Override: explicit opt-in (e.g. prefix `CONFIRM=1` env or a documented flag).
- **Known gap:** production Gmail sending runs *inside the Next.js app*
  (`apps/admin/lib/gmail.ts`), not via a CLI, so it cannot be reliably blocked
  at the Bash layer. Real protection there remains prod/dev env separation;
  this is called out rather than papered over.

## 6. File inventory

Created (all in `C:\Users\ThomasCortebeeck\aiwebatelier`):
- `.claude/commands/fix-ci.md` — the `/fix-ci` command.
- `.claude/settings.json` — project hooks (new, or merged if it exists).
- `.claude/hooks/notify-slack.js`
- `.claude/hooks/typecheck-on-edit.js`
- `.claude/hooks/guard-risky.js`
- `.gitignore` — add `.claude/hooks/.slack-webhook` (if file-based secret).

## 7. Prerequisites

- `gh` CLI authenticated (already used in this project).
- A Slack incoming-webhook URL (user provides; stored untracked).
- Node available for hook scripts (present).

## 8. Future upgrade (not built now)

Paid always-on auto-fix: a `.github/workflows/claude-autofix.yml` using
`anthropics/claude-code-action` on `workflow_run` of CI `conclusion == failure`,
authed by `ANTHROPIC_API_KEY`, opening a `claude-autofix/<run-id>` PR. Reliable
and runs when the PC is off, but costs API money. Revisit if the free/local
flow proves insufficient.

## 9. Open confirmations for review

1. **Hooks included?** Assumed yes (all three, from earlier decision). Confirm.
2. **Git workflow:** per user's worktree-isolation rule, implement in a git
   worktree off `aiwebatelier` + PR, rather than committing on the current
   shared branch. Confirm before any git action.
3. **Typecheck-on-edit aggressiveness:** start with package-level `tsc` per
   edit, or go straight to the lighter "prettier-now + typecheck-on-Stop"?
4. **Secret storage:** Slack webhook via env var vs untracked file — preference?
