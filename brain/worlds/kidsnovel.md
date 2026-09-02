---
world: kidsnovel
tags: [world, venture]
created: 2026-08-17
status: active
path: C:/Users/ThomasCortebeeck/kidsnovel
---

# Kidsnovel

Personalized children's books venture. Web app + Capacitor mobile, Firebase
(project `kidsnovel-6080e`), GitHub org `thomascortebeeck-kidsnovel`.
Has its own CLAUDE.md — read it before working here (router rule 1).

## Current state (2026-09-02)
- Branch `feat/admin-social-pipeline`, last commit 2026-08-24. Hand-sketched
  scroll-path landing, support form / story view / profile / admin manager.
- **29 uncommitted files** — a whole tooling layer that exists only locally:
  - 8 project skills under `.claude/skills/` (asset, asset-critic, campaign,
    copy, meta-publish, narration, video-stitcher, video-storyboard)
  - security scanning: `.gitleaks.toml`, `.gitleaksignore`,
    `.github/workflows/security-scan.yml`, `scripts/security/`, `.husky/`
  - docs: personas, style guide, API reference, security, agents,
    4 superpowers plans (admin-social AI brief, meta publishing,
    persona-driven landing, content pipeline)
  - stray `nul` file (Windows redirect accident) — delete, don't commit
- ⚠️ CI: Playwright Monitor smoke tests were failing on main (Gmail 2026-08-13,
  run 9f7564c). 2026-08-24 commit synced `package-lock` with the husky dep,
  which may have fixed it — verify before assuming.

## Next actions
- Commit or discard the 29 local files; the skills + security workflow are real
  work that exists on this machine only.
- Verify Playwright Monitor CI on main is green after the husky/package-lock fix.
- Delete the stray `nul` file.

## Log
- 2026-09-02 — machine re-survey: no new commits since 2026-08-24, but a large
  uncommitted tooling layer accumulated (skills, gitleaks, docs).
- 2026-08-24 — `fix(ci): sync package-lock with husky dep`; landing scroll-path
  work; deploy accounts / SA status / dev URL documented.
- 2026-08-17 — world note created; added to router (was missing from the
  original 10-world list).
