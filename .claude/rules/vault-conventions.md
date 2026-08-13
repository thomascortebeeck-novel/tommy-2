---
paths: ["brain/**/*.md"]
---

# Vault conventions (Obsidian-compatible)

- Links: `[[Note Name]]` wikilinks, no folder paths inside the brackets.
- Every note gets YAML frontmatter: `tags` (list), `created` (YYYY-MM-DD),
  plus `world:` on world notes and `status:` where useful.
- Daily notes: `brain/daily/YYYY-MM-DD.md`. One per day; briefing sections
  first, free notes below.
- **Append, don't rewrite:** never rework Thomas's own written notes — add
  sections, links, or an addendum instead.
- Ingestion litmus test (Herk): "will this still be good in a year?" If not,
  it stays at its source system and gets fetched on demand — don't vault it.
- Supersede → move to `brain/archives/` with a one-line reason at top. Never delete.
- Raw pulls (email threads, Drive exports, Slack dumps) go ONLY to
  `brain/inbox/` (gitignored). Distill before anything is committed.
