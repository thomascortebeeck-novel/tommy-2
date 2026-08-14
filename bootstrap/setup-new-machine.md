# New-machine bootstrap

What travels with your Claude **account** vs what lives on **this PC**:

| Travels with account (nothing to do) | Local-only (restore from this folder) |
|---|---|
| Claude subscription & model access | `~/.claude/CLAUDE.md` (global rules) |
| claude.ai connectors (Gmail, Calendar, Drive, Slack, Notion) — re-OAuth once | `~/.claude/settings.json` (hooks wiring, permissions, plugins) |
| — | `~/.claude/hooks/` (guard-global.mjs = email/prod/DB-delete enforcement) |
| — | Scheduled task "morning-briefing" (recreate: ask Claude) |
| — | Windows env vars / `.claude/settings.local.json` (Google OAuth id+secret — NEVER in git; re-download from console.cloud.google.com → tommy-2-brain → Clients) |

## Restore steps

1. Install Claude Code + log in. Install: git, node, uv (`winget install astral-sh.uv`), gcloud (optional).
2. Clone this repo: `git clone https://github.com/thomascortebeeck-novel/tommy-2` into `~/tommy-2`.
3. Copy back the global layer:
   - `bootstrap/global-CLAUDE.md` → `~/.claude/CLAUDE.md`
   - `bootstrap/global-settings.json` → `~/.claude/settings.json` (fix the Node paths if Node lives elsewhere)
   - `bootstrap/hooks/*` → `~/.claude/hooks/`
4. Clone the world repos you need (paths in `CLAUDE.md` worlds table).
5. Google OAuth: create `.claude/settings.local.json` from `docs/setup-integrations.md` §1 with the client id/secret (download again from Google Cloud console if lost).
6. Reconnect connectors in the Claude app (Settings → Connectors) and re-auth Slack/Notion.
7. Ask Claude: "recreate the morning-briefing scheduled task from .claude/commands/brief.md".

Keep this folder in sync: after changing `~/.claude/CLAUDE.md`, settings or
hooks, re-copy them here and commit ("update bootstrap backup").
