# tommy-2 — Thomas's Second Brain / AI OS

Command center + Obsidian vault. Design & build phases: `PLAN.md`.
Connected systems registry: `connections.md` (live 2026-08-13: Gmail,
Calendar, Drive, Slack, Notion connectors; workspace-mcp for multi-account).
Morning briefing: scheduled task "morning-briefing", daily ~07:00 →
`brain/daily/YYYY-MM-DD.md` (day plan from both accounts + top-5 AI radar).
Build status: phases 0–3 done · next: voice mining (4) → GitHub push (7).
World notes last re-synced from the machine: 2026-09-02; `worlds/` repaired and
`video-gen` added 2026-09-13.

## Prime rules

1. **Router rule:** before working in any world, `Read` that project's own
   CLAUDE.md first (paths in the table below). They are NOT auto-loaded.
2. Vault files follow `.claude/rules/vault-conventions.md`; anything committed
   follows `.claude/rules/pii-policy.md`.
3. Never work in the do-not-use folders below (stale copies).
4. **Streamz (employer) material is read-only context — never copy content,
   data, or credentials from Streamz repos/systems into this vault.**
5. Meaningful decisions → append to `brain/decisions/log.md`. Superseded notes
   → move to `brain/archives/`, never delete.
6. Email is read-only everywhere. Never send email (enforced by global hook).

## Worlds

| World | Canonical path | Project CLAUDE.md | What it is |
|---|---|---|---|
| novel-experience | `~/novel-experience-paperclip` | `~/novel-experience-paperclip/CLAUDE.md` | Main venture — monorepo (React/Vite, Express, Postgres). Worktrees: `~/novel-experience-comm-flows`, `~/novel-experience-flowfix` |
| luwte | `~/luwte` | `~/luwte/CLAUDE.md` | Dutch mental-health recovery PWA — SENSITIVE, extra PII care |
| ora-retreats | `~/ora-retreats` | `~/ora-retreats/CLAUDE.md` | Static marketing site for ora-retreats.com |
| wolfoil | `~/wolfoil` | `~/wolfoil/CLAUDE.md` | Wrapper: video-localization + wolf-match-it-up game. Sibling repo `~/wolf-video` (COOLANT pipeline, media-heavy) |
| waypoint | `~/waypoint` | `~/waypoint/CLAUDE.md` | Flutter trekking/offline-nav app (also see its AGENTS.md) |
| techwolf | `~/techwolf` | `~/techwolf/CLAUDE.md` | Account Insight Engine case + `~/techwolf-presentation` deck |
| kidsnovel | `~/kidsnovel` | `~/kidsnovel/CLAUDE.md` | Personalized children's books — web + Capacitor, Firebase |
| korea | `~/korea` | `~/korea/CLAUDE.md` | Korea trip Oct 2026 — Office docs, not code |
| momento | `~/momento` | `~/momento/CLAUDE.md` | Flutter + Firebase local-event discovery app |
| aiwebatelier | `~/aiwebatelier` | `~/aiwebatelier/CLAUDE.md` | Next.js production code; brand/spec in `~/aiwebatelier-spec`; **active front** = `~/aiwebatelier-video-studio` (`CLAUDE.md` there) |
| video-gen | `~/video-gen` | `~/video-gen/CLAUDE.md` | AI video generation studio — React/Vite + Cloud Functions, Firebase `aiwebatelier-spine`, live at aiwebatelier-spine.web.app. Public repo. Being folded into `~/aiwebatelier` as `services/video-studio` |
| dbt (Streamz) | `~/dbt-job` | `~/dbt-job/CLAUDE.md` | Employer dbt work — canonical checkout on `main`; index at `~/dbt/CLAUDE.md`. Rule 4 applies |

(`~` = `C:\Users\ThomasCortebeeck` — Windows. **On the Mac clone almost none
of these paths exist; only `~/video-gen` is checked out.** Reference copies of
every world live in `worlds/<name>` — readable anywhere, but no history and
cannot push, so real work still happens in the canonical path. Re-vendor with
`git archive <sha> | tar -x`, never a filesystem copy: that is what left three
worlds as empty gitlinks until 2026-09-13. See `worlds/README.md`.)

## Do NOT use — stale copies

- `~/novel-experience` (old clone; active repo is `-paperclip`)
- `~/dbt-projects`, `~/dbt-jobs` (stale checkouts; canonical is `~/dbt-job`)
- Copies of dbt repos nested inside `~/dbt/` — real checkouts live at `~/dbt-job`, `~/dbt-analysts-jobs`

## Never mirrored into this vault (rule 4 + PII policy)

Employer folders stay outside tommy-2 and outside anything tommy-2 pushes:
`~/dbt-*`, `~/streamz-*`, `~/lambda_functions`, `~/db`, `~/OneDrive - Streamz`.
`~/dbt-job` currently holds third-party personal data in its working tree — see
`brain/worlds/dbt.md`.

## Google accounts

Two accounts, both authorized for the workspace-mcp server (pass
`user_google_email` explicitly on every call):
- `thomas@novel-experience.com` — DEFAULT; business, ventures, calendar of record
- `thomas.cortebeeck93@gmail.com` — personal (mail/drive/calendar)
The Gmail/Calendar/Drive *connectors* only see the novel-experience account.
When a request is ambiguous about which account, ask.

## Me

- Profile: `brain/me/profile.md`
- Voice: `brain/me/voice/master.md` + per-brand overlays + `language-notes.md`
  (mined in phase 4 — until then, ask before assuming tone)
- Daily notes / morning briefing: `brain/daily/YYYY-MM-DD.md`

## Commands

`/brief` (day plan + AI radar) · `/capture` (inbox anything) ·
`/voice` (draft in Thomas's voice) · `/route` (enter a world with context)
