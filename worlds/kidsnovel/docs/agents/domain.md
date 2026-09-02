# Domain Docs Layout — kidsnovel

This is a **single-context** project. All domain language and architecture decisions live at the repo root.

## Files skills read

| File | Used by | Purpose |
|---|---|---|
| `CLAUDE.md` | All Claude Code sessions | Steering — coding conventions, safety rules, project context |
| `CODING_RULES.md` | All sessions | Detailed code conventions |
| `BRAND_GUIDELINES.md` | UI / copy work | Visual + tone guidelines |
| `FLOW_DIAGRAM.md` | Architecture / new features | High-level flow |
| `CONTEXT.md` *(create when needed)* | `grill-with-docs`, `improve-codebase-architecture`, `tdd` | Domain glossary — kidsnovel-specific terms |
| `docs/adr/NNNN-*.md` *(create when needed)* | `grill-with-docs`, `improve-codebase-architecture`, `tdd` | Architecture Decision Records |
| `docs/agents/*.md` | Matt's skills | This config layer |

## Domain language seeds

When the `grill-with-docs` skill produces its first `CONTEXT.md`, seed it with these existing kidsnovel concepts (verify against current code before locking them in):

- **Story** — a generated kids' novel
- **Brief** — user's initial idea for a story (refined by `kidsnovel-brief-refiner`)
- **Asset** — generated image / video / narration tied to a story beat
- **Campaign** — marketing collateral generated from a story
- **Beat** / **Storyboard** — the structural units of a generated novel

(Confirm and expand during the first `grill-with-docs` run — these are guesses based on the existing skill names in `.claude/skills/`.)

## ADR convention

When you decide something architecturally significant during a `grill-with-docs` session:

```
docs/adr/0001-use-firebase-firestore-not-supabase.md
docs/adr/0002-capacitor-for-mobile-not-react-native.md
…
```

Format: short markdown — **Context · Decision · Consequences**.
