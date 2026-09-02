# aiwebatelier-spec

Workspace for the AI Web Atelier brand. Three pillars: the product spec, the personal brand kit, and the AI Operating System that runs on top of both.

## Structure

```
aiwebatelier-spec/
├── README.md      ← you are here
├── spec/          ← what we are building (product spec + planning)
├── brand/         ← how it sounds (personal brand + voice kit)
└── aios/          ← the tool that does the work (AI Operating System, own git repo)
```

### spec/ — the product

Planning and spec docs for the AI Web Atelier platform. Discover Belgian SMBs, generate per-lead Astro sites with Claude Code, deploy to Cloudflare, send Dutch cold outreach.

- `BUILD-PROMPT.md` — self-contained build prompt for a fresh Claude Code session
- `IMPLEMENTATION-PLAN.md` — week-by-week execution plan (companion to the build prompt)
- `deadcode-findings.md` — dead-code audit of the live monorepo (`aiwebatelier-deadcode`)

### brand/ — the voice

Personal brand kit. Used whenever we create content for the AI Web Atelier brand: LinkedIn posts, blog, newsletter, cold email, any personalized output.

- `PERSONALITY.md` — the kit. Voice rules, content pillars, post archetypes, pre-publish checklist
- `WHATSAPP-INTEGRATION.md` — feeding real message history in for voice calibration
- `whatsapp-exports/` — cleaned chat exports used as voice samples
- `README.md` — quick start for the brand kit

### aios/ — the operating system

The AI Operating System (AIS-OS kit, personalized to Thomas). This is its own git repo (`thomas-aiwebatelier/aios`), nested here as the tool the atelier runs on. It already reaches ClickUp and Google Workspace (Gmail, Calendar, Drive, Meet).

- `CLAUDE.md` — the operating manual. Reads the brand kit at `../brand/PERSONALITY.md`
- `connections.md` — every system the AIOS can reach
- `references/` — API guides (ClickUp, gws) and the voice samples
- `.claude/skills/` — `/onboard`, `/audit`, `/level-up`
- Run skills by opening `aios/` as the project folder in Claude Code

## How the pillars connect

- **brand → spec**: the brand kit calibrates the voice of any content produced for the product (cold emails, landing copy, posts).
- **aios → brand**: the AIOS reads `brand/PERSONALITY.md` and `brand/whatsapp-exports/` so anything it drafts sounds like Thomas.
- **aios → spec**: the AIOS is the tool used to execute the implementation plan.

## Git note

`aios/` is an independent git repo (remote: `thomas-aiwebatelier/aios`). This `aiwebatelier-spec/` folder is not itself a repo, which keeps the two cleanly separated. If you later want to version the whole workspace, add `aios/` as a git submodule rather than committing it directly, so the AIOS keeps its own history.
