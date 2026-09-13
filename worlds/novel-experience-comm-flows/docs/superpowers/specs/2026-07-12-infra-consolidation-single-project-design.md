# Infra consolidation → single project, one Cloud SQL, safe data-sync

**Date:** 2026-07-12
**Status:** Approved design → ready for implementation plan
**Owner:** Thomas (admin) · AI executes non-destructive steps only

## 1. Problem

Novel's GCP footprint is spread across three projects with responsibilities smeared
between them, and the live app straddles two of them. Verified live state
(2026-07-12):

| Concern | Lives in | State |
|---|---|---|
| Frontend `app.novel-experience.com` (Firebase Hosting) | `novel-experience-c405f` | live |
| Firebase Auth (`verifyIdToken` audience) | `novel-experience-c405f` | live |
| API + Worker (Cloud Run) | `novel-exp-dev` | live — 4 services (`novel-dev-api/worker` **+ stale `novel-api/worker`**) |
| Cloud SQL `novel-dev-pg` (db-f1-micro) | `novel-exp-dev` | STOPPED · **0 real users / 0 bookings** |
| Secret Manager | `novel-exp-dev` | populated |
| "Prod" project `novel-exp-prod` | — | **empty shell** (prod cutover never happened) |
| Billing | c405f + prod on `0155AA-FEDD40-21180F`; **novel-exp-dev on a different account `0141CE-4EF9E1-CD710E`** | split |

Problems: production runs inside a project literally named "Dev"; the app spans two
projects plus an empty third; two billing accounts fragment cost; stale duplicate
Cloud Run services; and the Terraform is built for a 2-environment world
(`terraform apply -var env=prod` would create a **second** Cloud SQL + second secret
set) — exactly the double-DB cost we want to avoid.

What makes the fix cheap: the DB has **zero real data**, Secret Manager is already
the pattern, and Firebase (the one thing you never move) is already isolated in
c405f.

## 2. Goals / non-goals

**Goals**
- One cloud project for everything: `novel-experience-c405f`, one billing account (`0155AA…`).
- Exactly **one** cloud Cloud SQL instance = production. No cloud "dev" DB.
- Dev is **fully local** (podman Postgres) → $0. Only prod is paid.
- Secret Manager for all secrets (unchanged pattern).
- First-class **data-sync tooling** both directions (local ↔ prod).
- **Hard safety rule:** AI may only *read* prod and *write* local. Any operation that
  could overwrite or delete prod data or infrastructure is **operator-only (human)**.
- Live site (`app.novel-experience.com` + `api.novel-experience.com`) fully functional
  24/7 on the smallest tier (db-f1-micro, always-on).

**Non-goals**
- No separate paid dev/staging environment.
- No data model / feature changes (this is infra only).
- Not moving Firebase Hosting/Auth (they already live in the target project).
- No change to the human-only prod-merge / per-push-approval rules.

## 3. Target architecture

```
┌──────────────── novel-experience-c405f (THE project, billing 0155AA…) ─────────────┐
│  Firebase Hosting ─► app.novel-experience.com          (already here)               │
│  Firebase Auth     ─► verifyIdToken audience           (already here)               │
│  Cloud Run: novel-api    (public)   ─► api.novel-experience.com                     │
│  Cloud Run: novel-worker (internal, Cloud Scheduler-driven)                         │
│  Cloud SQL: novel-pg  (POSTGRES_15, db-f1-micro, ALWAYS-ON)  ◄── the ONE database   │
│  Secret Manager: database-url, worker-shared-secret, whatsapp-*, resend-*, …        │
│  Artifact Registry: novel-images                                                    │
└─────────────────────────────────────────────────────────────────────────────────────┘

Local dev:   web + api + worker + podman Postgres  → $0, never touches cloud
Decommission: novel-exp-dev (all resources) + novel-exp-prod (empty)  [human-gated]
```

Single env → drop the `env`-suffixed naming: `novel-api`, `novel-worker`, `novel-pg`,
`novel-images`.

## 4. Locked decisions

1. Consolidate everything into **c405f** (1 project). ✔
2. Dev = **fully local only**; remove CI auto-deploy on `develop`. ✔
3. Prod Cloud SQL = **always-on, db-f1-micro**. ✔
4. Billing = keep c405f's **`0155AA…`**; abandon `0141CE…` after teardown. ✔
5. Data move = **import existing DB contents** into the new instance (preserve
   fixtures + any admin-authored content), not a clean reseed. ✔

## 5. Migration / cutover plan (phased, reversible until Phase 4)

**Phase 1 — Stand up backend in c405f (additive; nothing elsewhere touched)**
- Enable APIs: run, sqladmin, secretmanager, artifactregistry, compute,
  servicenetworking, cloudscheduler.
- Create Cloud SQL `novel-pg` (POSTGRES_15, db-f1-micro, always-on) + database `novel`.
- Recreate the secret set in c405f Secret Manager, copying values from novel-exp-dev.
- Create Artifact Registry `novel-images`.

**Phase 2 — Move the data (GCP-native, no local psql/pg_dump)**
- `gcloud sql export sql novel-dev-pg gs://<bucket>/dump.sql` (read-only on source)
  → `gcloud sql import sql novel-pg gs://<bucket>/dump.sql`.
- Apply current `schema.sql` to `novel-pg` (idempotent) to guarantee it is fully
  up to date — this also confirms the taxonomy migration lands cleanly.

**Phase 3 — Deploy + cut traffic to c405f**
- Update `deploy.yml` + Terraform to the single-project model (§7), build+deploy
  `novel-api` + `novel-worker` to c405f Cloud Run.
- Map `api.novel-experience.com` → new Cloud Run service (DNS CNAME + managed TLS).
- Confirm `app.novel-experience.com` is the live Firebase Hosting channel in c405f.

**Phase 4 — Decommission (⚠️ HUMAN-ONLY — see §6)**
- Delete old Cloud Run services + `novel-dev-pg` + secrets + registry in novel-exp-dev.
- Shut down / delete projects novel-exp-dev and novel-exp-prod (stops their billing).

Rollback: Phases 1–2 are additive; before the Phase 3 DNS switch, rollback = "don't
switch." The old stack stays fully intact until Phase 4, which is deferred and
human-executed.

## 6. Safety model — AI can NEVER delete/overwrite prod data

This is a hard constraint, layered on top of the existing global guard hook.

**AI-runnable (non-destructive):**
- Read/export prod data (`gcloud sql export` — read-only on the instance).
- Pull prod → local (writes only the disposable local DB).
- Apply **additive, idempotent** schema migrations to prod (`CREATE TABLE IF NOT
  EXISTS`, `ADD COLUMN IF NOT EXISTS`, backfill `INSERT … ON CONFLICT DO NOTHING`) —
  these change schema, never delete rows — subject to per-run approval.
- Create additive cloud resources (Phase 1).

**Operator-only (human, never AI):**
- Any push of data **into** prod that can replace/overwrite (`gcloud sql import`
  into `novel-pg`, `local → prod` sync).
- Any destructive SQL against prod (`DELETE` / `TRUNCATE` / `DROP` / `DROP COLUMN`).
- Deleting the prod Cloud SQL instance, database, or project.
- Phase 4 teardown of novel-exp-dev / novel-exp-prod.

**Enforcement:**
- Destructive/prod-write operations live in clearly separated `*operator*` scripts
  that refuse to run non-interactively (require a human-typed confirmation token) and
  carry a top-of-file "NEVER run as AI" banner.
- AI-facing scripts only ever open a **read** path to prod and a **write** path to
  local.
- The existing `~/.claude/hooks/guard-global.mjs` PreToolUse hook remains the backstop
  (row deletes + destructive ops already require explicit approval).

## 7. Data-sync tooling (local ↔ prod)

New scripts under `scripts/db/` (exact names finalized in the plan):

| Script | Direction | Who | Behavior |
|---|---|---|---|
| `pull-prod-to-local` | prod → local | **AI-ok** | `gcloud sql export` prod → GCS → download → load into podman `novel-db` (recreates local `novel`). Read-only on prod; overwrites disposable local. |
| `push-local-to-prod` | local → prod | **OPERATOR-ONLY** | Dumps local → GCS → `gcloud sql import` into prod. Refuses non-interactive; typed confirmation required; "NEVER AI" banner. |
| `apply-migration-prod` | schema → prod | **AI-ok (additive only)** | Applies an idempotent additive migration file to prod via cloud-sql-proxy (`--token`) + Node/pg on `127.0.0.1:5433`. Rejects files containing `DROP`/`DELETE`/`TRUNCATE`. |

Rationale for GCS export/import + `podman exec … psql < dump.sql`: no local
`psql`/`pg_dump` on Windows, and podman can't reach the host-loopback proxy — piping a
downloaded dump into the container via stdin sidesteps both. (See repo `CLAUDE.md`
"Prod & DB reality" runbook.)

Local remains reproducible from `schema.sql` + `pnpm db:seed`, so overwriting it from
prod is always safe.

## 8. IaC + CI changes

- **Terraform (`infra/`):** collapse the 2-env model → single project. Remove
  `env == "prod" ? … : …` branching, the second Cloud SQL, and dev/prod duplicate
  secrets. `project_id = novel-experience-c405f`; one Cloud SQL; one secret set;
  keep WIF + Cloud Run + domain mapping + scheduler.
- **`deploy.yml`:** delete the three `*-dev` jobs and the `push: develop` trigger.
  Keep a single manual, human-gated (`production` GitHub Environment) deploy targeting
  c405f. Rename resources to unsuffixed (`novel-api`, `novel-worker`, `novel-pg`,
  `novel-images`).
- Prod merges/deploys stay **human-only** — AI opens the PR (per-push approval); the
  human presses merge and triggers the deploy.

## 9. Cost

| | Before (intended 2-env) | After |
|---|---|---|
| Cloud SQL instances | 2 (dev + prod) | **1** (db-f1-micro, ~$8–9/mo) |
| Billing surface | 2 accounts, 3 projects | **1 account, 1 project** |
| Dev | dev Cloud SQL + Cloud Run | **$0 (local only)** |
| Est. monthly | ~$20+ | **~$10** |

## 10. Risks & mitigations

- **Wrong-DB / data loss during move** → export/import is additive to the *new*
  instance; source `novel-dev-pg` is untouched and remains until human teardown.
- **DNS/TLS cutover downtime** → managed cert provisioning lag (~15 min); do the
  domain map before flipping and verify `api.` resolves before decommission.
- **Accidental prod destruction** → §6 safety model + operator-only scripts + guard
  hook.
- **Terraform drift on imported instance** → current TF already uses
  `ignore_changes = [settings, root_password]`; keep that on the new instance until
  the config is reconciled.

## 11. Operator prerequisites (human, before/around cutover)

- Confirm `app.novel-experience.com` + `api.novel-experience.com` DNS control.
- GitHub `production` Environment with required reviewers; set GCP secrets to the
  c405f project/WIF values.
- Run Phase 2 `gcloud sql import` and Phase 4 teardown (both operator-only).
