# tommy-2 — Second Brain / AI Operating System — Build Plan

> Status: PLAN (approved decisions from grilling session, 2026-08-11)
> Repo: https://github.com/thomascortebeeck-novel/tommy-2 (private)

## 1. What this is

tommy-2 is Thomas's command center: an Obsidian-compatible markdown vault +
Claude Code hub from which every project ("world") can be worked on, with
Google / Slack / Notion context on tap, a mined brand voice, and a scheduled
morning briefing (day plan + AI news radar).

## 2. Locked decisions

| # | Decision |
|---|----------|
| 1 | Hub-and-spoke: projects stay in their own folders/repos; tommy-2 gets access via `additionalDirectories` |
| 2 | GitHub repo **private**; PII policy: distilled notes committed, raw pulls gitignored, secrets never |
| 3 | Google: official Claude connectors **and** a Google Workspace MCP server, from day one |
| 4 | Brand voice: layered — master profile + per-brand overlays + EN/NL notes; mined from sent Gmail, Docs/Slides, Slack, LinkedIn |
| 5 | Router indexes **canonical** folders only; stale copies flagged do-not-use; missing per-project CLAUDE.md files get created; nothing deleted |
| 6 | Vault: Obsidian-compatible markdown, "worlds" layout |
| 7 | Slack/Notion: **own workspaces only** — Streamz (employer) never connected |
| 8 | v1 automation: slash commands + one scheduled morning briefing |
| 9 | Morning briefing has two sections: **Your day** (calendar, inbox, open threads) and **AI radar** (top-5 AI news: Claude/Anthropic first, then new models, then trends) |

## 3. Repo layout

```
tommy-2/
  CLAUDE.md                  ← the router (lean, <200 lines, always loaded)
  PLAN.md                    ← this file
  .gitignore                 ← inbox/, credentials, .env, .claude/settings.local.json
  .mcp.json                  ← Google Workspace MCP (project scope, no secrets inline)
  .claude/
    settings.json            ← additionalDirectories, permission deny rules (committed)
    rules/
      vault-conventions.md   ← wikilinks, frontmatter, daily-note format (paths-scoped)
      pii-policy.md          ← what may / may not be committed
    commands/
      brief.md               ← /brief — on-demand morning briefing
      capture.md             ← /capture — drop anything into inbox
      voice.md               ← /voice — draft text in Thomas's voice (+ overlay picker)
      route.md               ← /route — jump into a world with its context loaded
  brain/
    me/
      profile.md             ← who Thomas is, goals, priorities
      voice/
        master.md            ← core voice profile (mined)
        novel-experience.md  ← per-brand overlays…
        aiwebatelier.md
        ora-retreats.md
        luwte.md
        language-notes.md    ← EN vs NL register
    worlds/                  ← one note per project (status, links, decisions)
      novel-experience.md
      luwte.md
      ora-retreats.md
      wolfoil.md
      waypoint.md
      techwolf.md
      korea.md
      momento.md
      aiwebatelier.md
      dbt.md
    daily/                   ← YYYY-MM-DD.md briefings + notes
    inbox/                   ← GITIGNORED: raw pulls (email/Drive/Slack/Notion exports)
    knowledge/               ← evergreen notes, references
    decisions/log.md         ← append-only decision log (Herk pattern)
    archives/                ← move superseded notes here, never delete
  connections.md             ← registry of every connected system + its scope
```

Open the repo root directly as an Obsidian vault.

## 4. The router (CLAUDE.md hierarchy)

Mechanics (from official Claude Code memory docs):

- `~/.claude/CLAUDE.md` (exists — safety rules + token principles) loads always. Unchanged.
- `tommy-2/CLAUDE.md` = router, loads always → must stay lean (<200 lines).
- **Sibling projects' CLAUDE.md files are NOT auto-loaded** from
  `additionalDirectories`. Deliberately do NOT set
  `CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD=1` (would load all ten every
  session — token bloat). Instead the router contains a hard rule:
  *"Before working in a world, Read that project's CLAUDE.md first."*
- `.claude/rules/*.md` with `paths:` frontmatter scope vault conventions to
  vault files only.

Router content = worlds table (name → canonical path → one-liner → its
CLAUDE.md path), do-not-use list (stale folders), vault conventions pointer,
PII policy pointer, voice pointer.

### Canonical paths (from machine survey, 2026-08-11)

| World | Canonical path | Note |
|---|---|---|
| novel-experience | `~/novel-experience-paperclip` | active repo (remote `novel-experience-new.git`); worktrees: `-comm-flows`, `-flowfix`. **Stale: `~/novel-experience`** |
| luwte | `~/luwte` | Dutch health/recovery PWA — sensitive, extra PII care |
| ora-retreats | `~/ora-retreats` | static site; has `.claude/` but no CLAUDE.md → create |
| wolfoil | `~/wolfoil` | non-git wrapper, root CLAUDE.md routes to 2 sub-projects |
| waypoint | `~/waypoint` | Flutter; has `AGENTS.md` → create CLAUDE.md that imports it |
| techwolf | `~/techwolf` (+ `~/techwolf-presentation`) | |
| korea | `~/korea` | trip docs (pptx/pdf/xlsx), not code → mini CLAUDE.md |
| momento | `~/momento` | Flutter + Firebase |
| aiwebatelier | `~/aiwebatelier` (code) + `~/aiwebatelier-spec` (brand/spec) | |
| dbt | `~/dbt-job` (canonical, main) + `~/dbt-claude-sdk-agent`, `~/dbt-analysts-jobs` | **Stale: `~/dbt-projects`, `~/dbt-jobs`**; `~/dbt/CLAUDE.md` is an index. Employer (Streamz) — read-only context, never into vault |

`.claude/settings.json` gets `permissions.additionalDirectories` for the
canonical paths above.

## 5. Integrations

### Google (decision 3: connectors + MCP)
- Connectors: Drive already connected; add Gmail + Calendar connectors.
- MCP: `taylorwilsdon/google_workspace_mcp` (workspacemcp.com) in `.mcp.json`,
  stdio via `uvx workspace-mcp`, own Google OAuth desktop client,
  `--tool-tier core --tools gmail docs sheets slides drive`,
  **Gmail read-only** via per-service `--permissions` (aligns with the
  hard no-email-sending rule; also mitigates prompt-injection from email
  content). OAuth client id/secret via env, never committed.

### Slack (own workspaces only)
- Official Slack-hosted MCP (`https://mcp.slack.com/mcp`) via the
  `slackapi/slack-skills-plugin`, user-token OAuth (needs workspace admin
  approval — fine, they're Thomas's own workspaces). Read-only enforced via
  deny rules on post/send tools in `.claude/settings.json`.

### Notion
- Official hosted MCP: `claude mcp add --transport http notion
  https://mcp.notion.com/mcp` + OAuth, access scoped to explicitly shared
  pages. No server-side read-only mode → deny rules on
  `mcp__notion__notion-create-pages` etc.

### Obsidian
- Plain file access (no Obsidian MCP in v1). Vault conventions in
  `.claude/rules/vault-conventions.md`: `[[wikilinks]]` without paths, YAML
  frontmatter (tags, dates, world), daily notes `brain/daily/YYYY-MM-DD.md`,
  append-don't-rewrite rule for Thomas's own notes.

## 6. Brand voice pipeline (decision 4)

1. **Pull** (into gitignored `brain/inbox/voice-corpus/`): ~100–200 sent
   emails via Gmail (varied recipients/contexts), authored Docs/proposals,
   Slides with speaker notes, Slack messages (own workspaces), LinkedIn posts
   (manual export).
2. **Analyze** per register: tone, sentence rhythm, greetings/sign-offs,
   vocabulary tics, EN vs NL differences, formality gradient by audience.
3. **Distill** into `brain/me/voice/master.md` + per-brand overlays +
   `language-notes.md`. Corpus stays gitignored; only distilled profiles are
   committed.
4. `/voice` command loads master + relevant overlay and drafts in that voice.
   Iterate: Thomas edits drafts → learnings appended to the profiles.

## 7. Morning briefing (decisions 8–9)

One scheduled daily task (07:00 Europe/Brussels) writes
`brain/daily/YYYY-MM-DD.md`:

- **Your day** — today's calendar (Google Calendar), flagged unread email
  (subjects/senders only in the committed note), open threads pulled from
  world notes' "next actions".
- **AI radar** — top-5 AI developments via fresh web search, priority order:
  (1) Claude/Anthropic — new features, models, Claude Code releases;
  (2) major new models/labs; (3) significant trends & tooling.
  Each item: one-line what + one-line why it matters to Thomas.

Also available on demand as `/brief`.

## 8. Build phases

| Phase | What | Depends on |
|---|---|---|
| 0 | Scaffold repo: git init, .gitignore, folder tree, PLAN.md | — |
| 1 | Router CLAUDE.md + `.claude/settings.json` (additionalDirectories, deny rules) + rules files | 0 |
| 2 | World notes (10) + fill per-project CLAUDE.md gaps (ora-retreats, waypoint, korea, dbt canonical marker) | 1 |
| 3 | Integrations: Google Workspace MCP (`.mcp.json` + OAuth setup), Gmail/Calendar connectors, Slack plugin, Notion MCP + deny rules | 1 |
| 4 | Brand voice: pull corpus → distill profiles → `/voice` | 3 |
| 5 | Commands: `/brief`, `/capture`, `/route` | 2, 3 |
| 6 | Scheduled morning briefing (daily 07:00) | 5 |
| 7 | GitHub: create private repo, first push (**per-push approval per global rules**) | 0–6 |

Thomas actions needed along the way: Google OAuth client creation (guided),
connector OAuth clicks, Slack workspace approval, Notion page sharing,
LinkedIn export, GitHub repo creation + push approvals.

## 9. Nate Herk methodology — takeaways applied

His public AIS-OS repo (github.com/nateherkai/AIS-OS) and "4Cs" architecture
map almost 1:1 onto this plan:

| Herk concept | Applied in tommy-2 as |
|---|---|
| **4Cs order**: Context → Connections → Capabilities → Cadence | Build phases follow it: vault+router (0–2) → integrations (3) → voice+commands (4–5) → scheduled briefing (6) |
| Plain-markdown, git-versioned, tool-agnostic vault | Decision 6 — Obsidian-compatible markdown, no database |
| CLAUDE.md as explicit routing table, "OtherWorlds" as standalone projects with own CLAUDE.md | Router worlds table (§4); our projects = his worlds |
| `connections.md` registry of every reachable system | Adopted at repo root — lists each connector/MCP + its scope (incl. "Streamz: never") |
| Append-only `decisions/log.md`; `archives/` instead of delete | Adopted under `brain/` |
| Voice samples written down before any automation | Decision 4 — voice pipeline runs before the briefing automation |
| `/onboard` bootstrap interview | Already done — the grilling session that produced §2 |
| Weekly `/audit` (4Cs gap score) + `/level-up` cadence | Deferred to v2 (fits decision 8: don't over-automate v1) |
| **5 levels of second brain** — use the LOWEST level that works; he runs Level 2 | v1 = Level 1–2 (router + backlinked wiki notes). No vector DB / knowledge graph — his own experience: agentic grep over markdown beats chunked RAG |
| Ingestion litmus test: "in a year, will this memory still be good?" | Vault policy: transient data stays at source (fetched via MCP on demand); only durable knowledge is committed |

Deliberately NOT copied (superseded or risky): n8n middleware (native
scheduled tasks + MCP connectors cover it), manual memory files (Claude Code
auto-memory exists), monolithic router (`.claude/rules/` reduces always-loaded
context), broad email/finance access in one OS (prompt-injection surface —
Gmail stays read-only, no finance).

## 10. Sources

- Claude Code memory docs — code.claude.com/docs/en/memory
- Claude Code MCP docs — code.claude.com/docs/en/mcp
- Large codebases guide — code.claude.com/docs/en/large-codebases
- Google Workspace MCP — github.com/taylorwilsdon/google_workspace_mcp / workspacemcp.com
- Slack MCP for Claude — docs.slack.dev/ai/slack-mcp-server/connect-to-claude/
- Notion hosted MCP — mcp.notion.com/mcp
- Nate Herk video sheet — docs.google.com/spreadsheets/d/1h5k7vAAXl5_f4VtguDkHwCCy-S-dd7RfG3-rUiMxfPw
  (key videos: "I Turned Claude Fable Into The Ultimate Second Brain" Jun 10,
  "Every Level of a Claude Second Brain Explained" Jun 17,
  "I Turned Claude Opus 4.8 Into My Entire AI Operating System" May 29,
  "Claude Code Finally Gave Us Scheduled Automations" Apr 14)
- Nate Herk AIS-OS repo — github.com/nateherkai/AIS-OS
