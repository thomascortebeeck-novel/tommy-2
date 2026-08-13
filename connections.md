# Connections registry

Every system this brain can reach, with scope. Update on every change.

| System | Status | Scope / limits | Notes |
|---|---|---|---|
| Google Drive (connector) | ✅ connected | read | official Claude connector |
| Gmail (connector) | ⬜ todo | READ-ONLY — sending email is prohibited (global hook) | official Claude connector |
| Google Calendar (connector) | ⬜ todo | read | official Claude connector |
| Google Workspace MCP | ⬜ todo | gmail/docs/sheets/slides/drive, tier core; Gmail read-only via per-service permissions | `taylorwilsdon/google_workspace_mcp` via `uvx workspace-mcp`; OAuth client id/secret in env, never committed |
| Slack MCP | ⬜ todo | OWN workspaces only — Streamz workspace NEVER | official `mcp.slack.com/mcp` via slack-skills-plugin; write tools denied in `.claude/settings.json` — verify exact tool names after connect |
| Notion MCP | ⬜ todo | only explicitly shared pages; writes denied client-side | `mcp.notion.com/mcp`; deny rules in `.claude/settings.json` — verify tool names after connect |
| GitHub (tommy-2) | ⬜ todo | private repo `thomascortebeeck-novel/tommy-2`; every push needs Thomas's per-push OK | prod merges admin-only per global rules |
| Local projects | ✅ | via `additionalDirectories` in `.claude/settings.json` | see worlds table in `CLAUDE.md` |

Hard limits (from `~/.claude/CLAUDE.md`, hook-enforced): no email sending, no
prod merges, no unapproved pushes, no DB row deletion without approval.
