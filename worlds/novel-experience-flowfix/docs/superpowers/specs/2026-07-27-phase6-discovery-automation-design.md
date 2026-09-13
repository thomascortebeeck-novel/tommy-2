# Phase 6 — Discovery automation (admin triggers + weekly routine) — Design

**Date:** 2026-07-27
**Status:** APPROVED 2026-07-27 — steps 1–3 + runbook BUILT & tested (schema/Zod,
`discovery-jobs.ts` API, admin Discover buttons + recent-runs strip,
`docs/runbooks/discovery-routine.md`). Step 4 (schedule the routine) still pending the
auth decision below.
**Decision inputs:** runtime = **scheduled Claude Code routine** (no agent embedded in the
worker); manual-add extraction = **"Extract now" button** (already shipped).

## Goal

1. Admins can click **"Discover 10 restaurants"** or **"Discover 10 activities"** in the
   Discovery tab to trigger a discovery run.
2. A **Monday-morning** routine auto-discovers ~10 restaurants + ~10 activities weekly.
3. Both feed the same review queue (`needs_review` after extraction) — nothing goes live
   without a human Publish.

Because discovery/extraction are **agentic** (Claude skills, not deterministic code), the
app can't run them in-process. So the app **enqueues jobs**, and a **scheduled Claude
routine drains the queue** by running the skills and POSTing results.

## Components

### 1. `discovery_jobs` table (new)
```sql
CREATE TABLE IF NOT EXISTS discovery_jobs (
  job_id        BIGSERIAL PRIMARY KEY,
  kind          TEXT NOT NULL CHECK (kind IN ('restaurant','activity')),
  count         INT  NOT NULL DEFAULT 10,
  city          TEXT NOT NULL DEFAULT 'Antwerp',
  status        TEXT NOT NULL DEFAULT 'pending'
                  CHECK (status IN ('pending','running','done','failed')),
  trigger       TEXT NOT NULL DEFAULT 'manual' CHECK (trigger IN ('manual','cron')),
  requested_by  TEXT,                 -- admin uid (null for cron)
  result        JSONB,                -- { created, deduped, error }
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at    TIMESTAMPTZ,
  finished_at   TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_discovery_jobs_status ON discovery_jobs(status);
```
Mirrored prod migration `2026-07-27-discovery-jobs.sql`.

### 2. API (`services/api/src/routes/discovery-jobs.ts`, admin-gated)
- `POST /admin/discovery-jobs` — enqueue `{ kind, count?, city? }` → `pending`.
- `GET  /admin/discovery-jobs?status=` — list (admin history + routine polling).
- `PATCH /admin/discovery-jobs/:id` — routine sets `running`/`done`/`failed` + `result`.
Zod: `DiscoveryJobCreate`, `DiscoveryJobUpdate` in `@novel/shared`.

### 3. Admin UI (Discovery tab)
- Two buttons: **Discover 10 restaurants** / **Discover 10 activities** → `POST
  /admin/discovery-jobs`. A small **"Recent discovery runs"** strip shows the last few
  jobs + status (pending/running/done + created/deduped counts). Buttons disabled while a
  same-kind job is pending/running.

### 4. Scheduled Claude routine (the agent — set up via the `schedule` skill)
One routine, two responsibilities, runs on a schedule:
- **Drainer (frequent, e.g. every 15 min):** `GET /admin/discovery-jobs?status=pending`;
  for each → mark `running` → run `partner-discovery` (city, kind, count) → `POST
  /admin/suggestions` (batch) → mark `done` with `{created, deduped}`. Handles the manual
  buttons within ~15 min.
- **Weekly enqueuer (Mon 07:00):** create two `cron` jobs (restaurant 10, activity 10).
  The drainer then processes them.

Implementation of the routine = a short runbook prompt (committed as
`docs/runbooks/discovery-routine.md`) that the scheduled agent executes. It reuses the
existing `partner-discovery` skill verbatim.

## Auth + billing (decided 2026-07-27)

- **Where it runs / billing:** the routine runs as a **scheduled Claude Code task under the
  operator's Anthropic Max subscription** — model usage bills to Max, not the Anthropic API.
  No `ANTHROPIC_API_KEY` anywhere; the worker never calls a model. The routine's only network
  dependency is the Novel API.
- **API auth = dedicated automation admin identity** — a service Firebase user whose uid is in
  prod `ADMIN_UIDS`, holding a refreshable ID token (`NOVEL_ADMIN_TOKEN`). Chosen over a
  hand-rolled HMAC service token (reuses existing admin auth, no new attack surface). The dev
  `e2e-uid:` bypass is local-only.
- **Target env = prod** (`https://api.novel-experience.com`). Admin-only prerequisites before
  the schedule is flipped on: (1) apply `2026-07-27-discovery-jobs.sql` to prod + deploy the
  API with the new route; (2) create the automation admin uid + token. See
  `docs/runbooks/discovery-routine.md`. The in-app parts (table, endpoints, buttons) are built
  and don't need any of this.

## Safety / cost

- Routine only ever POSTs `suggestions` (→ `needs_review`) — **never publishes**; a human
  Publishes. Discovery caps at `count` (default 10); server dedupes (`ON CONFLICT`).
- Jobs + suggestions are admin-gated. Weekly + manual only (no open-ended loops).
- The drainer does a cheap "any pending?" check; only spins up real work when jobs exist.
- Prod remains admin-gated: the routine is a standing automation the operator owns; setup
  needs the operator's endpoint + credential.

## Build order (once approved)
1. ✅ Schema `discovery_jobs` + Zod + `discovery-jobs.ts` API (in-app, tested — 13 API tests).
2. ✅ Admin buttons + recent-runs strip (in-app, tested — DiscoveryTab 11 tests).
3. ✅ `discovery-routine.md` runbook.
4. ⏳ Set up the schedule (drainer + Monday enqueuer) via the `schedule` skill — needs the
   auth decision above.

Steps 1-3 are built (typecheck/lint clean, migration replay-verified on live PG); step 4
needs the auth/endpoint call.
