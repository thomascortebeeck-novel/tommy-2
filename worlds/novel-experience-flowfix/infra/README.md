# infra/

Terraform for Novel Experience GCP infrastructure — **single project, single
environment**. As of the infra-consolidation cutover there is ONE GCP project
(`novel-experience-c405f`), ONE Cloud SQL instance (`novel-pg`), and
unsuffixed Cloud Run services (`novel-api`, `novel-worker`). Dev is
**local-only** (Podman Postgres, `pnpm dev`); there is no cloud dev tier.
`novel-exp-dev` and `novel-exp-prod` are legacy two-project-era resources
being decommissioned — see Phase 4 below.

## What this provisions

| Resource | Notes |
|---|---|
| Cloud Run: `novel-api` | Public, port 8080 |
| Cloud Run: `novel-worker` | Internal-only, port 8081 |
| Cloud SQL Postgres 15: `novel-pg` | `db-f1-micro`, always-on, **public IP with no authorized networks** — reachable only via the IAM-authenticated Cloud SQL Auth Proxy (Cloud Run via socket, operator via `cloud-sql-proxy`); TLS enforced (`ssl_mode = ENCRYPTED_ONLY`) |
| Secret Manager | Runtime secrets are named, out-of-band, and mounted by `deploy.yml` — see **Named secrets** below. No TF-managed secret placeholders. |
| Cloud Storage bucket | `{project}-novel-prod-assets` |
| Artifact Registry | `novel-images` — Docker repo for service images |
| Workload Identity Pool | `github-pool` / `github-provider` — keyless GitHub Actions auth, trusts only `thomascortebeeck-novel/novel-experience-new` |
| Service Account (CI) | `github-actions-sa` — minimal Run + Artifact Registry + Cloud Build + actAs |
| Service Account (runtime) | `novel-prod-run-sa` — the Cloud Run runtime identity; granted `secretmanager.secretAccessor` (reads all mounted secrets) + `cloudsql.client` (socket auth to `novel-pg`). No SA keys anywhere. |
| Cloud Scheduler | Day-of sweep (`*/10`) + dispatch (`*/5`) jobs driving the worker's `/tasks/*` endpoints |

## Required vars

```hcl
project_id   = "novel-experience-c405f"
env          = "prod"    # single environment; kept as a var for TF plumbing, not a second project
region       = "europe-west1"
github_owner = "thomascortebeeck-novel"
github_repo  = "novel-experience-new"   # the repo CI runs from; WIF trusts only this owner/repo
api_image    = "europe-west1-docker.pkg.dev/novel-experience-c405f/novel-images/api:latest"
worker_image = "europe-west1-docker.pkg.dev/novel-experience-c405f/novel-images/worker:latest"
```

## Human-gated prod apply (hard rail)

Terraform changes to `novel-experience-c405f` must be applied by a human.
CI/CD only deploys application images — it does NOT run `terraform apply`.

```
terraform init
terraform plan
terraform apply   # human runs this
```

After apply, wire GitHub for the manual prod deploy — see **Phase 3** of the
cutover runbook (creates the `production` Environment and sets the
`*_PROD` repo secrets from `terraform output`).

---

## Cutover + data-sync runbook

Migrating from the legacy two-project setup (`novel-exp-dev` / `novel-exp-prod`)
to the single consolidated project (`novel-experience-c405f`). Every command
below is labeled **WHO**: `AI-ok` (the AI may run this with per-run approval),
`OPERATOR-ONLY` (requires a human at an interactive TTY / console — the AI
must not run it), or `human-gated` (a human performs the action, possibly
outside the shell entirely).

### Phase 0 — Prerequisites (WHO: human)

- Verify `novel-experience.com` ownership in Google Search Console under the
  account Terraform runs as (needed for the `api.` Cloud Run domain mapping).
- Have DNS control of `novel-experience.com`.
- Gather the secret values you'll need in Phase 1c: the WhatsApp creds
  (copied from the legacy project), the Resend API key + Resend webhook signing
  secret, and — for the DB — you'll generate a fresh password in Phase 1b.

### Phase 1 — Provision infra via Terraform (WHO: human-gated `terraform apply`)

Terraform is the source of truth for all IAM / service accounts / WIF / Cloud
Run / Cloud SQL / registry / domain mapping / scheduler — no manual `gcloud`
resource creation, no SA keys. Applying is human-only (hard rail).

```bash
cd infra
terraform init
terraform plan  -var github_owner=thomascortebeeck-novel -var github_repo=novel-experience-new
terraform apply -var github_owner=thomascortebeeck-novel -var github_repo=novel-experience-new
```

This creates, keyless and least-privilege:
- **WIF** pool/provider trusting only `thomascortebeeck-novel/novel-experience-new`.
- **`github-actions-sa`** (CI deploy identity) + Run/AR/Build/actAs roles.
- **`novel-prod-run-sa`** (Cloud Run runtime identity) + `secretmanager.secretAccessor` + `cloudsql.client` — this is how the API/worker read secrets and reach `novel-pg`.
- **Cloud SQL `novel-pg`** (public IP, no authorized networks, TLS-only — proxy/IAM access) + the `novel` database.
- **Artifact Registry `novel-images`**, the assets bucket, **Cloud Run `novel-api`/`novel-worker`** (placeholder images; CI replaces them), the `api.novel-experience.com` domain mapping, and the Cloud Scheduler jobs.

> The scheduler jobs are count-gated on `-var worker_shared_secret=...`; pass it
> on this apply, or re-run `terraform apply` after Phase 1c once the secret exists.

### Phase 1b — App DB user + connection secret (WHO: mixed)

```bash
# OPERATOR-ONLY: create the app DB user with a strong generated password.
# hex (not base64) so the password is URL-safe — no / + = to escape in the URL below.
PW=$(openssl rand -hex 24)
gcloud sql users create novel --instance novel-pg --project novel-experience-c405f --password "$PW"
# OPERATOR-ONLY: store the socket-form DATABASE_URL in Secret Manager (value is secret).
CONN=$(gcloud sql instances describe novel-pg --project novel-experience-c405f --format='value(connectionName)')
printf 'postgresql://novel:%s@/novel?host=/cloudsql/%s' "$PW" "$CONN" \
  | gcloud secrets create database-url --project novel-experience-c405f --data-file=-
```

Cloud Run reaches the DB over the built-in socket (`--add-cloudsql-instances`
in `deploy.yml`); the runtime SA's `cloudsql.client` role authorizes it. If
Phase 2 runs in a later shell where `$PW` is gone, recover it from the stored
secret: `gcloud secrets versions access latest --secret=database-url --project
novel-experience-c405f` (the password is the userinfo segment of that URL).

### Phase 1c — Runtime secrets in Secret Manager (WHO: mixed)

`deploy.yml` mounts these named secrets via the runtime SA's `secretAccessor`.
Copy the ones that already exist in the legacy project; **create the marketing
secrets — they exist nowhere yet** (this was a real gap):

```bash
# AI-ok: copy existing creds from the legacy project.
for S in worker-shared-secret whatsapp-app-secret whatsapp-verify-token \
  whatsapp-api-token whatsapp-phone-id; do
  gcloud secrets versions access latest --secret=$S --project novel-exp-dev \
    | gcloud secrets create $S --project novel-experience-c405f --data-file=- ; done
# OPERATOR-ONLY: create the marketing secrets with real values (not in the legacy project).
printf '%s' "$RESEND_API_KEY"        | gcloud secrets create resend-api-key        --project novel-experience-c405f --data-file=-
printf '%s' "$RESEND_WEBHOOK_SECRET" | gcloud secrets create resend-webhook-secret --project novel-experience-c405f --data-file=-
printf '%s' "$(openssl rand -hex 32)" | gcloud secrets create unsubscribe-secret   --project novel-experience-c405f --data-file=-
# OPERATOR-ONLY (NOVA-313 web push): the Firebase Admin service-account JSON for
# FCM HTTP v1 sends. Download from the Firebase console (Project settings ->
# Service accounts -> Generate new private key), then store it:
gcloud secrets create fcm-service-account --project novel-experience-c405f --data-file=/path/to/fcm-service-account.json
# AI-ok: sync bucket for export/import + grant the Cloud SQL instance SA object access to it.
gsutil mb -p novel-experience-c405f -l europe-west1 gs://novel-experience-c405f-sql-sync
SA=$(gcloud sql instances describe novel-pg --project novel-experience-c405f --format='value(serviceAccountEmailAddress)')
gsutil iam ch serviceAccount:$SA:roles/storage.objectAdmin gs://novel-experience-c405f-sql-sync
```

Full secret set the deploy expects: `database-url`, `worker-shared-secret`,
`whatsapp-app-secret`, `whatsapp-verify-token`, `whatsapp-api-token`,
`whatsapp-phone-id`, `resend-webhook-secret`, `unsubscribe-secret`,
`resend-api-key`, `fcm-service-account` (NOVA-313 web push). No per-secret IAM is
needed — the runtime SA's project-level `secretAccessor` covers them all.

**Web push (NOVA-313) go-live.** Beyond the `fcm-service-account` secret above
(mounted on the prod worker as `FCM_SERVICE_ACCOUNT`, which flips the worker to
`PUSH_TRANSPORT=fcm` and lets it send real web push):
- Add the repo secret **`VITE_FIREBASE_VAPID_KEY`** (Firebase console, Cloud
  Messaging -> Web configuration -> Web Push certificates — a public value) so the
  web build can register FCM device tokens.
- Ensure a Cloud Scheduler job posts to `POST /tasks/dispatch-push` on the worker
  every 5 minutes (mirrors the `dispatch-email` job; the schedulers are managed in
  `infra/` terraform).

### Phase 2 — Data migration (WHO: mixed — see per-command labels)

```bash
# AI-ok: export the legacy DB (read-only on the source instance).
gcloud sql export sql novel-dev-pg gs://novel-experience-c405f-sql-sync/cutover.sql \
  --project novel-exp-dev --database novel --offload
# OPERATOR-ONLY: import into the new prod instance.
gcloud sql import sql novel-pg gs://novel-experience-c405f-sql-sync/cutover.sql \
  --project novel-experience-c405f --database novel
# AI-ok: confirm schema is current (proxy + additive migration). Use the Phase 1b password.
# NOTE (2026-07-17): schema.sql itself no longer passes the additive guard (it
# carries a DO $$ block + dev seed INSERTs). Apply the targeted migration files
# under services/api/src/db/migrations/ instead.
cloud-sql-proxy novel-experience-c405f:europe-west1:novel-pg --port 5433 --token "$(gcloud auth print-access-token)" &
DATABASE_URL="postgresql://novel:$PW@127.0.0.1:5433/novel" pnpm db:migrate-prod services/api/src/db/migrations/<targeted-migration>.sql
```

### Phase 3 — GitHub wiring + deploy + DNS (WHO: human-gated)

1. **GitHub Environment:** Settings → Environments → create `production` with
   required reviewers (this is the human approval gate for every prod deploy).
2. **Repo secrets** (Settings → Secrets → Actions), from Terraform outputs +
   known values:
   ```bash
   terraform output -raw wif_provider          # → WIF_PROVIDER_PROD
   terraform output -raw wif_service_account   # → WIF_SERVICE_ACCOUNT_PROD
   # GCP_PROJECT_ID_PROD = novel-experience-c405f
   # GCP_REGION_PROD     = europe-west1
   ```
3. **Deploy:** run the manual `Deploy` workflow with `environment=prod` and
   approve the `production` gate. It builds/pushes images to `novel-images` and
   deploys `novel-api`/`novel-worker` under `novel-prod-run-sa` with the mounted
   secrets.
4. **DNS:** add `CNAME api.novel-experience.com → ghs.googlehosted.com` (managed
   TLS auto-provisions in ~15 min). `app.novel-experience.com` already serves
   from Firebase Hosting in c405f.
5. **Verify:** `curl -sS https://api.novel-experience.com/healthz` and confirm
   the app loads before scheduling Phase 4.

### Phase 4 — Teardown (WHO: OPERATOR-ONLY)

Every command below deletes cloud resources and must be run by a human,
never the AI. Example shape (fill in exact resource names before running):

```bash
# OPERATOR-ONLY: delete legacy dev Cloud Run services
gcloud run services delete novel-dev-api --project novel-exp-dev --region europe-west1
gcloud run services delete novel-dev-worker --project novel-exp-dev --region europe-west1
# OPERATOR-ONLY: delete legacy dev Cloud SQL instance
gcloud sql instances delete novel-dev-pg --project novel-exp-dev
# OPERATOR-ONLY: delete the entire legacy prod project (only once c405f is verified healthy)
gcloud projects delete novel-exp-prod
# OPERATOR-ONLY: delete the entire legacy dev project
gcloud projects delete novel-exp-dev
```

### Data-sync command reference

| Command | WHO | Direction | Notes |
|---|---|---|---|
| `pnpm db:pull-prod` | AI-ok | prod → local | Read-only against prod; safe to automate. |
| `NOVEL_OPERATOR=1 pnpm db:push-prod --confirm novel-pg` | **OPERATOR-ONLY** | local → prod | Overwrites prod data. Requires `NOVEL_OPERATOR=1` and an interactive TTY — the AI cannot satisfy this gate. |
| `pnpm db:migrate-prod <file.sql>` | AI-ok | schema only | **Additive/idempotent-only** (allowlist — see below). Requires `DATABASE_URL` pointed at the local Cloud SQL Auth Proxy (`127.0.0.1:5433`). |

**What "additive/idempotent" means for `db:migrate-prod`.** The guard
(`guards.ts`) is an allowlist, not a keyword deny-list. It **permits** `CREATE`
(incl. `CREATE OR REPLACE`), `ALTER … ADD COLUMN/CONSTRAINT`, `INSERT … ON
CONFLICT` / `INSERT … SELECT`, `UPDATE` backfills, `COMMENT`, and the
**idempotent schema-evolution** statements the repo's `schema.sql` relies on:
`ALTER … DROP COLUMN/CONSTRAINT IF EXISTS` and `DROP INDEX` (indexes are derived,
never row data). It **rejects** everything that can lose row/table data —
`DROP TABLE`/`DROP OWNED`/`DROP FUNCTION`/`DROP ROLE`/… , `DELETE`, `TRUNCATE`,
`MERGE`, `DO` blocks, and an **unguarded** `DROP COLUMN/CONSTRAINT` (no
`IF EXISTS`). Note (2026-07-17): the full `schema.sql` is NO LONGER
prod-appliable on the AI path — it carries a `DO $$` index guard and dev seed
INSERTs. Prod schema changes ship as standalone idempotent files under
`services/api/src/db/migrations/`; an accidental table/row-deleting migration
is still refused, and deleting prod data outright remains **operator-only**.

Implementation: `packages/db/src/sync/` (`pull-prod-to-local.ts`,
`push-local-to-prod.ts`, `apply-migration-prod.ts`, `guards.ts`).

### Named secrets (Secret Manager, project `novel-experience-c405f`)

Populated out-of-band (console or `gcloud secrets create/versions add`), NOT
managed by Terraform. `deploy.yml` mounts these into `novel-api` /
`novel-worker` at deploy time — see `main.tf`'s Secret Manager comment block:

- `database-url`
- `worker-shared-secret`
- `whatsapp-app-secret`
- `whatsapp-verify-token`
- `whatsapp-api-token`
- `whatsapp-phone-id`
- `resend-webhook-secret`
- `unsubscribe-secret`
- `resend-api-key`

Without `whatsapp-app-secret` the webhook acks and silently DROPS all
inbound. Without `resend-webhook-secret` / `resend-api-key` /
`unsubscribe-secret` wired correctly, marketing email delivery/events break —
see "Marketing email go-live" below.

---

## Custom domain: api.novel-experience.com

`google_cloud_run_domain_mapping.api` maps the domain to the `novel-api`
service. One-time human steps:
1. Verify `novel-experience.com` ownership in Google Search Console with the
   account terraform runs as.
2. DNS: add `CNAME api → ghs.googlehosted.com.`
3. `terraform apply` — managed TLS goes live once DNS resolves (~15 min).
4. In the Meta app, set the webhook Callback URL to
   `https://api.novel-experience.com/webhooks/whatsapp` (verify token =
   value of `whatsapp-verify-token`) and press "Verify and save". This is a
   one-time, permanent replacement for the local tunnel URLs.

## Cost posture

- Cloud SQL tier is `db-f1-micro` (shared core): ~€7/mo running. Post-cutover
  `novel-pg` is the ONE instance and runs **always-on** (no stop-by-default
  policy — the two-project stop/start dance is retired along with
  `novel-dev-pg`).
- Cloud Run scales to zero (≈€0 idle); Firebase Hosting free tier; Cloud
  Scheduler: first 3 jobs free (we use 2).

## Scheduler (prod messaging heartbeat)

`worker_shared_secret` TF var (sensitive) creates two Cloud Scheduler jobs:
day-of sweep every 10 min, dispatch every 5 min — the cloud equivalent of the
manual local `POST /tasks/dayof` + `/tasks/dispatch`. Without them NO WhatsApp
messages materialise or send in production.

## Marketing email go-live

From `docs/superpowers/specs/2026-07-10-marketing-email-core-design.md` §12
(admin-owned, in order):

1. Resend dashboard: add + verify domain `novel-experience.com` (SPF + DKIM
   records at Namecheap; optional DMARC `p=none` to start). Set `RESEND_FROM`
   to e.g. `novel? <hello@novel-experience.com>`.
2. Resend dashboard: create webhook →
   `https://api.novel-experience.com/webhooks/resend` (needs the `api.`
   domain mapping live), copy signing secret → Secret Manager
   `resend-webhook-secret`.
3. Secret Manager: `resend-api-key`, `unsubscribe-secret`; wired into
   `deploy.yml` (prod real, dev capture).
4. Cloud Scheduler: create `novel-prod-dispatch-email` (`*/5`).
5. Smoke test: template → test-send to own address → check delivery + events
   land → first tiny real campaign.

Deploy-wiring note (beyond §12): the `novel-api` service MUST have
`API_BASE_URL=https://api.novel-experience.com` set (already wired in
`deploy.yml`). The API renders the one-click unsubscribe / `List-Unsubscribe`
link from this value at email-enqueue time; unset, it falls back to
`http://localhost:8080/...` and every real marketing email ships a dead
unsubscribe link (RFC 8058 / bulk-sender / GDPR violation). This depends on the
`api.` domain mapping being live.
