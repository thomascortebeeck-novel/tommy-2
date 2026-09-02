# Connections

Registry of every system your AIOS can reach. Filled by `/onboard` from Q4-Q7 answers; expanded over time as you wire new tools. `/audit` checks this file for domain coverage and freshness.

| # | Domain | Tool | Mechanism | Auth | Last checked |
|---|---|---|---|---|---|
| 1 | Revenue / Financials | Personal Belgian bank account (Streamz salary); Belgian self-employment company structure ("the box") for side invoicing; Stripe planned for KidsNovel SaaS | not yet connected | — | — |
| 2 | Customer interactions | Outlook email + Microsoft Teams (Streamz, not yet connected); **Gmail (personal — wired via `gws`)**; Slack + WhatsApp + DPG Media Slack (not yet connected) | Gmail: `cli` (`gws` binary + `references/gws-api.md`); rest not yet connected | Gmail: ✅ verified 2026-05-31 (`thomas@aiwebatelier.com`, project `aiwebatelier-spine`) | 2026-05-31 |
| 3 | Calendar | Outlook Calendar (Streamz, not yet connected); **Google Calendar (personal — wired via `gws`)** | Google Cal: `cli` (`gws` binary + `references/gws-api.md`); Outlook: not yet connected | Google Cal: ✅ verified 2026-05-31 (`thomas@aiwebatelier.com`, project `aiwebatelier-spine`) | 2026-05-31 |
| 4 | Communication | Outlook + Teams (Streamz internal, not yet connected); Slack (DPG Media + private clients, not yet connected); **Gmail (personal — wired via `gws`)**; WhatsApp not yet connected | Gmail: `cli` (`gws`); rest not yet connected | Gmail: ✅ verified 2026-05-31 (`thomas@aiwebatelier.com`, project `aiwebatelier-spine`) | 2026-05-31 |
| 5 | Project / task tracking | Monday.com (Streamz, not yet connected); **ClickUp (personal — wired)**; Linear deprioritized | ClickUp: `key+ref` (`.env` + `references/clickup-api.md`); Monday: not yet connected | ClickUp: personal token ✅ verified (team `Aiwebatelier`, id `90121788358`) | 2026-05-31 |
| 6 | Meeting intelligence | Microsoft Teams transcription (Streamz, not yet connected); **Google Meet transcripts (personal — wired via `gws meet`)**; Fireflies deprioritized | Meet: `cli` (`gws` binary + `references/gws-api.md`); Teams: not yet connected | Meet: ✅ verified 2026-05-31 (`thomas@aiwebatelier.com`, project `aiwebatelier-spine`) | 2026-05-31 |
| 7 | Knowledge / files | SharePoint + Microsoft Loop (Streamz, not yet connected); Notion (primary personal system of record, not yet connected); **Google Drive + Docs + Slides (personal — wired via `gws drive`/`gws docs`)** | Google: `cli` (`gws` binary + `references/gws-api.md`); SharePoint + Notion: not yet connected | Google: ✅ verified 2026-05-31 (`thomas@aiwebatelier.com`, project `aiwebatelier-spine`) | 2026-05-31 |

**Mechanism options:** `mcp` (MCP server), `script` (Python/Bash hitting an API, in `scripts/`), `export` (CSV/JSON dump pipeline), `key+ref` (`.env` key + `references/{tool}-api.md` guide), `not yet connected`.

When you wire a new tool, also save `references/{tool}-api.md` capturing endpoints, auth flow, and common queries — researched-once-saved-forever.

---

## Wiring priority (suggested)

Based on Q7 (the meeting-to-action time-suck), these are the connections that unlock the most leverage first:

1. **Meeting intelligence** — get Teams + Google Meet transcripts landing somewhere the AIOS can read (file drop, MCP, or scripted export).
2. **Knowledge / files** — Notion MCP for the personal hub; SharePoint access for Streamz docs.
3. **Project / task tracking** — Monday.com MCP or API for task creation from transcripts.

Cadence (the fourth C) only kicks in once these three are wired and the meeting → notes → tasks chain works manually.
