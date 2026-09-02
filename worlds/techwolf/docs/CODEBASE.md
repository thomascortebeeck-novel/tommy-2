# techwolf — Complete Codebase Guide

> A single document that explains the **entire** project: what it is, the architecture, every
> folder and file group, the data model, the functions and logic, and how all the pieces connect.
> Companion docs: [`CLAUDE.md`](../CLAUDE.md) (project memory / rules), [`CONTEXT.md`](../CONTEXT.md)
> (glossary), [`PRD.md`](../PRD.md) (product spec), [`docs/WALKTHROUGH.md`](WALKTHROUGH.md) (demo
> deep-dive), [`docs/adr/`](adr/) (binding decisions). This file is the map that ties them together.

---

## Table of contents
1. [What techwolf is](#1-what-techwolf-is)
2. [The mission: three intelligence layers](#2-the-mission-three-intelligence-layers)
3. [Architecture at a glance](#3-architecture-at-a-glance)
4. [The two scopes: account vs market](#4-the-two-scopes-account-vs-market)
5. [The three demo personas](#5-the-three-demo-personas)
6. [End-to-end flows](#6-end-to-end-flows)
7. [Tech stack & how to run](#7-tech-stack--how-to-run)
8. [Folder-by-folder map](#8-folder-by-folder-map)
9. [The documentation & markdown files](#9-the-documentation--markdown-files)
10. [The data & state model](#10-the-data--state-model)
11. [`lib/` — shared logic modules](#11-lib--shared-logic-modules)
12. [`interface/server.mjs` — the web app](#12-interfaceservermjs--the-web-app)
13. [`scripts/` — deterministic CLI tools](#13-scripts--deterministic-cli-tools)
14. [`.claude/skills/` — the AI playbooks](#14-claudeskills--the-ai-playbooks)
15. [The engagement-scoring model](#15-the-engagement-scoring-model)
16. [The data-in-image pipeline (Higgsfield)](#16-the-data-in-image-pipeline-higgsfield)
17. [Guardrails & governance (ADRs)](#17-guardrails--governance-adrs)
18. [How it all connects (data flow)](#18-how-it-all-connects-data-flow)
19. [Extending the system & gotchas](#19-extending-the-system--gotchas)

---

## 1. What techwolf is

**techwolf** is a local, repeatable **marketing growth engine**: it turns TechWolf's intelligence
data for a target **account** (or a whole **market/sector**) into a complete, on-brand marketing
**asset pack** — an insight brief, a nurture email, a branded landing page, a LinkedIn post, a
Google Ads keyword plan, SEO meta, and a data-in-image — then manufactures **engaged accounts** and
hands them to **sales**. It is a prototype for a Growth Marketeer case at TechWolf (Ghent enterprise
AI, "the data layer for the AI era of work").

It runs entirely on the operator's laptop (no cloud), keeps all state in flat files (no database),
and orchestrates Claude Code "skills" through the local `claude` CLI. The hero account is **Bank of
America**; the hero market is **US Banking**.

---

## 2. The mission: three intelligence layers

Every asset tells one story across TechWolf's three intelligence layers, framed around
**AI-transformation-readiness**:

| Layer | What it answers | Role in the story | Source |
|---|---|---|---|
| **Market Intelligence** | Where the market is moving; how this company compares | The **hook** | Source 1 — a manual file |
| **Work Intelligence** | What AI does to this company's work (automate / augment / human) | The **proof** + landing page | Source 2 — public Index JSON API |
| **Skills Intelligence** | What the workforce actually *has* vs *needs* | The **reason to talk** (CTA) | Customer-only; invisible from public data |

Narrative sequence: *the market is moving → here's what AI does to your roles → but do you know what
skills your people actually have? → let's talk.* Every asset ends on **one** action that earns an
engagement-score signal (the "Let's talk" contact form).

---

## 3. Architecture at a glance

Four layers, with a strict separation between "the brain" (AI skills) and "the hands"
(deterministic scripts):

```
┌──────────────────────────────────────────────────────────────────────┐
│  interface/  — Node/Express web app (the only thing a human touches)   │
│  • public webinar signup + 3 landing surfaces                          │
│  • admin console: Accounts tab · Market tab · Sales workspace          │
│  • renders files the skills/scripts write; captures click events       │
└───────────────┬───────────────────────────────────┬──────────────────┘
                │ spawns `claude -p` (ADR-0008)      │ calls directly
                ▼                                     ▼
┌──────────────────────────────┐        ┌──────────────────────────────┐
│  .claude/skills/  — the BRAIN │        │  lib/  — shared logic         │
│  AI playbooks (markdown).     │        │  state, scoring, email,       │
│  4 jobs × 2 scopes:           │  use   │  orchestration, sales/CRM     │
│  analyse · asset · publish ·  │ ─────▶ │  (imported by the app)        │
│  learn  ×  account · market   │        └──────────────┬───────────────┘
└──────────────┬───────────────┘                        │
               │ run                                     │
               ▼                                         ▼
┌──────────────────────────────┐        ┌──────────────────────────────┐
│  scripts/  — the HANDS        │        │  data/ + output/  — STATE     │
│  deterministic Node tools     │ ─────▶ │  flat files: md + json +      │
│  (NO model calls): fetch WI,  │  write │  jsonl + png. No database.    │
│  lint, build email, image,    │        │  The integration "contract".  │
│  learn                        │        └──────────────────────────────┘
└──────────────────────────────┘
```

**Key architectural principles** (the ADRs, §17):
- **File-based state** — every step writes flat files; the app reads them. The files *are* the API.
- **Brain vs hands** — skills (model-driven, can vary) call thin scripts (deterministic, demo-safe)
  for anything that must not fail live: data fetch, linting, email, image, click capture.
- **The app orchestrates skills via the local `claude` CLI** (ADR-0008) — never a programmatic API.
- **Human-in-the-loop gates** — nothing publishes without an explicit human approval; email is
  *prepared*, a human sends; LinkedIn/Ads are *prepared*, a human posts.

---

## 4. The two scopes: account vs market

The whole engine is built twice, symmetrically:

| | **Account** scope (1:1) | **Market** scope (1:many) |
|---|---|---|
| Subject | one named company (Bank of America) | one sector (US Banking) |
| Sources | Market Intelligence file **+** Work Intelligence API | Market Intelligence file **only** (no WI) |
| Trigger | **webinar signup** auto-fires analysis | operator clicks **Analyse** |
| Assets | nurture **email** + account landing page + image + SEO | sector landing page + **LinkedIn post** + image + SEO + **Google Ads keywords** |
| Publish | prepare email (human sends) | page live + prepare LinkedIn post & ads (human posts) |
| Output dir | `output/<slug>/` | `output/market/<slug>/` |
| Public page | `/account/<slug>` | `/market/<slug>` |
| Admin | Accounts tab `/admin/accounts` | Market tab `/admin/market` |

Events carry a `scope` field (`"account"` | `"market"`) so the dashboards filter correctly.

---

## 5. The three demo personas

An always-visible **switcher** (bottom-right) toggles the viewpoint; the choice is a cookie
(`tw_role`) read by middleware in `server.mjs`. Homes: lead `/`, marketing `/admin/accounts`,
sales `/admin/sales`.

| Persona | Sees | Cannot see |
|---|---|---|
| **Lead** | Only the public surface: webinar page + landing pages | Any `/admin/*` (redirected to `/`) |
| **Marketing admin** | The full two-tab admin (build & publish the pipeline) | — |
| **Sales admin** | A `/admin/sales` workspace + a CRM view of each assigned account | The marketing build cockpit (replaced by the CRM view) |

The demo arc walks all three: *Lead subscribes → switch to Marketing, run analyse→assets→publish &
send email → switch to Lead, open the landing page, click "Let's talk" → switch to Sales, the account
is now assigned with full history + next steps.*

---

## 6. End-to-end flows

### 6.1 Account flow (the demo spine)
```
Webinar signup (GET / → POST /subscribe)
   └─ addSubscription() writes data/subscriptions.json (status: subscribed)
   └─ runAnalyse() spawns `claude -p` → analyse-account skill
        ├─ scripts/fetch-work-intelligence.mjs  → data/<slug>-work-intelligence.md (+ cache)
        ├─ reads data/<slug>-market-intelligence.md
        └─ writes output/<slug>/insight-brief.{md,json}      (status: analysing → analysed)
   ▼
Admin (Marketing) reviews the Insight Brief in /admin/accounts/<slug>  [phase: Analysis]
   └─ "Approve brief & create assets" (POST …/create-assets)
   └─ runAssets() spawns `claude -p` → asset-account skill
        ├─ email.md, account-page.html, seo.json
        ├─ generate-base-image.mjs (Higgsfield) → composite-image.mjs → account-image.png
        └─ lint-asset.mjs → review.json                       (status: assets_building → assets_ready)
   ▼
Admin reviews the Asset Pack (tabs: SEO/Landing · Email) + Review scores   [phase: Assets]
   └─ "Approve & publish" (POST …/approve)
        └─ writes approved.json, buildEmail() prepares email.eml + Gmail/mailto links (status: published)
   ▼
Admin (or Lead) opens the landing page /account/<slug>           [phase: Publish]
   └─ GET /account/<slug> appends a page_view event (weighted by seniority)
   └─ Lead clicks "Let's talk" (POST /lets-talk/<slug>)
        └─ appends a lets_talk event (+120 × seniority)
        └─ notifyConversion(): assigns an AE + appends a notification (bell pings)
   ▼
Sales workspace /admin/sales → open the account
   └─ CRM: contacts, communication-history timeline, sector context, sequenced Next steps
   └─ Run learn → learn-summary.md (advice by channel) shown on the dashboard
```

### 6.2 Market flow
Mirror of the above, minus Work Intelligence and the acquisition trigger: operator clicks **Analyse**
on the Market tab → `analyse-market` writes `market-brief.{md,json}` → approve → `asset-market` writes
`landing-page.html`, `linkedin-post.md`, `seo.json`, `keywords.json`, `market-image.png`, `review.json`
→ approve → page is live + LinkedIn post & Google Ads plan prepared for a human.

---

## 7. Tech stack & how to run

- **Runtime:** Node.js (ESM, `.mjs`), Express, `marked` (markdown→HTML), `sharp` (image compositing).
  No build step, no framework on the client — the server returns server-rendered HTML + one CSS file.
- **State:** flat files only (markdown, JSON, JSONL, PNG). No database.
- **AI:** the local **`claude` CLI** (ADR-0008). The app shells out to it; the deterministic scripts
  make **no** model calls.
- **Images:** the local **`higgsfield` CLI** (ADR-0007).

**Run:**
```
npm install
npm start            # → http://localhost:3000   (restart after code changes)
```

**Auth (important).** The app runs skills through a headless `claude -p`. The desktop app's OAuth
token rotates and isn't written to disk, so headless runs can fail with **401**. Fix once with a
long-lived token:
```
claude setup-token        # mints a 1-year token tied to the Max subscription
```
…and put it in a **git-ignored `.env`** at the repo root (`CLAUDE_CODE_OAUTH_TOKEN=…`). `server.mjs`
loads `.env` at startup and the spawned `claude` inherits it. See `.env.example`. (Windows gotcha:
Notepad saves `.env` as `.env.txt` — rename it.)

**Speed:** AI steps run on `sonnet` (~3 min analyse / ~2–3 min assets); set `CLAUDE_MODEL=haiku` for
faster demos. `CLAUDE_JOB_TIMEOUT_MS` overrides the 12-min job timeout.

**New account** = a webinar signup. **New market** = drop `data/<sector>-market-intelligence.md`.

---

## 8. Folder-by-folder map

```
/CLAUDE.md            project memory + hard rules (read first, every session)
/CONTEXT.md           glossary — the canonical language
/PRD.md               product spec / scope
/README.md            quickstart & runbook
/HANDOFF-claude-code.md  the original kickoff brief
/.env / .env.example  local secrets (git-ignored) + template (CLAUDE_CODE_OAUTH_TOKEN)

/docs/
  CODEBASE.md         ← THIS FILE
  WALKTHROUGH.md      narrative deep-dive of the demo spine
  adr/                0001–0010, the binding architecture decisions

/brand/
  voice.md            the voice spec (tone rules for all copy)
  design-system/      the visual system imported from Claude Design:
                      tokens/ (colors, typography, spacing, effects), components/,
                      guidelines/ (brand, color, type, spacing HTML refs),
                      ui_kits/website/, styles.css, SKILL.md, readme.md
  reference/          techwolf-style.png — the Higgsfield style seed (git-ignored)

/data/                Source files + runtime state:
  <company>-market-intelligence.md   Source 1 (account), manual
  <company>-work-intelligence.md     Source 2 (account), written by fetch-work-intelligence
  <sector>-market-intelligence.md    Source 1 (market), manual
  cache/                             raw Work Intelligence JSON cache
  events.jsonl*                      append-only click/engagement log
  subscriptions.json*                webinar leads + pipeline status + contacts + AE
  markets.json*                      discovered markets registry
  notifications*.json(l)*            sales hand-off alerts + read marker

/lib/                 shared logic imported by the app (see §11):
  paths · store · subscriptions · markets · orchestrator · email · learn · sales

/scripts/             deterministic CLI tools (see §13):
  fetch-work-intelligence · lint-asset · build-email · learn ·
  composite-image · generate-base-image

/.claude/skills/      the 8 AI playbooks (see §14): analyse/asset/publish/learn × account/market

/interface/
  server.mjs          the entire web app (~1980 lines)
  public/style.css    the single stylesheet (mirrors the design-system tokens)

/templates/           the shapes the asset skills fill in:
  email.md · account-page.html · sector-landing-page.html · linkedin-post.md · image-brief.md

/output/
  <account>/          account asset pack (insight-brief, email, page, image, seo, review, …)
  market/<slug>/      market asset pack (market-brief, landing-page, linkedin-post, keywords, …)

* = runtime state, git-ignored. Image base PNGs & the style reference are git-ignored (regenerable).
```

---

## 9. The documentation & markdown files

### Project root
- **`CLAUDE.md`** — project memory loaded every session: the mission, how assets must work, the
  engagement model, voice + design rules, **hard guardrails**, the working method, the file map, and
  the run instructions. The single source of truth for *rules*.
- **`CONTEXT.md`** — the **glossary** (canonical language): Market/Work/Skills Intelligence, Source
  1/2, account/market scope, Insight Brief, Asset Pack, Acquisition, Subscription, Activation, "Let's
  talk", Traffic source, Event. Skills and code must use these exact terms.
- **`PRD.md`** — the product spec: local prototype, the demo, four jobs × two scopes, guardrails,
  non-goals, and the 90-day roadmap (wire live data → HubSpot → Engagement Scoring V2 → banking pilot).
- **`README.md`** — the runbook: requirements, `npm install`/`npm start`, the demo flow, the learn
  trigger, pre-demo prep, and speed tuning.
- **`HANDOFF-claude-code.md`** — the original kickoff brief that seeded the project.

### `docs/adr/` — Architecture Decision Records (binding)
Ten decisions, each one page. One-liners (full summaries in §17):

| ADR | Decision |
|---|---|
| 0001 | Execution model: skills orchestrate; thin Node scripts do deterministic work; file-based state. |
| 0002 | The engine **prepares** email; a human sends it. Never transmits. |
| 0003 | Work Intelligence via the public Index **JSON API**, one company on demand, cached. |
| 0004 | The interface is a **view-and-form over shared files** (partly superseded by 0008). |
| 0005 | Local-only, no programmatic AI API (superseded by 0008 → local `claude` CLI). |
| 0006 | Tone/claim review is a **hard gate** inside the asset skill (linter + reviewer → `review.json` → `approved.json`). |
| 0007 | Data-in-image = **Higgsfield base + local stat composite**, cached, with a designed fallback. |
| 0008 | The web app **orchestrates skills via the local `claude` CLI** (auto-trigger + status.json lifecycle). |
| 0009 | Two surfaces: **public webinar signup + admin console**; assets = email + landing page + image. |
| 0010 | **Market scope** (1:many) + **two-tab admin** (Accounts / Market); events carry `scope`. |

### `brand/`
- **`voice.md`** — confident, evidence-led, plain, human-centric, quietly anti-hype; quantify; name
  the method (Stanford Human Agency Scale); never fear-monger; never "you're lagging".
- **`design-system/`** — the Claude Design handoff: design **tokens** (`tokens/*.css`), React
  **components**, **guidelines** (HTML reference pages), a website **ui_kit**, and `styles.css`. The
  app's `interface/public/style.css` mirrors these tokens so it renders on-brand without importing the
  package. Brand in one breath: deep navy-black canvases, teal→mint→periwinkle aurora gradients, white
  General Sans display type, the mint accent `#16D8B0`, the `TECHW●LF` wordmark, rounded pills.
- **`reference/techwolf-style.png`** — the Higgsfield style seed (git-ignored; see §16).

### `.claude/skills/<name>/SKILL.md`
Eight markdown playbooks — the "brain" (detailed in §14). Each cites its governing ADRs and lists
inputs, steps, outputs, and guardrails. The interface also reads these to render the expandable
**"How this was generated — the `<skill>` skill"** card on every cockpit page.

---

## 10. The data & state model

Everything is a file. There is no database.

### Source inputs (`data/`)
- **`<company>-market-intelligence.md`** — Source 1 for an account (manual).
- **`<company>-work-intelligence.md`** — Source 2 for an account, written by
  `fetch-work-intelligence.mjs` from the public Index API.
- **`<sector>-market-intelligence.md`** — Source 1 for a market (manual). Dropping one **auto-registers**
  the market (slug = the file's sector prefix, seeded in `lib/markets.mjs`).
- **`cache/<slug>-work-intelligence.cache.json`** — raw WI JSON, so a live run can't fail.

### Runtime state (`data/`, git-ignored)
- **`events.jsonl`** — append-only engagement log. One JSON object per line:
  ```json
  { "ts": "...", "type": "page_view|lets_talk", "scope": "account|market",
    "company": "<slug>", "visitId": "...", "utm": { "utm_source": "...", "utm_content": "...", ... },
    "referrer": "...", "seniority": "c-level|vp|manager|ic", "weight": 2, "score": 50 }
  ```
  `weight` is the seniority multiplier; `score = base × weight` (page_view 25, lets_talk 120).
- **`subscriptions.json`** — array of leads:
  ```json
  { "slug": "bank-of-america", "company": "Bank of America", "email": "...",
    "webinar": "...", "sector": "Banking", "seniority": "c-level",
    "contacts": [ { "name": "...", "email": "...", "jobTitle": "...", "seniority": "...", "subscribedAt": "..." } ],
    "assignedTo": "alex", "assignedAt": "...", "subscribedAt": "...", "updatedAt": "..." }
  ```
- **`markets.json`** — discovered markets `{ slug, label, sector, region, addedAt }`.
- **`notifications.jsonl`** + **`notifications-read.json`** — sales alerts + the "last read" marker
  that drives the header bell's unread count.

### Per-account/market artifacts (`output/<slug>/` or `output/market/<slug>/`)
| File | Written by | Purpose |
|---|---|---|
| `insight-brief.{md,json}` / `market-brief.{md,json}` | analyse-* | the 3-layer brief (human md + machine json) |
| `email.md` | asset-account | nurture email copy (front-matter `subject:`) |
| `account-page.html` / `landing-page.html` | asset-* | the branded landing-page **body** (the app adds the shell + CTA + image) |
| `linkedin-post.md` | asset-market | LinkedIn post copy (front-matter `campaign:`) |
| `seo.json` | asset-* | meta tags injected into the landing `<head>` + shown on the SEO tab |
| `keywords.json` | asset-market | Google Ads plan: campaign → ad groups → keywords + a responsive ad |
| `<slug>-*-image-base.png` | generate-base-image | the Higgsfield base (cached, git-ignored) |
| `account-image.png` / `market-image.png` | composite-image | base + exact stat overlaid (the shown image) |
| `review.json` | asset-* (lint + reviewer) | tone/claim flags + dimension scores + suggestions |
| `email.eml` | build-email / publish | the ready-to-send rich email |
| `learn-summary.md` | learn-* | engagement summary + advice by channel |
| `status.json`* | orchestrator | pipeline state (the job lifecycle) |
| `approved.json`* | the approve route | the human-approval marker `publish-*` hard-checks |

### The pipeline status (`status.json`)
`STATUS` enum (`lib/subscriptions.mjs`): `subscribed → queued → analysing → analysed →
assets_building → assets_ready → approved → published`, plus `error`. The cockpit's 3-phase nav
(Analysis / Assets / Publish) is derived from this (see §12).

---

## 11. `lib/` — shared logic modules

Small, single-purpose ESM modules imported by `server.mjs` and the scripts.

### `paths.mjs`
The single source of truth for *where things live*. Exports `ROOT`, a `slugify()` (e.g. "Bank of
America" → "bank-of-america"), `ensureDir()`, and a `paths` object: `data`, `cache`, `events`,
`notifications`, `notificationsRead`, `output(slug)`, `marketOutput(slug)`, `marketIntel(slug)`,
`workIntel(slug)`, `workIntelCache(slug)`.

### `store.mjs` — events + scoring
- `SCORE = { lets_talk: 120, page_view: 25 }`, `BANDS` (Strong ≥100, Warm ≥50, Cold ≥0).
- `SENIORITY_WEIGHT = { "c-level": 2, vp: 1.5, manager: 1.25, ic: 1 }` + `weightForSeniority()`.
- `bandFor(total)`, `scoreFor(type)`.
- `appendEvent(ev)` — writes one line to `events.jsonl`, computing `score = round(scoreFor(type) × weight)`.
- `readEvents(company?)`, `removeEventsForCompany(company, scope?)` (for resets).

### `subscriptions.mjs` — leads + account pipeline status
- `STATUS` enum (above). `addSubscription({company,email,webinar,sector,jobTitle,name,seniority})`
  creates/updates a lead and **appends a contact** (an account can have several people); account-level
  `seniority` = the most senior contact (drives the score multiplier).
- `updateSubscription(slug, patch)` (e.g. set `assignedTo`), `getSubscription`, `listWithStatus`
  (subs enriched with their `status.json`), `getStatus`/`setStatus` (writes `output/<slug>/status.json`),
  `removeSubscription` (one account + its artifacts + events; keeps the Higgsfield base),
  `clearAllSubscriptions` (the "Clean slate" button).

### `markets.mjs` — market registry + market pipeline status
Parallel to subscriptions but operator-driven and source = a Market Intelligence file only.
Auto-seeds `banking` when `data/banking-market-intelligence.md` exists. `listMarketsWithStatus`,
`getMarket`, `addMarket`, `getMarketStatus`/`setMarketStatus` (writes
`output/market/<slug>/status.json`), `resetMarket`.

### `orchestrator.mjs` — spawns the `claude` CLI (ADR-0008)
The bridge from the app to the skills. `runAnalyse/runAssets` (account) and
`runAnalyseMarket/runAssetsMarket` (market) call `spawnJob(scope, slug, kind, name)`:
- Builds a `claude -p --permission-mode bypassPermissions --model <MODEL> --add-dir <ROOT>` command,
  pipes a scope/kind-specific **prompt** (which names the skill, the slug, and the exact scripts to
  run) to stdin, runs it **detached** logging to `output/<dir>/<kind>.log`.
- A **12-minute timeout** kills a hung job. On exit it writes the next `status.json`
  (`analysed`/`assets_ready`) or, on failure, reads the log tail and surfaces an **actionable error**
  (e.g. it detects `401` → "the local claude CLI is not authenticated… run `claude` → /login").
- `clearDownstream()` removes stale assets when re-analysing. `SCOPES` config maps each scope's
  output dir, `setStatus`, and the files to clear.

### `email.mjs` — prepares the email (never sends, ADR-0002)
`buildEmail({company,to,port})` reads `output/<slug>/email.md`, parses the `subject:`, converts the
markdown to a branded HTML email (wordmark header, mint CTA), **inlines the composited PNG via `cid:`**,
writes a MIME `email.eml`, and returns a prefilled **Gmail compose URL** + a **`mailto:`** link (both
carry the full plain-text body via `mdToText()`; the `.eml` is the rich version with the image). The
account link carries `utm_content=wi-score-link`.

### `learn.mjs` — the deterministic learn job (no model call)
`runLearn(slug?, scope)` reads `events.jsonl`, groups by company within the scope (and unions in all
known subs/markets so advice still writes with zero engagement), and per slug computes page views,
conversions, total score + band, and **attribution** (the converting `utm_content`). Writes
`learn-summary.md` including **`adviceByChannel()`** — honest, data-driven tips per channel
(account: SEO + Email; market: SEO + LinkedIn + Google Ads). The dashboard renders these inline.

### `sales.mjs` — the CRM hand-off layer
- `SALES_REPS` (three AEs), `repById()`, deterministic `pickRepFor(slug)`.
- `ensureAssigned(slug)` — assigns an AE if not already (idempotent, no notification).
- Notifications: `appendNotification`, `readNotifications`, `unreadCount` (events after the last-read
  marker), `markAllNotificationsRead`.
- `notifyConversion({slug,company,scope})` — on a "Let's talk": assigns the AE **and** appends a
  notification ("You've been assigned to <company>") that pings the header bell.

---

## 12. `interface/server.mjs` — the web app

One ~1980-line Express file. Returns server-rendered HTML; the only client JS is a tiny inline script
that persists `<details>` open-state across the auto-refresh.

### Request lifecycle
1. **Static mounts** `/static` (CSS) and `/output` (images, `.eml`) are served first.
2. **`.env` loader** (top of file) reads the git-ignored `.env` into `process.env` so the spawned
   `claude` inherits `CLAUDE_CODE_OAUTH_TOKEN`.
3. **Persona middleware** resolves the active role from the `tw_role` cookie (`parseRole`), stashes
   the role + path module-side for the shell, and **redirects a `lead` away from `/admin/*`**.
4. The matched route renders a `body` and calls `shell({...})`.

### `shell({ title, body, refresh, activeNav, head })`
The page chrome: `<head>` (+ optional SEO `head` for landing pages, + a `refresh` meta for loading
states), a **role-aware header** (lead sees only "Webinar"; marketing sees "Admin"; sales sees
"Sales"; a **notification bell** with unread count for admins), the `body`, the footer, the
**persona switcher** widget, and the `<details>`-persistence script.

### Helpers (selected)
- `statusBadge`, `STATUS_LABELS` — the pipeline badges.
- `phaseInfo(state, scope)` → `{reached, current, loading, building}` — maps a status to the 3-phase
  model. `phaseNav()` renders the clickable **Analysis · Assets · Publish** stepper; `topChip()`
  shows a spinner chip while a job runs.
- `tabset(tabs)` — a **no-JS radio tabset** (used for SEO/Email and SEO/LinkedIn/Google Ads).
- `dashboardBlock(scope, learnAction, filter)` — the engagement dashboard folded into each tab: two
  stat rows (**Cold/Warm/Strong**, then **page views / conversions / conversion-rate**), a per-lead
  scoring table, a by-channel (`utm_source`) breakdown with a filter, and the learn **advice** inline.
- `skillContext(name)` — the expandable "How this was generated" card (reads the SKILL.md).
- `seoCard`/`seoHead`, `keywordsTab`, `reviewCard` — render the new asset artifacts.
- CRM helpers: `accountEngagement`, `contactCard`, `engagementCard`, `sectorContextCard`,
  `handoverCard`, `marketForAccount`, `communicationHistory` (the sequenced timeline with per-touch
  points), `salesNextSteps` (the AE's play), `buildSalesIntro` (a pre-drafted personalised intro
  email with Gmail/mailto links).

### Route map
| Method · Path | What it does |
|---|---|
| `GET /` | public webinar landing + signup form (name, company, email, sector, seniority, job description) |
| `POST /subscribe` | `addSubscription()` + `runAnalyse()` (auto-fire) → `/thanks/<slug>` |
| `GET /thanks/:slug` | confirmation |
| `GET /persona/:role` | sets the `tw_role` cookie, redirects to that role's home |
| `GET /admin` · `/dashboard` | redirect → `/admin/accounts` |
| `GET /admin/notifications` | sales alerts (newest first); marks them read on view |
| `GET /admin/sales` | sales workspace: assigned accounts (converted first) + the dashboard |
| `GET /admin/accounts` | the dashboard **above** the subscriptions/accounts table (+ Clean slate) |
| `GET /admin/accounts/:slug` | the **account cockpit** (3-phase) — or, for the sales persona, the **CRM view** |
| `POST /admin/accounts/:slug/create-assets` · `/approve` · `/reject` · `/retry-analyse` · `/remove` · `/learn` | pipeline actions |
| `POST /admin/accounts/learn` · `/clean-all` | dashboard learn / clean slate |
| `GET /admin/market` | market dashboard + markets table |
| `GET /admin/market/:slug` | the **market cockpit** (3-phase) |
| `POST /admin/market/:slug/analyse` · `/create-assets` · `/approve` · `/reject` · `/reset` · `/learn` | pipeline actions |
| `GET /account/:slug` | the **account landing page** — appends a `page_view` event (seniority-weighted) + injects SEO meta |
| `POST /lets-talk/:slug` | the conversion — appends a `lets_talk` event + `notifyConversion()` |
| `GET /market/:slug` | the **market landing page** — `page_view` event + SEO meta |
| `POST /market/:slug/lets-talk` | market conversion event |

### The cockpit (the heart of the admin)
`GET /admin/accounts/:slug` (and its market twin) computes `phaseInfo(status)`, the **viewable**
phases (Analysis once a brief exists, Assets once they're built, Publish once approved), and the
phase being viewed (`?step=`), then renders the matching panel:
- **Analysis** — loading spinner while analysing, else the Insight Brief + "Approve & create assets".
- **Assets** — a loading card while building, else the tabbed Asset Pack (SEO/Landing · Email; market
  adds LinkedIn · Google Ads) + the Review (scores + flags) + Approve/Disapprove.
- **Publish** — the prepared email (Gmail/mailto/`.eml`) / the live page + LinkedIn post + ads, with a
  fake "Publish to LinkedIn / Google Ads" button (a human posts).

For the **sales** persona the same URL instead renders the CRM view: hand-off card, sequenced **Next
steps**, the **communication-history timeline**, contacts, engagement & UTM attribution, and sector
context. The "How this was generated" skill card is appended on **every** cockpit page (even while a
job runs).

---

## 13. `scripts/` — deterministic CLI tools

The "hands". No model calls — they exist so the demo-critical steps can't fail.

- **`fetch-work-intelligence.mjs`** `"<company>" [--no-live]` — populates Source 2 from the public
  Index API (`/api/companies/overview/<co>` + `/api/companies/jobs/<co>`, 20s timeout, cached). Renders
  the workforce task split (human/augmentable/automatable), the AI assessment, AI-impact by department
  (company vs industry Δpp), the top AI-exposed roles, and task-level rationales → `data/<slug>-work-intelligence.md`.
- **`lint-asset.mjs`** `<path> [--company …]` — the deterministic half of the review gate (ADR-0006).
  Five rules: banned hype words, "lagging"/scorecard tone, any literal `2026`, automate/augment/human
  `%`s that don't trace to Source 2, and unlabelled directional market hooks. Prints flags JSON.
- **`build-email.mjs`** `--company … [--to …] [--port …]` — thin wrapper over `lib/email.mjs`
  `buildEmail()`; **prepares** the `.eml` + compose links, never sends.
- **`learn.mjs`** `["<company>"]` — wrapper over `lib/learn.mjs` `runLearn()`; the cron/CLI form of the
  "Run learn" button.
- **`generate-base-image.mjs`** `--company … [--slug …] [--scope market] [--ref …] [--prompt …]` —
  drives the `higgsfield` CLI to make the base image **image-to-image** from the TechWolf style
  reference (`--image`), with **scope-specific prompts** (account vs market differ), downloads it to
  `output/.../<slug>-*-image-base.png`.
- **`composite-image.mjs`** `--company … [--slug …] [--scope market] --stat … [--sub …] [--eyebrow …]` —
  overlays the **exact stat** + eyebrow + source onto the base with `sharp`; if no base exists it draws
  an on-brand navy/teal fallback. Output: `account-image.png` / `market-image.png`.

Both image scripts take `--slug` because a market's **label** ("US Banking") differs from its **slug**
("banking").

---

## 14. `.claude/skills/` — the AI playbooks

Each skill is a `SKILL.md` (frontmatter + steps) the `claude` CLI executes. Four jobs × two scopes:

### Account scope
- **`analyse-account`** — resolves the company, runs `fetch-work-intelligence.mjs` (Source 2), reads
  Source 1, and writes `insight-brief.{md,json}` in the order Market(hook, directional) → Work(proof,
  cites + links the exact Index URL) → Skills(CTA). (ADR-0001, 0003)
- **`asset-account`** — from the brief writes `email.md`, `account-page.html`, `seo.json`; makes the
  image (Higgsfield base → composite); runs the lint + nuance review → `review.json`. Never writes
  `approved.json`. Uses **both** brand sources (voice + design system). (ADR-0006, 0007, 0009, 0002)
- **`publish-account`** — hard-checks `approved.json`, runs `build-email.mjs`, hands the prepared email
  to the human. Never sends. (ADR-0002)
- **`learn-account`** — reads events for the company, reports the activation signal + attribution,
  writes `learn-summary.md`. (the richer counterpart to `lib/learn.mjs`)

### Market scope (ADR-0010)
- **`analyse-market`** — reads the single Market Intelligence file, passes a reliability gate (sample
  sizes/dates, exclude partial 2026, flag thin signals), picks 4–6 publishable insights →
  `market-brief.{md,json}`. No Work Intelligence.
- **`asset-market`** — writes `landing-page.html`, `linkedin-post.md`, `seo.json`, `keywords.json`
  (Google Ads plan), makes the image, runs the review → `review.json`.
- **`publish-market`** — hard-checks `approved.json`; the page is already live; surfaces the LinkedIn
  post + image + ads for a human to post. Never posts.
- **`learn-market`** — reads market-scope events, ties the winning UTM back to the brief's insight,
  recommends what to make next → `learn-summary.md`.

---

## 15. The engagement-scoring model

We optimise for TechWolf's **Engagement Scoring V2**:
- **Signals** (implemented): `page_view` = **25**, `lets_talk` (the "Let's talk" contact form) = **120**.
- **Seniority multiplier** (implemented), captured at signup, applied per event:
  C-level/Founder **×2**, VP/Director **×1.5**, Manager **×1.25**, IC **×1**. An account is weighted by
  its most senior contact. So a C-level "Let's talk" = 240, an IC's = 120.
- **Bands:** Cold <50, **Warm 50–100 (= "engaged account")**, Strong >100 (hand to sales).
- **Decay** (model concept): ~1/3 per month — part of TechWolf's real HubSpot model; the local engine
  sums raw weighted scores and does not implement time decay.
- **Attribution (UTM):** `utm_source` = the channel (email / linkedin / google-ads); `utm_content` =
  the **traffic source** (which specific link). Set **once** at the email/post/ad link and inherited
  unchanged by the conversion, so the dashboard can credit what drove the click.

The dashboards (`dashboardBlock`) and the learn job surface all of this; the sales timeline shows the
points each touch contributed.

---

## 16. The data-in-image pipeline (Higgsfield)

A B2 hybrid (ADR-0007): a generative **base** + a locally composited **exact stat** (diffusion models
mangle text, so the precise number is overlaid by `sharp`).

```
brand/reference/techwolf-style.png   (the TechWolf "style seed", git-ignored)
        │  --image  (image-to-image)
        ▼
generate-base-image.mjs  ── higgsfield CLI ──▶  output/.../<slug>-*-image-base.png   (cached)
        │  (scope-specific prompt: account = data-infrastructure scene; market = aurora radar)
        ▼
composite-image.mjs (sharp)  ── overlays eyebrow + EXACT stat + source ──▶  account-image.png / market-image.png
        │  (if no base → draws an on-brand navy/teal fallback, so it never fails)
        ▼
shown on the landing page; embedded in the email (account) / surfaced for the LinkedIn post (market)
```

The base is **cached per slug** (first run calls Higgsfield; re-runs reuse it). Delete the
`*-image-base.png` to force a fresh generation. The same claim-discipline gate applies to the image's
stat.

---

## 17. Guardrails & governance (ADRs)

**Hard rules (also enforced by a global PreToolUse hook):**
- **Never send email** — the AI prepares; a human sends (ADR-0002).
- **Never post to LinkedIn / never auto-spend on ads** — prepared, human posts.
- **Every GitHub push needs explicit approval**; prod merges are admin-only.
- **Deleting DB rows / destructive ops need approval.**

**Human-in-the-loop gates:**
- The tone/claim **review** runs inside each `asset-*` skill: a deterministic linter
  (`lint-asset.mjs`) + a nuance reviewer → `review.json` (flags + scores + suggestions). The admin
  approves → `approved.json`, which `publish-*` **hard-checks**.
- **Directional discipline:** label thin samples and small gaps as directional; **never print "2026"**
  in published assets; market figures must trace to Source 1 (no inference); never present inferred
  AI-impact as scored Index output; the Work numbers (which *are* scored Index output) cite + link the
  Index.
- **Confidentiality:** the Market Intelligence Agent and its raw outputs are internal.

The ADRs (`docs/adr/0001`–`0010`) are the binding record; skills and code must conform and cite the
governing ADR. 0004/0005 are partly superseded by 0008 (the app now orchestrates the `claude` CLI).

---

## 18. How it all connects (data flow)

A single thread, from a click to a sales hand-off, naming the actual functions/files:

```
Prospect submits the webinar form
  → POST /subscribe → addSubscription() ........................ data/subscriptions.json (status: subscribed)
                    → runAnalyse() → spawn `claude -p` ......... analyse-account skill
                        → fetch-work-intelligence.mjs ......... data/<slug>-work-intelligence.md (+ cache)
                        → writes ............................... output/<slug>/insight-brief.{md,json}
                        → orchestrator on-exit ................. status.json: analysed

Operator (Marketing) opens /admin/accounts/<slug>  (reads brief + status.json)
  → POST …/create-assets → runAssets() → spawn `claude -p` .... asset-account skill
        → email.md, account-page.html, seo.json
        → generate-base-image.mjs → composite-image.mjs ....... account-image.png
        → lint-asset.mjs + reviewer ........................... review.json   (status: assets_ready)
  → POST …/approve → writes approved.json → buildEmail() ...... email.eml + Gmail/mailto  (status: published)

Operator opens "Open in Gmail" and sends (human action; ADR-0002)

Prospect opens /account/<slug>
  → appendEvent(page_view, weight=seniority) ................. data/events.jsonl  (+25 × weight)
  → clicks "Let's talk" → POST /lets-talk/<slug>
        → appendEvent(lets_talk) .............................. data/events.jsonl  (+120 × weight)
        → notifyConversion() → ensureAssigned() + notification  subscriptions.json (assignedTo) + bell

Operator (Sales) opens /admin/sales → the account
  → accountEngagement() reads events.jsonl ................... score, band, UTM attribution
  → communicationHistory() ................................... the touch timeline with points
  → salesNextSteps() → buildSalesIntro() ..................... pre-drafted intro email + LinkedIn + sector post
  → "Run learn" → runLearn() ................................. learn-summary.md (advice by channel) on the dashboard
```

Everything in between is a flat file: the app never holds session state in memory beyond the request;
the **files are the integration contract**, and the `claude` CLI is the only "compute" the app calls.

---

## 19. Extending the system & gotchas

**Add a new account:** register it on the webinar page (or `addSubscription`). The slug is
`slugify(company)`. You must provide `data/<slug>-market-intelligence.md` (Source 1); Source 2 is
fetched automatically. Analysis auto-fires.

**Add a new market:** drop `data/<sector>-market-intelligence.md`; it auto-registers (or add it to the
`SEED`/`addMarket` in `lib/markets.mjs`). Then click **Analyse** on the Market tab. Note the **label vs
slug**: a market's display label ("US Banking") can differ from its slug ("banking") — image scripts
and the orchestrator pass `--slug` to keep artifacts in `output/market/<slug>/`.

**Add a new asset type:** add a step + output file to the relevant `asset-*` SKILL.md, render it in the
cockpit's `tabset`, and (if it's a landing-page meta) read it in the landing route.

**Gotchas:**
- **`claude` 401** → the headless CLI's token lapsed; fix with `claude setup-token` + `.env` (§7).
- **`.env.txt`** → Windows hides the extension; the file must be exactly `.env`.
- **Higgsfield auth** → `higgsfield auth login`; if a base can't be generated the composite falls back
  to a designed background, so nothing breaks.
- **Restart the server** after code changes (CSS only needs a hard refresh).
- **Runtime state is git-ignored** (`subscriptions.json`, `events.jsonl`, `markets.json`,
  `notifications*`, `status.json`, `approved.json`, image bases, `.env`). "Clean slate" wipes accounts
  + assets + events for a fresh demo.

---

*Generated as a reference companion to `CLAUDE.md`, `CONTEXT.md`, `PRD.md`, `docs/WALKTHROUGH.md`, and
`docs/adr/`. When the code and this doc disagree, the code wins — update this file.*
