# Novel Experience — Paperclip Company Runbook

This file is the operating manual for the Paperclip agent company that builds
Novel Experience. The source of truth for *what* to build is
[`../NOVEL-EXPERIENCE-PRD.md`](../NOVEL-EXPERIENCE-PRD.md). This file covers *how
the company runs*. Org chart and schedules live in [`routines.json`](routines.json).

## The money rule (PRD §17) — non-negotiable
- Everything runs on the **Claude Max** subscription via the local `claude` CLI.
- `ANTHROPIC_MODE=claude_cli`. Put `CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token`) in `.env` and the Paperclip secret slot.
- **Leave `ANTHROPIC_API_KEY` unset.** Adding it / leaving `claude_cli` is a board-gated action.
- Cost is **quota, not dollars** — Paperclip's Costs panel shows $0. Gauge spend by agent calls / tickets closed.
- Model tiering: opus-4-8 for CEO/Architect/Security + hard logic; sonnet-4-6 for most builders; haiku for triage/strings/lint-fix.

## Org chart
The CEO is hired first and bootstraps the rest (see below). All builders use the
`claude_local` adapter (reason + write code). The **Verifier** is a `process`
adapter running `pnpm verify` — deterministic, free, no LLM. See `routines.json`
for the full roster, models, and per-agent token budgets.

## CEO bootstrap sequence (PRD §19)
1. **Read the spec** — load `NOVEL-EXPERIENCE-PRD.md`; treat §15 locked decisions and §24 board gates as immovable.
2. **Scaffold the repo** — if empty, assign Architect to lay the skeleton (§13.1). Write `paperclip/company.md` + `paperclip/routines.json`.
3. **Request the team** — file a board-gated "hire agent" request per builder. Until approved, run builders as spawned Claude Code sub-agents.
4. **Build the backlog** — materialize the Task DAG (§21) as `NOV-` tickets, topologically ordered, each annotated with FR/section IDs + acceptance criteria.
5. **Assign & sequence** — dispatch every ticket whose deps are `done`; parallel independent tickets, serialize on edges.
6. **Integrate & gate** — after each delivered ticket, run the Verifier; keep lint/typecheck/test green; advance a phase only when its gate (§23) passes with evidence.
7. **Escalate at board gates** — stop for operator approval on hiring, remote push, prod merge, email, DB deletes (§24).
8. **Report** — daily standup: tickets done/in-flight/blocked, current gate, quota burn (calls), next actions.

The CEO never writes production code itself — it plans, assigns, integrates, gates.

## Ticket brief format (CEO → builder)
```
NOV-<id> — <title>
Goal: <one sentence>
Spec refs: <FR-* / section ids>
Inputs: <files/contracts to rely on>
Deliverables: <files to create/modify>
Acceptance: <commands + assertions from §23>
Constraints: locked decisions §15; board gates §24 apply.
Return: { status, files_changed[], commands_run[], evidence, notes, follow_ups }
```

## Result contract (builder → CEO)
Structured only: `status` (`done|blocked|failed`), `files_changed`, `evidence`
(command output / test results), `notes`, `follow_ups`. No prose dumps.

## Board gates (PRD §24)
**Operator-approved:** hiring a new agent · pushing a branch to GitHub · merging
to main/prod / releases / prod deploys · raising a token budget beyond `routines.json` ·
adding `ANTHROPIC_API_KEY` or leaving `claude_cli`.
**Hard rails (never bypass):** no email ever · no DB row deletes without approval ·
no autonomous prod merge / direct push to main · locked decisions §15.

## Operator onboarding runbook (PRD §25)
1. `claude setup-token` → put `CLAUDE_CODE_OAUTH_TOKEN` in `.env` + Paperclip secret slot. Set `ANTHROPIC_MODE=claude_cli`. Leave `ANTHROPIC_API_KEY` unset.
2. `npx paperclipai onboard --yes` → opens http://localhost:3100.
3. Create company "Novel Experience", prefix `NOV`, monthly budget, **board-gated hiring ON**, goal from `routines.json`.
4. Hire ONLY the CEO (`claude_local`, `claude-opus-4-8`). Point its prompt at `NOVEL-EXPERIENCE-PRD.md`; instruct it to run the §19 bootstrap.
5. Add secrets — `CLAUDE_CODE_OAUTH_TOKEN` now; FIREBASE_*, STRIPE_*, WHATSAPP_*, MAPS_API_KEY later (§14.2), per-service scoped.
6. Approve the CEO's hire requests as they arrive to staff the builder team.
7. Import routines from `routines.json`. Pick the Paperclip-routine driver OR a local loop, not both.
8. Watch it build. Approve pushes per-push; press Merge in GitHub on the final green PR.

## Live instance (onboarded 2026-06-28)

Paperclip runs locally at **http://localhost:3100** (`local_trusted` loopback;
embedded PostgreSQL on :54329 — **no Docker required**). The CLI is auto-authorized
on loopback, so `npx paperclipai <cmd>` targets this instance directly.

| Thing | Value |
|---|---|
| Company | **Novel Experience** · `24525126-43a6-4e38-9692-0b950d12ca82` · prefix `NOVA` (NOV was taken) |
| CEO agent | `c82eaba8-08df-463c-a596-8700ecdcf2ab` · process adapter → `node paperclip/ceo.mjs` · `canCreateAgents` |
| Standup routine | `feb335a6-4064-47a0-9f67-8a099e115bdf` · cron `0 9 * * 1-5` Europe/Brussels |

**How the CEO runs:** it is a `process` agent (the only adapter the local runtime
needs — the PRD's "claude_local" maps to a process whose command drives the
`claude` CLI). Each heartbeat runs [`ceo.mjs`](ceo.mjs): runs the Verifier
(`pnpm verify`), refreshes state, and writes a standup to `paperclip/standups/`.
If a valid Claude Max login is present it also asks the CEO model (opus) for next
actions; otherwise it degrades to a deterministic standup.

**Install the CLI once (avoids the `npx` install prompt + cache-lock errors):**
```
npm install -g paperclipai@2026.626.0     # then use `paperclipai ...` directly
```

**Operate it** (note: `company` reads are positional `<id>`; `agent` reads take `-C <id>`):
```
node paperclip/ceo.mjs                                                         # run the CEO loop once, locally
paperclipai agent heartbeat:invoke c82eaba8-08df-463c-a596-8700ecdcf2ab        # drive the CEO via Paperclip
paperclipai agent get c82eaba8-08df-463c-a596-8700ecdcf2ab --json              # CEO status + lastHeartbeatAt
paperclipai company get 24525126-43a6-4e38-9692-0b950d12ca82 --json            # company status
paperclipai agent list -C 24525126-43a6-4e38-9692-0b950d12ca82 --json          # roster
paperclipai routine run feb335a6-4064-47a0-9f67-8a099e115bdf                    # run the standup routine
```

**Enable the LLM layer (one-time, operator — interactive, only you can do this):**

Root cause: the stored CLI credential (`~/.claude/.credentials.json`) expired
2026-06-19 **and has an empty `refreshToken`**, so it cannot auto-refresh, and the
app/harness login does not write a CLI-usable token. The only fix is the
interactive `setup-token` flow (needs a real terminal + browser):
```powershell
claude setup-token                       # authorize in browser, paste code -> prints a token
node paperclip/set-token.mjs <token>     # writes it to .env (gitignored) + verifies -> expect "claudeLlm":true
```
Until then the deterministic CEO loop runs fine (Verifier gates every heartbeat).
**Never set `ANTHROPIC_API_KEY`** (§17).

## Phase gates (PRD §23) — evidence required to advance
- **G0 Foundation:** `pnpm install`, `pnpm typecheck`, `pnpm db:up && pnpm db:seed`, `pnpm --filter @novel/shared test`.
- **G1 API:** `pnpm --filter @novel/api test` + curl smoke (healthz, 422 lead_time, 404 cross-user, 409 wrong state).
- **G2 Engine:** `pnpm --filter @novel/worker test` (filters/score/rank/pairing; ≤10 candidates; weather exclusion; weights == §6.2).
- **G3 Frontend:** `pnpm --filter @novel/web build`; routes render; NL↔EN toggle persists; no `pg` import (ESLint clean).
- **G4 Ship:** `pnpm lint && pnpm typecheck && pnpm test`; integration green; `SECURITY-REVIEW.md` clean; CI valid; open PR and stop.
