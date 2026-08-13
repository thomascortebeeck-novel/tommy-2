---
description: Generate today's briefing (day plan + AI radar) into brain/daily/
---

Generate today's daily note at `brain/daily/<today YYYY-MM-DD>.md` (append to it if it already exists — never overwrite Thomas's notes).

## Section 1 — Your day
- Today's Google Calendar events (time, title, attendees).
- Important unread/flagged email: **subject + sender + one-line gist only** — never paste bodies (PII policy).
- Open next-actions: scan `brain/worlds/*.md` "Next actions" sections and list the top items across worlds.
- If a Google tool isn't connected yet, note the gap in the briefing and continue with what is available.

## Section 2 — AI radar
Web-search fresh news (last 24–48h) and pick the **5 most important** AI developments, priority order:
1. Claude / Anthropic: new features, models, Claude Code releases (Thomas's daily driver).
2. Major new models or capabilities from other labs.
3. Significant trends, tooling, or industry shifts.

Each item: one line **what** + one line **why it matters to Thomas** (ventures: novel-experience, aiwebatelier; data work: dbt; daily tooling: Claude Code).

Frontmatter: `tags: [daily]`, `created: <date>`. Keep the whole note skimmable in under a minute.
