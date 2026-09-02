# Trigger-based worker architecture — kill accidental always-on billing, exact-time delivery

**Date:** 2026-07-20
**Status:** Approved design → ready for implementation plan
**Owner:** Thomas (admin) · AI executes non-destructive steps only; teardown gated per-item

## 1. Problem

Cloud Run billing on the Novel Experience project was running ~€1.5/day (~€45/mo)
against an expected ~€8-10/mo (Cloud SQL only, per the 2026-07-12 consolidation
design). Root cause, confirmed against live GCP state and full git history:

- Both live prod services (`novel-api`, `novel-worker` in `novel-experience-c405f`)
  carry the annotation `run.googleapis.com/cpu-throttling: 'false'` (CPU
  always-allocated / instance-based billing), combined with Cloud Scheduler jobs
  hitting the worker every 5-10 minutes — enough to keep an instance warm ~24/7.
- **This setting exists nowhere in the repo.** `git log -S"cpu-throttling" --all`
  and equivalent searches for `min-instances`/`max-instances`/`--cpu`/`--memory`
  return zero hits across all branches and history. `infra/main.tf` declares the
  opposite: `min_instance_count = 0`, no throttling override (default = billed
  only during request handling). The flag was applied once via manual
  `gcloud run deploy` and gcloud preserves unspecified flags on every subsequent
  deploy, so it silently persisted.
- The worker code gives no justification for always-allocated CPU: every
  `/tasks/*` handler (`services/worker/src/app.ts`) awaits all work and responds
  before any further processing occurs. No `setInterval`, in-process queue, or
  post-response async work exists. Scheduling state lives entirely in Postgres
  (`scheduled_for` timestamps), drained idempotently (`WHERE sent_at IS NULL`
  guards). Scale-to-zero is safe.
- Timing precision actually needed by the product is minutes/hours (09:00 reveal,
  3-hour reminder lead, 10-minute day-of spacing) — a 5-10 min sweep is not a
  real-time requirement, it was a cost-vs-latency choice.
- Separately, the legacy `novel-exp-dev` project still has 4 stale Cloud Run
  services and 2 scheduler jobs (`novel-dev-dispatch` every 5 min,
  `novel-dev-dayof-sweep` every 10 min) running against a **stopped** database —
  pure waste, already flagged for teardown in the 2026-07-12 consolidation spec
  (Phase 4, never executed).

**Stopgap already applied (2026-07-20, reversible, non-destructive):**
- `novel-api` and `novel-worker` in `novel-experience-c405f` flipped back to
  default (request-based) billing via `gcloud run services update --cpu-throttling`.
- Legacy `novel-dev-dispatch` / `novel-dev-dayof-sweep` scheduler jobs paused.

This spec covers the durable fix: exact-time trigger-based delivery instead of
polling, plus guardrails so config drift like this can't silently reoccur.

## 2. Goals / non-goals

**Goals**
- Message delivery (WhatsApp/email/push) fires at its exact `scheduled_for` time
  (seconds-level), not "within the next 5 minutes."
- Cloud Run services stay scale-to-zero, request-billed, for both API and worker.
- Config drift (manual flag changes bypassing Terraform/deploy workflow) is
  caught within a day, not discovered on a bill.
- Legacy `novel-exp-dev` / `novel-exp-prod` projects fully decommissioned.
- End-state cost ≈ €9/month (Cloud SQL db-f1-micro; everything else at/near $0).

**Non-goals**
- No change to send/transport logic, idempotency guards, DB schema, or the
  outbox pattern itself — only *when* the drain is invoked changes.
- No new paid always-on infrastructure of any kind.
- No change to the append-only/soft-delete data rules (retention, anonymization,
  revocation stay `UPDATE`-only).
- No change to the human-only prod-merge / per-push-approval rules.

## 3. Target architecture

```
┌────────────────────── novel-experience-c405f (single project) ───────────────────┐
│  Guest ──HTTPS──► Firebase Hosting (web, free)                                   │
│                        │                                                          │
│                        ▼                                                          │
│                  novel-api (Cloud Run, scale-to-zero, request-billed)            │
│                        │  writes outbox row + creates Cloud Task                  │
│                        ▼                              ▼                          │
│                  Cloud SQL novel-pg            Cloud Tasks queue                 │
│                  (db-f1-micro, ~€8/mo,         (fires at exact scheduled_for)     │
│                   single source of truth)              │                          │
│                        ▲                                │ OIDC + x-worker-token   │
│                        │ hourly reconciliation           ▼                          │
│                  novel-worker (Cloud Run, internal-only, scale-to-zero) ◄─────────┘
│                        ▲                                                          │
│                        │                                                          │
│                  Cloud Scheduler (demoted from */5,*/10 to hourly safety-net)     │
└────────────────────────────────────────────────────────────────────────────────────┘
```

Time shifts from *discovered by polling* ("is anything due yet? — check every
5 min") to *scheduled up front* ("set an alarm for the exact moment"). Postgres
remains the single source of truth for *what* to send; Cloud Tasks only decides
*when to look*. Worker drain endpoints (`/tasks/dispatch`, `/tasks/dispatch-email`,
`/tasks/dispatch-push`, `/tasks/dayof`) are unchanged — a task firing just means
"check the outbox now," so exactness is free without touching proven send logic.

**Example flow (day-of sequence):** booking confirmed → rows inserted into
`whatsapp_messages` with `scheduled_for` 09:00, 09:10, 09:20 → three named Cloud
Tasks created (`wa-<messageId>` — deterministic names, so Cloud Tasks itself
dedupes accidental double-enqueue) → each fires within seconds of its time →
calls `/tasks/dispatch` with OIDC identity + `x-worker-token` (same dual auth
Cloud Scheduler uses today; worker stays `INGRESS_TRAFFIC_INTERNAL_ONLY`) →
drain sends the one due message, stamps `sent_at`.

## 4. Components

**New: `scheduleMessage()` helper** (shared package, e.g. `packages/scheduling`).
The *only* sanctioned way to enqueue a future message. Responsibilities:
1. Insert the outbox row (`whatsapp_messages`/`email_messages`/`push_messages`)
   as today.
2. Create a Cloud Task named after the row ID, `scheduleTime = scheduled_for`,
   targeting the correct per-channel worker endpoint.
3. Task creation is best-effort: on failure, log and continue — the row still
   exists and the hourly sweep will pick it up. Never fail the insert because
   task creation failed.

All current enqueue sites (day-of state machine, flow engine, retention, etc.)
route through this helper instead of raw `INSERT`.

**New: one Cloud Tasks queue** (Terraform-managed, `europe-west1`). Modest retry
policy (5 retries, exponential backoff) — a failed drain attempt is also covered
by the hourly sweep, so retries here are a latency optimization, not the
correctness backstop.

**Changed: day-of state machine.** `handleDayOf`'s sweep already bulk-inserts
all of a booking's future flow/sequence message rows in one run (message nodes
have no `now >= scheduled_for` gate — only `game_slot`/`delay`/`branch` nodes
defer); each row now gets its own exact-time `scheduleMessage()` task calling
`/tasks/dispatch`, same as every other message row. There is no separate
per-transition `/tasks/dayof` task — row *materialization* (and the status
transitions that ride along with it) stays gated on the sweep finding the
booking, while row *delivery* becomes exact-time via the task. Handlers
already re-read current state and no-op on cancelled/changed bookings
(existing behavior, unchanged). **Implication for the cadence change below:**
while the sweep is still 5-10 min, materialization latency is negligible; once
demoted to hourly, a booking that becomes day-of-eligible just after an hourly
sweep won't have its rows (and thus its first message) materialized until the
next hourly run — up to ~60 min later, a one-time latency on demotion day, not
a lost message. Confirm this is acceptable (or add a per-booking day-of
materialization task in a follow-up) before demoting the cadence.

**Changed: Cloud Scheduler cadence.** `dispatch`, `dispatch-push`,
`dayof-sweep` demoted from `*/5`/`*/10` to `0 * * * *` (hourly) — reconciliation
safety net, not the primary delivery path.

**Unchanged:** transport/send logic, idempotency guards (`WHERE sent_at IS
NULL`, `anonymized_at`, `revoked_at`), outbox schema, DB pool (`packages/db/src/pool.ts`,
lazy singleton, safe across scale-to-zero), worker auth, Firebase Hosting,
Cloud SQL tier, the 600ms inter-send throttle (in-request CPU, billed only
while the request runs).

## 5. Failure modes

| Failure | What happens | Why it's safe |
|---|---|---|
| Task created, DB insert rolled back | Task fires, drain finds no due row, no-ops | Drain is a query, not a command |
| Row inserted, task creation fails | Hourly sweep delivers it (≤60 min late) | Row is truth; task is just an alarm |
| Task fires twice / sweep overlaps task | Second drain finds `sent_at` already stamped | Existing idempotency guards, unchanged |
| Worker cold-start on task fire | ~2-5s boot, then drain runs | Tolerance is seconds-level after fire; boot included |
| Booking cancelled after tasks scheduled | Stale task fires, handler re-reads state, no-ops | Handlers already guard on current status |
| Cloud Tasks outage | Sweep keeps flow moving at hourly grain | Degraded = today's behavior, coarser |

## 6. Hardening (prevent recurrence)

1. **Deploy workflow passes explicit flags on every deploy**:
   `--cpu-throttling --min-instances=0 --max-instances=10` (api) /
   `--max-instances=5` (worker) in `.github/workflows/deploy.yml`. Manual drift
   gets overwritten on the next deploy instead of persisting indefinitely — this
   alone would have prevented the entire incident.
2. **CI drift check**: lightweight job comparing live service annotations
   (`cpu-throttling`, `min-instance-count`, `max-instance-count`) against
   expected values from Terraform; fails the build if they diverge.
3. **Budget alert** at €10/month on the billing account (native GCP budget
   notification to billing admins — no custom email code).
4. **Terraform additions**: Cloud Tasks queue resource, demoted scheduler
   cadence, task-creation IAM (`roles/cloudtasks.enqueuer`) for the API/worker
   service accounts.

## 7. Migration & teardown sequence

Ordered so production never regresses; each step independently verifiable.

1. Build `scheduleMessage()` helper + Cloud Tasks queue (Terraform) + route all
   enqueue sites through it — **while existing 5/10-min sweeps keep running**.
   Tasks and sweeps coexist safely (idempotent), so this ships with zero
   production risk.
2. Verify in prod: messages observed sending at exact task-fired times; sweep
   logs show zero "late pickups" (i.e., tasks are doing the real work).
3. Demote Cloud Scheduler cadence to hourly (one-line Terraform change,
   instantly reversible).
4. Add deploy-flag hardening + CI drift check + budget alert.
5. Teardown legacy `novel-exp-dev`/`novel-exp-prod`: delete the 4 stale Cloud
   Run services and paused schedulers, then decommission both projects —
   **each destructive step presented individually for explicit go-ahead**, per
   the standing hard-delete approval rule.

## 8. Testing

- Unit tests for `scheduleMessage()`: task named after row ID, correct endpoint
  per channel, task-creation failure does not roll back or fail the insert.
- Integration/E2E: a scheduled message fires via the task path with sweeps
  temporarily disabled in the test environment, confirming task-driven delivery
  works standalone.
- Existing compressed-offsets E2E mode (`DAYOF_OFFSETS_COMPRESSED=1`) continues
  to work unchanged — it already bypasses real time.
- Regression check on idempotency: fire a task twice manually against a
  already-sent row; confirm no duplicate send.

## 9. Cost end-state

| Item | Before (incident) | After |
|---|---|---|
| Cloud Run (api + worker) | ~€45/mo (always-allocated CPU) | ~€0-1/mo (scale-to-zero, request-billed, ~seconds/day) |
| Cloud SQL `novel-pg` (db-f1-micro) | ~€8/mo | ~€8/mo (unchanged, documented always-on need) |
| Cloud Tasks / Scheduler / Firebase Hosting | €0 | €0 (free tier) |
| Legacy `novel-exp-dev` stale services + schedulers | ongoing waste (DB stopped, still billed) | €0 (decommissioned) |
| **Total** | **~€53/mo** | **~€9/mo** |
