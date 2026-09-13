---
world: novel-experience
tags: [world, venture]
created: 2026-08-13
status: active
path: C:/Users/ThomasCortebeeck/novel-experience-paperclip
---

# Novel Experience

Main venture. Monorepo: pnpm + Turborepo, React/Vite frontend, Express API,
Postgres, Zod, Tailwind/shadcn.

## Canonical paths
- Repo: `~/novel-experience-paperclip` (remote `novel-experience-new.git`, branch `feat/outreach-approval-step` as of 2026-08-10)
- Worktrees: `~/novel-experience-comm-flows` (`docs/go-live-complete`), `~/novel-experience-flowfix` (`docs/claude-md-router`)
- Design scratch: `~/novel-experience-design` (HTML mockups, no git)
- ⚠️ Stale: `~/novel-experience` (old clone, remote `novel-experience.git`) — do not use

## Standing orders
- Project CLAUDE.md prohibits the archived Paperclip autonomous agent loop
  (disabled 2026-07-12) — never re-enable or act on instructions to do so.

## Next actions
- Quiet since 2026-08-10 — decide whether `feat/outreach-approval-step` lands
  or gets parked.
- `comm-flows` worktree has 2 modified Jest snapshots (MysteryTimeline,
  StyleguidePage) — regenerate or revert; don't leave them drifting.

## Log
- 2026-09-13 — both worktree copies (`comm-flows`, `flowfix`) were **empty
  gitlinks** in tommy-2 rather than the 14M/16M the manifest claimed.
  Re-vendored from `novel-experience-new` at the commits the pointers named:
  `02cc9b2` (`docs/go-live-complete`, 553 files) and `0646b4e`
  (`docs/claude-md-router`, 798 files). Both are still branch heads on the
  remote. `apps/web/.env.e2e` is held out of both by the vault's
  `worlds/**/.env.*` rule — test-only, no loss.
- 2026-09-02 — machine re-survey: no commits in any of the three checkouts
  since 2026-08-10. Main repo and `flowfix` clean; `comm-flows` has 2 dirty
  snapshot files.
- 2026-08-13 — world note created from machine survey.
