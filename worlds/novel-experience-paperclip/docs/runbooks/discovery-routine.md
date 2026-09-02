# Discovery routine — runbook (Phase 6)

**What this is:** the prompt a **scheduled Claude Code routine** executes to drain the
`discovery_jobs` queue. The app only *enqueues* jobs (admin buttons + the Monday cron);
this routine is the agent that actually runs the `partner-discovery` skill and writes the
finds back as `venue_suggestions` for a human to review. **It never publishes.**

Set it up with the `schedule` skill once the prod prerequisites below are in place. Until
then the queue still fills — jobs just sit `pending` until the routine runs.

## Where it runs / billing (operator decision 2026-07-27)

This routine runs as a **scheduled Claude Code cloud routine** (via the `schedule` skill /
`claude.ai/code/routines`) — it executes on the operator's **Claude subscription, NOT the
pay-per-token Anthropic API**. Each firing spins up an isolated cloud session that clones
the repo (so the `partner-discovery` skill + the API contract are present) and hits the
**prod Novel API** with the scoped service token below. No `ANTHROPIC_API_KEY` anywhere.

## Config (baked into the routine's prompt/config)

- `NOVEL_API_BASE` — `https://api.novel-experience.com`.
- `DISCOVERY_SERVICE_SECRET` — the **scoped** shared secret. Sent as
  `Authorization: Bearer service:<DISCOVERY_SERVICE_SECRET>`. It authorizes ONLY the
  discovery surface (all `/admin/discovery-jobs` + `POST /admin/suggestions`) — it can
  never publish or reach any other admin route. Must match the `DISCOVERY_SERVICE_SECRET`
  env on the prod `novel-api` service.

## Schedule

Cloud routines have a **1-hour minimum cron interval**, so one routine does both jobs:
- **Weekly enqueuer** — Monday 06:00 UTC (07:00 Europe/Brussels): enqueue one restaurant +
  one activity `cron` job (10 each).
- **Drainer** — hourly: drain any `pending` jobs. A manual button click is picked up within
  the hour. (If tighter latency is ever needed, a person can still run the routine now from
  the routines UI.)

## Drainer procedure (every run)

1. `GET {NOVEL_API_BASE}/admin/discovery-jobs?status=pending`. If `jobs` is empty, **stop**
   (cheap check — no skill work when the queue is dry).
2. For each pending job (oldest first), in turn:
   1. `PATCH /admin/discovery-jobs/:job_id` → `{ "status": "running" }`.
      (A `409 illegal_transition` means another tick already claimed it — skip.)
   2. Run the **`partner-discovery`** skill with `{ kind, count, city }` from the job.
      Follow that skill exactly — bookable-online-no-upfront only, feasibility for a party
      of 2, Antwerp-city geo gate, broad food_types.
   3. `POST /admin/suggestions` (batch array) with the finds — status `suggested`. The
      server dedupes via `ON CONFLICT`; note how many it reports `created` vs `deduped`.
   4. `PATCH /admin/discovery-jobs/:job_id` →
      `{ "status": "done", "result": { "created": N, "deduped": M } }`.
   5. On any failure, `PATCH … { "status": "failed", "result": { "error": "<short msg>" } }`
      and continue to the next job — one bad job must not block the queue.
3. Keep going until no `pending` jobs remain (respect a sane per-run cap, e.g. 4 jobs, so a
   backlog can't run unbounded in one tick).

## Weekly enqueuer procedure (Monday)

- `POST /admin/discovery-jobs` `{ "kind": "restaurant", "count": 10, "trigger": "cron" }`
- `POST /admin/discovery-jobs` `{ "kind": "activity",   "count": 10, "trigger": "cron" }`
- A `409 job_in_flight` means one is already queued/running — that's fine, skip it.

## Auth = scoped service token (operator decision 2026-07-27)

The routine authenticates with a **scoped shared secret**, not a full-admin identity:
`Authorization: Bearer service:<DISCOVERY_SERVICE_SECRET>`. The API's `serviceOrAdmin`
middleware accepts it on ONLY the discovery surface (all `/admin/discovery-jobs` +
`POST /admin/suggestions`); it can never publish or reach any other admin route, so a leak
of the routine's secret is contained to discovery. (Chosen over embedding a full-admin
credential in the cloud routine config.)

## Prod prerequisites (admin-only — must exist before the routine is created)

Target env = **prod** (`NOVEL_API_BASE = https://api.novel-experience.com`).

1. ✅ Migrations applied to prod (`venue-suggestions` + `discovery-jobs`), API deployed.
2. **Set `DISCOVERY_SERVICE_SECRET`** on the prod `novel-api` service (a strong random
   value; ideally a Secret Manager secret referenced as an env var), then redeploy.
3. **Create the cloud routine** (via the `schedule` skill) holding that same secret in its
   config, cloning the repo, with the schedule above.

The automation Firebase admin uid is no longer needed for the routine (the scoped token
replaces it) — it can be removed from prod `ADMIN_UIDS`. Nothing here uses the dev
`e2e-uid:` bypass (local-only).

## Safety rails

- Routine only ever POSTs `suggestions` (→ `needs_review` after a human extracts/reviews) —
  **never** `/publish`. A person publishes.
- Discovery is capped at `count` (≤25, default 10); the server dedupes.
- One in-flight job per kind (the POST returns `409 job_in_flight` otherwise) — a
  double-click or a cron racing a manual click can't stack duplicate runs.
