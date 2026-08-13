# Connections registry

Every system this brain can reach, with scope. Update on every change.

| System | Status | Scope / limits | Notes |
|---|---|---|---|
| Google Drive (connector) | ✅ connected | read | official Claude connector |
| Gmail (connector) | ✅ connected 2026-08-13, verified | READ-ONLY use — no sending (global hook); trash/delete-label denied client-side; drafting allowed | connector id `2120a0f2-…` |
| Google Calendar (connector) | ✅ connected 2026-08-13, verified | read (event write tools exist but unused by default) | connector id `6b08b1bd-…` |
| Google Workspace MCP | 🔧 configured; OAuth client `tommy-2-desktop` in project `tommy-2-brain`, env vars set; consent screen External/Testing with test users `thomas@novel-experience.com` + `thomas.cortebeeck93@gmail.com` (2026-08-13) | **multi-account**: gmail/drive/docs/sheets/slides/calendar per account, tier core; Gmail send/reply/forward denied client-side | starts on next app restart (`uvx workspace-mcp`); tools take `user_google_email` — authorize each account once via browser OAuth ("unverified app" warning is expected in Testing mode → Continue) |
| Slack MCP | ✅ connected 2026-08-13, verified (own workspace) | OWN workspaces only — Streamz NEVER; send/schedule/canvas/create-channel denied client-side | connector id `d7bf5435-…` |
| Notion MCP | ✅ connected 2026-08-13, verified | shared pages only; all write tools denied client-side | connector id `cab86624-…` |
| GitHub (tommy-2) | ⬜ todo | private repo `thomascortebeeck-novel/tommy-2`; every push needs Thomas's per-push OK | prod merges admin-only per global rules |
| Local projects | ✅ | via `additionalDirectories` in `.claude/settings.json` | see worlds table in `CLAUDE.md` |

Hard limits (from `~/.claude/CLAUDE.md`, hook-enforced): no email sending, no
prod merges, no unapproved pushes, no DB row deletion without approval.
