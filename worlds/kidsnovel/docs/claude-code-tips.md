# Claude Code Tips & Tricks

## Beginner

| # | Hack | What it does |
|---|------|-------------|
| 1 | `/init` | Scans your project and creates a `claude.md` cheat sheet |
| 2 | `/statusline` | Shows model, context %, and cost at the bottom of your terminal |
| 3 | Voice input | Use `/voice` or a dictation app to talk instead of type |
| 4 | Keep context small | Only feed Claude what's needed for the current task |
| 5 | `/context` | See exactly what's eating your tokens |
| 6 | `/compact` & `/clear` | Compact at ~60% context; clear between unrelated tasks |
| 7 | Plan mode | Hit `Shift+Tab` — let Claude plan before it codes |
| 8 | Treat it like a junior dev | Give it problems, not direct commands |
| 9 | Force questions | Tell it to ask until 95% confident before acting |
| 10 | Self-checking to-dos | Bake screenshots and tests into the task list |

## Intermediate

| # | Hack | What it does |
|---|------|-------------|
| 11 | Sub-agents | Run isolated tasks in parallel with the `Agent` tool |
| 12 | Custom skills | Save reusable prompts in `.claude/skills/` |
| 13 | Haiku for sub-agents | Cheap model for grunt work, Opus for the main thread |
| 14 | Refresh `claude.md` | Log new patterns — but keep it under ~200 lines |
| 15 | Route from `claude.md` | Link to other files instead of bloating it |
| 16 | Exit early | Hit `Escape` and reprompt when Claude goes off-track |
| 17 | Challenge outputs | Push back hard, then have it update its own rules |
| 18 | `/rewind` | Quick undo to a previous point (`Esc Esc`) |
| 19 | `/hooks` | Get sound notifications when sessions finish |
| 20 | Screenshots | Claude can see — feed it errors and designs |
| 21 | Chrome DevTools | Let Claude test apps and click through UI live |
| 22 | Clone inspiration | Screenshot great sites for better front-end design |

## Advanced

| # | Hack | What it does |
|---|------|-------------|
| 23 | Git worktrees | Run multiple parallel sessions without conflicts |
| 24 | Direct API endpoints | Skip full MCP servers when you only need one function |
| 25 | `/loop` | Recurring checks (up to 3 days via cron) |
| 26 | VPS hosting | Always-on sessions you can SSH into |
| 27 | Remote control | Steer local sessions from your phone |
| 28 | CLI data tools | Plain-English queries via tools like BigQuery |
| 29 | `ultrathink` | Max reasoning budget for hard problems |
| 30 | Allow/deny permissions | Safer than `--dangerously-skip-permissions` — see `.claude/settings.json` |
| 31 | Agent teams | Multiple agents that can talk to each other |
| 32 | Context7 MCP | Pulls up-to-date library docs — add `use context7` to any prompt |

## Core Themes

- **Keep context lean** — every token counts; use `/compact` at ~60%
- **Plan before executing** — `Shift+Tab` plan mode prevents costly rewrites
- **Verify visually** — screenshots and DevTools, not just "it compiles"
- **Parallelize** — sub-agents and git worktrees for independent tasks
- **Always update `CLAUDE.md`** — your project memory across sessions

## What's Active on This Project

| Tip | Status | Where |
|-----|--------|-------|
| `/init` + `CLAUDE.md` trimmed to ~75 lines | ✅ | `CLAUDE.md` — links out to `docs/` |
| `CLAUDE.md` links to other docs | ✅ | `docs/architecture`, `api-reference`, `business-context`, `style-guide` |
| Auto memory | ✅ | `.claude/projects/.../memory/` |
| Allow/deny permissions (tip #30) | ✅ | `~/.claude/settings.json` (allow) + `.claude/settings.json` (deny) |
| Context7 MCP (tip #32) | ✅ | `~/.claude.json` |
| Sound notification on session end | ✅ | `.claude/settings.local.json` Stop hook |
| Doc update reminder on session end | ✅ | `.claude/settings.json` Stop hook |
| Haiku for sub-agents (tip #13) | ✅ | Global `CLAUDE.md` principle |
| Screenshots / visual verify (tip #20) | ✅ | `preview_screenshot` in workflow |
| Statusline (tip #2) | ☑️ | Run `/statusline` in any session to toggle on |
