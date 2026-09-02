# techwolf — Account Insight Engine (local demo, v2)

A local Claude Code prototype that turns TechWolf's intelligence on one account into an on-brand
marketing asset pack, end to end: **webinar signup → auto-analysis → admin review → approve → publish → click → dashboard.**
Hero account: **Bank of America**. See `PRD.md` for scope, `CONTEXT.md` for language, `docs/adr/` for the binding decisions,
and `docs/WALKTHROUGH.md` for a deep dive.

## How it's wired (v2)
- **Two surfaces** (ADR-0009): a public, TechWolf-branded **webinar signup** (`/`) and an **admin console** (`/admin`).
- **The app orchestrates the skills via the local `claude` CLI** (ADR-0008). A signup auto-triggers **analysis**; the admin's "create assets" click triggers **asset generation**. Both run headlessly in the background; the admin panel polls status.
- **The deterministic scripts make no model calls** (fetch, lint, email). Only the skill runs go through the CLI.
- **Email is prepared; a human presses send** (ADR-0002 — a hard rule that cannot be bypassed). Recipient = the subscriber's captured email.
- **Assets** = email + branded landing page + a **data-in-image** (`account-image.png`, shown on the landing page and embedded in the email). The image uses a **Higgsfield** base if you've cached one, else a designed on-brand fallback (ADR-0007). **LinkedIn post deferred.**

## Requirements
- Node ≥ 18 and the **`claude` CLI** installed + logged in (the app shells out to it).

## Setup
```
npm install
```

## Start
```
npm start            # → http://localhost:3000
```

## The demo flow
1. **Webinar signup (acquisition).** Open `http://localhost:3000/`. A branded webinar page. Enter **Company = Bank of America** and a **work email** (use an inbox you can open), submit. → creates a **subscription** and **auto-starts analysis** (the app spawns `claude` to run `analyse-account`).
2. **Admin console.** Open `/admin`. The subscription appears with a live **status** (analysing → analysed). Click it → `/admin/bank-of-america`.
3. **Review the Insight Brief.** When analysis finishes, the 3-layer brief shows. Click **Approve analysis & create assets** → the app spawns `claude` to run `asset-account` (email + branded landing page + review gate) in the background.
4. **Review the assets.** When ready, the panel shows the **email**, the **landing page** link, and the **tone/claim review** flags. Click **Approve & publish** (or **Disapprove (rebuild)**).
5. **Publish.** On approve the app prepares `email.eml` + a Gmail/mailto compose link **to the subscriber's email**. **You press send.**
6. **Click (activation).** Open the email, click the link → the **branded landing page** (`/account/bank-of-america?…utm_content=wi-score-link`). Click **Let's talk** (schedule a call). The click is captured with its traffic source.
7. **Dashboard.** Open `/dashboard` → the conversion, the score/band, and **which email link drove it** (attribution).

## Learn (manual trigger; optional cron)
Learn is **manual** in the demo: click **Run learn** in the admin cockpit (`/admin/<slug>`) — it reads the captured events and writes `output/<slug>/learn-summary.md` (activation signal + attribution + what's working). Deterministic, no model call. The admin shows small italic **cadence tips** per job (trigger-based / manual / cron).
```
npm run learn            # same job from the CLI, all accounts
```
For production you can schedule `node scripts/learn.mjs` daily with your OS scheduler. The richer AI version is the `learn-account` skill, run on demand.

## Prep (before a live demo)
- Run the signup once online so the Work Intelligence cache exists (`data/cache/…`), making the live run robust (ADR-0003).
- Make sure `claude` works headlessly: `claude -p "say hi"` should return text.
- **Higgsfield base image (real):** sign in once with `higgsfield auth login`, then generate the on-brand base:
  ```
  npm run image -- --company "Bank of America"
  ```
  It caches `output/<slug>/<slug>-account-image-base.png` (git-ignored, regenerable); the composite step overlays the exact stat into `account-image.png`. Without a base, a designed fallback is used. (Uses the local `higgsfield` CLI + your account credits.)

## Speed
The AI steps run on `sonnet` (~3 min analysis, ~2.5 min assets after the single-pass tuning). For snappier demos set a faster model: `CLAUDE_MODEL=haiku npm start`. Job timeout via `CLAUDE_JOB_TIMEOUT_MS`.

## Layout
```
lib/            paths, event store, subscriptions, email builder, orchestrator (spawns claude CLI)
scripts/        fetch-work-intelligence, lint-asset, build-email, learn,
                generate-base-image (Higgsfield CLI), composite-image (data-in-image PNG)
lib/learn.mjs   shared learn logic (admin button + CLI)
interface/      the local Node/Express app: webinar page, admin console, landing page, dashboard
.claude/skills/ analyse / asset / publish / learn-account
templates/      email, account-page (branded), image-brief (deferred)
data/           Source 1 (manual), Source 2 (generated), cache/, subscriptions.json*, events.jsonl*
output/<slug>/  insight-brief, email.md, account-page.html, account-image.png, review.json, approved.json*, status.json*, email.eml, learn-summary.md
                (* = runtime state, git-ignored)
```
