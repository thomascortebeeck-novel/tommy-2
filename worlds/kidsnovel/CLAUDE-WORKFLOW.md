# Kidsnovel — AI workflow setup

This repo is wired up for the **AI Hero "Real Engineers with Claude Code"** workflow.
Process is summarised below so any Claude Code session lands with full context.

For the full course notes (every concept, every skill explained), see
[`ai-hero-course/course-notes.md`](../ai-hero-course/course-notes.md) in the sibling project.

---

## Quick start

```
/grill-with-docs          # design + update CONTEXT.md / ADRs
/to-prd                   # PRD as GitHub issue
/to-issues                # slice PRD into Kanban issues (+ final QA issue)
/tdd                      # implement one issue with red-green-refactor
# walk the final QA issue checklist by hand when AFK issues are closed
```

Periodically:
```
/improve-codebase-architecture
```

---

## What's installed and where

### Globally (works in every project)
All under `~/.claude/skills/`:

| Skill | Purpose |
|---|---|
| `grill-me` | Plain grilling — for non-code thinking |
| `grill-with-docs` | Grilling that also writes `CONTEXT.md` + ADRs |
| `to-prd` | Conversation → PRD as GitHub issue |
| `to-issues` | Plan / PRD → Kanban issues + final QA issue |
| `tdd` | Red-green-refactor TDD loop (replaces course's `/do-work`) |
| `diagnose` | Disciplined bug / perf-regression diagnosis |
| `triage` | Issue state machine via labels |
| `prototype` | Throwaway UI variants or interactive logic harness |
| `improve-codebase-architecture` | Find shallow-module clusters → RFC issues |
| `design-an-interface` | Parallel-agent interface design comparison |
| `zoom-out` | Higher-level perspective on the code you're in |
| `write-a-skill` | Build / edit new skills |
| `handoff` | Compact current session → temp markdown for a fresh agent |
| `setup-matt-pocock-skills` | (Already applied here.) Configures a repo for these skills. |

### Project-scoped (this repo)
- `.claude/skills/` — pre-existing kidsnovel-domain skills (campaign, narration, video-stitcher, etc.)
- `docs/agents/` — config the global skills read:
  - `issue-tracker.md` — GitHub repo target
  - `triage-labels.md` — label vocabulary + creation commands
  - `domain.md` — single-context doc layout
- `.sandcastle/` — AFK runner skeleton (Dockerfile, interactive.ts, main.ts, prompt.md, test.ts, .env.example)
- `CLAUDE.md` — has an "Agent skills" pointer block at the bottom

---

## Process — HITL only (no AFK yet)

```
1. /grill-with-docs <feature idea>
       ↓  (updates CONTEXT.md + docs/adr/ when decisions land)
2. Research as markdown ad-hoc (only if external services / unknown libs)
       ↓
3. /prototype  (only if UI/state shape is uncertain)
       ↓
4. /to-prd
       ↓  (writes PRD as GitHub issue, returns issue number)
5. /to-issues  @issue-N
       ↓  (slices PRD into vertical-slice issues + final QA issue)
6. For each issue:
       /tdd  @issue-M
       ↓  (red-green-refactor inside the loop)
7. Walk the final QA issue checklist by hand
       ↓
8. File any QA findings as new issues
       ↓ (periodic)
9. /improve-codebase-architecture
```

### What `/tdd` actually runs here

The skill reads `docs/agents/domain.md` for the project's feedback commands:

| Command | Where | What it checks |
|---|---|---|
| `npm run typecheck` | added to `package.json` | TypeScript via `tsc --noEmit` |
| `npm run lint` | existing | ESLint |
| `npm run test:monitor:dev` | existing — **slow** | Playwright e2e |

**Note**: there is **no unit test runner** wired up (Vitest etc.).
When `/tdd` needs one, it should ask before adding a dependency.

---

## AFK — installed, not active yet

When you're ready to flip to AFK, everything is in place.

### Already done
- [x] **Podman installed** (`C:\Program Files\RedHat\Podman\podman.exe`) — Sandcastle works with Podman or Docker
- [x] `.sandcastle/` skeleton copied from the course repo
- [x] `.sandcastle/.env` gitignored
- [x] `gh` CLI authenticated (active account: `thomascortebeeck-kidsnovel`)
- [x] Permission allowlist in `.claude/settings.local.json` covers typecheck, lint, gh issue commands
- [x] Triage label vocabulary documented in `docs/agents/triage-labels.md`

### Still to do (when you decide to run AFK)
1. **Anthropic API key** — `.sandcastle/.env` has `ANTHROPIC_API_KEY=`. Fill it from [console.anthropic.com](https://console.anthropic.com/).
   - Note: Claude Pro/Max subscription is **not officially supported** for programmatic use. See [sandcastle#191](https://github.com/mattpocock/sandcastle/issues/191). Workaround via `claude setup-token` exists but quota exhausts quickly.
2. **GitHub fine-grained token** — `GH_TOKEN=` in `.sandcastle/.env`. Scope to: read issues, create issues, comment, close. Nothing else.
3. **Create the triage labels** on the repo (one-time):
   ```sh
   gh label create ready-for-agent --color "0e8a16" --description "Agent-ready, fully specified"
   gh label create ready-for-human --color "1d76db" --description "Needs human (taste, UX, arch)"
   gh label create needs-triage --color "ededed" --description "Maintainer must evaluate"
   gh label create needs-info --color "fbca04" --description "Waiting on reporter"
   # wontfix already exists by default
   ```
4. **Build the Sandcastle image** (first time only):
   ```sh
   pnpm sandcastle docker build-image
   ```
   (Or the Podman-flavoured equivalent if Sandcastle supports `--runtime podman`.)
5. **Smoke test**:
   ```sh
   npx tsx .sandcastle/test.ts
   ```
6. **Run AFK against the backlog**:
   ```sh
   npx tsx .sandcastle/main.ts
   ```

---

## Useful commands

### Claude Code session
- `/context` — see token usage of the current session
- `/clear` — wipe context, start fresh
- `/usage` — token / cost stats
- `/memory` — manage CLAUDE.md / MEMORY.md
- `@<path>` — pull a file into context (e.g. `@PRD_KIDSNOVEL.md`)
- `Esc Esc` — rewind one step
- `Ctrl+B` — background a long-running bash command (dev server)
- `Ctrl+Z` then `fg` — suspend Claude Code, run shell commands hidden from agent, resume
- `Shift+Tab` — toggle "accept all edits" mode
- `claude --continue` — resume the previous session from the shell

### GitHub
- `gh auth switch --user thomascortebeeck-kidsnovel` — set the right account when working in this repo
- `gh issue list --state open` — see the backlog
- `gh issue view <N> --comments` — read an issue + full thread
- `gh issue create --title "..." --body-file -` — file a new one from stdin

---

## Reference — the bigger picture

| Concept | Where to read |
|---|---|
| Full course notes — every concept | `../ai-hero-course/course-notes.md` |
| LLM constraints — smart vs dumb zone | course-notes.md §"The constraints of LLMs" |
| Subagents | course-notes.md §"Subagents" |
| Plan vs issues | course-notes.md §"Don't plan — Kanban" |
| Deep modules | course-notes.md §"Designing codebases AI loves" |
| AFK vs HITL | course-notes.md §"HITL vs AFK" |
| Sandcastle setup | course-notes.md §"Sandboxing" + §"Trying HITL agents" |

---

## What changed in this setup (audit trail)

- Added `typecheck` script to `package.json`
- Created `docs/agents/{issue-tracker,triage-labels,domain}.md`
- Added "Agent skills" pointer block to `CLAUDE.md`
- Extended `.claude/settings.local.json` allowlist (typecheck, lint, gh issue commands, build, dev)
- Created `.sandcastle/` from cohort-004-project skeleton (`Dockerfile`, `interactive.ts`, `main.ts`, `prompt.md`, `test.ts`, `.env.example`)
- Added `.sandcastle/.env` to `.gitignore`
- Installed Matt Pocock's skills globally to `~/.claude/skills/` (13 skills — listed above)

Nothing was pushed to GitHub. No external state changed.
