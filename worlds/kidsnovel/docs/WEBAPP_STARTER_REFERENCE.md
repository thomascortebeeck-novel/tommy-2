# Web App Starter Reference — Learnings from KidsNovel

> A reusable playbook distilled from the KidsNovel build (React + Capacitor frontend,
> Cloud Run microservice backend, Postgres + Firestore, GCP, Claude Code agent tooling).
>
> **Purpose:** bootstrap the *next* web/mobile app fast, keeping what worked and fixing
> what didn't. Every section ends with a **REUSE / ADAPT / SKIP** verdict so you can copy
> deliberately, not blindly. Snippets are copy-paste ready — swap `kidsnovel`/`yourapp`.
>
> Source of truth for KidsNovel itself stays in [CLAUDE.md](../CLAUDE.md) +
> [docs/architecture.md](architecture.md). This file is the *meta*-learning.

---

## 0. TL;DR — the stack at a glance

| Layer | Choice | Verdict for a new project |
|---|---|---|
| Frontend | React 18 + TS 5 + **Vite 5 (SWC)** | REUSE |
| Routing | React Router 6 (SPA, not Next.js) | REUSE for SPAs |
| Server state | **TanStack Query** (no Redux/Zustand) | REUSE |
| Forms | react-hook-form + **Zod** | REUSE |
| UI | **shadcn/ui** + Tailwind 3 (CSS-variable tokens) | REUSE |
| i18n | i18next + browser-language-detector | REUSE if multi-lang |
| Auth | Firebase Auth (popup web / redirect native) | REUSE if GCP stack |
| Mobile | **Capacitor 8** (one Vite build → iOS+Android) | REUSE if mobile |
| Backend | Node/Express on **Cloud Run** | REUSE the *runtime* |
| Backend shape | 8 microservices + gateway | **SKIP for MVP** → 1 API + 1 worker |
| DB | **Cloud SQL Postgres** (truth) + **Firestore** (realtime signal bus) | REUSE the split |
| Query layer | raw `pg.Pool` helpers, no ORM | REUSE / ADAPT |
| Async jobs | **Cloud Tasks** (OIDC, deterministic task names) | REUSE for jobs >10s |
| Storage | one Firebase Storage bucket + path prefixes | REUSE |
| Secrets | GCP Secret Manager, `_DEV` suffix variants | REUSE |
| CI/CD | GitHub Actions, **Workload Identity Federation**, branch→env | REUSE |
| Tests | Playwright **monitoring** suite (no unit tests) | ADAPT (+ add vitest) |
| Secret scanning | gitleaks: husky pre-commit **+** CI | REUSE |
| IAM | per-service least-privilege runtime SAs | REUSE |
| AI dev tooling | Claude Code: lean CLAUDE.md index + skills + safety hooks + memory | REUSE |

**Copy these first (highest leverage, lowest effort):**
1. The shared backend lib (`bootstrapService` + `query`/`queryOne`/`withTransaction`).
2. Idempotent `schema.sql` (`CREATE TABLE IF NOT EXISTS` / `ADD COLUMN IF NOT EXISTS`).
3. Thin `fetch` API client with Firebase token injection.
4. Secret Manager `_DEV` variant pattern + per-service secret scoping.
5. gitleaks three-layer setup (pre-commit + CI) — 5 minutes, removes a whole risk class.
6. The Claude Code setup: lean CLAUDE.md index, safety PreToolUse hooks, memory index.

---

## 1. Frontend & Mobile

### Stack
React 18.3 + TS 5.8 + Vite 5.4 with `@vitejs/plugin-react-swc` (SWC > Babel for speed).
**No global client state manager** — TanStack Query owns server state, a single React
`AuthContext` owns auth. That's the whole state story, and it's enough. Forms via
react-hook-form + `@hookform/resolvers` + Zod. Toasts via `sonner`. Dark mode via
`next-themes`. Icons `lucide-react`.

> **Gotcha to fix forward:** KidsNovel's `tsconfig.json` ships `strictNullChecks: false`
> and `noImplicitAny: false` (legacy laxness). **Enable `strict: true` on a new project.**

### UI system
shadcn/ui (style `default`, base `slate`, CSS variables on) + Tailwind 3.4. All colors are
CSS custom properties → rebranding is pure CSS, no Tailwind rebuild. `darkMode: ["class"]`
driven by next-themes. Components split **by domain** (`components/admin`, `components/story`)
not by type. Design tokens all live in `src/index.css`.

### Path alias (copy-paste)
```ts
// vite.config.ts
resolve: { alias: { "@": path.resolve(__dirname, "./src") } }
// tsconfig.json → "paths": { "@/*": ["./src/*"] }
```

### Vendor chunk splitting (copy-paste)
```ts
// vite.config.ts — build.rollupOptions.output.manualChunks
manualChunks: {
  'vendor-firebase': ['firebase/app','firebase/auth','firebase/firestore','firebase/storage'],
  'vendor-ui': ['@radix-ui/react-dialog' /* … */],
  'vendor-charts': ['recharts'],
}
```

### Auth (client)
Firebase Auth, email/password + Google. Two patterns worth keeping verbatim:

```ts
// firebase/client.ts — avoids ERR_QUIC_PROTOCOL_ERROR on proxies/weak mobile nets
const firestore = initializeFirestore(app, { experimentalAutoDetectLongPolling: true });
```
```ts
// Google OAuth: popup on web, redirect on native (popups are blocked in WebViews)
if (Capacitor.isNativePlatform()) await signInWithRedirect(auth, googleProvider);
else                              await signInWithPopup(auth, googleProvider);
```

### Thin REST client (copy-paste pattern)
Plain `fetch`, no Axios. Inject a fresh Firebase ID token per request (the SDK refreshes it):
```ts
if (!options?.skipAuth && auth.currentUser) {
  headers['Authorization'] = `Bearer ${await auth.currentUser.getIdToken()}`;
}
// handle 204 (empty), parse error JSON, expose api.get/post/put/patch/delete
```

### Mobile (Capacitor 8)
One Vite build (`webDir: 'dist'`) ships to both platforms. Plugins used: `app`, `browser`
(OAuth + `mailto:` on native), `camera`, `haptics`, `keyboard` (`resize:'body'`),
`push-notifications`, `splash-screen`, `status-bar`. Native-vs-web branch via
`Capacitor.isNativePlatform()` (e.g. open `mailto:` through `@capacitor/browser` on native,
`window.open` on web).

**Android release signing** — `key.properties` (gitignored) read in `android/app/build.gradle`:
```groovy
def keystorePropertiesFile = rootProject.file("key.properties")
def keystoreProperties = new Properties()
if (keystorePropertiesFile.exists()) { keystoreProperties.load(new FileInputStream(keystorePropertiesFile)) }
signingConfigs { release {
  keyAlias keystoreProperties['keyAlias']; keyPassword keystoreProperties['keyPassword']
  storeFile keystoreProperties['storeFile'] ? file(keystoreProperties['storeFile']) : null
  storePassword keystoreProperties['storePassword']
}}
```

### Project structure (reuse this layout)
```
src/
  integrations/{firebase,api}/client.ts   # external service clients
  contexts/AuthContext.tsx                # the ONLY global-state context
  hooks/                                  # useRealtimeStories, use-toast, use-mobile…
  components/ui/                          # shadcn primitives
  components/<domain>/                    # admin, story, character, landing…
  pages/{app,admin,auth}/                 # routed pages by access level
  locales/*.json  i18n.ts  index.css      # i18n + all design tokens
```

**Verdict — REUSE** the whole frontend baseline. **ADAPT:** enable TS strict mode; drop
the Lovable-specific `lovable-tagger` devDep. **SKIP** Capacitor if web-only.

---

## 2. Backend & Infrastructure

### Architecture
8 Cloud Run services + a gateway, one GCP project. The gateway is a pure
`http-proxy-middleware` path-prefix table; services share code via a local npm package
`@kidsnovel/shared` exposing a `bootstrapService()` (Express setup, DB pool, storage,
auth middleware, rate limit) so each service entry point is ~10 lines.

```ts
// every service entry point
bootstrapService({
  serviceName: '02-characters',
  useDb: true, useStorage: true, useFirestore: true,
  rateLimit: { windowMs: 60_000, max: 300 },
  routes: (app) => { app.use('/api/characters', characterRoutes); },
});
```
```ts
// gateway — the entire routing model
const ROUTES = [
  { path: '/api/profile',    target: process.env.AUTH_PROFILE_URL },
  { path: '/api/characters', target: process.env.CHARACTERS_URL },
  { path: '/api/checkout',   target: process.env.PAYMENTS_URL },
  // …
];
ROUTES.forEach(r => app.use(r.path, createProxyMiddleware({ target: r.target, changeOrigin: true })));
```

**Why microservices here:** one job (`04-story-generation`) runs ~47s and must be isolated
from the sync API; Stripe webhooks need raw-body parsing; independent scaling + deploy surface.

**Verdict — SKIP the 8-way split for a new MVP.** Start with **2 services**: one monolith
API + one isolated async worker. Microservices multiply deploy pipelines, connection-pool
math, and inter-service URL wiring. **REUSE immediately:** the `bootstrapService`/shared-lib
pattern (works in a monolith too — biggest time-saver here), the gateway path table (lets you
split out services later without touching the frontend), and the isolated-worker rule (any
job >10s gets its own service).

### Async jobs — Cloud Tasks
`03-story-preview` enqueues; `04-story-generation` (not behind the gateway) executes.
Deterministic task name dedupes double-submits; OIDC token means the worker rejects anything
not from the queue; 3 retries + exponential backoff for free.
```ts
const task = {
  name: `${parent}/tasks/story-${storyId}`,                 // deterministic → dedup
  httpRequest: {
    httpMethod: 'POST', url: `${workerUrl}/jobs/story/generate/${storyId}`,
    body: Buffer.from(JSON.stringify({ userId })).toString('base64'),
    oidcToken: { serviceAccountEmail: invokerSa, audience: workerUrl },
  },
};
await client.createTask({ parent, task });                  // swallow ALREADY_EXISTS (code 6)
```
**Verdict — REUSE for any job >10s.** Simpler than Pub/Sub, built-in retry/dedup. SKIP for
<5s jobs (just await the HTTP call). For fan-out, enqueue N tasks instead of one long one.

### Storage
**One** Firebase Storage bucket with logical "buckets" via path prefixes
(`characters/<uid>/…`, `story-pages/<storyId>/…`, `pdfs/…`). Store the public URL in
Postgres (not just the path). Keep old files on regen with timestamped paths → free rollback.
**Verdict — REUSE.** Separate buckets only when you need different retention/region policies.

---

## 3. Database & State Strategy  ⭐ key learning

**Dual store:** Cloud SQL **Postgres 15 = source of truth**; **Firestore = realtime signal
bus only.** Cloud Run *writes* a tiny `story_status` doc to Firestore; the frontend
`onSnapshot`s it and, on change, **invalidates the TanStack Query cache to refetch from
Postgres.** Firestore never holds canonical data — only transient `status`/`progress`.

```ts
// frontend: useRealtimeStories.tsx
onSnapshot(query(collection(fs,'story_status'), where('userId','==',uid)), (snap) => {
  snap.docChanges().forEach(() => queryClient.invalidateQueries({ queryKey: ['stories', uid] }));
});
```

**Why:** stateful long-polling/WebSockets from Cloud Run is expensive and fiddly.
Firestore `onSnapshot` gives push-to-browser for free with no connection management, and the
free tier covers it — but Firestore is a poor primary DB (no joins/transactions/schema). So:
Postgres for everything that matters, Firestore only as a "wake up and refetch" signal.

### Schema = one idempotent SQL file, no ORM
Run `schema.sql` on every deploy. No migration framework needed early.
```sql
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
DO $$ BEGIN CREATE TYPE story_status_enum AS ENUM ('pending','generating','done');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE TABLE IF NOT EXISTS public.profiles ( … );
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS referral_code TEXT UNIQUE;
DROP TRIGGER IF EXISTS set_updated_at ON public.profiles;   -- DROP first → idempotent
CREATE TRIGGER set_updated_at BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
```
Query layer: thin `pg.Pool` wrapper in shared lib — `query<T>()`, `queryOne<T>()`,
`withTransaction(fn)`. **Pool `max` is small (4) per service** because the DB tier caps total
connections (~25); tune to your tier. Append-only ledger for token/credit balances
(never UPDATE a balance). No RLS — every query carries `WHERE user_id = $1` at the app layer.

**Verdict — REUSE** the Postgres+Firestore signal-bus (if you have async jobs >10s), the
idempotent schema file, and raw-SQL helpers (fewer cold-start deps than Prisma/Drizzle, zero
codegen). **ADAPT** pool size to DB tier. **SKIP** Firestore entirely if jobs finish <5s —
just poll REST.

---

## 4. External Integrations & Secrets

OpenRouter (LLM: Claude Sonnet text + Gemini Flash images), Stripe (EUR + webhook), Linear
(support sync), Resend (email — **AI-blocked**, see §7), Slack (error alerts), fal.ai (image alt).

**Secret Manager `_DEV` variant pattern** — same names in code, different secret per env:
```bash
# deploy: dev uses the *_DEV secret version, prod uses the base name
SECRETS="--set-secrets=DATABASE_URL=${PREFIX:+DATABASE_URL_DEV}${PREFIX:-DATABASE_URL}:latest,…"
gcloud run deploy … $SECRETS
```
**Per-service secret scoping:** `06-support` gets `LINEAR_API_KEY` + `SLACK_WEBHOOK_URL` only
— no Stripe keys ever reach the support service. **Stripe webhook hardening:** raw-Buffer body
on the webhook path before JSON middleware; idempotency guard on `provider_ref`; accept only
predefined price IDs (never client-supplied amounts).

**Verdict — REUSE** the `_DEV` suffix + per-service scoping + raw-body webhook. **SKIP** Linear
unless you need bi-directional ticket sync (a `tickets` table + Slack alert is enough early).

---

## 5. CI/CD & Environments

| Branch | Cloud Run prefix | Hosting target | Gateway |
|---|---|---|---|
| `main` | `kidsnovel-` (none) | `prod` | prod gateway |
| `develop` | `dev-kidsnovel-` | `dev` | dev gateway |

**Single GCP project, two envs** separated by name prefix + `_DEV` secret versions — cheaper
than two projects, slightly riskier (mitigated by per-service SAs). **Workload Identity
Federation** — GitHub Actions auth via OIDC, **zero long-lived SA JSON keys** in repo secrets
(only `VITE_FIREBASE_*` public values remain). **Change-detection deploys** — only redeploy
services whose `backend/<svc>/` path changed (`git diff HEAD~1 HEAD`).

**Verdict — REUSE** WIF (always — 20 min, kills a major leak vector), `_DEV` single-project
naming (for small/early projects), and change-detection. Move to separate GCP projects only at
scale.

---

## 6. Testing & Quality Gates

**Honest framing:** the suite is a **Playwright production/dev monitoring suite**, not unit
tests. It hits the live deployed prod + dev URLs and verifies end-to-end reachability, service
health, auth, OG meta. **There are zero unit tests (no vitest/jest)** — a real gap. The token
math, backend service logic, and utilities have no isolated coverage.

**Verdict — ADAPT:** keep the monitoring suite (great for a lean team), but **add vitest from
day 1** for business logic. Label monitoring tests as monitoring, not "the tests".

### Playwright + Firebase gotchas cheat-sheet (all verified in-repo)
1. **`storageState` is unusable with Firebase Auth v11** — tokens live in IndexedDB, which
   `storageState` can't serialize. Use a `signIn()` UI helper in `beforeEach` per test.
2. **Use `waitUntil: 'domcontentloaded'`, never `'networkidle'`** on any Firestore/auth page —
   `onSnapshot` holds a live WebSocket so `networkidle` never fires (hangs).
3. **shadcn `<Input>` has no `type` attr** — select by `#id`, not `input[type=email]`. (So:
   always give form inputs explicit `id`s.)
4. **ESM config has no `__dirname`** — shim it:
   ```ts
   import { fileURLToPath } from 'url'; import path from 'path';
   const __dirname = path.dirname(fileURLToPath(import.meta.url));
   ```

### Coding rules worth copying (from CODING_RULES.md — back them with lint, not just prose)
- Frontend never touches the DB; everything via REST.
- Every query carries `WHERE user_id = $1` from `req.userId` (authz at the data layer).
- Always parameterized queries (`$1,$2`) — never string concatenation.
- `withTransaction()` + `FOR UPDATE` for any balance/credit debit (race safety).
- Storage paths must start with `<req.userId>/`; reject `..` traversal.
- 5xx returns a generic message; full error logged server-side only.

> Gap: `@typescript-eslint/no-unused-vars` is `"off"` — set to at least `"warn"` on a new project.

---

## 7. Security Tooling  ⭐ strong reusable patterns

**Three layers, all portable:**

**(1) Pre-commit** — `.husky/pre-commit` runs `gitleaks protect --staged` and hard-fails the
commit on any leaked secret. Wired via husky v9:
```json
// package.json
"scripts": { "prepare": "husky" },         // installs hooks on `npm install`
"devDependencies": { "husky": "^9.1.7" }
```
`scripts/security/install-gitleaks.sh` is idempotent (PATH → local cache → download;
Linux/macOS/Win-bash).

**(2) CI** — `.github/workflows/security-scan.yml` runs `gitleaks/gitleaks-action@v2` on push
(`main`/`develop`) + every PR with `fetch-depth: 0` (full history). Set `GITLEAKS_LICENSE`
secret for private repos.

**(3) `.gitleaks.toml`** — `useDefault = true` (inherits 100+ patterns) + an allowlist for
`node_modules`/`dist`/lockfiles + placeholder regexes (`YOUR_*_HERE`, `example.com`).
`.gitleaksignore` acknowledges *historical* findings by `<commit>:<file>:<rule>:<line>` so old
debt is suppressed while new leaks are still blocked.

**(4) Least-privilege Cloud Run** — `scripts/security/bootstrap-service-accounts.sh` creates
one SA per service with minimum roles (gateway gets only `run.invoker`; payments gets
`cloudsql.client` + `secretmanager.secretAccessor`, nothing else). Deploy script **fails fast**
if an SA is missing rather than silently using the default Compute SA (which has Editor).
All services `--no-allow-unauthenticated`; only the gateway gets public `allUsers` invoke.
`scripts/security/gcp-iam-audit.sh` (`npm run security:audit-gcp`) flags owner/editor/`*.admin`
grants and any service still on the default SA. Rotation runbook lives in
`docs/security/key-rotation-runbook.md`.

**Verdict — REUSE ALL OF IT.** The pre-commit → CI → least-privilege chain ports directly to
any GCP+Cloud Run project; the gitleaks config is a 5-minute adapt.

---

## 8. AI-Assisted Development Tooling (the "dictation" / Claude Code systems)  ⭐

This is *how the app was built and operated with AI agents* — the most transferable asset.

### 8.1 Safety hooks — deterministic guardrails
Model instructions ("never send email") are probabilistic; **PreToolUse hooks run at the
harness layer before the tool executes and cannot be reasoned around.** KidsNovel's
`.claude/settings.json` has:
- **Static allow/deny** — allowlist known-good command families (`Bash(git *)`, `Bash(npm *)`,
  `Bash(gcloud *)`…) to cut prompt noise; deny destructive/forbidden patterns
  (`rm -rf /`, `git reset --hard *`, `DROP TABLE*`, `* --no-verify *`, `*RESEND_API_KEY*`).
- **PreToolUse email-send deny hook** — greps tool input for email signatures and emits a deny:
  ```json
  { "matcher": "Bash|WebFetch", "hooks": [{ "type": "command",
    "command": "input=$(cat); echo \"$input\" | grep -qiE '(api\\.resend\\.com|resend\\.emails\\.send|sendEmail\\(|/emails/send|RESEND_API_KEY)' && echo '{\"hookSpecificOutput\":{\"hookEventName\":\"PreToolUse\",\"permissionDecision\":\"deny\",\"permissionDecisionReason\":\"AI agents may not send user email — humans only.\"}}' || true",
    "timeout": 5 }] }
  ```
- **Stop hook** — when backend/auth files changed, nudges "update CLAUDE.md / docs".

**Pattern:** any irreversible action with a recognizable string signature (email API, force
push, DB drop, prod deploy, payment charge) → grep it in a PreToolUse hook → deny + reason.
**REUSE:** ship at least the email-send hook on every project; add hooks per "AI must never do
this autonomously" action.

### 8.2 Skills — codified SOPs for recurring workflows
A skill is `.claude/skills/<name>/SKILL.md`: frontmatter (`name` + a `description` full of
trigger phrases **and** exclusions for routing) + a complete operational spec (decision tables,
exact command templates, hard-rule block, files table, out-of-scope). KidsNovel has ~9
`kidsnovel-*` skills (asset, asset-critic, campaign, copy, narration, video-*, meta-publish,
brief-refiner). Patterns observed:
- **Guardrail + recipe** (`kidsnovel-asset`): prevents known failure modes (hallucinated logo)
  as much as it enables work.
- **Orchestrator skill** (`kidsnovel-campaign`): owns the flow/state + cost gate, delegates
  domain correctness to sibling skills instead of duplicating them.
- **Operator skill** (`kidsnovel-brief-refiner`): see 8.3.

Frontmatter skeleton:
```yaml
---
name: yourapp-workflow-name
description: Use when [trigger]. Use on "phrase1", "phrase2". Do NOT use for [X] (route to Y).
---
```
Author with `anthropic-skills:skill-creator` or `superpowers:writing-skills`.
**REUSE:** turn every recurring workflow that has domain constraints (brand rules, cost gates,
API clients) into a skill — it's institutional memory that survives model upgrades & onboarding.

### 8.3 Operator / human-in-the-loop pipeline (expensive-AI-work-behind-a-gate)
KidsNovel's social pipeline generalizes to a **queue-drain operator** pattern:
```
Human queues work in Postgres (status: queued)
  → operator pulls, refines, ESTIMATES COST, halts (status: awaiting_approval)
    → HUMAN approves cost (status: approved)
      → operator runs the expensive/paid generation
        → results → status: needs_review, mirrored to Firestore (live panel)
          → HUMAN approves → promote/publish
```
The operator is a **token-authed API client** (static `Bearer` compared with
`timingSafeEqual`), not a user session — narrow interface (pull / push / set-status), and it
**cannot publish, email, or bypass the gate.** The status column is the state machine and the
contract between UI and worker. **REUSE** for any AI workflow that spends money or does
irreversible work: keep a mandatory `awaiting_approval` stop and a human `needs_review` gate.

### 8.4 Context & memory hygiene (keeps long sessions healthy)
- **Lean CLAUDE.md as an *index*** — one screen: quick-ref table, stack, key-files table,
  deploy commands, rules. Deep knowledge lives in `docs/` and loads on demand; CLAUDE.md only
  changes on structural/infra changes. (CLAUDE.md loads *every* session → every line is a
  recurring token cost.)
- **Memory index** — `~/.claude/projects/<slug>/memory/MEMORY.md` is a tiny TOC of one-line
  pointers to `*.md` detail files (frontmatter: `name`, `description`, `type`). Append a file
  whenever you confirm a behavioral rule, validated failure mode, or tooling quirk. (KidsNovel's
  memory captured exactly the Playwright/Firebase gotchas in §6.)
- **Subagent delegation** — repetitive/iterative work (batch processing, broad codebase sweeps,
  per-item triage) goes to subagents; main context sees only structured output. Pin triage/
  classification subagents to `haiku`. *(This very doc was produced by 4 parallel sonnet
  analysis subagents synthesized in the main thread.)*
- **context-mode MCP** (optional) — keeps raw tool output in a sandbox, indexed/searchable, off
  the main window — for research-heavy sessions.
- **Global `~/.claude/CLAUDE.md`** — set once, applies everywhere: delegate iterations to
  subagents, silent-success tool output (`{"ok":true,"processed":N}` not full dumps), batch
  writes over per-item calls, keep CLAUDE.md lean.

### 8.5 Reusable skill frameworks (install once, use everywhere)
`superpowers:*` (brainstorming, writing-plans, TDD, systematic-debugging,
verification-before-completion, using-git-worktrees, requesting/receiving-code-review) and
`gsd-*` (milestone/phase planning, progress, ship). Plugin-installed, so available on every
project. Most immediately useful on a fresh repo: `writing-plans`, `systematic-debugging`,
`verification-before-completion`.

### 8.6 Docs convention
Root `CLAUDE.md` = index → `docs/{architecture,api-reference,business-context,style-guide,
security}.md` for depth. Skills reference docs directly. Always have architecture +
api-reference; add business-context for anything with pricing/credits/external-cost.

---

## 9. Honest gaps — what to do differently next time

| Gap in KidsNovel | Fix on the new project |
|---|---|
| No unit tests (only Playwright monitoring) | Add **vitest** day 1 for logic/token math |
| `tsconfig` not strict (`strictNullChecks/noImplicitAny` off) | `strict: true` from the start |
| `no-unused-vars: "off"` | at least `"warn"` (or add Knip for dead-code) |
| 8 microservices for one product | start as **1 API + 1 worker**, split only when forced |
| Single GCP project for dev+prod | fine early; separate projects at scale |
| `CODING_RULES.md` unenforced (prose only) | back critical rules with lint rules |
| Vestigial `auth.setup.ts` (storageState, doesn't work w/ Firebase) | delete or label clearly |
| `GITLEAKS_LICENSE` not set | set it immediately for a private repo |

---

## 10. New-project bootstrap checklist

**Repo & frontend**
- [ ] Vite + React + TS (`strict: true`), `@`→`src` alias, vendor chunk split
- [ ] shadcn/ui + Tailwind (CSS-variable tokens), next-themes dark mode
- [ ] TanStack Query + react-hook-form + Zod; AuthContext as the only global state
- [ ] i18next (if multi-lang); Capacitor 8 + `key.properties` signing (if mobile)
- [ ] Thin `fetch` client with Firebase token injection; `initializeFirestore` long-polling flag

**Backend & data**
- [ ] Shared lib: `bootstrapService` + `query/queryOne/withTransaction` (pool `max` per DB tier)
- [ ] Start with 1 API + 1 async worker (Cloud Tasks, OIDC, deterministic task names) — not 8 services
- [ ] Idempotent `schema.sql`; Postgres = truth, Firestore = realtime signal bus (only if jobs >10s)
- [ ] One storage bucket + path prefixes; store public URLs in PG
- [ ] Secret Manager `_DEV` variants + per-service secret scoping; raw-body Stripe webhook

**CI/CD & security**
- [ ] GitHub Actions + Workload Identity Federation (no SA JSON keys); branch→env; change-detection
- [ ] Per-service least-privilege runtime SAs; `--no-allow-unauthenticated` except gateway
- [ ] gitleaks: husky pre-commit (`"prepare":"husky"`) + CI workflow + `.gitleaks.toml`
- [ ] vitest for unit tests + a Playwright monitoring suite (mind the 4 Firebase gotchas)

**AI dev tooling**
- [ ] Lean `CLAUDE.md` index + `docs/` deep-dives; Stop hook for doc-update reminders
- [ ] `.claude/settings.json`: allow/deny rules + PreToolUse safety hook(s) (email/destructive)
- [ ] `~/.claude/projects/<slug>/memory/MEMORY.md` index; global token-efficiency rules
- [ ] Author skills for 1–2 recurring domain workflows; queue-drain operator for any paid AI work
- [ ] Install superpowers + gsd plugins

---

*Generated from a full multi-agent analysis of the KidsNovel repo on 2026-06-03. Keep this file
in sync only when a learning genuinely generalizes — it is a template, not a changelog.*
