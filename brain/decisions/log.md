# Decision log — append-only

## 2026-08-11 — Second-brain architecture locked
Nine decisions from the grilling session — see `PLAN.md` §2. Highlights:
hub-and-spoke via additionalDirectories; private repo + PII policy; Google via
connectors AND workspace-mcp (Gmail read-only); layered brand voice; own
Slack/Notion workspaces only (never Streamz); v1 = commands + one scheduled
morning briefing (day plan + top-5 AI radar, Claude/Anthropic first).

## 2026-09-02 — Worlds vendored into tommy-2 as plain folders
Thomas chose to make tommy-2 self-contained: every non-Streamz world copied in
under `worlds/` as real files, rather than git submodules or the previous
index-only model. Decided with the trade-offs on the table.

**Copied, not moved** — originals stay at `~/<world>` and remain the working
copies. The `novel-experience` worktrees would break under a move.

**What the copies lose:** nested `.git` directories are excluded (git would
otherwise turn each into a submodule pointer), so vendored worlds carry no
per-project history and no remote. History lives in the originals and on their
remotes. The two copies will drift; `~/<world>` is authoritative for code.

**Excluded from the copy:** Streamz/employer folders entirely (rule 4 —
`~/dbt-job`'s working tree holds third-party personal data); build artifacts and
`node_modules`; video/audio/archives/binaries; any file over 25MB. That last cut
matters — `~/wolfoil` is 89GB and `~/wolf-video` 60GB of video, and two Terraform
provider binaries in `novel-experience-paperclip` are over GitHub's hard 100MB
per-file limit. Thomas confirmed the video files stay off GitHub.
Full inventory of what was left behind: `worlds/_VENDOR-MANIFEST.md`.

## 2026-08-13 — Vault built (phases 0–2)
Scaffold, router CLAUDE.md, settings, rules, commands, world notes created.
Canonical paths locked: novel-experience → `~/novel-experience-paperclip`,
dbt → `~/dbt-job`. Stale folders flagged do-not-use, nothing deleted.
