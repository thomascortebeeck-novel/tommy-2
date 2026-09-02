# Decisions Log

Append-only record of meaningful decisions and why they were made. `/level-up` Phase 2 (Method interview) writes scoped automation specs here. You can also append manually whenever you decide something worth remembering.

**Format per entry:**

```
## YYYY-MM-DD — Short title

**Decision:** what was decided.

**Why:** the reasoning, constraints, and what would change your mind.

**Alternatives considered:** what else was on the table.

**Owner:** who's accountable.
```

Keep it terse. Future-you will thank present-you for capturing the *why*, not just the *what*.

---

## 2026-05-31 — ClickUp wired via direct API, not MCP

**Decision:** Personal task tracking goes through direct ClickUp REST API v2 calls (token in `.env`, reference at `references/clickup-api.md`). Not the ClickUp MCP server.

**Why:** Token-efficient — every Claude session that needs ClickUp loads one local markdown reference instead of paying for an MCP server's tool-schema footprint on every turn. Also portable: the same `.env` + reference can be used from scripts, cron jobs, or other clients. Pattern to replicate for future tools (Notion, Monday.com, Google Calendar) per the AIOS "researched-once-saved-forever" principle.

**Alternatives considered:**
- ClickUp MCP server: rejected (tool-schema overhead per session).
- Linear or local-files-only: deprioritized (Linear evaluation not committed; local files don't give cross-device sync).

**Owner:** Thomas.

**Follow-ups:**
- Pick `CLICKUP_DEFAULT_LIST_ID` (the "drop task here" inbox list).
- Rotate the personal token — it was pasted in chat on 2026-05-31 and is therefore considered burned.

---

## 2026-05-31 — Google Workspace wired via `gws` CLI (not direct API per surface)

**Decision:** Use the official-community `gws` CLI (https://github.com/googleworkspace/cli, npm package `@googleworkspace/cli`) as the single entry point for every Google Workspace API (Gmail, Calendar, Drive, Docs, Sheets, Slides, Meet, Tasks, Keep). Installed at v0.22.5 globally via npm.

**Why:** One install covers all 4 surfaces Thomas chose (Gmail, Calendar, Drive+Docs, Meet) plus the rest of the Workspace surface as bonus. Discovery-based — when Google adds an endpoint, `gws` picks it up without an update. Structured JSON output by default, typed exit codes, agent-friendly. Cheaper to maintain than four hand-rolled `references/{gmail,calendar,drive,meet}-api.md` files because the CLI is self-documenting via `gws schema <service.resource.method>`. Auth managed once via `gws auth setup` then reused for every surface.

**Alternatives considered:**
- Direct REST API per surface (ClickUp pattern): more code to maintain, OAuth complexity duplicated.
- gcloud SDK alone: GCP-focused, doesn't cover Workspace cleanly.
- GAM7: admin-focused, overkill for personal use.
- Printing Press generated CLI per service: would need 4+ CLIs and 4+ generations.

**Owner:** Thomas.

**Follow-ups:**
- Run `gws auth setup` in terminal — gcloud is already installed locally so this should automate the GCP project + OAuth client creation.
- Run `gws auth login` to complete browser-based OAuth.
- After setup, paste the GCP project ID into `.env` (`GOOGLE_WORKSPACE_PROJECT_ID=`).
- Verify with `gws calendar events list --params '{"calendarId":"primary","maxResults":3}'`.

**Update 2026-05-31 (later same day):** Auth completed and verified. GCP project `aiwebatelier-spine` created, 20 Workspace APIs enabled, OAuth Desktop client created in Cloud Console, encrypted credentials saved at `C:\Users\ThomasCortebeeck\.config\gws\credentials.enc`. Smoke test (`gws calendar events list`) returned valid JSON. Scopes granted: Drive, Gmail (modify), Documents, Calendar, Presentations, Sheets, Tasks, cloud-platform, openid, userinfo.email, userinfo.profile.

Discovered along the way: **PowerShell 5.1 strips inner `"` chars when passing JSON to native exes.** Correct pattern is single-quoted PowerShell string with backslash-escaped inner quotes: `--params '{\"key\":\"val\"}'`. Documented in `references/gws-api.md` with a helper function for repeated use. The `--%` stop-parsing token does NOT work for this case (it concatenates all subsequent args).
