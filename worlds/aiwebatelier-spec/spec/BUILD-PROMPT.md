# Build Prompt — AI Web Atelier

> **What this document is.** A self-contained build prompt to hand to a fresh Claude Code session in an empty repo. It supersedes all previous drafts. Operator: Thomas Cortebeeck, Antwerp, Windows 11. Generation engine: **Claude Code authenticated via Claude Max plan** (no API key in the spine).
>
> **How to use it.** Open Claude Code in an empty `C:\Users\ThomasCortebeeck\aiwebatelier\` directory and paste this entire document as the first message. Claude Code will execute the Build Order section week by week, pausing for human review at the gates called out in the spec.

---

## 0. Pre-flight — Windows host setup (do BEFORE Week 1)

These items must be resolved before any `pnpm install` runs. Verified on Thomas's machine 2026-05-07; status flags reflect that audit.

### 0.1 Long path support — REQUIRED, currently disabled

PowerShell as administrator:

```powershell
New-ItemProperty -Path "HKLM:\SYSTEM\CurrentControlSet\Control\FileSystem" `
  -Name "LongPathsEnabled" -Value 1 -PropertyType DWORD -Force
```

Then reboot (or sign out / sign in). Without this, `pnpm install` in a monorepo will fail with `ENAMETOOLONG` on deeply nested dependencies.

### 0.2 Developer mode — REQUIRED, currently disabled

Settings → Privacy & security → For developers → toggle **Developer Mode** on. Allows pnpm to create symlinks without elevation, which it needs constantly.

### 0.3 Install pnpm via Corepack — currently missing, Corepack present

```powershell
corepack enable
corepack prepare pnpm@latest --activate
pnpm --version  # should print 9.x or higher
```

### 0.3a PowerShell execution policy — required for npm/pnpm/Wrangler scripts

Per-user, non-elevated:

```powershell
Set-ExecutionPolicy RemoteSigned -Scope CurrentUser
```

Without this, npm/pnpm/Wrangler `.ps1` shims are blocked.

### 0.3b Windows Defender exclusion — performance fix

Real-time scanning of `node_modules` during `pnpm install` is a measurable slowdown on Windows. Add the project root as an exclusion:

```powershell
Add-MpPreference -ExclusionPath "C:\Users\ThomasCortebeeck\aiwebatelier"
```

(Requires admin.) Skip if your IT policy disallows; the spine still works, just slower.

### 0.4 Visual Studio Build Tools — defer, install reactively

Currently absent. Install only if a native module install fails (`better-sqlite3`, `sharp`, etc. all ship Windows prebuilds for Node 24, so this is usually unneeded). When needed, install Build Tools 2022 with the **Desktop development with C++** workload.

### 0.5 Already verified ready

- Node v24.13.0, npm 11.6.2, git 2.54, Python 3.12.10
- Claude Code CLI 2.1.132, VS Code, firebase-tools
- 125 GB free, 31.7 GB RAM, 8 logical cores

### 0.6 External accounts to provision before Week 1

- **Google Workspace** for `aiwebatelier.com` — provision the domain, add the Workspace user `thomas@aiwebatelier.com`, configure SPF / DKIM / DMARC. DNS propagation can take 24–48h, so do this first.
- **Cloudflare account** — free tier, separate from any existing account if cleanly possible. Generate one API token scoped to **Pages: Edit** + **Account: Read** + **Zone: DNS Edit** (the last is for post-spine custom-domain attach).
- **Google Maps Platform** — enable Places API (Text Search + Place Details), generate API key, add domain restriction to `localhost` for spine.
- **Domain `aiwebatelier.com`** — already on Cloudflare DNS or transfer there. Two `A`/`CNAME` records: `aiwebatelier.com` → Cloudflare Pages site for the agency homepage; `admin.aiwebatelier.com` → CNAME placeholder for now (admin runs on `localhost:3000` during spine, deploy target later).

---

## 1. Context

You are building the **spine** (end-to-end pipeline with real implementations of every step) of an AI-driven platform that:

1. Discovers Belgian small/medium businesses with no website or visibly outdated websites
2. Researches each lead's branding, contact info, and a relevant local competitor
3. Generates a **fully custom Astro website per lead** (no shared block library, no fixed templates) — each site is a fresh codebase tailored to industry, brand, and (where applicable) the structure and copy of the existing site
4. Deploys the generated site to a temporary preview URL on Cloudflare Pages
5. Surfaces the lead in an admin panel for human review, edit-by-prompt, and outreach via personalized Dutch Gmail
6. Stores everything so accepted leads can later be migrated to a permanent custom domain

The product is operated by a single admin (Thomas, AI engineer at Streamz, based in Antwerp). v1 is Dutch only.

---

## 2. Brand & domain

| | |
|---|---|
| **Brand name** | AI Web Atelier |
| **Primary domain** | `aiwebatelier.com` |
| **Tagline (Dutch)** | *Vakwerk websites, gebouwd met AI* |
| **Positioning** | AI-powered, design-conscious, Antwerp-rooted. Every brand touchpoint should feel crafted, warm, and considered — not chrome-and-neon AI-tech. |
| **Visual direction (agency homepage only)** | Warm neutrals (cream, off-white, deep ink, single muted accent). Serif headline pairing (Fraunces or Cormorant) + clean sans body (Inter or Geist). Natural-light photography. Generous whitespace. |
| **Public homepage URL** | `https://aiwebatelier.com` |
| **Admin panel URL** | `https://admin.aiwebatelier.com` (subdomain split for security; `Disallow: /` in robots.txt; not linked from the public site) |
| **Outreach sender** | `thomas@aiwebatelier.com` (Google Workspace, SPF/DKIM/DMARC) |
| **Generated client sites** | Cloudflare-assigned `*.pages.dev` URLs during preview phase. Custom-domain attachment is a post-spine spec. |

---

## 3. Operating model — local-first with Max plan

This is the architectural pivot from earlier drafts. Read carefully.

### 3.1 Where things run

| Layer | Where it runs |
|---|---|
| Admin panel UI + backend | Locally on Thomas's PC (Next.js on `localhost:3000`) |
| Database | Local SQLite file (`./data/atelier.db`) |
| Asset storage | Local filesystem (`./data/assets/<lead-id>/`); mirrored to Cloudflare R2 only when client accepts |
| Research scrapers (Playwright) | Locally |
| Generation engine | **Claude Code CLI authenticated via Claude Max plan** (no `ANTHROPIC_API_KEY`) |
| Job queue | In-process Node queue with status persisted to SQLite (`pipeline_jobs` table). No Redis, no BullMQ. |
| Scheduling | `node-cron` running inside the long-lived admin process (cross-platform; avoids Task Scheduler XML on Windows) |
| Cloudflare Pages deployment | Cloudflare API via Wrangler (called from local) |
| Gmail outreach | Gmail API (called from local) |
| Google Maps Places API | Called from local |

### 3.2 Why local-first for the spine — and an honest cost note

**Cost is roughly €106/month all-in** (Max plan ~€100 + Workspace €6). This is **5× the originally-floated €26/mo** that assumed Pro. That's a deliberate tradeoff, not a wash:

- **Pro is ambiguous about non-interactive / scripted use.** Anthropic's TOS-adjacent guidance leans toward "Pro is for personal interactive use." Spawning `claude` as a subprocess from a Node worker on a cron schedule is automation, and operators have reported account-level friction at Pro tier for this pattern.
- **Max is the right tier for sustained Claude Code workloads** including subprocess invocation from app code. The price difference buys legitimacy and substantially higher limits.
- **Cloud-deployed with API generation** would cost roughly the same (~€100/mo at this volume) but with full GCP operational complexity. Local-first at Max gives you the same monthly bill, less ops, and the TOS clarity.

So local-first vs cloud is *not* about saving money anymore — it's about deferring infrastructure complexity until the workflow is proven. Be honest with yourself about that.

Other reasons local-first still wins for the spine:

- **Simplicity**: no Cloud Run, Cloud Tasks, Firestore, Cloud SQL, Cloud Storage. Spine ships in 4 weeks, not 6+.
- **Validation-stage appropriate**: spine's job is to prove the workflow generates send-worthy sites. Until that's proven, infrastructure investment is premature.
- **Throttle: ≤ 5 generations/day during spine.** Run `claude /status` daily.

### 3.3 Constraints to acknowledge

- **PC must be on** during cron windows (recommended: 06:00–22:00). If the laptop sleeps, jobs queue and run on next wake. The in-process scheduler tolerates this (catches up missed runs at start).
- **Single point of failure**: laptop dies → operations halt. Acceptable for spine. SQLite + assets get nightly backed up (see §15.7).
- **Max plan usage is shared** with Thomas's normal Claude.ai use. Heavy generation days could approach limits. Mitigation: monitor with `claude /status`, throttle to 5 generations/day max during spine.

### 3.4 Migration path to cloud (NOT in spine)

Migrate the worker to a cloud VM and consider full cloud architecture when:

- More than ~50 active client sites under management
- Generating more than ~5 sites/day consistently
- Hitting Max plan limits more than once a week
- Operating from multiple machines

The migration is a one-day job: SQLite → managed Postgres, worker → VM, set `ANTHROPIC_API_KEY` and switch generation calls to API. Admin panel can stay local or move to Vercel free tier.

---

## 4. Tech stack (locked)

| Layer | Technology |
|---|---|
| Generated client sites | Astro 5+ (static-first; islands available for future interactivity) |
| Client site hosting | Cloudflare Pages, free tier |
| Future client backends (post-acceptance, **not in spine**) | Cloudflare Workers + D1 |
| Admin panel | Next.js 15 (App Router) + TypeScript + Tailwind + shadcn/ui + Drizzle ORM. Runs on `localhost:3000`. |
| Public agency homepage | Astro 5+, deployed to Cloudflare Pages at `aiwebatelier.com` |
| Local database | SQLite via Drizzle ORM (`better-sqlite3` driver, **WAL mode required**) |
| Job queue | In-process queue, status in SQLite |
| Scheduling | `node-cron` inside the long-lived admin process |
| Web scraping | Playwright (Chromium) |
| Business discovery | Google Maps Places API (Text Search + Place Details) |
| Authentication (admin) | Auth.js v5 (formerly NextAuth.js) — credentials provider, single admin email allowlist via env |
| AI — text/code generation | Claude Code CLI (`@anthropic-ai/claude-code`) authenticated via Claude **Max** plan |
| AI — image generation (sparingly) | Local Stable Diffusion via Stability Matrix OR Unsplash API for stock |
| Email | Gmail API + Google Workspace `thomas@aiwebatelier.com` |
| Asset storage | Local filesystem (`./data/assets/<lead-id>/`); migrate to Cloudflare R2 on client accept |
| DNS / domain (post-acceptance, **not in spine**) | Cloudflare DNS |

**No GCP for spine.** No Cloud Run, no Cloud Tasks, no Firestore, no Cloud SQL, no Cloud Storage. Add when migrating to cloud.

---

## 5. Repository layout

Single monorepo, pnpm workspaces:

```
/aiwebatelier
  /apps
    /admin                    ← Next.js admin panel (admin.aiwebatelier.com / localhost:3000)
    /agency-site              ← Astro public homepage (deploys to aiwebatelier.com)
  /packages
    /shared                   ← Shared TypeScript types + utilities
    /db                       ← Drizzle schema + migrations
  /skills
    /atelier-design-system    ← Phase 0 deliverable: technical guardrails
    /industry-style-guides    ← 10 industry-specific design briefs
    /website-factory          ← Pipeline orchestration skill
  /generated-sites            ← One folder per lead; gitignored, INCLUDED in nightly rclone backup
    /<lead-slug>/             ← Standalone Astro project: own package.json, own node_modules, NOT a workspace member
  /scripts
    /cron/
      run-discovery.ts        ← Cron 06:00 — find new leads
      run-research.ts         ← Cron 07:00 — research discovered leads
      poll-replies.ts         ← Cron */30min during work hours — Gmail replies
    /generate-site.ts         ← Spawned by admin panel on Approve & Generate
    /edit-site.ts             ← Spawned by admin panel on edit-by-prompt
    /deploy-site.ts           ← Cloudflare Pages deployment helper
    /teardown-declined.ts     ← Bulk-delete Cloudflare projects for declined leads
  /data                       ← gitignored
    /atelier.db               ← SQLite database (WAL mode)
    /atelier.db-wal           ← SQLite WAL file
    /atelier.db-shm           ← SQLite shared-memory file
    /backups/                 ← Nightly .backup snapshots
    /assets/                  ← Scraped + generated assets
  /logs                       ← gitignored; rotating logs per pipeline step (winston, daily rotation, 14-day retention)
  /infra
    /cloudflare               ← Pages config + API token rotation runbook (rotate every 90 days)
  OPERATING.md                ← Runbook: how to handle vacation, PC-off windows, pause cron, set Gmail vacation responder, resume safely
  .gitignore                  ← Includes /data, /generated-sites, /logs, .env*
  pnpm-workspace.yaml         ← Members: apps/*, packages/* ONLY. Generated sites are NOT workspace members.
  package.json
```

**Generated-sites isolation policy (decided)**: each `/generated-sites/<slug>/` is a fully standalone Astro project with its own `package.json` and `node_modules`. It is NOT a pnpm workspace member. Reasons: (a) when the Atelier system bumps Astro version, in-flight client sites don't break; (b) per-site teardown on `declined` is one `rm -rf`, no workspace cleanup; (c) reasoning about a single site's deps is local. Disk cost ~50 MB/site uncompressed, much less with pnpm's content-addressed global store deduplicating. This decision drives §11.3 install command.

**Long-path note**: keep monorepo at `C:\Users\ThomasCortebeeck\aiwebatelier\` (not buried under nested folders) to leave headroom under the 32k Windows path limit even with long-path support enabled.

---

## 6. Phase 0 — Atelier Design System (build BEFORE the generation pipeline)

The constraint that makes Model C (per-site custom generation) viable. Without it, sites generated on different days drift in subtle ways. With it, every generated site honors the same technical and aesthetic foundations while being structurally unique.

**Lives at**: `/skills/atelier-design-system/`

### 6.1 Five deliverables

#### 6.1.1 `SYSTEM.md` — technical guardrails only

This document does NOT dictate component shapes (no "buttons are 8px radius with 16px padding"). Component design is per-site, per-industry. SYSTEM.md only covers what must be consistent across every generated site for technical/quality reasons:

- **Spacing scale**: 4px base, defined values 4/8/12/16/24/32/48/64/96/128/192. No values outside this scale, ever.
- **Type scale**: 1.250 ratio, named tokens xs/sm/base/lg/xl/2xl/3xl/4xl/5xl. Font choices are per-industry; the scale is not.
- **Layout primitives**: max content width 1280px, breakpoints 640/768/1024/1280, 12-col grid with 24px gutters.
- **Motion language**: default easing `cubic-bezier(0.4, 0, 0.2, 1)`; durations micro/standard/hero (150/300/600ms). No bouncy springs. No parallax beyond 20% offset.
- **Accessibility baseline**: WCAG AA minimum, contrast ratios validated, focus rings always visible, all interactive elements keyboard-accessible, semantic HTML required, alt text on every image.
- **Performance baseline**: Lighthouse Performance ≥ 90 on mobile, LCP < 2.5s, CLS < 0.1, TBT < 200ms. Hard requirement before deploy.
- **Responsive baseline**: every site renders correctly at 320/375/768/1024/1440 widths. Hard requirement before deploy.
- **SEO baseline**: every page has unique title + meta description + OG tags + valid sitemap + valid robots.txt + structured data (LocalBusiness schema for client sites).
- **Brand-token override system**: documented mechanism for per-tenant brand colors via CSS custom properties at `:root` (e.g. `--brand-primary`, `--brand-accent`).

#### 6.1.2 `tokens.css` — runtime contract

The mandatory tokens (spacing, type scale, motion, breakpoints) as CSS custom properties. Every generated site imports this file. Brand-color tokens are declared as variables here but assigned per-site at generation time.

#### 6.1.3 `industry-style-guides/` — 10 industry-specific design briefs

Replaces the old block library. Each guide is a Markdown document Claude Code reads when generating a site for that industry. Spine target — these 10 industries:

1. `bakery-restaurant.md` — bakeries, restaurants, cafes, food artisans
2. `trades-construction.md` — plumbers, electricians, roofers, contractors
3. `professional-services.md` — accountants, lawyers, financial advisors, notaries
4. `health-wellness.md` — dentists, physiotherapists, psychologists, clinics
5. `beauty-personal-care.md` — hairdressers, salons, barbershops, spas
6. `retail-boutique.md` — clothing stores, gift shops, specialty retail
7. `fitness-sport.md` — gyms, yoga studios, personal trainers, sport clubs
8. `automotive.md` — garages, car dealers, tire shops, detailers
9. `real-estate-property.md` — real estate agents, property managers, syndic offices
10. `creative-services.md` — photographers, designers, freelance creatives

Each guide contains, for that industry:

- **Aesthetic conventions**: typography pairings that work, color tendencies, photography style, layout patterns common in well-designed sites in this vertical
- **Tone of voice in Dutch**: formal/informal register, sentence rhythm, vocabulary choices, what to avoid
- **Page structure patterns**: typical page set (e.g. trades = services/about/contact/quote-form; restaurants = menu/about/reservations/contact)
- **Section patterns**: which sections appear on which pages, what they typically contain
- **CTA conventions**: what action the site is driving toward (booking, quote, call, walk-in, online order, etc.)
- **Trust signals**: what builds credibility in this vertical (certifications, years in business, testimonials, photo galleries of work, before/after)
- **Imagery guidance**: kinds of imagery that work (e.g. trades = action shots of work in progress, not stock photos of smiling workers)
- **3 reference URLs**: real-world examples of well-designed sites in this vertical
- **Negative examples**: common patterns that look templated/cheap, with explanation

**Industry classification fallback**: when Claude returns an industry that doesn't match any of the 10 filenames (e.g. "food-service" instead of "bakery-restaurant"), the resolver maps to the closest match using a keyword table maintained in `industry-style-guides/SKILL.md`. Unmatched leads default to `professional-services.md` and surface in the approval queue with a "needs manual industry" badge for Thomas to override before approving.

#### 6.1.4 `reference-sites/` — 3 fully-built reference sites

Built by Claude Code (with Thomas reviewing) BEFORE any lead generation begins. Each is a complete Astro project that demonstrates what "good" looks like for that industry under the Atelier design system.

Choose 3 different industries to maximize coverage diversity:

- A bakery site (warm, imagery-driven, reservation/menu focus)
- A plumber site (clear, trust-driven, quote-form focus)
- A boutique retail site (editorial, gallery-driven, location/hours focus)

These reference sites get committed to the repo and pointed to from the industry guides and `generation-prompt.md` as exemplars. Built using fictional Belgian businesses to avoid impersonation.

#### 6.1.5 `generation-prompt.md` + `quality-checks.ts`

The constraint pack that runs every time Claude Code generates a site.

**Generation prompt** covers:
- How to read the lead's research data
- Which industry guide to load (with fallback rules)
- How to handle replication mode (existing site) vs greenfield mode (no site)
- How to honor `tokens.css`
- How to use the reference sites as inspiration without copying
- Output requirement: a complete Astro project in the working directory with a valid build

**`EDIT_MODE.md` companion** — separate from `generation-prompt.md`, loaded by the edit-by-prompt pipeline (§11.5). Strict scope discipline: "modify only the files necessary for the requested change; do not refactor unrelated code; do not bump dependencies; do not reformat untouched files; preserve existing comments and structure." This file is the only thing that prevents Claude Code from "tidying up while it's there" during edits.

**Quality checks** are split across two stages:

*Pre-deploy (gate, runs after `astro build` against the local `astro preview` server):* implemented in `quality-checks.ts` using the `lighthouse` npm package + Playwright. Hard fail if any check fails.
- **Local Lighthouse** (`lighthouse` npm package, headless Chromium via Playwright): Performance ≥ 90, Accessibility ≥ 95, SEO ≥ 95, Best Practices ≥ 90 (mobile profile)
- All breakpoints render without overflow (Playwright screenshot tests at 320/375/768/1024/1440)
- All images have alt text (HTML parse)
- All links have href and accessible name
- Build succeeded with no warnings
- All token values used exist in `tokens.css`
- `<meta name="robots" content="noindex,nofollow">` present in `<head>` of every page when `SITE_STATUS !== 'accepted'`

*Post-deploy (final scoring, stored on the `generated_sites` row):* PageSpeed Insights API run against the live `*.pages.dev` URL after deploy completes. PSI scores reflect real-world CDN behavior; local Lighthouse reflects code quality. Both are useful; only the local check is a deploy gate.

**`noindex` implementation** uses a build-time env var: the deployer sets `SITE_STATUS=preview` (default) or `SITE_STATUS=accepted` (post-acceptance) before invoking `astro build`. The Astro layout reads `import.meta.env.SITE_STATUS` and conditionally emits the `noindex` meta tag. Acceptance triggers a rebuild without the env var. Cleaner than DOM-mutation post-deploy, simpler than runtime checks.

A site that fails any check goes back to Claude Code with the failure as feedback for ONE regeneration pass. **Second failure** → status `generation_failed`, surfaces in admin Sites tab with: failure reasons inline, "Open in VS Code" button to inspect/fix manually, "Retry generation" button (counts as a new attempt), "Mark as manual" button to skip checks once Thomas has hand-fixed and pushed manual build to deployer.

### 6.2 Phase 0 acceptance criteria

SYSTEM.md reviewed and signed off, `tokens.css` passes manual sanity check, all 10 industry guides drafted and reviewed, the 3 reference sites render correctly with quality checks passing, generation-prompt.md tested by manually triggering a generation against a fake lead. Only then does the research and generation pipeline get wired up.

### 6.3 Industry guide authorship

Recommended workflow: Claude Code drafts each guide in interactive mode (Thomas opens `claude` in `/skills/industry-style-guides/`, prompts "draft `bakery-restaurant.md` covering [the 9 sections]"), Thomas reviews and refines. Budget: 2–3 hours per guide, 20–30 hours total spread across Week 2 days 3–5.

---

## 7. Data model (SQLite via Drizzle)

### `leads` — central entity
- `id` (text, uuid)
- `slug` (text, **unique**) — generated as `kebab-case(business_name) + "-" + first 4 chars of city + "-" + 4-char nanoid` (e.g. `bakkerij-vandenberg-antw-x4k2`). Used in folder paths and Cloudflare project names. Re-discoveries of the same business reuse the existing slug via `google_maps_place_id` lookup.
- `status` (enum): `discovered` | `researching` | `awaiting_approval` | `approved` | `generating` | `generated` | `generation_failed` | `deployed` | `email_drafted` | `email_sent` | `accepted` | `declined` | `archived`
- `business_name`, `phone`, `email`, `address`, `city`, `postal_code`
- `google_maps_place_id` (text, **unique** when not null), `google_maps_url`
- `existing_website_url` (nullable)
- `website_staleness_score` (integer 0–100, nullable)
- `industry_key` (text — must match an `industry-style-guides/*.md` filename)
- `industry_classification_confidence` (real 0–1, nullable) — when low, surfaces in approval queue badge
- `language` (default `nl`)
- `created_at`, `updated_at`, `approved_at`, `sent_at`, `responded_at`

### `brand_profiles`
- `lead_id` (fk)
- `logo_path` (text — local filesystem path under `./data/assets/<lead-id>/`)
- `extracted_palette` (json — array of hex codes from logo)
- `primary_color`, `secondary_color`, `accent_color` (hex)
- `fonts_detected` (json — `{ heading, body }`)
- `tone_of_voice_summary` (text)
- `social_links` (json — facebook, instagram, linkedin, ...)

### `site_inventories` — only when an existing website was crawled
- `id`, `lead_id`, `crawled_at`
- `pages` (json — array of `{ url, title, meta_description, sections, images, ctas, forms, language }`)
- `assets` (json — array of `{ original_url, type, alt, local_path, downloaded_bytes }`)

**Image bytes policy**: every `<img>` and CSS background-image referenced in the source site is downloaded to `./data/assets/<lead-id>/scraped/` and tracked with both `original_url` (for provenance) and `local_path` (what the generated site references). URL-only references are forbidden — source sites disappear, optimization needs the bytes, Lighthouse scores depend on optimized assets.

### `competitors`
- `lead_id`, `competitor_url`, `competitor_name`
- `selection_reason` (text)
- `structure_summary` (json — pages, sections, key features observed)
- `learnings` (text — what to borrow)

**Replication + competitor interaction**: in **replication mode** (lead has `site_inventories`), competitor `learnings` is an *advisory* input — it can suggest extra sections to add (e.g. "competitor has testimonials, lead doesn't — consider adding") but cannot override the existing site's structure. In **greenfield mode** (no site_inventories), competitor structure is the *primary* scaffolding, with copy generated fresh from `business_name + industry + brand tone`.

### `generated_sites` — versioned
- `id`, `lead_id`, `version` (integer, increments per regeneration)
- `astro_project_path` (text — local filesystem path under `/generated-sites/<slug>/`)
- `cloudflare_project_name`, `cloudflare_preview_url`, `cloudflare_deployment_id`
- `lighthouse_scores` (json)
- `design_system_version` (text — semver of `atelier-design-system` at generation time)
- `industry_guide_version` (text — semver of the industry guide used)
- `created_at`, `created_via` (enum: `initial_generation` | `prompt_edit`)
- `prompt_used` (text, nullable — only for `prompt_edit` versions)

Edit operations freeze `design_system_version` and `industry_guide_version` unless explicitly migrating. A "Migrate to latest design system" admin action ships post-spine.

### `outreach_messages`
- `id`, `lead_id`, `direction` (enum: `outbound` | `inbound`)
- `subject`, `body`, `gmail_thread_id`, `gmail_message_id`
- `status` (enum: `draft` | `sent` | `bounced` | `replied`)
- `sent_at`

### `pipeline_jobs` — audit log + queue
- `id`, `lead_id`, `pipeline_step`, `status` (`queued` | `running` | `succeeded` | `failed`), `started_at`, `finished_at`, `error_message`, `payload` (json), `attempt_count`, `last_heartbeat_at` (timestamp, updated every 30s by running workers)

This table doubles as the in-process queue: workers `SELECT ... WHERE status = 'queued' ORDER BY created_at LIMIT 1 FOR UPDATE` (SQLite: equivalent via transaction + `UPDATE ... RETURNING`). Failed jobs surface in the admin Dashboard with retry button.

**Stuck-job reconciliation on admin restart.** Because the admin process owns both the queue and the workers, a crash mid-job leaves rows in `running` forever. On admin boot (and once per hour as a safety net), a reconciler scans:

```
SELECT * FROM pipeline_jobs
WHERE status = 'running'
  AND (last_heartbeat_at IS NULL OR last_heartbeat_at < datetime('now', '-5 minutes'))
```

Each match is marked `failed` with `error_message = 'reconciler: stale heartbeat'` and surfaced in the Dashboard's Failed jobs subpane. Idempotent steps (everything except deploy and email send) auto-requeue once; non-idempotent steps require manual retry via the admin UI.

### `inbound_inquiries` — agency homepage contact form submissions
- `id`, `name`, `email`, `message`, `created_at`, `status` (enum: `new` | `read` | `replied` | `archived`)

Separate table from `leads`. Admin sees these in panel as a sub-tab on Communication.

### Drizzle setup notes
- WAL mode mandatory: set `journal_mode = WAL` in connection init
- `synchronous = NORMAL` for performance (acceptable durability for this workload)
- Foreign keys ON; cascade deletes from `leads` to all child tables on archive
- Migrations via `drizzle-kit` checked into `/packages/db/migrations/`

---

## 8. Public agency homepage (`aiwebatelier.com`)

Astro site representing AI Web Atelier. Visual direction per §2. Sections:

- Hero with subtle Framer Motion (parallax on scroll, gradient mesh, animated tagline *"Vakwerk websites, gebouwd met AI"*)
- "What we do" — 3 cards explaining the offer
- Process timeline (research → AI generation → review → launch) with scroll-triggered animation
- Pricing — single tier €799 highlighted
- "About Thomas" section — AI engineer at Streamz, Antwerp, why he's doing this
- Contact form → POSTs to admin backend endpoint that writes to `inbound_inquiries`
- Footer with imprint, privacy, terms (GDPR-compliant; mention scraping/contact policy and unsubscribe path for outreach recipients)

`/admin*` routes blocked at the agency-site level via `robots.txt`; admin lives on a separate subdomain anyway.

Deploy from `/apps/agency-site` to a single Cloudflare Pages project named `aiwebatelier` mapped to `aiwebatelier.com`.

---

## 9. Admin authentication

- Auth.js v5 with credentials provider (email + password)
- Single admin email hardcoded as env var `ADMIN_EMAIL` — only that email can authenticate
- Password hashed with bcrypt, hash stored in env var `ADMIN_PASSWORD_HASH` (no users table for spine)
- Session via secure HTTP-only cookies, JWT-backed
- Login page at `admin.aiwebatelier.com/login` (or `localhost:3000/login` in spine)
- Robots.txt on the admin subdomain: `User-agent: *` / `Disallow: /`

---

## 10. Admin panel — 6 tabs

### 10.1 Dashboard
- Counts by lead status
- Recent activity feed (last 20 events from `pipeline_jobs`)
- **Failed jobs** subpane: any `pipeline_jobs` row with `status = failed` and not yet retried, with one-click "Retry" and inline error message
- Quick "Trigger manual research" button → modal: paste a Google Maps URL OR website URL OR enter business name + city
- Live status of in-progress jobs (polled every 5s from local backend)

### 10.2 Discovery Queue
- Table of leads in status `discovered` or `researching`
- Columns: business name, city, has-website?, staleness score, industry guess (with confidence badge), "View" / "Send to research" / "Archive"
- Bulk actions

### 10.3 Approval Queue
- Table of leads in status `awaiting_approval`
- Each row expandable to show: brand profile preview, scraped existing site summary, selected competitor + reasoning, AI-suggested industry classification (Thomas can override before approving)
- Buttons: "Approve & Generate", "Reject", "Edit research data"
- Human checkpoint before Claude Code generates — never approve a lead Thomas wouldn't actually want to email

### 10.4 Sites
- Table of leads in status `generating` through `declined`
- Each row: thumbnail (local Playwright screenshot), preview URL, current version, last action
- Click row → site detail page:
  - Full preview iframe of the deployed Cloudflare URL
  - **Edit-by-prompt textarea** — admin types instructions, hits "Apply"; spawns Claude Code subprocess with the existing project + the prompt; rebuild + redeploy; new version row
  - Version history with rollback (deploy a previous version to Cloudflare)
  - Lighthouse scores
  - **"Open in VS Code" button** → opens `/generated-sites/<slug>/` for manual edits if needed (escape hatch for `generation_failed` cases)
  - For `generation_failed`: failure reasons inline, "Retry generation", "Mark as manual" buttons

### 10.5 Communication
- Two sub-tabs: **Outreach** (leads ready for or in email) and **Inbound** (`inbound_inquiries` from homepage form)
- Outreach: leads in `deployed` (no message yet) and `email_drafted` / `email_sent`
- Click lead → composer view:
  - Pre-drafted Dutch email with AI-personalized observation (template in §13.6)
  - Editable subject + body
  - Render preview
  - "Send via Gmail" with 30s undo window
  - Reply thread inline (polled by `poll-replies.ts` cron)

### 10.6 Settings
- Gmail OAuth status + reconnect
- Cloudflare API token health check
- Claude Code authentication status (which account is active — should show Max plan)
- Design system version + industry guides version (read-only)
- Cron schedule overview (read-only)

---

## 11. Pipelines

### 11.1 Pipeline 1 — Discovery

**Trigger**: cron 06:00 daily, OR manual button in admin panel.

**Input**: a search query like `"bakkerij Antwerpen"` or a specific Google Maps URL.

**Steps**:
1. Call Google Maps Places API (Text Search → Place Details) for the area
2. For each result: capture name, address, phone, website (if any), Google Maps URL
3. If website exists: queue staleness check (Playwright screenshots desktop + mobile, Claude vision call to score 0–100)
4. Auto-classify industry from Google Maps `types` + business name (Claude Code → returns `industry_key` + confidence). Apply fallback rules from §6.1.3.
5. Insert into `leads` with status `discovered`. Skip duplicates by `google_maps_place_id`.

**Concurrency**: 1 lead at a time (avoids hammering Maps API quota). One discovery run = up to 20 new leads.

### 11.2 Pipeline 2 — Research

**Trigger**: cron 07:00 daily (auto-runs research on all `discovered` leads), OR admin clicks "Send to research" on a discovered lead.

**Steps**:

#### 11.2a Branding extraction
- If website: Playwright extract logo (favicon + img tags with "logo" in src/alt), download to `./data/assets/<lead-id>/`
- Extract palette from logo (`sharp` + `node-vibrant`)
- Computed-style scrape for fonts (font-family on h1/body)
- Tone-of-voice analysis: feed homepage copy to Claude Code → 2-sentence summary
- If no website: search Facebook + Instagram by business name, scrape profile picture as logo

#### 11.2b Contact info enrichment
- `mailto:` and `tel:` links across crawled pages
- Cross-reference with Google Maps data (Maps wins for phone; site wins for email)

#### 11.2c Full-site crawl (only if existing website)
- Discover pages via sitemap.xml + recursive link discovery (cap 30 pages)
- For each page: store HTML, take screenshot, structure via Claude Code:
  - Page purpose
  - Section breakdown
  - **Body copy verbatim** (critical — must survive into the new site if doing replication; preserve dialect and Dutch/French-mixed text exactly)
  - Image inventory with alt text + downloaded bytes
  - CTAs (text + intent)
  - Forms (fields + intent)
- Persist to `site_inventories.pages`

#### 11.2d Competitor research
- Claude Code prompt: "Given this Belgian business [name, industry, city], suggest 3 direct local competitors and rank by website quality"
- Crawl top 1 (10 pages max)
- Generate `learnings` text — see replication/greenfield interaction in §7

**At the end**: lead status flips to `awaiting_approval` and admin gets a desktop notification (via `node-notifier`).

**Concurrency**: 2 leads at a time.

### 11.3 Pipeline 3 — Generation (Model C — fully custom per site)

**Trigger**: admin clicks "Approve & Generate" in Approval Queue.

**Steps**:
1. Admin panel writes a generation job to `pipeline_jobs`
2. Background worker spawns Claude Code in non-interactive mode (`claude --print --output-format text`) with this context as input:
   - The lead record (full)
   - The brand profile
   - The site inventory (if exists)
   - The competitor record
   - The matching `industry-style-guides/<industry>.md`
   - References: pointers to the 3 reference sites
   - References: SYSTEM.md and tokens.css
   - The generation prompt from `generation-prompt.md`
   - Working directory: `/generated-sites/<slug>/`
3. Claude Code generates a complete fresh Astro project in that directory:
   - **Replication mode** (existing site): every page from `site_inventories.pages` becomes a corresponding Astro page; copy preserved verbatim; structure honored; brand assets used; design improved per industry guide and Atelier system
   - **Greenfield mode** (no existing site): pages chosen per industry guide; copy generated from `business_name + industry + brand tone`; brand assets used; competitor learnings incorporated where relevant
4. Worker runs `pnpm install` (in the standalone `/generated-sites/<slug>/` directory, which has its own `package.json` and `node_modules`), then `pnpm exec astro check && pnpm exec astro build`. Generated sites are NOT pnpm workspace members; pnpm's global content-addressed store still dedupes packages across sites at the disk-blob level.
5. Quality checks run against `dist/` (see §6.1.5)
6. If checks fail: regenerate ONCE with failure feedback. If second failure: status `generation_failed`, surface in admin Sites tab.
7. If checks pass: hand off to deployer.

**Estimated time per generation**: 5–15 minutes (Claude Code is doing real work). Build + Lighthouse adds ~1 min.

**Estimated Max plan usage per generation**: significant. A full custom site is roughly equivalent to a small Claude Code feature build. **Throttle: max 5 generations per day** during spine. Monitor via `claude /status` daily.

**Concurrency**: 1 generation at a time (sequential — generation is the most resource-heavy step and Claude Code subprocess management is simpler one-at-a-time).

### 11.4 Pipeline 4 — Deploy to Cloudflare Pages

**Steps**:
1. Worker takes the built `dist/` folder
2. Calls Cloudflare API via Wrangler:
   - Create a Pages project named `<slug>` (e.g. `bakkerij-vandenberg-antw-x4k2`) — first time only
   - Direct upload deployment of `dist/` contents (`wrangler pages deploy ./dist --project-name=<slug>`)
   - Wait for propagation (~30–60s)
3. Capture `*.pages.dev` URL
4. Run **PageSpeed Insights API** against the deployed URL → store final real-world scores in `generated_sites.lighthouse_scores`. (Local Lighthouse already gated this build pre-deploy per §6.1.5; this step is final scoring, not a gate.)
5. Update `generated_sites` row, flip lead status to `deployed`
6. Admin panel updates via polling

**Free tier ceiling**: 100 active Pages projects. `teardown-declined.ts` runs nightly: any lead in `declined` for >24h gets its Pages project deleted via API + bucket prefix purged. When count exceeds ~50 active, plan Pro upgrade ($20/mo, 1000 projects).

**Rate limiting**: Cloudflare API allows ~3 project-creates/min. Worker enforces a 25-second sleep between consecutive creates.

### 11.5 Pipeline 5 — Edit-by-Prompt

**Trigger**: admin types in the Sites detail page edit textarea. Example:
> *"Maak de hero donkerder, verander de headline naar iets dat 'familiebedrijf sinds 1987' benadrukt, en voeg een testimonials sectie toe na services"*

**Steps**:
1. Admin panel writes an edit job with the prompt + lead_id + current version
2. Worker spawns Claude Code with:
   - The existing `/generated-sites/<slug>/` directory as cwd
   - The prompt
   - The lead context (so Claude knows what the site is for)
   - SYSTEM.md and tokens.css guardrails
   - **`EDIT_MODE.md` loaded explicitly** — strict scope discipline, no unrelated refactors, no dependency bumps, no reformatting of untouched files (see §6.1.5)
3. Claude Code edits files in place, runs build + quality checks
4. If pass: Wrangler redeploys to the SAME Cloudflare Pages project; new version row in `generated_sites`
5. If fail: surface in admin with the failure reason; original version remains live

**Estimated time per edit**: 1–4 minutes depending on scope.

### 11.6 Pipeline 6 — Outreach

#### 11.6a Email template (Dutch, personalized via merge fields)

```
Onderwerp: Een nieuwe website voor {business_name} — kijk eens

Beste {first_name_if_known | "ondernemer"},

Ik kwam {business_name} tegen tijdens mijn zoektocht naar lokale ondernemers
in {city}.

{personalized_observation: 1–2 zinnen op basis van wat opviel — bv. "Jullie
{industry} heeft duidelijk een trouwe klantenbasis, maar de huidige website
doet jullie tekort" of "Ik zag dat jullie nog geen website hebben — een
gemiste kans gezien wat jullie te bieden hebben."}

Ik ben Thomas, AI-engineer bij Streamz in Antwerpen. In mijn vrije tijd help
ik lokale ondernemers met een professionele website door AI in te zetten —
zodat het betaalbaar blijft en snel kan.

Ik heb alvast een voorstel voor jullie gebouwd: {preview_url}

Wat erin zit:
- Volledig responsive (mobiel + desktop)
- SEO-geoptimaliseerd zodat klanten jullie vinden via Google
- Snelle laadtijden (Lighthouse score: {lighthouse_performance})
- Jullie branding, jullie tekst, modern uitgevoerd

Waarom een goede website telt: volgens onderzoek van Google verlaat 53% van
de bezoekers een mobiele site die langer dan 3 seconden laadt. En 75% van
de mensen oordeelt over de geloofwaardigheid van een bedrijf op basis van
het websiteontwerp.

Mijn voorstel: €799 eenmalig, inclusief één extra revisieronde na jullie
feedback. Daarna online, jullie domeinnaam, klaar voor de klant.

Laat me weten wat jullie ervan vinden. Geen druk — gewoon antwoorden op
deze mail volstaat.

Vriendelijke groet,
Thomas

—
AI Web Atelier — vakwerk websites, gebouwd met AI
https://aiwebatelier.com

Wenst u geen ongevraagde mails meer te ontvangen? Antwoord met "uitschrijven"
en wij verwijderen uw gegevens binnen 24 uur.
```

The composer service takes lead + brand profile + generated site URL and asks Claude Code to fill `personalized_observation`.

#### 11.6b Send mechanics
- Gmail API with OAuth 2.0; refresh token stored encrypted in SQLite (encrypted with a key from `.env`)
- One thread per lead
- 30s undo window on send (keeps the message in `email_drafted` state for 30 seconds before actual API call)
- Replies polled every 30 min by `poll-replies.ts` during 08:00–22:00; status updates auto

---

## 12. Cron scheduling

Implemented via `node-cron` inside the long-lived admin Next.js process. Cross-platform; no Windows Task Scheduler XML needed. The admin process registers the schedule on boot.

| Time | Script | Purpose |
|---|---|---|
| 06:00 daily | `scripts/cron/run-discovery.ts` | Find new leads in target areas |
| 07:00 daily | `scripts/cron/run-research.ts` | Research all leads in `discovered` status |
| Every 30 min, 08:00–22:00 | `scripts/cron/poll-replies.ts` | Poll Gmail for replies |
| 03:00 daily | `scripts/cron/teardown-declined.ts` | Delete Cloudflare projects for `declined` leads >24h old |
| 02:00 daily | `scripts/cron/backup-db.ts` | SQLite `.backup` snapshot to `./data/backups/atelier-<date>.db`; keep last 14 |

Generation and edit pipelines are NOT cron-driven — they require admin approval.

If the admin process is not running at the scheduled time, jobs do not fire. On admin boot, missed jobs since last shutdown are detected via timestamp comparison and run-once catch-up logic.

---

## 13. AI strategy

**One model, one mechanism**: Claude Code authenticated via Claude **Max** plan. No `ANTHROPIC_API_KEY`, no Anthropic Console billing.

| Step | What Claude Code does |
|---|---|
| Industry classification | Reads Google Maps types + business name → returns `{ industry_key, confidence }` |
| Staleness scoring | Vision call on screenshot → returns 0–100 |
| Tone-of-voice summary | Reads scraped homepage copy → 2-sentence summary |
| Site inventory structuring | Reads scraped HTML → structured page/section JSON |
| Competitor selection + learnings | Reads research data → competitor pick + notes |
| **Site generation** | Reads everything + industry guide → writes complete Astro project |
| Edit-by-prompt | Reads existing project + prompt → edits files in place |
| Email personalization | Reads lead + brand → fills template with personalized observation |

### 13.1 Image generation policy

Avoid where possible. Strategy in priority order:
1. Use scraped images from existing site (replication mode) — preferred, no AI cost, served via Astro `<Image>` for optimization
2. Use Unsplash via API (free, attribution required) for stock imagery in greenfield mode
3. Local Stable Diffusion (Stability Matrix) only when essential (rare)

This keeps spine cost essentially €0 per generation beyond the Max plan.

### 13.2 Claude Code subprocess invocation

Documented in `/skills/website-factory/references/claude-code-invocation.md`. Pattern:

```ts
import { spawn } from 'node:child_process';

const proc = spawn('claude', [
  '--print',
  '--output-format', 'text',
  '--cwd', `./generated-sites/${slug}/`,
], { stdio: ['pipe', 'pipe', 'pipe'] });

proc.stdin.write(promptWithContext);
proc.stdin.end();
// Stream stdout to job log; capture exit code; persist to pipeline_jobs.
```

The runbook documents flags, timeout handling (kill after 30 min of no output), and how to surface mid-generation log lines into the admin Sites detail page.

---

## 14. Skill definitions

Three skills, each with a clear purpose. Each contains a `SKILL.md` whose frontmatter describes triggers so future Claude Code sessions auto-invoke them.

### 14.1 Skill 1 — `atelier-design-system`

Phase 0 deliverable. Triggers on any task involving design tokens, technical guardrails, quality checks, or generation-prompt construction.

```
atelier-design-system/
  SKILL.md                       ← when to invoke, how to use SYSTEM.md
  SYSTEM.md                      ← technical guardrails
  tokens.css                     ← runtime contract
  reference-sites/
    bakery-example/              ← full Astro project
    plumber-example/             ← full Astro project
    boutique-example/            ← full Astro project
  generation-prompt.md           ← the constraint prompt for fresh-site generation
  EDIT_MODE.md                   ← scope-disciplined prompt for edit-by-prompt (§11.5)
  quality-checks.ts              ← automated checks (local Lighthouse + Playwright + HTML parse)
```

### 14.2 Skill 2 — `industry-style-guides`

Triggers when generating or editing a site for a specific industry. Each guide is a self-contained document Claude Code reads alongside the generation prompt.

```
industry-style-guides/
  SKILL.md                       ← which guide for which industry, fallback table
  bakery-restaurant.md
  trades-construction.md
  professional-services.md
  health-wellness.md
  beauty-personal-care.md
  retail-boutique.md
  fitness-sport.md
  automotive.md
  real-estate-property.md
  creative-services.md
```

### 14.3 Skill 3 — `website-factory`

Pipeline orchestration. Triggers on any task involving lead pipeline, generation, deploy, edit-by-prompt, or outreach.

```
website-factory/
  SKILL.md
  references/
    pipeline-runbook.md          ← each pipeline step, retries, errors
    cloudflare-deploy-runbook.md ← API calls, error codes
    dutch-copywriting-style.md   ← tone, register, common pitfalls
    claude-code-invocation.md    ← how to spawn Claude Code from Node.js
  scripts/
    regenerate-lead.ts           ← CLI to re-run any pipeline step on a lead by id
    teardown-declined.ts         ← bulk-delete Cloudflare projects for declined leads
```

`website-factory` delegates to `atelier-design-system` and `industry-style-guides` for design work — never duplicates rules.

---

## 15. Phasing

### 15.1 In the spine (build now)

- Public agency homepage with animations
- Admin auth + admin panel with all 6 tabs (incl. Failed jobs subpane)
- Discovery pipeline (real Maps API + Claude vision staleness)
- Research pipeline (real branding scrape + full-site crawl with image bytes + competitor)
- Phase 0: design system + 10 industry guides + 3 reference sites + EDIT_MODE.md + quality checks (local Lighthouse + post-deploy PSI)
- Generation pipeline (Model C: fresh Astro project per lead via Claude Code, standalone projects with own node_modules)
- Cloudflare Pages deploy with rate limiting + nightly teardown
- Edit-by-prompt loop with version history + scope-disciplined EDIT_MODE.md
- Gmail outreach with personalized Dutch email + reply polling
- All three skills documented + Cloudflare API token rotation runbook (rotate every 90 days)
- Cron jobs running via `node-cron` inside the long-lived admin process
- Stuck-job reconciler on admin boot + hourly safety net (§7)
- Nightly SQLite `.backup` snapshot + rclone of `./data/` AND `./generated-sites/` to a personal cloud drive
- Rotating logs in `./logs/` (winston, daily rotation, 14-day retention) — one log file per pipeline step
- `OPERATING.md` runbook covering vacation / PC-off windows / pause-resume protocol

### 15.2 Explicitly NOT in the spine

- Custom domain attachment when client accepts (Cloudflare DNS + cert flow)
- Cloudflare Workers + D1 backend for client features
- Migration of accepted sites to permanent hosting tier
- Multi-admin support
- French language support
- Reply auto-classification (open / declined / question)
- Invoicing / payment collection
- Industry guide expansion beyond 10
- A/B testing of generated designs
- Cloud migration of the worker / database
- Block-level differential rebuild (currently full project rebuild per edit)

---

## 16. Open decisions still needed

1. ~~Domain~~ — **resolved**: `aiwebatelier.com`
2. ~~Gmail Workspace setup~~ — **resolved**: provision week 0 (before Week 1) so SPF/DKIM/DMARC propagates.
3. ~~Cloudflare account~~ — **resolved**: fresh, Free tier, single API token with Pages + DNS scope.
4. ~~PC operating environment~~ — **resolved**: Windows 11. Pre-flight items in §0.
5. **Lead approval threshold for staleness** — show all in spine (confirmed); revisit empirically after first 50 leads.
6. ~~Image generation policy~~ — **resolved**: scraped > Unsplash > local SD.
7. **GDPR + scraping legal posture** — Belgian B2B contact info from public sources is generally fair use, but the agency homepage needs a **privacy policy + email footer needs an opt-out link** (already in template). Draft policy in Week 4. **Copyright posture for replication-mode**: the spine reuses scraped copy on a temporary preview URL only; if the lead declines, the site is torn down; if they accept, ownership transfers as part of the €799 deal. Document this stance in the privacy policy.
8. ~~Backup strategy~~ — **resolved**: SQLite `.backup` command nightly at 02:00, retain 14 snapshots, plus rclone of `./data/backups/` and `./data/assets/` to a personal cloud drive.
9. ~~Industry guide authorship~~ — **resolved**: Claude Code drafts, Thomas refines (§6.3).

---

## 17. Build order (4 weeks)

### 17.1 Week 0 (parallel to Week 1) — External provisioning
- Google Workspace `aiwebatelier.com` user, SPF/DKIM/DMARC DNS records
- Cloudflare account + API token
- Google Maps Platform API key with Places API enabled
- Domain `aiwebatelier.com` on Cloudflare DNS

### 17.2 Week 1 — Foundations
- §0 pre-flight items resolved (long paths, dev mode, PowerShell exec policy, Defender exclusion, pnpm)
- Repo skeleton (monorepo, pnpm workspaces with `apps/*` + `packages/*` only — generated sites NOT workspace members per §5)
- SQLite schema + migrations + WAL mode + stuck-job reconciler boot hook (§7)
- Admin auth (Auth.js v5 credentials provider, single email allowlist)
- Cloudflare Pages account + first manual deploy (the agency-site skeleton)
- Google Maps API key + Gmail API OAuth flow tested end-to-end
- Claude Code installed locally + verified using Max plan (`claude /status` confirms subscription, no API key)
- `node-cron` skeleton inside admin process (test with a 1-minute job)
- Winston rotating logs in `./logs/` wired up
- `.env` and `.env.example` set up; secrets policy documented
- **End-of-Week-1 smoke test (gate before Phase 0 starts)**: a hello-world end-to-end run with a hand-crafted fake lead and a hand-written minimal Astro project skipping research and generation — exercises queue → deploy → Cloudflare Pages → PSI scoring → email-draft path. Validates plumbing cheaply before Phase 0 design work consumes time.

### 17.3 Phase 0 — design system + reference sites (treat as a phase, not a calendar week)

**Realistic effort**: ~50–80 focused hours. If Thomas works on this evenings + weekends alongside Streamz, plan **2–3 calendar weeks**, not 1. Setting an honest timeline now prevents the "Phase 0 isn't ready but I need to ship" pressure that will produce inconsistent generated sites later.

**Phase 0 is a quality gate, not a sprint**: it advances when the deliverables meet the bar, not on a fixed date.

- **Block A (~10–15h)**: SYSTEM.md, tokens.css, generation-prompt.md, EDIT_MODE.md, quality-checks.ts
- **Block B (~20–30h)**: 10 industry style guides drafted (Claude Code drafts → Thomas refines). Budget 2–3 hours per guide.
- **Block C (~20–30h)**: 3 reference sites built end-to-end (bakery, plumber, boutique). Each one tests the generation prompt + quality checks against a fake lead and is deployed to Cloudflare Pages.
- **Phase 0 sign-off**: reference sites reviewed honestly — *if Thomas wouldn't pay €799 for the bakery reference site, the design system isn't ready and generation will inherit the problem.* Don't proceed to Week 3 (research pipeline) until this gate passes.

### 17.4 Week 3 (after Phase 0 sign-off) — Research pipeline + approval queue
- Discovery pipeline (Maps API, staleness scoring, industry classification with fallback)
- Research pipeline (Playwright scraping with image bytes, branding extraction, full-site crawl, competitor)
- Admin panel: Dashboard (incl. Failed jobs subpane), Discovery Queue, Approval Queue tabs
- Cron: discovery + research jobs running on schedule
- Manual end-to-end test on **3 real Belgian SMBs** (one per replication/greenfield/edge case): trigger research → review in approval queue → all data correct, copy preserved verbatim, Dutch/French edge cases handled

### 17.5 Week 4 — Generation, edit, outreach + ship
- Generation pipeline (Claude Code spawning + project creation + quality checks + deploy with rate limiting)
- Sites tab + edit-by-prompt loop + version rollback + "Open in VS Code" escape hatch
- Communication tab + Gmail send + reply polling + 30s undo window
- Agency homepage finished (animations, copy, contact form)
- Privacy policy + email opt-out link + GDPR + copyright posture documented
- `teardown-declined.ts` cron + nightly SQLite backup cron
- **First real end-to-end run**: 5 real leads researched, approved, generated, deployed, drafts reviewed
- After last QA pass: send the first cold email

After Week 4 the spine is operational. Iterate from there.

---

## 18. Final notes for the builder

- **Discipline on scope**: spine ends at "first email sent." Do not add custom domains, accepted-client features, or French support until the spine produces sites you'd actually pay for yourself.
- **Phase 0 is not skippable**: the 3 reference sites are the only thing standing between "AI generates 10 great sites" and "AI generates 10 inconsistent prototypes." Build them carefully and review them honestly.
- **Replication mode must preserve copy verbatim**. Test on real Belgian SMB sites in Week 3 — there are real edge cases (Dutch + French mixed pages, dialect, weird character encoding, image hot-linking).
- **Cloudflare Pages free tier is your friend, but watch the limit**: 100 projects. `teardown-declined.ts` is not optional — declined leads get their Pages project deleted within 24h.
- **Max plan limits will bite eventually**. Run `claude /status` daily during Week 4. Throttle to 5 generations/day during spine; add more once stable.
- **The whole point of the human approval gate after research** is that generation is the most expensive step (Max usage + your own review time). Never approve a lead you wouldn't actually want to email.
- **Backups before launch**: SQLite `.backup` cron must be running before the first real generation. Lost data = entire spine reset.
- **Windows-specific**: keep monorepo path short (`C:\Users\ThomasCortebeeck\aiwebatelier\`), long paths and dev mode enabled, pnpm via Corepack. If a native module fails to install, install Visual Studio Build Tools 2022 with the C++ workload then `pnpm install` again.
- **Claude Code subprocess hygiene**: stream stdout to the admin Sites tab so Thomas can watch generation in real time; kill after 30 min of no output; persist all output to `pipeline_jobs.payload` for post-mortem.
