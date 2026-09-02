# CLAUDE.md — techwolf (Account Insight Engine)

Project folder: **`techwolf/`**. Project memory for Claude Code. Read this first, every session.

## What we're building
A local, repeatable engine that turns TechWolf's intelligence data for one target account into a complete, on-brand marketing **asset pack**, to manufacture engaged accounts and feed sales. This is a marketing growth prototype for a Growth Marketeer case at TechWolf (Ghent enterprise AI; "the data layer for the AI era of work").

v1 is local, from scratch, no Google Cloud. **The engine is implemented and runs** (`npm start` → `http://localhost:3000`). **Two scopes, both built:** **account** (1:1) and **market** (1:many).
- **Account sources:** **Market Intelligence** = a manual file `/data/<company>-market-intelligence.md`; **Work Intelligence** = fetched at run time by `analyse-account` from the public Work Intelligence Index **JSON API** into `/data/<company>-work-intelligence.md` (ADR-0003).
- **Market source:** a manual Market Intelligence file only, `/data/<sector>-market-intelligence.md` (e.g. `banking-`) — **no Work Intelligence**.
Hero account = **Bank of America**; hero market = **US Banking**. See `PRD.md` for scope, `CONTEXT.md` for language, `docs/adr/` for decisions, `docs/WALKTHROUGH.md` for the deep dive.

> **Architecture is decided AND implemented.** `CONTEXT.md` (the canonical language) and `docs/adr/` (the binding decisions, 0001–0010) govern the build — read them with this file. Skills and code MUST conform to the ADRs; cite the governing ADR in each skill. The app orchestrates the skills via the local `claude` CLI (ADR-0008).

## The mission: combine the three layers
TechWolf's USP is three intelligence layers in one data layer. Every asset must tell the story across all three, framed around the **AI-transformation-readiness** use case:
1. **Market Intelligence** (from the Agent, internal tool over public vacancy data): where the market is going and how this company compares. The hook.
2. **Work Intelligence** (the public per-company Work Intelligence Index): what AI does to this company's work (automate / augment / boost). The proof and the landing page.
3. **Skills Intelligence** (customer-only, needs internal data): what the workforce actually has vs needs. This is invisible from public data, so it is the **reason to talk** — the call to action.

Sequence: market is moving → here's what AI does to your roles → but do you know what skills your people actually have? → let's talk.

## How assets must work
- Combine the three layers (market → AI-impact → skills gap).
- End on ONE clear next action that earns an engagement-score signal (book a call / talk-to-us / register for a webinar / download the gated report).
- Be specific and quantified; lead with evidence.

## Engagement score is the target (TechWolf's own model, in HubSpot)
We optimise for TechWolf's Engagement Scoring V2. High-value signals: the **"Let's talk" / "Talk to us" contact-form submission (120, the main CTA and biggest current signal)**, `/talk-to-us` page visit (25/page), webinar register+attend (30+30), content download (25), senior LinkedIn engagement. (There is no self-serve product demo; the 120 "demo request" is the contact form.) **Seniority multiplier (implemented):** captured at webinar signup and applied to each event's score — C-level/Founder ×2, VP/Director ×1.5, Manager ×1.25, IC ×1 (an account is weighted by its most senior contact). Decay ~1/3 per month. Bands: Cold <50, Warm 50-100 (= "engaged account"), Strong >100. So: target senior personas, drive toward high-value actions, keep cadence. The admin **dashboard** (folded into each tab, scope-filtered) surfaces this from `data/events.jsonl`: two stat rows — **Cold/Warm/Strong** counts, then **page views / conversions / conversion-rate** — per-lead **score + band**, a **by-channel** breakdown (`utm_source`) with a filter, and the `learn-*` **advice-by-channel** (SEO · email/LinkedIn/Google Ads) inline.

## Personas & sales hand-off (demo, implemented)
An always-visible bottom-right switcher toggles three viewpoints (cookie-based): **Lead** (sees only the webinar + public landing pages; `/admin/*` is blocked), **Marketing admin** (the full two-tab admin), **Sales admin** (`/admin/sales` workspace). On a "Let's talk" conversion the account is auto-assigned to an AE (`lib/sales.mjs`, deterministic) and a **notification** pings the header bell. The Sales account view is a CRM (shown **only** in the sales persona, not marketing): **contacts** (an account can have several — name, seniority, job description), **communication-history timeline** (each touch tagged with its points — page view +25, "Let's talk" +120; signup/email are touches that don't score), **sector context** (clickable through to the matching market), and a sequenced **Next steps** play (pre-drafted intro email → add on LinkedIn → post the sector LinkedIn read). The webinar form captures first/last name, sector, seniority, and job description. The "how this was generated — the `<skill>`" card is always shown on every cockpit page (even while a job runs) for live walk-throughs.

## Voice, tone, and design system
Every piece of content must use **both** brand sources together — voice for the words, the design system for the look:
- **Voice:** `/brand/voice.md` in full. Core rules: confident, evidence-led, plain, human-centric, quietly anti-hype. Quantify. Name the method (Stanford Human Agency Scale). Never fear-monger. To a prospect, never "you're lagging" — helpful curiosity, not a scorecard.
- **Design system:** `/brand/design-system/` (imported from Claude Design). Read `project/SKILL.md` then `project/readme.md`; link `project/styles.css` (it `@import`s every token + webfonts) and use the tokens in `project/tokens/` (colors, typography, spacing, effects) and the primitives/components in `project/components/` + `project/ui_kits/website/`. Brand in one breath: deep navy-black canvases, cool aurora gradients (teal→mint→periwinkle), crisp white General Sans display type, the signature teal-mint accent `#16D8B0`, the `TECHW●LF` wordmark, fully-rounded label+value pills.

**Both files are mandatory inputs when producing:** (a) the **website**, (b) **custom landing pages** for potential leads (account pages), and (c) **emails** to potential leads. Voice governs copy; the design system governs colour, type, spacing, components, and assets. Never ship visual content that uses one without the other.

## Guardrails (hard rules)
- **Human-in-the-loop gate:** nothing publishes until a human approves. The tone/claim review is inside the `asset-*` skills — a deterministic linter (`scripts/lint-asset.mjs`) + an in-session reviewer → `review.json`; the admin approves, writing `approved.json` which `publish-*` hard-checks (ADR-0006).
- **Directional discipline:** label thin-sample and single-digit-pp gaps as directional; exclude partial 2026 (don't print "2026" in published assets); Market figures must trace to the Source-1 file (no inference); never present inferred AI-impact as a scored Index output.
- **Work Intelligence = the public Index JSON API, one company on demand** (ADR-0003): `analyse-account` calls only the requested company's endpoints (never enumerates the catalog) and caches so a live run can't fail. These automate/augment/human numbers ARE scored Index output — cite + link to the Index (`work-intelligence.demo.techwolf.ai/onboarding?company=<Company>&step=1`).
- **Confidentiality:** the Market Intelligence Agent and its raw outputs are internal; never expose them in a public artifact without confirmation.
- **The engine drafts; a human sends/posts.** Email is **prepared** (`.eml` + compose link) and a human presses send (ADR-0002, hook-enforced — the AI never sends email). The LinkedIn post is **prepared** and a human posts it (no LinkedIn API). No automated DMs.

## ICP (who this is for)
Organisations with 30k+ employees, already a customer of SAP SuccessFactors or Workday, "data savvy." ~700 named accounts (US + EMEA). Buying group: CHRO and -1/-2, CLO, people-analytics leaders, Chief AI/Transformation Officers.

## Brand facts (stay accurate)
Skill Engine™ (registered trademark). Stanford Human Agency Scale (automatable / augmentable / human). ISO 42001 certified. Lives inside Workday, SAP SuccessFactors, Visier (ServiceNow joining). Customers: HSBC, Ericsson, Workday, Atlas Copco, GSK, Booking.com, KLM, T-Mobile, Manulife, IQVIA, KBC, Telenet, Synopsys, Genesys, Takeaway, PayPal.

## Working method
- Explore -> propose -> get approval -> generate -> review. Don't jump to code.
- Capabilities are skills in `.claude/skills/`, **four jobs × two scopes, all built**:
  - **account** (1:1): `analyse-account` (Market file + Work Intelligence API → `insight-brief`) · `asset-account` (nurture **email** + branded **account landing page** + **data-in-image**, UTM-tagged) · `publish-account` (prepare email; human sends) · `learn-account`.
  - **market** (1:many): `analyse-market` (Market file only → `market-brief` of publishable insights) · `asset-market` (branded **sector landing page** + **LinkedIn post** + **data-in-image**) · `publish-market` (page live + prepare LinkedIn post; human posts) · `learn-market`.
  The tone/claim review is built into each `asset-*` skill. The data-in-image is **Higgsfield image-to-image** from the TechWolf style reference (`brand/reference/techwolf-style.png`, git-ignored) — `scripts/generate-base-image.mjs` (scope-specific prompts, so account vs market produce **different compositions**) makes the base, then `scripts/composite-image.mjs` overlays the exact stat locally (ADR-0007). The base is cached per slug (first run calls Higgsfield; re-runs reuse it; delete the `*-image-base.png` to force a fresh one). Both scripts take `--slug` because a market's label (`US Banking`) differs from its slug (`banking`). Skills are usually invoked **headlessly by the app via the local `claude` CLI** (ADR-0008).
  - **Asset pack also emits** (per scope): `seo.json` (meta tags injected into the landing-page `<head>` + shown on the Assets→SEO tab); market additionally emits `keywords.json` (a Google Ads keyword plan: campaign → ad groups → keywords + a responsive ad). `review.json` carries dimension **scores + suggestions** (tone / SEO-GEO / channel), not just lint flags.
  - **Admin cockpit** is a navigable 3-phase model named after the skills — **Analysis → Assets → Publish** (analysing/building are loading states, not steps). The Assets review is **tabbed**: account = SEO/Landing + Email; market = SEO/Landing + LinkedIn + Google Ads. Publish prepares email (account) / LinkedIn post + Google Ads (market).
- **Triggers:** a **webinar signup** (public page) creates a subscription and auto-fires `analyse-account` (ADR-0009); the **Market tab's "Analyse"** button fires `analyse-market`. Admin approves the brief → assets build → admin approves assets → publish. `learn-*` is a manual dashboard button (a daily cron is the later automation).
- Human-in-the-loop now; we automate more over the 90-day arc, but the gate on public/high-stakes outputs stays.

## File map (implemented; see `docs/adr/` + `docs/WALKTHROUGH.md`)
```
/CLAUDE.md            this file — project memory
/CONTEXT.md           glossary — the canonical language (read with this file)
/docs/adr/            binding decisions (0001–0010);  /docs/WALKTHROUGH.md = deep dive;  /docs/CODEBASE.md = full codebase guide
/PRD.md               product spec
/.env*                .env = local secrets (git-ignored: CLAUDE_CODE_OAUTH_TOKEN); .env.example = template
/brand/voice.md       voice spec   /brand/design-system/  visual system (pair BOTH for all content)   /brand/reference/  Higgsfield style-seed image (git-ignored)
/data/                Source-1 market files (account + sector) + Source-2 work files + cache/ + events.jsonl* + subscriptions.json* + markets.json* + notifications.jsonl*
/lib/                 paths · store (events + seniority weights) · subscriptions (contacts) · markets · orchestrator (spawns the claude CLI) · email · learn · sales (AE assignment + notifications)
/scripts/             fetch-work-intelligence · lint-asset · build-email · learn · composite-image · generate-base-image
/.claude/skills/      analyse/asset/publish/learn — for BOTH account and market scopes
/interface/           Node/Express app: 3-persona switcher + webinar signup + two-tab admin (/admin/accounts, /admin/market) + sales workspace (/admin/sales) + notifications + landing pages (/account/<slug>, /market/<slug>) + per-scope dashboards
/templates/           email · account-page · sector-landing-page · linkedin-post · image-brief
/output/<account>/    account pack: insight-brief.{md,json}, email.md/.eml, account-page.html, account-image.png, seo.json, review.json, approved.json*, status.json*
/output/market/<slug>/ market pack: market-brief.{md,json}, landing-page.html, linkedin-post.md, market-image.png, seo.json, keywords.json, review.json, approved.json*, status.json*
```
`* = runtime state, git-ignored.` Image base PNGs are git-ignored (regenerable via `generate-base-image`).

## The case presentation (the slide deck)
The pitch deck for the case lives in a **separate sibling folder, not in this repo**: `../techwolf-presentation/` (i.e. `C:\Users\ThomasCortebeeck\techwolf-presentation\`). It is its own git repo.
- **It is an HTML deck, not PowerPoint.** Single self-contained file `index.html` driven by `deck-stage.js` (a slide engine with fullscreen, arrow-key nav, speaker notes in a `#speaker-notes` JSON block, and built-in PDF export). On-brand via the imported design-system tokens in `_ds/`. Screenshots in `assets/` (`demo-1.png`, `demo-2.png` on the BoA slide).
- **Iterate here in Claude Code** (edit `index.html`), present from the browser, export to PDF for the 24h-before send. Serve locally: `cd ../techwolf-presentation && python -m http.server 4321` → `http://localhost:4321/`. Do **not** rebuild as `.pptx` unless explicitly asked (lossy).
- **Current state: 10 slides** — 1 Title · 2 Opportunity & 2026 challenge (engaged-lead def) · 3 One connected system (3 layers + engine + PESO + learn) · 4 Asset sequence (channels by phase) · 5 The 4 C's · 6 Skills matrix (4 jobs × 2 scopes) · 7 BoA insight + live-demo screenshots + GitHub link · 8 How it's built (method + Brain-vs-Hands + track record) · 9 The 90-day plan (Prove/Expand/Automate + owned-first channel ladder + Beyond-90) · 10 Vision (brief-checked + build-it CTA).
- **Hard copy rule (enforced): never use em/en dashes ("—"/"–") as separators** in deck copy. Rewrite with commas/periods/colons. Keep every claim traceable to the case, the project, or a cited source (no invented stats/charts).
- Meeting: ~75-min working session with Reinhard De Milt (VP Marketing) + Julius Schelstraete / Amaury Hellebuyck (RevOps); audience values judgment, AI-in-practice, and a collaborative (not pitch) tone.

## v1 constraints / how to run
Local only. No GCP. Needs the local **`claude` CLI** (the app orchestrates skills through it, ADR-0008) and a **Higgsfield** account for the image (`higgsfield auth login`; ADR-0007). **Auth (important):** the desktop app's OAuth token rotates and isn't written to disk, so a headless `claude -p` run uses a stale token and fails with **401** (the cockpit shows this). Fix once with a **long-lived token**: run `claude setup-token`, put it in a git-ignored **`.env`** at the repo root as `CLAUDE_CODE_OAUTH_TOKEN=…` (the server loads `.env` at startup and the spawned `claude` inherits it; see `.env.example`). On Windows, beware Notepad saving `.env` as `.env.txt`. `npm start` → `http://localhost:3000`; **restart after code changes**. New account = webinar signup; new market = drop a `<sector>-market-intelligence.md` in `/data/`. Speed: AI steps run on `sonnet` (~3 min analyse / ~2–3 min assets); `CLAUDE_MODEL=haiku` for faster demos.
