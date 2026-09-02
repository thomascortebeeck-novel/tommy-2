# Walkthrough — how the Account Insight Engine works (v2)

A plain-language tour of every file and what happens, step by step, through the demo:
**webinar signup → auto-analysis → admin review → approve → publish → click → dashboard.**

---

## 0. The three actors

| Actor | Who | Where |
|---|---|---|
| **Prospect** | A buyer at the target company | The public **webinar signup** page + the account landing page |
| **Operator** | You | The **admin console** (`/admin`) — you approve; the app does the work |
| **Engine** | The app + the local `claude` CLI | Orchestrates the skills automatically (ADR-0008) |

Two big rules:
- **The app triggers the AI skills itself**, by shelling out to the local `claude` CLI in the background (ADR-0008). A signup auto-starts analysis; the admin's "create assets" click starts asset generation. The admin panel polls a status file and updates.
- **The deterministic scripts make no model calls** (fetch, lint, email, learn). **Email is prepared, never sent by the AI** — you press send (ADR-0002, a hard rule).

---

## 1. The building blocks

| Kind | What | Runs how | Examples |
|---|---|---|---|
| **Skills** | Markdown playbooks Claude follows | Spawned headlessly by the app via `claude -p` (or by you in the terminal) | `analyse-account`, `asset-account` |
| **Scripts** | Plain Node, no AI | Called by a skill or the app | `fetch-work-intelligence`, `lint-asset`, `build-email`, `learn` |
| **lib** | Shared modules | Imported by app + scripts | `subscriptions`, `orchestrator`, `email`, `store`, `paths` |
| **Interface** | One Express app | `npm start` | `interface/server.mjs` (11 routes) + `public/style.css` |

Mental model: **skills = brain** (write the brief + copy), **scripts = hands** (fetch, lint, assemble), **orchestrator = the dispatcher** (spawns the brain on demand), **interface = the two faces** (public webinar + admin console) **+ the tripwire** (captures the click).

---

## 2. Folder map (v2)

```
CLAUDE.md / CONTEXT.md / README.md / docs/adr/ (0001–0009) / docs/WALKTHROUGH.md
brand/voice.md                      tone + claim discipline

data/
  bank-of-america-market-intelligence.md   SOURCE 1 (manual)
  bank-of-america-work-intelligence.md      SOURCE 2 (written by the fetch script)
  cache/                                     raw API JSON (live run can't fail)
  subscriptions.json *                       webinar signups
  events.jsonl *                             page-views + Let's-talk clicks

lib/
  paths.mjs          paths + slug
  store.mjs          events + Engagement-Score weights + bands
  subscriptions.mjs  webinar subscriptions + per-account pipeline status
  orchestrator.mjs   spawns the local `claude` CLI to run skills (ADR-0008)
  email.mjs          assembles the ready-to-send email (recipient = subscriber)

scripts/
  fetch-work-intelligence.mjs   WI Index API -> Source 2 + cache
  lint-asset.mjs                deterministic tone/claim gate
  build-email.mjs               CLI wrapper over lib/email.mjs (never sends)
  learn.mjs                     daily learn job (deterministic)
  composite-image.mjs           (Higgsfield image — DEFERRED, unused for now)

.claude/skills/    analyse / asset / publish / learn-account
templates/         email.md, account-page.html (branded), image-brief.md (deferred)
interface/         server.mjs (11 routes) + public/style.css (TechWolf branding)
output/<slug>/     all generated + runtime files for one account (see §4)
                   (* = runtime state, git-ignored)
```

---

## 3. The flow, step by step

Each step: the **user story**, the **action**, the **code**, the **files**, the **ADR**.

### Step 1 — WEBINAR SIGNUP (acquisition)
- **User story:** *"As a prospect, I register for a TechWolf webinar with my company and work email."*
- **Action:** the prospect fills the branded form at `/` (company + work email) and submits.
- **Code:** `POST /subscribe` → `addSubscription()` writes the record to `data/subscriptions.json` and inits status `subscribed`; then `runAnalyse(slug, company)` **spawns `claude -p` to run `analyse-account`** and sets status `analysing`; redirect to `/thanks/<slug>`.
- **Files:** `data/subscriptions.json`, `output/<slug>/status.json`.
- **ADR-0009** (webinar acquisition), **ADR-0008** (auto-trigger).

### Step 2 — ANALYSIS (automatic, background)
- **User story:** *"As the operator, I open the admin console and watch the Insight Brief appear."*
- **Action:** open `/admin` → the subscription shows status `analysing`. No manual run.
- **Code:** the spawned `claude` runs the `analyse-account` skill: `fetch-work-intelligence.mjs` writes **Source 2** + cache; Claude reads **Source 1** + Source 2 and writes the **Insight Brief**. When the CLI exits, the orchestrator sets status `analysed`. The admin page auto-refreshes.
- **Files:** `data/<slug>-work-intelligence.md` + cache; `output/<slug>/insight-brief.md` + `.json`; `output/<slug>/analyse.log`.
- **ADR-0003** (WI API), **ADR-0008** (CLI run). *(~3 min on sonnet.)*

### Step 3 — APPROVE ANALYSIS → CREATE ASSETS
- **User story:** *"As the operator, I read the brief and tell the engine to build the assets."*
- **Action:** on `/admin/<slug>`, read the brief, click **Approve analysis & create assets**.
- **Code:** `POST /admin/<slug>/create-assets` → `runAssets(slug, company)` **spawns `claude -p` to run `asset-account`**, status `assets_building`.
- **Files:** `output/<slug>/assets.log`; status updated.
- **ADR-0008**.

### Step 4 — ASSETS BUILD (automatic, background) + REVIEW
- **User story:** *"As the operator, I review the email and landing page with the tone/claim flags, and approve or reject."*
- **Code:** `asset-account` writes `email.md` (UTM-tagged links), `account-page.html` (branded landing), and runs `composite-image.mjs` → `account-image.png` (data-in-image); then the **review gate** (`lint-asset.mjs` + nuance review) into `review.json`. On CLI exit, status `assets_ready`.
- **Action:** `/admin/<slug>` now shows the email, the landing-page link, the image, and the flags table, with **Approve & publish** / **Disapprove (rebuild)**.
- **Files:** `output/<slug>/email.md`, `account-page.html`, `account-image.png`, `review.json`.
- **ADR-0006** (gate), **ADR-0009** (assets = email + landing; image/LinkedIn deferred). *(~5 min on sonnet.)*

### Step 5 — APPROVE & PUBLISH (prepare; you send)
- **User story:** *"As the operator, I approve — the email is prepared, addressed to the subscriber, and I press send."*
- **Action:** click **Approve & publish**.
- **Code:** `POST /admin/<slug>/approve` writes `approved.json`, calls `buildEmail()` (recipient = the subscriber's email; UTM link), sets status `published`. The panel shows the `.eml` download + Gmail/mailto compose links + "You press send."
- **Files:** `output/<slug>/approved.json`, `email.eml`.
- **ADR-0002** (prepare, human sends), **ADR-0006** (gate).

### Step 6 — CLICK (activation)
- **User story:** *"As the prospect, I open the email, click the link, read my landing page, and click Let's talk to schedule a call."*
- **Code:** `GET /account/<slug>?utm…` reads the UTM, records a **`page_view`** (25) to `events.jsonl`, serves the branded landing page + a tracked **Let's talk** form. `POST /lets-talk/<slug>` records a **`lets_talk`** (120) carrying the same UTM.
- **Files:** `data/events.jsonl`.
- **ADR-0009**, CONTEXT.md (Event, Traffic source).

### Step 7 — DASHBOARD + DAILY LEARN
- **User story:** *"As the operator, I see the conversion, the score/band, and which email link drove it — and a daily summary of what's working."*
- **Code:** `GET /dashboard` reads events → total score, band, and **attribution** (the `utm_content` of the latest conversion). **Learn is a manual trigger** — the admin cockpit's **Run learn** button (`POST /admin/<slug>/learn` → `lib/learn.mjs`) writes `output/<slug>/learn-summary.md`. Each admin job carries a small italic **cadence tip** (trigger-based / manual / cron). A daily cron is optional in production.
- In the demo: 25 + 120 = **145 → Strong**, attribution **`wi-score-link`**.

---

## 4. What lands in `output/<slug>/` (and when)

| File | By | Step | Tracked? |
|---|---|---|---|
| `status.json` | app / orchestrator | 1→ | runtime (git-ignored) |
| `insight-brief.md` / `.json` | `analyse-account` | 2 | baseline |
| `email.md`, `account-page.html`, `account-image.png`, `review.json` | `asset-account` | 4 | baseline |
| `approved.json` | `POST /approve` | 5 | runtime |
| `email.eml` | `buildEmail` | 5 | baseline |
| `analyse.log` / `assets.log` | orchestrator | 2 / 4 | runtime |
| `learn-summary.md` | `learn.mjs` | 7 | baseline |

Plus `data/<slug>-work-intelligence.md` + cache (step 2), `data/subscriptions.json` (step 1, runtime), `data/events.jsonl` (step 6, runtime).

---

## 5. The orchestrator (the new heart, ADR-0008)
`lib/orchestrator.mjs` spawns the local `claude` CLI in headless print mode:
`claude -p --permission-mode bypassPermissions --model sonnet --add-dir <root>` with the instruction on stdin. It writes the job's output to `<kind>.log`, and on process exit sets the status (`analysed` / `assets_ready`) — or `error` on a non-zero exit / timeout. The hard global rules (no email send, no push, no DB delete) stay enforced by the guard hook even under `bypassPermissions`. Model + timeout are overridable via `CLAUDE_MODEL` / `CLAUDE_JOB_TIMEOUT_MS`.

## 6. The data-in-image (ADR-0007)
`asset-account` runs `scripts/composite-image.mjs` → `account-image.png`: a base visual + the **exact stat** composited locally with `sharp` (PNG so it works in both surfaces). It uses a cached **Higgsfield** base (`output/<slug>/<slug>-account-image-base.png`) if present, else a **designed on-brand fallback**. The landing page shows it; the email embeds it (cid). The base is generated via the connected **`higgsfield` CLI** — `npm run image -- --company "X"` (`scripts/generate-base-image.mjs`); it's git-ignored and regenerable.

## 7. Deferred (coming later)
Only the **LinkedIn post** asset is out of scope for now.
