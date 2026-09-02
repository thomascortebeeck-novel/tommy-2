# Design — Agency-site hosting + Blog + AIOS intake + GitHub delivery automation

Date: 2026-06-01
Status: design (pre-implementation)
Topic: Stand up `apps/agency-site` for the first time, with a database-backed blog, a free AIOS intake form that auto-delivers a personalized GitHub repo, and a one-day educational upsell offer.

## 1. Goal

Make `aiwebatelier.com` a real public marketing surface for AI Web Atelier. Three jobs the site has to do well, in one ship:

1. **Tell visitors what AI Web Atelier does**, what it costs (€499 website build + €9.99/mo) and what the AIOS process looks like.
2. **Publish blog content** under `/blog`, authored and SEO-managed via the existing admin app.
3. **Run a free AIOS intake conversion funnel** at `/aios`, deliver a personalized AIS-OS starter repo into the prospect's own GitHub via OAuth, capture them in admin CRM, send a thank-you email, and offer the **one-day educational session** (€799) as the upsell.

The agency-site has been a 3-page Astro shell so far. This design takes it to launch.

## 2. Out of scope

- **Admin-side diagram uploader.** Blog diagrams are authored in `aiwebatelier-spec/blog/diagrams/` via the existing `dutch-blog-from-source` + `excalidraw-diagram` skills, exported to SVG, committed to `agency-site/public/blog/diagrams/`. Admin doesn't upload diagrams in v1.
- **Custom skill scaffolding per customer.** The free AIOS deliverable ships only Nate Herk's onboard / audit / level-up skills. Custom skills are built collaboratively during the paid Eén-dagsessie.
- **Form-schema editor in admin.** Intake questions are hardcoded in `packages/shared` constants for v1. Edit-via-PR for now.
- **Pricing copy A/B testing infrastructure.** Single set of prices live.
- **Anonymous analytics beyond a referral source dropdown.** Add later (e.g. Plausible / Umami) once volume justifies it.
- **Migration of generated lead sites.** Those stay on Cloudflare Pages per lead per the existing local-worker flow. Agency-site is separate.

## 3. Attribution & IP

The AIOS framework, the 7-question intake structure, and the Four C's / Three M's frameworks are **Nate Herk's**. Attributed in:

- The blog post (first paragraph + frontmatter).
- The `/aios` page header (one-line "framework gebaseerd op het werk van Nate Herk, link").
- The thank-you email after intake submission.
- The README of every delivered AIOS repo.

All Dutch prose on the site is original and written in Thomas's voice via `brand/PERSONALITY.md`. No verbatim translation of Nate Herk's transcript or HTML.

## 4. Architecture overview

```
┌─────────────────────────────────────────────────────────────────────┐
│                       aiwebatelier.com                              │
│                  Cloudflare Pages (Astro 5 hybrid)                  │
├───────────────────────────┬─────────────────────────────────────────┤
│  Static routes            │  SSR / Pages Functions routes           │
│  ───────────────          │  ────────────────────────────           │
│  /                        │  /blog        (DB-backed list)          │
│  /aanpak (process)        │  /blog/[slug] (DB-backed post)          │
│  /prijzen                 │  /aios        (form + GitHub OAuth)     │
│  /privacy                 │  /api/intake/submit   (POST handler)    │
│  /terms                   │  /api/github/callback (OAuth callback)  │
│                           │  /api/github/deliver  (push templated   │
│                           │                        repo)            │
└───────────────────────────┴─────────────────────────────────────────┘
                               │
                               │ (reads + writes via @atelier/db Drizzle client)
                               ▼
                    ┌────────────────────────┐
                    │   Supabase Postgres    │
                    │   shared with admin    │
                    └────────────────────────┘
                               ▲
                               │ (writes from admin)
                               │
┌──────────────────────────────┴──────────────────────────────────────┐
│                       admin.aiwebatelier.com                        │
│             Firebase App Hosting (Next.js 15) — unchanged           │
│                                                                     │
│  + new tab: Blog       → CRUD blog posts + SEO fields               │
│  + new tab: AIOS Intake → CRM list of submissions + status + reply  │
└─────────────────────────────────────────────────────────────────────┘
```

## 5. Slice structure

Five slices. Each ships independently. Order is foundational → marketing-immediate → revenue-generating.

| # | Slice | Ships | Depends on |
|---|---|---|---|
| 1 | Hosting foundation | agency-site live on `aiwebatelier.com` + `dev.aiwebatelier.com`. Existing Hero / Pricing / Process / privacy / terms render. | — |
| 2 | Blog | `blog_posts` schema. Admin CRUD. `/blog` + `/blog/[slug]` SSR. RSS + sitemap. First Dutch post migrated. | 1 |
| 3a | AIOS landing content | Home page section (teaser) + new `/aios` static page with audience grid + skill grid. No form yet. | 1 |
| 3b | AIOS intake + admin CRM | `aios_intake_submissions` schema. Form on `/aios`. Admin "AIOS Intake" tab. Thank-you email + Thomas notification email. No GitHub automation yet. | 3a + admin Gmail send |
| 3c | GitHub delivery automation | "AI Web Atelier" GitHub App. OAuth flow on `/aios`. Templated repo push from intake answers. ZIP fallback. | 3b |

Slice 1 and 3a are nearly trivial in size and can ship same day. Slice 2 is medium. Slices 3b + 3c are the heaviest.

## 6. Cross-cutting decisions

### Hosting: Cloudflare Pages with Astro Cloudflare adapter

- Static pages stay pre-rendered (Hero, Pricing, Process, /aanpak, /prijzen, privacy, terms, /aios).
- SSR / Pages Functions for `/blog/*`, `/api/intake/*`, `/api/github/*`.
- Cloudflare DNS is already managing `aiwebatelier.com`. Two records to add:
  - Apex `aiwebatelier.com` → Cloudflare Pages prod project (proxied).
  - `dev` CNAME → Cloudflare Pages dev project / dev branch.
- Build via Cloudflare's native git integration. No GitHub Actions workflow for agency-site (admin keeps its own).
- Branch model: `main` → prod, `develop` → dev, all other branches → preview URLs.

### Astro Cloudflare adapter config

```js
// astro.config.mjs additions
import cloudflare from "@astrojs/cloudflare";
export default defineConfig({
  site: "https://aiwebatelier.com",
  output: "static",         // Astro 5: default is static; SSR via per-page prerender=false
  adapter: cloudflare({
    platformProxy: { enabled: true },  // dev-time DB connection works
  }),
  integrations: [sitemap()],
});
```

Astro 5 unified hybrid into the static output mode. Pages that need SSR declare `export const prerender = false;` at the top; everything else stays pre-rendered at build. Verify the exact adapter version pinning during slice 1 implementation.

### Database: shared Supabase Postgres via `@atelier/db`

- Existing `packages/db` (Drizzle) already shared by admin + local-worker. Agency-site adds itself as a third consumer.
- Connection from Cloudflare Pages Functions: use the **Supabase pooler URL** (port 6543) just like admin. Same secret name pattern: `SUPABASE_DATABASE_URL`.
- Drizzle works in Cloudflare Workers/Pages Functions. Use the `postgres-js` driver with the pooler URL.
- Two new tables in `packages/db/schema.ts`: `blog_posts`, `aios_intake_submissions`. Optional `blog_post_revisions` later.
- Migrations run on admin boot (existing pattern), so admin deploy is the gate for schema changes.

### GitHub delivery: GitHub App OAuth

- **GitHub App name**: "AI Web Atelier"
- **Scopes**: `repository` (admin: write — needed to create), `contents` (write — push commits), `metadata` (read).
- **Installation target**: per-user account (user installs on themselves, picks the org or own account, picks a new or existing repo).
- **Flow**:
  1. Prospect on `/aios` fills the form, clicks "Bouw mijn AIOS-skelet".
  2. We persist the intake to `aios_intake_submissions` with status `pending_github`.
  3. We redirect to GitHub App install URL with `state = <submission_id_token>`.
  4. GitHub redirects back to `/api/github/callback?installation_id=...&state=...`.
  5. We verify the state, exchange to a server-to-server installation token (24h JWT signed with the App private key).
  6. We use the installation token to: create a repo `aios-<first_name>` under their account, push initial commits with templated files (see section 8), invite a Thomas service account as collaborator (optional).
  7. Update the submission row to `delivered` with `github_repo_url`.
  8. Trigger thank-you email + Thomas notification.
- **Secrets needed in Cloudflare Pages env**:
  - `GITHUB_APP_ID` — the App's ID.
  - `GITHUB_APP_PRIVATE_KEY` — base64-encoded PEM, stored as a secret.
  - `GITHUB_APP_CLIENT_ID` + `GITHUB_APP_CLIENT_SECRET` — for the OAuth handshake.
  - `GITHUB_APP_WEBHOOK_SECRET` — optional, for future webhook handling.
- **ZIP fallback**: if prospect ticks "Ik heb geen GitHub-account", we generate a ZIP server-side from the same templated files using a Workers-compatible zip lib (`fflate` — pure JS, no Node-only deps like `archiver`), store it in Supabase Storage, send a download link in the thank-you email. Link expires after 7 days.

### Skills grid: informational only

The skill cards on `/` and `/aios` describe what an AIOS *can* do once tools and skills are wired together during the Eén-dagsessie. The free delivery ships **only** the AIS-OS starter trio (onboard, audit, level-up). Cards must not over-promise.

### Upsell: one-day educational session

- Name: **"AIOS Bouwdag"** (working name; can rename later).
- Format: 1 day, 6 focused hours, in-person Antwerp or remote via Meet.
- Price: **€799** (placeholder, easy to change in `packages/shared/pricing.ts`).
- Deliverables in the session: wire 3-5 tools, build 2-3 custom skills, run `/audit`, hand over a 4-week plan.
- Booking surface: a "Boek een Bouwdag" button on `/aios` (shown post-submission) + a link in the thank-you email. CTA points to a Cal.com URL or a "neem contact op" mailto for v1.

## 7. Intake form schema (Section A meta + Section B 7 questions)

### Meta block (Section A)

```ts
// packages/shared/intake-form.ts
export const INTAKE_META_FIELDS = [
  { id: "first_name",        label: "Voornaam",                   type: "text",     required: true },
  { id: "last_name",         label: "Achternaam",                 type: "text",     required: false },
  { id: "email",             label: "E-mail",                     type: "email",    required: true },
  { id: "github_username",   label: "GitHub-gebruikersnaam",      type: "text",     required: true, requiredIf: "!no_github" },
  { id: "no_github",         label: "Ik heb geen GitHub-account", type: "checkbox", required: false },
  { id: "company",           label: "Bedrijfsnaam (optioneel)",   type: "text",     required: false },
  { id: "referral_source",   label: "Hoe ben je hier terechtgekomen?", type: "select",
    options: ["LinkedIn", "Blog van AI Web Atelier", "Via een vriend", "Google", "Anders"], required: false },
] as const;
```

### Section B — the 7 questions (Nate Herk's onboard skill, adapted to Dutch prospect-facing)

```ts
export const INTAKE_QUESTIONS = [
  { id: "Q1", label: "Wie ben je, wat verkoop je en aan wie?",
    help: "Identiteit, aanbod en het type klant dat je bedient. Eén paragraaf per stuk is genoeg.",
    type: "textarea", rows: 6, required: true,
    mapsTo: ["context/about-me.md", "context/about-business.md"] },

  { id: "Q2", label: "Plak 1 of 2 dingen die je recent geschreven hebt. Plak ze ruw, niet bewerken.",
    help: "Een mail aan een klant, een LinkedIn-post, een interne update. Plak echt uit een ander tabblad. Dit is dé vraag waar de stem van je AIOS later op gekalibreerd wordt.",
    type: "textarea-paste-pair", rows: 8, required: true,
    voicePasteCheck: true,
    mapsTo: ["references/voice.md"] },

  { id: "Q3", label: "Wat zijn je 2-3 grootste prioriteiten voor de komende 90 dagen?",
    help: "Concreet alstublieft: een getal, een deadline of een te leveren resultaat. 'Mijn business laten groeien' telt niet.",
    type: "textarea", rows: 4, required: true,
    mapsTo: ["context/priorities.md"] },

  { id: "Q4", label: "Waar landt je omzet vandaag, en waar wordt die bijgehouden?",
    help: "Stripe, je boekhouder, een Excel, Shopify, een community-platform. Mag meerdere antwoorden zijn.",
    type: "textarea", rows: 3, required: true,
    mapsTo: ["connections.md#revenue"] },

  { id: "Q5", label: "Waar praat je dagelijks met klanten, je team en de buitenwereld?",
    help: "Gmail of Outlook, Slack of Teams, WhatsApp, Discord. Welke combinatie?",
    type: "textarea", rows: 3, required: true,
    mapsTo: ["connections.md#customer", "connections.md#comms"] },

  { id: "Q6", label: "Waar leven meeting-opnames, notities en belangrijke documenten?",
    help: "Notion, Google Drive, SharePoint, lokaal op je laptop, Fireflies. Wees specifiek.",
    type: "textarea", rows: 3, required: true,
    mapsTo: ["connections.md#meetings", "connections.md#knowledge"] },

  { id: "Q7", label: "Welke ene taak vreet elke week jouw tijd op, en waar volg je je werk?",
    help: "De taak waar je elke week tegenop ziet. En het systeem dat je tasks bijhoudt: ClickUp, Asana, Linear, een notitieboekje.",
    type: "textarea", rows: 4, required: true,
    mapsTo: ["context/priorities.md#top_pain", "connections.md#tasks"] },
] as const;
```

### Form behaviour

- Single long page, three section dividers (Meta → De 7 vragen → Verzenden).
- localStorage save on every blur. Restore on return within 7 days.
- Q2 voice-paste check: detect paste events vs character-by-character typing. If only typing, show a soft warning. Don't block submission.
- Domain 3 (Calendar) auto-inferred from Q5 keywords (regex match `gmail|google` → Google Cal; `outlook|microsoft|teams` → Outlook Cal). Confirmed on thank-you screen.
- Submit button: "Bouw mijn AIOS-skelet". After click, redirect to GitHub OAuth (or ZIP fallback path if `no_github` is true).

## 8. AIOS deliverable templating spec

What gets pushed to the customer's new repo on initial commit. Single PR or a single squashed commit on `main` — single commit is simpler, no review process needed since they own it.

```
aios-<first_name>/
├── README.md                           # Dutch, attributed, links to AI Web Atelier Bouwdag
├── CLAUDE.md                           # populated from Q1, Q3, voice register
├── STARTER-GUIDE.md                    # Dutch, one-page quickstart by Thomas (static file, identical across customers)
├── .gitignore                          # standard kit gitignore
├── .env.example                        # placeholders only, no secrets
├── aios-intake.md                      # raw intake answers Q1-Q7, idempotent re-run input
├── context/
│   ├── about-me.md                     # from Q1 identity + Q7 top_pain
│   ├── about-business.md               # from Q1 offer + ICP + Q4 revenue model
│   └── priorities.md                   # from Q3
├── references/
│   ├── 3ms-framework.md                # static, from kit
│   └── voice.md                        # from Q2 verbatim
├── connections.md                      # 7-row table, all rows `not yet connected`, populated from Q4-Q7
├── decisions/
│   └── log.md                          # empty, ready
├── archives/
│   └── .gitkeep
└── .claude/
    └── skills/
        ├── onboard/SKILL.md            # static, from kit
        ├── audit/SKILL.md              # static, from kit
        └── level-up/SKILL.md           # static, from kit
```

Templating engine: `mustache` or `nunjucks` from a static `templates/` directory in agency-site. Server-side render on each delivery. Files commit via the GitHub `git-data` API (one tree, one commit, one push).

## 9. Use case grid — content for `/` and `/aios`

### Audiences (4 cards)

| Code | Label (Dutch) | Sub-line |
|---|---|---|
| Solo | Solo-ondernemer of freelance consultant | "Je doet alles zelf en je rekent op je geheugen." |
| Sales | B2B-sales of agency lead-gen | "Pipeline, follow-up, research." |
| Creator | Content creator of persoonlijk merk | "Ideeën omzetten in posts en blogs." |
| Marketing | Marketing of RevOps in een groeiend team | "Reporting, brieven, briefing." |

### Skill cards (7 cards, informational only)

| Skill (NL) | One-line | Audiences | Micro-example |
|---|---|---|---|
| Mailpersonalisatie | E-mails op maat van de ontvanger, in jouw stijl | Solo, Sales, Creator | Plak een LinkedIn-profiel + jouw aanbod → krijg een outbound mail van 4 zinnen die niet aanvoelt als een template |
| Agenda en vergaderingen | Plannen, voorbereiden, samenvatten | Solo, Sales, Marketing | "Plan een call van 30 min met Sara dinsdag" → blokje gereserveerd, brief vooraf op basis van vorige meetings |
| Geautomatiseerde antwoorden | Reageert op terugkerende mails volgens jouw playbook | Solo, Sales, Marketing | Een nieuwe lead vraagt naar pricing → AIOS stuurt jouw standaard mail aangepast aan hun sector |
| Content voor LinkedIn, blog en socials | Van bron naar post in jouw stem | Solo, Creator, Marketing | Plak een transcript of artikel → krijg 3 LinkedIn-varianten en een blogconcept |
| Sales nurturing | Pipeline opvolgen, leads warm houden | Sales, Marketing | Wekelijkse digest: wie zit drie weken stil, voor wie staat de volgende stap klaar |
| Onderzoek | Achtergrond op klanten, markten en concurrenten | Solo, Sales, Creator | "5 minuten voorbereiding op Bakkerij Dellafaille" → wie ze zijn, wat ze doen, waar ze onderscheidend zijn |
| Weekrapportage | Wekelijkse stand-van-zaken automatisch | Solo, Marketing, Sales | Maandag in de inbox: omzet vorige week, top 3 stuck deals, gepubliceerde content, één concrete actie |

### Layout

- **Home page section**: a single "Wat kan een AIOS voor jou doen?" section with a 3-card teaser (3 of the 7 skills, e.g. Mailpersonalisatie / Content / Weekrapportage) and a "Bekijk alle gebruikssituaties →" link to `/aios`.
- **`/aios` page**: full 4-audience header strip, full 7-card grid, then the intake form below. Footer with the Eén-dagsessie CTA + Nate Herk attribution.

## 10. Domain + DNS plan

| Subdomain | Purpose | Source | DNS record | Notes |
|---|---|---|---|---|
| `aiwebatelier.com` | Public marketing site (prod) | Cloudflare Pages prod project, `main` branch | CNAME flattening on apex → `<project>.pages.dev` | Proxied (orange cloud) |
| `dev.aiwebatelier.com` | Public marketing site (dev) | Cloudflare Pages dev project, `develop` branch | CNAME `dev` → `<dev-project>.pages.dev` | Proxied; basic-auth gate so it's not indexed |
| `admin.aiwebatelier.com` | Operator dashboard | Firebase App Hosting (Cloud Run) | CNAME (DNS-only, no proxy) — already exists | Unchanged |
| `<slug>.pages.dev` | Per-lead generated sites | Cloudflare Pages, one project per lead | Cloudflare-managed | Unchanged |

## 11. Risks / things to watch

- **Cloudflare Pages + Drizzle compatibility**: Drizzle's `postgres-js` driver works in Workers/Pages. Verify with a hello-world query before relying on it for blog SSR. Fallback: Supabase JS client (also works in Workers).
- **Build-time Excalidraw → SVG export**: tooling here is a bit rough. Likely Puppeteer + `@excalidraw/utils`. Plan for one-off manual export via excalidraw.com if the automated export keeps breaking — the manual path is 30 seconds per diagram and we don't have many.
- **GitHub App private-key rotation**: keep the key in Cloudflare Pages secrets, document the rotation procedure in DEPLOY.md.
- **GitHub App rate limits**: 5000 requests per installation per hour. A delivery is ~5 API calls. Plenty of headroom even if we get 1000 signups in a day.
- **Cloudflare Pages cold start on SSR**: blog post pages SSR adds ~50-100ms first request after a 5-min idle. Acceptable. If it becomes painful, switch `/blog/[slug]` to ISR via pre-render at build with on-demand revalidation.
- **Form spam**: hCaptcha or Cloudflare Turnstile on the intake form. Turnstile is free with Cloudflare Pages — use it.
- **Voice paste check on Q2**: detection by paste-event vs typing is JS-only and gameable. Soft warning only, never block. The audit trail flags `q2_voice_pasted: true/false` on the submission row for Thomas's awareness.
- **Pricing copy and AIOS Bouwdag copy**: both placeholders in this round. The blog post production loop is more locked-in. Plan a follow-up copy-brainstorm before final launch.

## 12. Decisions captured

| Decision | Choice | Why |
|---|---|---|
| Host | Cloudflare Pages | DNS already there, Astro fits, free, branch previews. |
| Adapter | `@astrojs/cloudflare` hybrid | Most pages static; only `/blog/*` + `/api/*` SSR. |
| Blog storage | Postgres `blog_posts` via `@atelier/db` | Admin needs write access, agency needs read; DB is the shared seam. |
| Admin editor | Plain markdown textarea + live preview | Drafts come pre-formed from `dutch-blog-from-source` skill. WYSIWYG would fight that. |
| Blog diagrams | SVG committed to agency-site repo | Simple, fast, no storage layer. Authoring stays in spec workspace. |
| AIOS deliverable | Free, GitHub OAuth push, ZIP fallback | Conversion magnet. Upsell trajectory is paid. |
| Upsell shape | One-day educational session (€799) | Hands-on; Thomas's time stays high-value; matches the website-build cadence. |
| Form layout | Single long page | Higher completion for thoughtful B2B audiences. |
| Skills grid | Informational only | Skills are upsell territory, never shipped free. |
| Attribution surfaces | Blog post, `/aios` header, thank-you mail, every delivered README | Honest, low-friction, repeated. |
| Dev/prod | `aiwebatelier.com` (prod, main) + `dev.aiwebatelier.com` (dev, develop) | Persistent dev host + branch previews on top. |

## 13. Next step

Five implementation plans, one per slice, saved under `aiwebatelier-spec/docs/superpowers/plans/`. Execute slices in this order:

1. `2026-06-01-slice-1-hosting-foundation.md`
2. `2026-06-01-slice-2-blog.md`
3. `2026-06-01-slice-3a-aios-landing-content.md`
4. `2026-06-01-slice-3b-aios-intake-crm.md`
5. `2026-06-01-slice-3c-github-delivery-automation.md`
