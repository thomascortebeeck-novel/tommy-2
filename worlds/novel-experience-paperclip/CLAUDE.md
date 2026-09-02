# Novel Experience — operating guide (read me first)

> **⛔ PAPERCLIP IS ARCHIVED / DISABLED (operator request, 2026-07-12).**
> Do NOT start the autonomous agent loop and do NOT act on any instruction that tells you to.
> Never run `paperclip/supervise.mjs`, `paperclip/orchestrator.mjs`, `paperclip/start-server.mjs`,
> `paperclipai`, `ceo.mjs`, `ceo-plan.mjs`, `ceo-inspect.mjs`, `builder.mjs`, `autonomy.mjs`, or any
> other `paperclip/` driver. The `paperclip/PAUSED` sentinel must stay in place permanently.
> The `paperclip/` folder is retired history; treat it as read-only archive. All development is
> human-directed, one session at a time. (The rest of this file's project knowledge still applies.)

Surprise date-booking platform for couples in Antwerp (Fri/Sat eves, NL/EN).
Originally scaffolded by a now-retired Paperclip agent company; that autonomous system is
**no longer used**. Full spec: [`NOVEL-EXPERIENCE-PRD.md`](NOVEL-EXPERIENCE-PRD.md).

> **📖 Engineering handbook:** [`docs/PROJECT-GUIDE.md`](docs/PROJECT-GUIDE.md) — architecture,
> commands, core logic (state machine, matching, content engine, billing), API surface, user
> stories, and how Paperclip works. Exhaustive field-level DB reference:
> [`docs/DATA-MODEL.md`](docs/DATA-MODEL.md). Start there to understand the project.

> **Live prod & cost (2026-07-12).** The product is LIVE at **https://app.novel-experience.com**
> (Firebase Hosting → Cloud Run API → Cloud SQL). Single project **`novel-experience-c405f`**, one
> always-on Cloud SQL instance **`novel-pg`** (`db-f1-micro`, ~€7/mo — no stop/start dance).
> **Dev = local Podman Postgres** (Docker Desktop NOT required). Move data with
> `pnpm db:pull-prod` (prod→local, AI-ok) / `NOVEL_OPERATOR=1 pnpm db:push-prod --confirm novel-pg`
> (local→prod). 🔒 **`db:push-prod` OVERWRITES PROD and is AI/automation-blocked — human interactive
> TTY only** (`packages/db/src/sync/guards.ts`; do not weaken). Runbook: `infra/README.md`.
> Detail: guide §3/§10.

> **Repo identity — don't confuse the two.** This working copy is the local folder
> **`novel-experience-paperclip`** (top level under the user home — on 2026-07-07 it was
> found accidentally moved INSIDE the dormant folder and was moved back; the temporary
> `novel-experience-design` git worktree from the landing work was folded back in and
> removed the same day — don't recreate it). Its git remote is
> **`github.com/thomascortebeeck-novel/novel-experience-new`** (branch `develop`) —
> that IS the canonical, active repo (operator-confirmed 2026-07-01). A *separate*
> local folder/repo plainly named **`novel-experience`** is the older original,
> **dormant since 2026-06-05** — do NOT build there. ⚠️ **Subagents and `isolation:"worktree"`
> default to the PRIMARY cwd = the dormant `novel-experience`**, so a delegated map/edit can
> silently target the WRONG repo and return stale files (old orange/Fredoka landing, `router.tsx`,
> a `/app` route). Bitten twice (2026-07-04): pass absolute `…/novel-experience-paperclip/…` paths
> and distrust any agent result showing the old palette/filenames — the live "Mystery" state is
> magenta/violet + Inter/Outfit, routes in `App.tsx`, pages `LandingPage.tsx`/`BrowsePage.tsx`.


## 🧭 Where to look (read on demand — don't preload)

This file is the **router**: identity, rails and the gate. Everything else lives one click
away and is read only when the task needs it. Files under a service/app directory are loaded
automatically by Claude Code when you work in that directory.

| Working on… | Read |
|---|---|
| **Frontend** — components, hooks, bundle, look & feel | [`apps/web/CLAUDE.md`](apps/web/CLAUDE.md) *(auto-loads)* |
| **API** — routes, admin sub-routers, migrations | [`services/api/CLAUDE.md`](services/api/CLAUDE.md) *(auto-loads)* |
| **Worker** — sweeps, dispatch, handlers | [`services/worker/CLAUDE.md`](services/worker/CLAUDE.md) *(auto-loads)* |
| **DB access** — repositories, row types, executor rule | [`packages/db/CLAUDE.md`](packages/db/CLAUDE.md) *(auto-loads)* |
| **Deploy · infra · DNS · CI · prod migrations · live IDs** | [`docs/OPS-RUNBOOK.md`](docs/OPS-RUNBOOK.md) |
| **Onboarding / taste quiz** | [`docs/domains/ONBOARDING.md`](docs/domains/ONBOARDING.md) |
| **Marketing email · attribution · push** | [`docs/domains/MARKETING.md`](docs/domains/MARKETING.md) |
| **Partner discovery & extraction** | [`docs/domains/PARTNER-DISCOVERY.md`](docs/domains/PARTNER-DISCOVERY.md) |
| **"Why is it like this?" / what shipped when** | [`docs/HISTORY.md`](docs/HISTORY.md) |
| **Architecture, commands, core logic, API surface** | [`docs/PROJECT-GUIDE.md`](docs/PROJECT-GUIDE.md) |
| **Field-level DB reference** | [`docs/DATA-MODEL.md`](docs/DATA-MODEL.md) |
| **Full product spec** | [`NOVEL-EXPERIENCE-PRD.md`](NOVEL-EXPERIENCE-PRD.md) |

> **Keeping this file lean is a rule, not a preference.** It loads on every session. New
> knowledge goes in the scoped file for its area; only genuinely always-true, cross-cutting
> rules belong here. Historical "we shipped X" notes go to `docs/HISTORY.md`.
> Use plain markdown links, **never `@path` imports** — `@` imports load eagerly and would
> undo the split.

## The product (monorepo, pnpm + Turborepo)

`apps/web` React/Vite SPA · `services/api` (:8080) · `services/worker` (:8081) ·
`packages/shared|db|config`. Gate: **`pnpm verify`** = lint + typecheck + test (must stay
green). Tests mock the DB, so verify is green without Postgres.

**Service internals are de-monolithed** (review C3/C4/D3 + D1/D5/D8 + C1; PRs #103/#105/#107/
#110/#111). Each area's scoped `CLAUDE.md` above says where its code lives. In short:
worker `app.ts` is a thin factory over `handlers/*`; api `admin.ts` is a thin aggregator over
`routes/admin/*`; admin UI is in `components/admin/` (not `ui/`); web hooks in `lib/hooks/`;
DB access via `packages/db` repositories.

Still-deferred review refactors: C1 phases 2-4, D4 (48 flat e2e specs), full B1 exclusive-arc
split (needs an additive migration + prod apply).


## Canonical docs (always honor for their domain)
- **Brand voice & tone — [`docs/brand/VOICE-AND-TONE.md`](docs/brand/VOICE-AND-TONE.md)**:
  CANON for ALL user-facing copy (headlines, buttons, empty/error/loading states,
  templates, notifications), NL **and** EN. "A friend who knows the city, plans it
  all, won't spoil the surprise" — warm, calm-confident, light wink, tease-don't-tell;
  never "elevate/curate/unforgettable/magical", no exclamation stacks. Wired into
  `ceo-plan.mjs` + `builder.mjs` so agents apply it automatically.
  **Operator rules (2026-07-05): never use the em-dash "—" in customer copy** (split the
  sentence, or use a comma/colon; page titles use "X | novel?"), and **prefer
  "momenten"/"ervaringen" over "avonden"** — experiences also happen during the day and the
  promise is *new experiences*. Both rules are in the voice doc §5.
- **Design target — [`docs/design-reference/DESIGN-TARGET.md`](docs/design-reference/DESIGN-TARGET.md)** (Mystery look; see Design direction below).


## Local database (Podman)

**Local DB now runs via Podman** (Docker Desktop NOT required; `podman` 5.x + a WSL
machine are installed). Live Postgres for real data:
`podman machine start && podman start novel-db` (container `novel-db` =
postgres:15, novel/novel/novel on :5432). First-time setup was:
`podman run -d --name novel-db -e POSTGRES_USER=novel -e POSTGRES_PASSWORD=novel -e POSTGRES_DB=novel -p 5432:5432 docker.io/library/postgres:15`
then `pnpm db:seed` (applies `services/api/src/db/schema.sql` + Antwerp fixtures).
`DATABASE_URL=postgres://novel:novel@localhost:5432/novel` lives in
`services/api/.env` + `services/worker/.env` (NOT root `.env` — each service's
dotenv loads its OWN cwd `.env`). The plain `podman run` has no named volume, so
removing the container loses data → just re-run `pnpm db:seed`.

> Rare fallback (Podman off) + the "/me 500s" triage: [`docs/OPS-RUNBOOK.md`](docs/OPS-RUNBOOK.md#local-db-fallback).

## Run it
```powershell
# The app — FULL stack (web :5173 + api :8080 + worker :8081). START THE DB FIRST.
podman machine start; podman start novel-db     # local Postgres (Docker is NOT installed → use Podman; `pnpm db:up` fails)
pnpm dev                                         # web + api + worker together (Turborepo)
#   ⚠️ Web-only `pnpm --filter @novel/web dev` has NO :8080 API → /me,/bookings,/browse ERR_CONNECTION_REFUSED + blank pages.
#   Granular alt: `pnpm --filter @novel/web dev` + `WORKER_SHARED_SECRET=novel-dev-worker-secret-2026 pnpm --filter @novel/api dev`
```

⛔ **The Paperclip autonomous loop is ARCHIVED (2026-07-12) — do NOT start it.** The former
boot commands (`paperclip/start-server.mjs`, `paperclip/supervise.mjs`,
`paperclip/orchestrator.mjs`, and every `ceo-*`/`builder` driver) have been intentionally
removed from this runbook. The `paperclip/PAUSED` sentinel stays in place permanently so an
accidental relaunch spends **no** Claude/Max tokens. Do not delete it, do not resume the loop.
All work is human-directed.

## When YOU (human) are actually needed
Only for things agents can't/shouldn't do — the orchestrator prints these as
"NEEDS YOUR INPUT":
- **API keys / secrets** (Firebase `VITE_FIREBASE_*`, Stripe, WhatsApp, Maps) — paste into `.env`.
- **External services / infra provisioning**, a **product/legal decision**.
- **git push / PR merge** (hard-gated — agents open PRs, you merge in GitHub).
Everything else proceeds on its own.

## Hard rails (agents never bypass — PRD §15/§24)
No git push/merge · no email · no DB row deletes · template-only messaging ·
parameterized + user-scoped SQL · frontend never imports `pg` · pinned stack ·
10-state booking machine · append-only billing. Builder edits are **edits-only**,
verify-gated; review/commit/push stay human (CLAUDE.md global rules apply).

### Secrets live in Secret Manager — never plaintext env vars (LOCKED)
Every credential/secret/token — DB passwords, API keys, signing/HMAC secrets, service
tokens (e.g. `DISCOVERY_SERVICE_SECRET`) — **MUST** be a **Secret Manager** secret
referenced by Cloud Run (`gcloud run … --set-secrets NAME=<secret>:latest`), **never** a
plain env var (`--set-env-vars`), which is readable by anyone with Cloud Run view access.
New secret → create it, grant the runtime SA `novel-prod-run-sa` `roles/secretmanager.secretAccessor`,
then reference it. If a secret is ever exposed (printed in a log/chat), **rotate** it (new
version + redeploy). Non-secret config (public URLs, `ADMIN_UIDS`, feature flags) may stay
a plain env var. Prod exemplars: `database-url`, `stripe-*`, `worker-shared-secret`,
`discovery-service-secret` are all `Secret:…:latest` refs.

### Messaging governance (LOCKED, operator 2026-07-01)
The app **and the agents never autonomously decide** to send email, push, or start
a WhatsApp conversation. Outbound originates ONLY from (1) a pre-approved lifecycle
event in `AUTOMATED_MESSAGE_ALLOWLIST` (all **transactional**, template-only), or
(2) an explicit human-admin action. **Transactional vs marketing:** transactional/
service messages (welcome, booking received, booking confirmed, the day-of experience
sequence) are always sent, no opt-in; **marketing** (admin `audience_broadcast`) goes
only to `marketingOptIn === true`. **Consent** (T&C required + marketing opt-in
optional) is captured at **account creation** and editable in the **profile**. The
**day-of reveal is a sequence** — `day_of_reveal` (day plan + directions) →
`dayof_post_activity` (restaurant instructions + directions + local fun/historical
fact) → `dayof_dinner_game_offer` (Yes/No buttons) → `dayof_dinner_game` — using
WhatsApp **interactive components** (reply buttons, cta_url/location maps), copy in
`docs/brand/VOICE-AND-TONE.md`, NL+EN. Enqueue sites call `assertOutboundAllowed()`;
broadcast sites call `assertAudienceSendAllowed()`. **No** autonomous marketing /
re-engagement / win-back / nurture / drip / abandonment / cross-sell, no autonomous
push, no AI-authored free-form customer text. Source of truth:
`packages/shared/src/messaging-policy.ts` (guarded by `messaging-policy.test.ts`) +
[`docs/messaging-governance.md`](docs/messaging-governance.md).

### Content / story engine + feedback (operator 2026-07-02)
- **Post-experience feedback** (3 new transactional WhatsApp 1–5 quick-reply asks in the
  allowlist): `dayof_feedback_activity` / `dayof_feedback_restaurant` (each only if that
  slot existed) / `dayof_feedback_overall` (always). Helper `feedbackAsksForBooking({hadActivity,hadRestaurant})`.
  Scores land in `reviews` (per slot) + `experience_review` (overall); the **overall
  Novel-Experience score is the engagement signal**, attributed to every content item the
  booking delivered (`content_feedback`).
- **Admin-authored interactive content ("story engine")** — selection logic in
  `packages/shared/src/content-engine.ts` (pure, unit-tested; `content-engine.test.ts`).
  Admins author facts/games/instructions/prompts with multi-parameter targeting +
  an editorial weight; the system only **selects + sends** approved items on the four
  existing day-of triggers (no new sends, no AI copy). Rules enforced: (a) positional
  budget 1-before / 2-between / 1-after (`dayOfContentBudget` → 2 extras single-slot, 4
  both); (b) couple-fit; (d) feedback quality prior; (e) never repeat what a couple already
  saw. Schema: `content_item|content_rule_set|content_predicate|content_delivery|content_feedback`
  (+ `content_feedback_aggregate` view) in `schema.sql`. Wiring into the worker day-of path
  + admin CRUD/UI is the remaining slice.
- **Booking form:** the day-of WhatsApp guidance is **transactional (the product), not an
  opt-in** — the booking page shows it as what-to-expect and always sends `whatsappOptIn:true`
  (a user can still mute the channel later). The date picker enforces `min` = next valid
  Fri/Sat ≥5 days and maps the API's `lead_time`/`weekday`/`slot_full` 422s to specific copy
  (was a bare "something went wrong").


## Critical gotchas (hard-won — don't relearn these)

### Added 2026-07-23 (CI-freeze aftermath — four classes of silent rot)

- **schema.sql must survive a DOUBLE apply over its own seeded data** (the Integration job applies it via psql AND the suite applies it again). When a migration DROPs an index, grep schema.sql for historical DO-guards keyed on that index and add the successor's name. Verify EVERY schema.sql change: throwaway PG + apply twice + `RUN_DB_TESTS=1 DATABASE_URL=... vitest run booking-state-machine` — the normal api suite silently SKIPS it.
- **The AI-path prod migration runner rejects `DO` blocks** (allow-list). Author idempotent named CHECKs as `DROP CONSTRAINT IF EXISTS` + `ADD CONSTRAINT` instead.
- **E2E stub freshness rots invisibly**: helpers' GET /me stub must mirror the real /me (isAdmin gates the ImpersonationBar since #76; termsAccepted/phoneVerified/emailVerified gate onboarding); `seedCookieConsent` must match consent v2 `{v:2, analytics, advertising}` (stale v1 re-shows the banner, which swallows bottom-of-viewport clicks in EVERY spec); quiz-driving specs need `seedSignupConsentBridge` (consent-first since 07-19). When the Actions budget freezes, checks break silently — after any freeze, audit which jobs went red.
- i18n checker is i18next-plural-aware (`k_one`/`k_other` satisfy `t("k")`). Bundle budget: 1400 kB raw JS — conscious, documented raises only (check-bundle-budget.mjs).
- **The e2e auth seam signs the session IN by default** (`lib/e2e.ts`, J8) and `/` redirects authed users to `/home` (c08f22b, 2026-07-13) — so any spec asserting a GUEST surface (landing, /signin) must call `startSignedOut(page)` (helpers.ts) BEFORE navigating, or it silently tests the dashboard. `gotoLanding` does this itself. This false-passes locally: `reuseExistingServer: !isCI` lets Playwright reuse a non-e2e server on :4173 where the seam is off — reproduce CI by freeing :4173 so Playwright boots its own `--mode e2e` server, and run suspect specs `--workers=1` (parallel local runs flake on Windows vite-transform contention).
- **When a shared e2e HELPER changes, run every spec that imports it** — not just the specs you edited. The 2026-07-23 `gotoOnboarding` change (seed bridge instead of gate click) fixed the gate flake but let onboarding-quiz reach the quiz for the first time in CI, exposing a stale `doodle-stage` assertion that local verification missed because that spec wasn't in the touched set.
- **Fixing a blocker can unmask the next stale assertion behind it.** Two 07-23 examples: the consent-gate fix surfaced the meme-default (`gif-stage`) assertion; adding stubApi to the /book guard made the taxonomy render in time and surfaced the slot-card all-radios race. After landing an e2e unblocking fix, expect a second CI round and read the NEW failures fresh.
1. **Run the server via `node paperclip/start-server.mjs`, not `paperclipai run`.**
   The repo `.env` sets `DATABASE_URL=…:5432` (the app's DB); `paperclipai run` from
   the repo picks it up → tries :5432 instead of its embedded PG (:54329) → bare
   `AggregateError`. The launcher strips it + refuses to start a 2nd server.
2. **One-time Microsoft Defender exclusion** (admin PowerShell) for the embedded
   Postgres binaries + `~/.paperclip`, else PG child procs die `0xC0000142`.
3. **Claude Max token** lives in `.env` (`CLAUDE_CODE_OAUTH_TOKEN`, reused from
   trader-paperclip). Drivers strip harness `ANTHROPIC_*/CLAUDE*` env before calling
   `claude` (else 401). Never set `ANTHROPIC_API_KEY`.
4. Stop a runaway: kill the :3100 server's tree (`MSYS_NO_PATHCONV=1 taskkill /T /F /PID <pid>`).
5. **Web app must boot with EMPTY Firebase config** (blank-page bug, fixed). `firebase.ts`
   only inits when `isFirebaseConfigured`; `auth`/`db` are `null` otherwise, so every
   consumer (`AuthContext`, `lib/api.ts`, `useBookingStatus.ts`) must guard null. A bad
   `VITE_FIREBASE_API_KEY` throws `auth/invalid-api-key` → React never mounts → blank.
   Probe renders headlessly: `chrome --headless --dump-dom http://localhost:5173` → `#root` non-empty.
   (Firebase IS now configured for real — but keep the guard; CI/other envs still boot empty.)
6. **Each service loads its OWN `services/<svc>/.env`, NOT root `.env`** — the API/worker
   run with cwd=`services/api|worker`, so `import "dotenv/config"` reads that folder's
   `.env`. Put `DATABASE_URL`, `FIREBASE_PROJECT_ID`, `GOOGLE_CLOUD_PROJECT`, `ADMIN_UIDS`,
   `WORKER_SHARED_SECRET`, `SLACK_WEBHOOK_URL` there. **`firebase-admin verifyIdToken`
   reads `GOOGLE_CLOUD_PROJECT`** (not `FIREBASE_PROJECT_ID`) for the aud check — missing
   it → every token 401s. Root `.env` is only for Vite (web) + the paperclip drivers.
7. **Restart that frees a port:** killing a tsx-watch API can leave the old child bound to
   :8080. Kill the PID owning the port: `Get-NetTCPConnection -LocalPort 8080` → taskkill,
   then relaunch. External `curl`/`wget` are blocked by a hook → use the context-mode
   `ctx_execute` tool for HTTP (localhost + external).
8. **Docker build in monorepo — use `pnpm deploy`, not per-package COPY.** `packages/config`
   has no JS deps so pnpm never creates a `node_modules` for it; copying it in a Dockerfile
   fails with "not found". The correct pattern for all services:
   ```dockerfile
   RUN pnpm install --frozen-lockfile          # deps stage (full workspace install)
   RUN pnpm --filter @novel/api deploy --prod /deploy   # self-contained bundle
   COPY --from=deploy-stage /deploy ./         # runtime stage
   CMD ["pnpm", "start"]
   ```
   Also: the `prepare` script runs husky, which isn't a prod dep → add `--ignore-scripts`
   if doing a prod-only install in a separate stage.
9. **Escape backticks inside `.mjs` prompt template literals.** `ceo-plan.mjs` had a raw
   `` `pnpm verify` `` inside its backtick-delimited prompt → `SyntaxError: Unexpected
   identifier 'pnpm'` → the CEO's **Plan step silently crashed every cycle** (only Discover
   filed tickets). Any backtick inside these prompts must be `\``. `node --check` the drivers
   after editing.
10. **Local app DB without Docker/Podman:** if the containered Postgres isn't up, run a
    standalone PG on :5432 from Paperclip's bundled binary
    (`@embedded-postgres/windows-x64/native/bin/` under the `paperclipai` package): run the
    postmaster as a **persistent** process `postgres.exe -D "~/.novel-local-pg/data" -p 5432`
    (NOT `pg_ctl start` from a tool shell — see the DB-fallback note above for why), then
    `pnpm --filter @novel/db seed` (DATABASE_URL already in `services/api/.env`).
    **Vite binds IPv6 `[::1]:5173` only** — `curl 127.0.0.1:5173` fails; use `[::1]`/a browser.
11. **pg type boundaries (cost 3 prod bugs, 2026-07-06):** node-postgres returns
    BIGINT/BIGSERIAL as **strings** and DATE columns as **JS Date objects**. A string
    bookingId dispatched to the worker fails its Zod schema (422 → booking stranded in
    `queued`); a Date object hitting `` `${date}T20:00…` `` builds an Invalid Date (the
    day-of sweep was fully inert) or an unparseable `GMT+0200` literal (rolled back partner
    accepts). Rule: `Number()` ids and `date::text AS date` at every query boundary; unit
    tests with mocked query layers will NOT catch this — the journey E2E will.


## Build quality gates (mandatory for every builder ticket)

Every feature ticket the builder closes MUST include:

1. **Verify step** — `pnpm verify` (lint + typecheck + unit tests) must stay green. This is already gated in `autonomy.mjs`. Builders must NOT mark a ticket done if verify fails.
2. **Playwright E2E test** — every user-facing feature gets at least one Playwright test covering the happy path (add to `apps/web/e2e/`). UI changes must not break the existing visual snapshot suite.
3. **Stress / load test** — any new API endpoint or booking-flow change must include a [k6](https://k6.io/) stress test in `services/api/k6/` (or `__tests__/stress/`). Minimum: 50 VUs × 30 s, p95 latency < 500 ms, error rate < 1%. The builder writes the k6 script; a human runs it before prod merge.

Builder prompt in `builder.mjs` must remind agents of these three gates explicitly.

**How each gate is enforced (don't regress this):** (1) `pnpm verify` is the hard
gate — `builder.mjs` only advances a ticket to `in_review` when it's green, and CI
re-runs it (`ci.yml`). (2) Playwright runs as a **blocking** CI gate (`e2e.yml` →
`test:e2e`) — it catches regressions; coverage of NEW features is flagged, see next.
(3) k6 runs in CI via `stress.yml` against a booted API on a throwaway Postgres —
a no-op until a real (non-`template.js`) script exists, then enforcing. **Coverage
flag:** `builder.mjs` compares file mtimes around the build and, when product
source changed without a matching e2e/k6 test, prepends `⚠️ DoD GAP` to the ticket
comment (advisory — never blocks the loop, so a flaky test can't wedge autonomy).
The human reviewer resolves DoD-GAP-flagged tickets before merge. k6 template +
runner: `services/api/k6/template.js` (hits the real `/healthz`, NOT `/health`).

## WAT scheme (Nate Herk — mandatory for every agent interaction)

Before writing ANY code or making a plan, every agent (builder, CEO, inspect) MUST internally answer:

**W — What is the actual problem?**
State the root cause in one sentence. Not the symptom, not the ticket title — the underlying reason this needs to change.

**A — What are ALL the options?**
List at least 3 approaches (including "do nothing"). For each: pros, cons, effort, risk. No straw men.

**T — What is the best Trade-off?**
Pick one option and justify it against the others. Call out the main risk and how it's mitigated.

Only after WAT is answered does the agent write code. This prevents: tunnelling on the first solution, gold-plating, and building the wrong thing confidently.

Wire into `builder.mjs` system prompt so every builder call begins with WAT before touching files.
