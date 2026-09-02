# Ops runbook — hosting, infra, CI, migrations

> Split out of CLAUDE.md 2026-08-06. Read this when deploying, touching infra/DNS,
> debugging CI, applying a prod migration, or hunting a live config/ID.
> Deeper infra detail: [`infra/README.md`](../infra/README.md).

## Live config & integrations (wired 2026-06-30 — full stack runs locally now)
- **Firebase = real project `novel-experience-c405f`** (account thomas@novel-experience.com).
  `VITE_FIREBASE_*` in root `.env`; Email/Password enabled. **Admin user**
  thomas@novel-experience.com, UID `bISCE0Tvi0a6vKbZEHJM1gtBaHH3` in `ADMIN_UIDS`.
  Admin console = **`/admin`** (no nav link — type the URL); `requireAdmin` checks the caller's
  `firebase_uid` against `ADMIN_UIDS`, so signing in with any OTHER account (e.g. `thomas.cortebeeck@…`)
  yields "you need admin access". Grant more (LOCAL): `podman exec novel-db psql -U novel -d novel -c
  "SELECT firebase_uid, email FROM users;"` → add UID to `services/api/.env` `ADMIN_UIDS` → restart API.
  **PROD `ADMIN_UIDS` (CRITICAL, learned 2026-07-13):** it is NOT in `deploy.yml` and NOT a Secret — it
  is a PLAIN env var set directly on the Cloud Run **`novel-api`** service (project
  `novel-experience-c405f`, region `europe-west1`). It was **ABSENT entirely until 2026-07-13** — so NO
  ONE was admin on prod (`requireAdmin` checked an empty list; `/admin` 403'd for everyone). Now set via
  the Console (Cloud Run → novel-api → Edit & Deploy New Revision → Variables) to
  `bISCE0Tvi0a6vKbZEHJM1gtBaHH3` (thomas@) `,EyZkT3k512da8AOJZLvMI8a8JCG2` (thomas+3, test). ⚠️ Because
  it is NOT in the workflow's `env_vars`, a future GitHub Deploy MAY reset it — **TODO: bake `ADMIN_UIDS`
  into the prod api job's `env_vars` in `deploy.yml`** so it survives deploys.
  Google sign-in: provider **ENABLED** in the console; app-side button is NOVA-140.
- **DB** = Podman Postgres, seeded (see product section). App verified end-to-end:
  auth + `/browse` real Antwerp data + `/me` + `/admin/bookings` all 200.
- **Slack alerts** → `SLACK_WEBHOOK_URL` (in all 3 envs) posts to **#claude-errors**
  (Incoming Webhook). App-level `notifyCritical` is ticket NOVA-141.
- **GitHub remote** `origin → github.com/thomascortebeeck-novel/novel-experience-new`
  — **now PRIVATE** (operator chose private; pre-launch commercial code). Push policy
  (hard rail + global hook `guard-global.mjs`): **every push is human-gated** (hook ASKs
  each push); **direct push to `main`/`master`/`production` is DENIED** even for baseline.
  So agents/AI **open PRs only** (push a dev branch + `gh pr create` with per-push OK);
  **the human creates `main` and merges in the GitHub UI**. Two gotchas hit on first push:
  (a) the guard scans the WHOLE command string — if `main` appears anywhere (e.g. a
  `git branch -D main` in the same line as a `git push`), it trips the prod-branch DENY;
  keep push commands clean (feature branch only, no "main" token). (b) the gh OAuth token
  has scopes `gist,read:org,repo` but **no `workflow`** → GitHub rejects any push that
  adds/edits `.github/workflows/*` until you run **`gh auth refresh -h github.com -s workflow`**
  (interactive, in your own PowerShell). After that, `git push -u origin <branch>` works.
  **First push DONE (2026-06-30):** PR **#1** is open with base branch **`baseline`**
  (the AI can't create `main`, so `baseline` = the initial-scaffold commit serves as the
  PR base; rename `baseline`→`main` in the GitHub UI when you want the conventional name).
  `workflow` scope was granted, so workflow files push fine now.
- **Integration keys — now WIRED** (all in gitignored envs, per-service rule gotcha #6):
  **Stripe** test (`STRIPE_SECRET_KEY`/`STRIPE_RESTRICTED_KEY` in `services/api/.env`;
  checkout build NOVA-282 uses HOSTED Checkout + dynamic `price_data`, single €3.99/multi
  €4.99/themed €5.90 — so **no `pk_test` needed**). **WhatsApp** test sandbox
  (`WHATSAPP_API_TOKEN` = TEMPORARY ~24h token, `WHATSAPP_PHONE_ID=1230424783482502`,
  `WHATSAPP_VERIFY_TOKEN`; prod number is backlog NOVA-283). **Maps** `VITE_MAPS_API_KEY`
  (restricted browser key; billing on). **Resend** email `RESEND_API_KEY` +
  `RESEND_FROM=onboarding@resend.dev` (verify the domain to email real partners).
  Email is admin-TRIGGERED only — the AI never sends (hard rail).

## Hosting, DNS & cloud infra (2026-07-12)
- **Firebase Hosting is LIVE** → **https://novel-experience-c405f.web.app**.
  `firebase.json` = `public: apps/web/dist`, SPA rewrites, security headers. Deploy:
  `pnpm --filter @novel/web build && firebase deploy --only hosting --project novel-experience-c405f`.
  `.firebaserc` has `{{PROJECT_ID}}` placeholders → **always pass `--project`**.
  ⚠️ **Frontend-only for now:** the build bakes `VITE_API_BASE_URL` (still localhost), so
  dynamic features (auth-backed data, booking) need the Cloud Run API + a rebuild.
  **Prod deploys are human-gated** — hand the operator the deploy command, don't fire it.
- **Custom domain `app.novel-experience.com`**: ownership TXT added
  (`app → hosting-site=novel-experience-c405f`); still needs the **A records** from the
  Firebase Hosting wizard added at Host `app` in Namecheap, then SSL auto-provisions.
- **DNS (Namecheap `novel-experience.com`)**: Resend email records ADDED
  (`resend._domainkey` DKIM, `send` SPF TXT + MX); SendGrid REMOVED; Gmail MX intact;
  **apex `A @ 34.136.28.237` + `www` CNAME are still FlutterFlow (the LIVE marketing site)
  — do NOT touch until a deliberate Firebase cutover** (would take the live site down).
- **GCP cloud infra = Terraform in `infra/`**, consolidated onto ONE project,
  **`novel-experience-c405f`** (same project as Firebase Hosting). Live: Cloud Run `novel-api`/
  `novel-worker`, Artifact Registry `novel-images`, one always-on Cloud SQL instance
  `novel-pg` (`db-f1-micro`, **public IP / no authorized networks / TLS-only — access only via the
  IAM-authenticated Cloud SQL Auth Proxy**, no VPC), a dedicated Cloud Run runtime SA
  `novel-prod-run-sa` (`secretAccessor` + `cloudsql.client`), GitHub-Actions IAM SA +
  **WIF (Workload Identity Federation)** trusting only `thomascortebeeck-novel/novel-experience-new`.
  Runtime secrets are NAMED and out-of-band (not Terraform-managed), injected by
  `deploy.yml`: `database-url`, `worker-shared-secret`, `whatsapp-app-secret`,
  `whatsapp-verify-token`, `whatsapp-api-token`, `whatsapp-phone-id`, `resend-webhook-secret`,
  `unsubscribe-secret`, `resend-api-key`. GitHub secrets (prod deploy): `GCP_PROJECT_ID_PROD`,
  `GCP_REGION_PROD`, `WIF_PROVIDER_PROD`, `WIF_SERVICE_ACCOUNT_PROD` + a `production` Environment
  (the required-reviewer rule needs a paid GitHub plan — NOT set; the manual `workflow_dispatch`-only
  trigger is the human gate). Full provisioning/cutover sequence: `infra/README.md`.
  - **CUTOVER EXECUTED 2026-07-12 — prod infra is LIVE.** `novel-pg` RUNNABLE + `schema.sql` applied
    (58 tables); **10 Secret Manager secrets** set (the 9 above + `fcm-service-account` = Firebase
    Admin SA key for FCM web push); `api.novel-experience.com` Cloud Run domain mapping created (DNS
    `CNAME api → ghs.googlehosted.com` added; managed TLS provisioning); Cloud Scheduler
    `dayof-sweep` + `dispatch` + `dispatch-push` all live; WIF + both SAs + the 4 `*_PROD` GitHub
    secrets + `production` env set; `novel-experience.com` Search-Console-verified. Terraform state
    lives LOCALLY at `infra/terraform.tfstate` (gitignored, operator machine) — no GCS backend yet.
  - **GO-LIVE COMPLETE 2026-07-12.** All 3 deploy jobs green (api + worker → Cloud Run, web →
    Firebase Hosting); `app.novel-experience.com` + API live and functional (verified web / `/livez` /
    `/sitemap.xml` / `/browse` all 200). Trigger a prod deploy with
    `gh workflow run Deploy --repo thomascortebeeck-novel/novel-experience-new --ref develop -f environment=prod`
    (admin-only per hard rails). Two things had to be fixed first: GitHub Actions **billing** (a $0
    Actions spending limit blocked all jobs), and the CI SA needed **`roles/firebasehosting.admin`**
    (else `firebase deploy` 403s) — now in `infra/main.tf`.
  - **CRITICAL web-build gotcha (cost several debug cycles).** The SPA needs the FULL set of
    build-time `VITE_` vars, and #41's deploy rewrite dropped most → the live frontend silently pointed
    at `localhost:3000` and had no Firebase auth. `deploy.yml`'s **Build web** step MUST pass:
    `VITE_API_BASE_URL` (currently the stable Cloud Run URL `https://novel-api-76bcmmaxva-ew.a.run.app`;
    unset → localhost fallback → dead API); the Firebase web config —
    `VITE_FIREBASE_API_KEY` (repo **secret**, the `AIza…` key, else GitHub push-protection blocks the
    commit), `VITE_FIREBASE_AUTH_DOMAIN=novel-experience-c405f.firebaseapp.com`,
    `_PROJECT_ID=novel-experience-c405f`, `_STORAGE_BUCKET=novel-experience-c405f.firebasestorage.app`,
    `_MESSAGING_SENDER_ID=462692375085`, `_APP_ID=1:462692375085:web:6b6158d9960fe692bb36a4` (without
    these `isFirebaseConfigured=false` → login dead); `VITE_GTM_ID=GTM-PG93XKCC` +
    `VITE_FIREBASE_VAPID_KEY` (repo secret, public web-push cert) + `VITE_SITE_URL`. Every `VITE_`
    change is build-time inlined → needs a manual redeploy. Retrieve the (public) Firebase web config:
    `curl -H "Authorization: Bearer $(gcloud auth print-access-token)" -H "x-goog-user-project: novel-experience-c405f" https://firebase.googleapis.com/v1beta1/projects/novel-experience-c405f/webApps/-/config`
    (needs `firebase.googleapis.com` enabled + `gcloud auth application-default set-quota-project novel-experience-c405f`).
  - **Gotchas found live:** (a) `themed_experiences` stores its NL copy in `description` (NOT
    `description_nl` like the taxonomy tables) — `sitemap.ts` uses `ELIGIBLE_THEME` for it. (b) GTM is
    **consent-gated** (`gtm.ts` injects `gtm.js` only after advertising opt-in) — the GTM console's
    static-snippet install check always reads "not installed"; verify via GA4 Realtime. (c) `/healthz`
    can be hijacked by corporate TLS proxies → use `/livez`. **Optional polish:** the
    `api.novel-experience.com` CNAME (`→ ghs.googlehosted.com`) isn't added yet — add it, then switch
    `VITE_API_BASE_URL` to the custom domain.
  - **⚠️ CRITICAL (found 2026-07-21): local `infra/terraform.tfstate` is STALE/ORPHANED** — it
    still points at the pre-consolidation `novel-exp-dev` project (wrong service-account project,
    missing Cloud SQL/schedulers/Cloud Tasks/half the current `main.tf` resources entirely). A bare
    `terraform apply` against it would try to **destroy and replace `google_service_account.cloud_run`**
    — the live prod runtime identity — breaking Cloud SQL + Secret Manager access instantly. The real
    infra is NOT actually tracked by any working Terraform state; it's managed via **direct `gcloud`
    commands + the `deploy.yml` CI pipeline**. Never run `terraform apply` without `-target`-ing the
    exact new resources AND reading the full plan output first; when in doubt, apply the equivalent
    `gcloud` command by hand instead (matches how this infra actually got built).
  - **Cloud Run cost incident (2026-07-20/21), fixed:** a manual `gcloud` change had left
    `cpu-throttling=false` (CPU always-allocated) on `novel-api`/`novel-worker`, costing ~€45/mo — no
    deploy ever overrode it since `deploy.yml` never passed the flag explicitly. Fixed: `deploy.yml`
    now pins `--cpu-throttling --min-instances=0 --max-instances=<N>` on every deploy, plus a daily
    `.github/workflows/infra-drift.yml` check that fails loudly if it ever regresses.
  - **Cloud Tasks now does exact-time message dispatch** (`novel-prod-message-dispatch` queue,
    `packages/scheduling`'s `scheduleMessage()`, best-effort/never-throws) instead of relying solely on
    the 5/10-min Cloud Scheduler sweeps — those sweeps stay as an hourly reconciliation backstop
    (demotion from 5/10-min pending, gated on live verification). `scheduleMessage()` failures are
    logged (`console.error`) — this was silent before and hid the queue not existing yet for a day.
  **Dev is local-only** (Podman Postgres) — there is no cloud dev tier or dev project anymore.
  **Safety split**: the AI may read prod (`pnpm db:pull-prod`, `pnpm db:migrate-prod` — additive
  schema only) but prod writes (`pnpm db:push-prod`) and any teardown are **operator-only**,
  gated behind `NOVEL_OPERATOR=1` + an interactive TTY. Full cutover runbook (provisioning →
  data migration → deploy/DNS → legacy teardown) and the complete named-secret list:
  **`infra/README.md`**. Terraform apply is human-gated (`terraform apply`, no `-var env=dev`
  two-project split anymore — single `project_id=novel-experience-c405f`). Terraform via winget
  (binary under `~/AppData/Local/Microsoft/WinGet/Packages/Hashicorp.Terraform_*/terraform.exe`,
  NOT on the default PATH). ADC gotcha:
  `gcloud auth application-default set-quota-project novel-experience-c405f`.
  The legacy two-project resources (`novel-exp-dev`, `novel-exp-prod`) are being decommissioned
  (cutover Phase 4, `infra/README.md`) — do not provision anything new against them.

## GitHub Actions CI status (cost policy 2026-07-17, PR #58)
- Trigger matrix: **CI + Integration** on PR→develop/main and develop/main pushes;
  **E2E** on PR + nightly 03:00 UTC; **Lighthouse** nightly 03:30; **Stress** weekly
  Mon 04:00; all have `workflow_dispatch`. Every job has `timeout-minutes` (CI 15,
  Deploy 30×3 — a hung job used to bill GitHub's 360-min default). E2E caches the
  Playwright browser keyed on the locked version. e2e.yml's bundle-check job was
  removed (ci.yml owns the budget gate). ~15 billable min/PR, ~6/develop push.
- ⚠️ **If every job dies in ~4s with 0 steps**, it's not the code: check the run
  annotation — an exhausted Actions budget/spending limit = fix in GitHub Settings →
  Billing (set alert thresholds, not just the hard stop). Seen 2026-07-08, 07-17, 07-21/22,
  AND 07-29→07-31. Cheap probe: `gh workflow run Integration --ref develop` — a blocked
  run dies at 0 steps and costs nothing; a real run bills ~1 min. (Included minutes reset
  on the monthly billing cycle, so a July block can simply be gone in August.)
- **Default branch is `develop`** (switched 2026-08-06, was the stale
  `feat/novel-experience-initial-build`). This matters twice: scheduled workflows run from
  the DEFAULT branch's file — while it was wrong, nightly E2E, nightly Lighthouse and
  weekly Stress had **never fired even once** — and a no-`--ref` `gh workflow run Deploy`
  used to deploy that stale branch. Passing `--ref develop` is still good practice.
  ⚠️ To change it use Settings → General → Default branch → **switch (⇄)**, never *rename*
  (rename fails with "New branch already exists" when the target name is taken).
- **Deploy** — WIF auth, Firebase CLI for web, `docker build/push` + Cloud Run for
  api/worker; Dockerfiles use **`pnpm --filter <pkg> deploy --prod /deploy`** (see
  gotcha #8 below). After the api deploys, a **`/readyz` schema-canary gate** fails
  the run if the deployed code reads columns prod lacks (see next section).
- Status 2026-08-06: both 2026-07-17 debts are CLEARED — bundle is inside budget
  (~1404/1440 kB) and the Playwright suite passes (12m36s green on PR #110).

## Prod DB migrations + schema canary (policy since 2026-07-17)
- **schema.sql is DEV-ONLY and is NOT prod-appliable** (contains a `DO $$` block the
  additive guard rejects + dev seed INSERTs). Prod changes ship as standalone
  idempotent files under `services/api/src/db/migrations/` applied via
  `pnpm db:migrate-prod <file>` (AI-ok path: allowlist guard, cloud-sql-proxy on
  127.0.0.1:5433, single transaction). `guards.test.ts` pins the rejection.
- **Every PR that adds a prod migration must add its new columns to
  `SCHEMA_CANARIES`** (services/api/src/lib/schema-canary.ts). `GET /readyz` probes
  those columns (LIMIT-0 selects) and deploy.yml fails the prod api deploy on drift —
  built after /me 500'd on a missed NOVA-316 migration (2026-07-17).

### ⚠️ MIGRATION BEFORE DEPLOY — the exact sequence (learned 2026-08-10)

The readiness gate is the **last step of the api deploy job**, so a missed migration
does not prevent the new image going live — it deploys, serves, and only then fails
its own verification. On 2026-08-10 that left prod running new code against an old
schema for ~2h: customer surfaces were fine (`/browse`, `/bookings/config`, landing
all 200) but the admin Discovery + Outreach tabs 500'd, because they are the only
routes touching the new columns.

**Do the migration first.** Working sequence, start to finish:

```powershell
# 0. Auth (tokens expire; the proxy uses ADC, so BOTH are needed)
gcloud auth login
gcloud auth application-default login
gcloud auth application-default set-quota-project novel-experience-c405f

# 1. Proxy, in its own window. "address already in use" = one is ALREADY running; reuse it.
cloud-sql-proxy novel-experience-c405f:europe-west1:novel-pg --port 5433

# 2. Credentials, from Secret Manager — never typed, never pasted
$raw = gcloud secrets versions access latest --secret=database-url --project=novel-experience-c405f
if ($raw -match '^postgres(?:ql)?://([^@]+)@') { $cred = $Matches[1] } else { throw "secret fetch failed" }
$env:DATABASE_URL = "postgres://$cred@127.0.0.1:5433/novel"

# 3. Apply (transactional — all objects land or none do)
pnpm db:migrate-prod services/api/src/db/migrations/<file>.sql
# → "Applied C:\...\<file>.sql to prod (transactional)."

# 4. THEN run the Deploy workflow.  5. Clean up:
Remove-Item Env:DATABASE_URL
```

Gotchas that each cost time on 2026-08-10:

- **The stored `database-url` is NOT usable verbatim** — it targets Cloud Run's Unix
  socket (`?host=/cloudsql/...`). Keep only `user:pass`, repoint at `127.0.0.1:5433`.
- **If `gcloud` needs reauth the snippet fails silently**: `$raw` is empty, `$cred`
  is unset, and the URL becomes `postgres://@…` → `SASL: client password must be a
  string`. The `throw` above is what stops that being mysterious.
- **A migration is only applied when you see the `Applied …` line.** Believing an
  errored run succeeded is exactly how prod ended up unmigrated.
- 🔒 Never paste the prod password into a chat/log/PR. If it happens, the LOCKED rule
  (root CLAUDE.md) is to **rotate**: `gcloud sql users set-password novel
  --instance=novel-pg --prompt-for-password`, add a new `database-url` version, redeploy.
- `apply-migration-prod.ts` resolves the file against `INIT_CWD` (where you typed the
  command), not `packages/db` where `pnpm --filter` lands, and refuses any port but
  5433 so a stale dev `DATABASE_URL` cannot write to your laptop while printing
  "Applied … to prod". Both were real failures on 2026-08-10; `MIGRATE_PROD_PORT`
  overrides the port if the proxy is ever bound elsewhere.
- Applied to prod 2026-07-17/18: taxonomy+flow-engine DDL sync, content catalog
  (13 partners / 7 activities / 6 restaurants / taxa / occasions / 12 games / themes),
  branded day-of flows for all 4 shapes + `halloween-2026` theme + story flow,
  email-verification (NOVA-316), flow meme media. Media live in the public bucket
  `novel-experience-c405f-novel-prod-assets` under `prod/whatsapp/flow-assets/`,
  `prod/venues/`, `prod/onboarding/` (+`/memes`) — always self-hosted, never hotlinked.

## Media & memes (operator decisions 2026-07-17/18)
- Onboarding quiz variants: **default = self-hosted meme set** (operator accepted the
  content-rights risk 2026-07-18 after the research report; provenance per clip in
  gifScenes.ts), `?variant=stock` = licensed Pexels lookalikes (instant fallback),
  `?variant=doodle` = crayon scenes. Swap pipeline scripted (download → ffmpeg
  480px WebP/MP4 → bucket).
- WhatsApp flow media: brand assets + meme MP4s attach via `media_asset_id`
  (WhatsApp has no GIF type — short MP4s; **buttons drop media**, only attach to
  button-free nodes). `media_source` venue photos stay dormant until venues get
  `image_url`. WhatsApp sender persona is **Cas** (profile photo set in Meta
  WhatsApp Manager — not repo code; `docs/brand/MASCOT-CAS.md`).

## Live IDs
Paperclip company **Novel Experience** `24525126-43a6-4e38-9692-0b950d12ca82` ·
CEO `c82eaba8-08df-463c-a596-8700ecdcf2ab` · builders Frontend/Backend/Worker/Data/QA/DevOps/Security.

## Runtime machinery is gitignored
`paperclip/{orchestrator,supervise,autonomy,builder,bootstrap-build,start-server,ceo,ceo-plan,ceo-inspect}.mjs`,
`.build.lock`, logs, `.paperclip/`, `.env` are local-only — never part of a product PR.
Product code the agents write (e.g. `apps/web/src/lib/useBookingStatus.ts`) IS tracked.

## Vite Firebase config (don't reship the unconfigured-bundle bug)
Vite's `envDir` is `apps/web`, which has NO `.env`, so it never reads the
monorepo-root `.env` — a plain build/dev runs **auth-disabled** unless the keys are
in an `apps/web/.env.*.local` (gitignored via `.env.*.local`). Two such files mirror
the root `VITE_*` keys: **`.env.production.local`** (baked by `pnpm --filter @novel/web
build`) and **`.env.development.local`** (loaded by `pnpm --filter @novel/web dev`).
Neither loads under `--mode e2e` (that uses `.env.e2e`). If `ceo-inspect` ever logs
"Firebase not configured" again, one of these is missing — regenerate from root `.env`.



## Local DB fallback

> Moved out of CLAUDE.md 2026-08-06 (rarely needed).


**Fallback when Podman is off** (used 2026-07-01/02): a standalone Postgres (18.1) on
:5432 from Paperclip's bundled binary — cluster at `~/.novel-local-pg/data`, binary at
`~/AppData/Roaming/npm/node_modules/paperclipai/node_modules/@embedded-postgres/windows-x64/native/bin/`
(only `postgres.exe`/`pg_ctl.exe`/`initdb.exe` ship — **no `psql`**; `pg_hba` is all-`trust`).
⚠️ **Do NOT use `pg_ctl … start` from a tool/agent shell** — it detaches the postmaster,
but when the launching shell's process tree is reaped (tool timeout) the server dies with
it (you'll see it listen, then ECONNRESET→ECONNREFUSED). Instead run the postmaster as a
**persistent/background process**: `postgres.exe -D "<data>" -p 5432` (rm a stale
`postmaster.pid` first if it crashed). Then `pnpm --filter @novel/db seed`.
Either way, **if `/me` or `/me/profile` 500s, the app DB is down OR schema-drifted**
(e.g. `column "phone" does not exist` = cluster predates newer `ALTER TABLE` migrations)
→ start the DB and re-run `pnpm db:seed` (schema.sql is idempotent). Web (Vite) binds
IPv6 `[::1]:5173` only — curl 127.0.0.1 fails; `localhost` in a browser works.

## Onboarding (post-signup reactive taste quiz)
