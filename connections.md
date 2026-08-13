# Connections registry

Every system this brain can reach, with scope. Update on every change.

| System | Status | Scope / limits | Notes |
|---|---|---|---|
| Google Drive (connector) | ✅ connected | read | official Claude connector |
| Gmail (connector) | ⬜ Thomas: OAuth | READ-ONLY — sending email is prohibited (global hook) | official Claude connector — `docs/setup-integrations.md` §2 |
| Google Calendar (connector) | ⬜ Thomas: OAuth | read | official Claude connector — setup §2 |
| Google Workspace MCP | 🔧 configured in `.mcp.json` — ⬜ Thomas: OAuth client + env vars (setup §1) | gmail/drive/docs/sheets/slides/calendar, tier core; Gmail send/reply/forward denied client-side | `uvx workspace-mcp`; secrets via env vars, never committed |
| Slack MCP | 🔧 configured in `.mcp.json` — ⬜ Thomas: `/mcp` OAuth (setup §4) | OWN workspaces only — Streamz workspace NEVER | official `mcp.slack.com/mcp`; write tools denied — verify names after connect |
| Notion MCP | 🔧 configured in `.mcp.json` — ⬜ Thomas: `/mcp` OAuth (setup §3) | only explicitly shared pages; writes denied client-side | `mcp.notion.com/mcp`; verify tool names after connect |
| GitHub (tommy-2) | ⬜ todo | private repo `thomascortebeeck-novel/tommy-2`; every push needs Thomas's per-push OK | prod merges admin-only per global rules |
| Local projects | ✅ | via `additionalDirectories` in `.claude/settings.json` | see worlds table in `CLAUDE.md` |

Hard limits (from `~/.claude/CLAUDE.md`, hook-enforced): no email sending, no
prod merges, no unapproved pushes, no DB row deletion without approval.
