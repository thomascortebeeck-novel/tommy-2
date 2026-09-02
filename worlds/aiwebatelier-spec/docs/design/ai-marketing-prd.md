# PRD: AI Marketing (module within AI Web Atelier)

> Public-facing tool name: **AI Marketing**. Internal working title: *Atelier Ads*.
> A self-serve AI marketing tool inside AI Web Atelier: paste a URL, get a brand kit, generate on-brand ad creatives. Publishing and monitoring come in later phases.

| | |
|---|---|
| **Owner** | Thomas |
| **Product** | Authenticated module within AI Web Atelier (aiwebatelier.com) |
| **Status** | Draft **v0.5** — adapted to the real stack after architecture review |
| **Last updated** | 5 June 2026 |
| **Supersedes** | v0.4 (which assumed a Supabase-hosted backend that does not exist) |

---

## 0. What changed from v0.4 (read this first)

v0.4 was written as if Supabase hosts the whole backend (Edge Functions, Supabase Auth "already installed"). **That does not match the codebase.** Reality, verified in `apps/agency-site`:

- The site is **Next.js 15 (App Router) on Firebase App Hosting** (Cloud Run). No Tailwind, no Edge Functions, no `app/api`, no `supabase/` dir.
- **Supabase is wired as Postgres only** — Drizzle + `postgres` over the pgbouncer pooler (`lib/db.ts`). There is **no** `@supabase/supabase-js` and **no** auth library installed.

Two substantive corrections beyond the stack:

1. **"Publish on your own Meta account in v1" is removed.** It contradicted v0.4 §12 and breaks Meta's advertiser-identity, billing, and attribution model. Publishing requires the *client's* own connected Meta Business assets.
2. **v1 is create-only.** Publishing and monitoring are explicitly out of the first release.

The resolved decisions are logged in §3.

### 0.1 Existing-pipeline reuse (discovered during build, June 2026)

A bigger correction surfaced once we looked at the monorepo: **a working brand-extraction pipeline already exists** for the "Build" (lead-gen) product. AI Marketing reuses it rather than building a second scraper.

- `apps/local-worker` already runs **Playwright** (shared browser pool) + a **site-crawler** + a **`research` job** that extracts palette, primary/secondary/accent colors, fonts, tone-of-voice, logo, social links and photos (via `node-vibrant` + the Claude CLI), persisting to a **`brand_profiles`** table.
- Jobs flow through a proven **`pipeline_jobs`** queue (Postgres `FOR UPDATE SKIP LOCKED` polling, heartbeat/status columns) on the shared **`@atelier/db`** Drizzle package + Supabase Postgres.

So the "build-first" function is ~80% built. AI Marketing adds: a **self-serve account/brand model** (the existing one is admin-owned `leads`), **editable markdown brand-kit files + Storage**, and a **production (deployed) worker**.

**Implications that override earlier decisions:**
- **Reuse the `pipeline_jobs` queue + processors** instead of introducing Cloud Tasks (Decision 3 updated).
- Self-serve **`brands`** (Supabase-Auth-owned) coexist with cold-outreach **`leads`** via an optional `lead_id` link; the same business can be both (Decision 2 updated).
- "Production-ready" worker means it **cannot use the Max-plan Claude *CLI*** (file auth, laptop-only) — a deployed Cloud Run container must call the **Anthropic API (key)** and ship a **Playwright browser image** (not Firebase App Hosting buildpacks).
- **dev and prod share one Supabase Postgres DB**, so every migration hits both — schema changes are gated on explicit approval.
- **Supabase Auth is not yet enabled** on the project; enabling it + RLS policies is a prerequisite slice.

**Build status (branch `feat/ai-marketing`):** data-model foundation authored in `@atelier/db` — new `brands`, `brand_kit_files`, `brand_kit_assets` tables + `pipeline_jobs.brand_id`; migration `0007_material_raider.sql` generated and typechecked; **not applied** (gated on the shared-DB + Supabase-Auth prerequisites above). RLS policies to be added with the auth slice.

---

## 1. TL;DR

A visitor lands on the **AI Marketing** page, reads the three-step arc (create → publish → monitor), pastes their website URL (optionally uploads ad screenshots for style context), and **signs up**. On signup, a backend job scrapes the site and produces a **brand kit** — three markdown files (visual identity, voice & messaging, business) plus real assets (logo, product/hero images) — saved to their account.

The client then works in an authenticated portal:

1. **Home** — creation-side counts (brand kit status, assets created).
2. **Creative** — a chat: describe a campaign, get on-brand ad copy + image/video creatives at the right aspect ratio; an asset library of everything they've made.
3. **Brand Guidelines** — the generated brand-kit files, viewable and editable; edits feed future generation.
4. **Channels** — *v2.* Where approved assets get published to the client's own ad accounts.

**v1 ships the "create" loop only:** land → URL → sign up → brand kit → prompt → on-brand copy + creatives → asset library. Generation runs on **our own Higgsfield/Claude accounts**, so clients bring only a URL and a prompt. Publishing (v2) and monitoring (v3) come later and run on the **client's** connected ad accounts.

---

## 2. Problem and opportunity

SMBs want ads, but the work between "I have a promotion" and "the ad is live" is the bottleneck: on-brand copy, on-brand visuals, per-placement sizing, Ads Manager. Most skip ads or run weak ones.

AI Web Atelier already discovers, generates and pitches websites to these exact Belgian SMBs. AI Marketing is the next product in that funnel. Because we read the client's site, **we start with their brand already in hand** — nobody else starts from the site. The brand kit also feeds the studio's other products (Build/Educate/Operate), making it a top-of-funnel asset, not just a Market feature.

---

## 3. Decision log (resolved in review)

| # | Decision | Resolution | Why |
|---|---|---|---|
| 1 | Backend compute | Next.js Route Handlers / Server Actions on Firebase App Hosting | Use the runtime already in place; no second backend platform |
| 2 | Auth + tenant isolation | Supabase Auth + Postgres **RLS**; `supabase-js` (user JWT) for user-scoped data, Drizzle for migrations + worker/admin. Self-serve **`brands`** coexist with cold-outreach **`leads`** via optional `lead_id` link | DB-level isolation so a missed `where` can't leak another client's brand; same business can be both a lead and a self-serve user |
| 3 | Background jobs | **Reuse the existing `pipeline_jobs` queue + processors** (`FOR UPDATE SKIP LOCKED` polling), run by a **deployed always-on worker** (Cloud Run container, Playwright image, Anthropic API not the laptop CLI); status via `brands.status` (+ Realtime later) | A proven queue + Playwright/Claude pipeline already exists (§0.1) — reusing it beats adding Cloud Tasks; "production-ready" requires deploying, not the laptop daemon |
| 4 | Scrape + extract | **Headless render required** (Playwright in the worker — reuse the existing pool) + **Claude** + `node-vibrant`/deterministic hex/logo/fonts; managed render API is a later swap | Spike (§12.0): polished CMS sites give signal from raw HTML, but the real target `kidsnovel.com` is a client-rendered SPA (textLen=56, 0 imgs) — real SMB/startup sites need JS rendering, so render is baseline not fallback |
| 5 | Creative generation | **Claude** copy (brand-kit-conditioned, structured per placement) + **Higgsfield Cloud API** visuals using brand-kit-aware ad models (`ms_image` "DTC Ads", `marketing_studio_video`) | Spike (§12.0): Higgsfield Cloud API confirmed backend-ready — Bearer key, webhooks + poll, official Node SDK, `brand_kit_id` param, all needed aspect ratios |
| 6 | Ad accounts | **Create = our accounts; Publish = client's own** connected Meta/Google | Advertiser identity, billing, pixel/attribution all require the client's assets |
| 7 | v1 scope | **Create-only.** Publish = v2, Monitor = v3 | Leanest valuable release; no external-account dependency |
| 8 | Portal location | Same Next app, auth-gated **`/app`** route group; **Supabase Storage** for files | Solo-dev velocity; reuse design system/deploy/middleware; Storage inherits Auth+RLS |
| 9 | Capture → signup → job | **Signup-first**, job gated behind auth + email-verify + rate limit | No paid scrape/LLM compute for anonymous visitors; job always keyed to a real user |
| 10 | Workspace model | **One brand per account** in v1; multi-brand later | Simplest data model + RLS |
| 11 | Screenshots | **Reference-context only** (never published) | In create-only v1 there is no publishing anyway |

---

## 4. Users

- **Primary**: owner or marketer at a Belgian SMB. Non-technical, time-poor, often already an AI Web Atelier client.
- **Secondary**: Thomas / an internal operator running campaigns on a client's behalf.

---

## 5. Architecture & stack (v1)

```
Browser
  │
  ├─ Public marketing pages (Next, static-ish, indexed)
  └─ /app/* portal (Next, auth-gated, noindex)
        │  supabase-js (user JWT) → user-scoped reads/writes (RLS-enforced)
        ▼
Next.js on Firebase App Hosting (Cloud Run)
  ├─ Route Handlers / Server Actions  (validate, enqueue, serve portal data)
  ├─ Worker route (protected, long timeout)  ← invoked by Cloud Tasks
  └─ Drizzle (service role)  → migrations, worker/admin queries
        │
        ├─ Cloud Tasks            (job dispatch + later cron)
        ├─ Supabase Postgres      (relational data, RLS)
        ├─ Supabase Storage       (brand files + assets, RLS)
        ├─ Supabase Realtime      ("building → ready" status to the UI)
        ├─ Scrape API (Firecrawl-type)   (render + markdown + screenshot)
        ├─ Claude (Anthropic)     (brand-kit synthesis + ad copy)
        └─ Higgsfield             (image/video creatives, job API)  [spike]

Later (v2/v3): Meta Ads (client-connected) · Google Ads PMax (client-connected)
```

**Conventions inherited from the repo:** Dutch (nl-BE) brand voice for all client-facing copy; Studio Human design system; `middleware.ts` noindexes non-prod hosts and must also noindex `/app/*`.

---

## 6. Product surface

**A. Marketing site (public).** The AI Marketing landing page (specified here). Other tool landing pages are out of scope.

**B. Portal (authenticated, `/app`).** Tabs: **Home · Creative · Brand Guidelines** in v1; **Channels** added in v2.

---

## 7. The AI Marketing landing page

### 7.1 What it explains
Three-step arc so the visitor sees the full vision, with v1 honest about what's live:
1. **Create** *(live)* — on-brand ad assets (copy + image/video) from a simple prompt.
2. **Publish** *(coming)* — push approved assets to your own ad channels.
3. **Monitor** *(coming)* — manage and monitor live ads, including AI-assisted bidding.

### 7.2 Capture block (the conversion action)
- **One URL field.** The client pastes their website URL.
- **Screenshot upload** alongside — own ads or example ads they like; reference-context only.
- Short note that submitting kicks off brand analysis and account creation.

### 7.3 Flow (signup-first — see Decision 9)
1. Visitor enters URL (+ optional screenshots). Inputs held client-side / in a pending record.
2. Submit triggers **signup** (Supabase Auth: OAuth or email + verification).
3. On successful auth: create the `brands` row (`status=queued`), upload screenshots to Storage, **enqueue the brand-identification job** keyed to the user (after email-verify + rate-limit check).
4. Client lands in **Home**, brand kit shown in a **building** state, flipped to **ready** via Realtime.

No scrape/LLM compute runs for unauthenticated visitors.

### 7.4 Deferred inputs (roadmap note only)
Competitor URL; GitHub project connection; multiple URLs / social links.

---

## 8. The portal

### 8.1 Home
Creation-side counts in v1: brand-kit status, number of assets created (by type). Performance numbers appear once monitoring exists (v3).

### 8.2 Creative (core surface)
- A **chat** ("campaign for a summer promo, 20% off, image + one short video").
- Client picks **placement** (feed/story/reels) and **format** (image/video); **aspect ratio derives from placement**.
- On send: **Claude** writes structured ad copy (headline / primary text / description), conditioned on the current brand-kit files; **Higgsfield** generates creatives at the right aspect ratio, conditioned on brand palette + logo/product reference assets. Async job, status shown in UI.
- **Asset library**: every asset ever created, as **ad objects** (copy + media + placement/format metadata + state).
- Per asset: edit copy, regenerate copy/creative, approve, reject, duplicate as variant. ("Publish" appears in v2.)

### 8.3 Brand Guidelines
- Renders the three brand-kit **markdown files** (§9), viewable and **editable**.
- Shows extracted **assets** (logo, product/hero images), client-uploaded + scraped.
- Edits are persisted and **always re-read at generation time**, so corrections immediately improve output.

### 8.4 Channels — **v2, not in v1**
Connections + published-ad tracking. Client connects their **own** Meta/Google Business assets. Multi-channel publish (one asset → Meta + Google PMax), per-ad status (draft/publishing/published/failed) and later performance. Default on publish: **create everything paused** — never auto-spend.

---

## 9. The brand kit (output of the brand-identification job)

Markdown files in Supabase Storage, indexed in `brand_files`; assets in Storage, indexed in `brand_assets`. Kept deliberately simple — three files + assets.

1. **visual-identity.md** *(highest impact)* — color palette as hex with roles (primary, secondary, accent, background, text), typography (families, weights, hierarchy), logo usage (variants, clear space, do/don't), imagery style. **Emit in the same brand-token vocabulary as `skills/atelier-design-system`** (`--brand-primary/accent/bg/fg` + the type/spacing contract) so Build and Market share one brand model.
2. **voice-and-messaging.md** — tone (attributes, formality, je/u for NL, reading level, words to use/avoid, example sentences) + messaging (value props, benefits, proof points, offers/USPs, taglines, CTAs).
3. **business.md** — brand overview (name, one-liner, positioning, audience) + products/services (names, descriptions, hero items, visible prices).
4. **assets/** — real logo files and product/hero images (uploaded + scraped). Image models need pixels, not descriptions.

Example ads are not generated here; they arrive as client-uploaded screenshots and, later, the client's own created assets.

---

## 10. Backend functions & build order

Strict order: **create → publish → monitor.** Within create, brand identification is built first.

### 10.1 Function 1 — Brand identification *(BUILD FIRST)*
- **Trigger**: authenticated POST from the landing flow (after signup) → Next Route Handler validates, creates the `brands` row, enqueues a **Cloud Task**.
- **Worker**: protected Next worker route (long timeout, **idempotent** — Cloud Tasks may deliver >once). Steps: call scrape API (render + markdown + screenshot + asset URLs) → deterministic extraction (hex, fonts, logo) → Claude synthesis of the three `.md` files → download + store assets in Supabase Storage → flip `status` `queued`→`building`→`ready` (or `failed` with reason).
- **UI**: Home subscribes via Realtime.
- **De-risk**: spike the scrape API on 5 real Belgian SMB sites (Wix, Shopify, WordPress, hand-built, one JS-heavy) before building the pipeline.

### 10.2 Function 2 — Creative generation
- **Trigger**: client message in the Creative chat → enqueue a Cloud Task.
- **Steps**: Claude builds structured copy from the current brand-kit files; Higgsfield generates media at the placement's aspect ratio; persist an **ad object** (copy + media + placement/format + `state`). Async, status in UI.
- **De-risk**: spike Higgsfield's **server-side API** (key auth, unattended job submit, poll/webhook, bring-your-own-account credit + rate-limit model) before committing the tab to it. The MCP surface implies an async job API exists — confirm.

### 10.3 Function 3 — Publishing *(v2)*
- **Trigger**: client publishes an approved asset and picks channels (requires the client's connected ad accounts).
- **Steps**: per-channel adapter maps the asset to that channel's structure, **creates everything paused**, pushes via the connector, stores external IDs + status, surfaces rejections. **Meta first** (delegated account, e.g. Meta Ads MCP — confirm it works headless/multi-tenant for a SaaS; fallback = Meta Marketing API as Tech Provider). **Google PMax second** — needs asset groups (multiple headlines/descriptions/images/videos/logos), so a *separate* adapter, not the Meta path. One `publications` row per asset-per-channel.

### 10.4 Function 4 — Monitoring *(v3)*
- **Trigger**: scheduled Cloud Tasks sync.
- **Steps**: pull per-ad performance per channel → `metrics` table → surface in Channels + Home. AI-assisted bidding/management is the long-term endpoint.

---

## 11. Data model (Supabase Postgres, RLS on every tenant table)

- **profiles** — extends `auth.users` (Supabase Auth). One row per user.
- **brands** — one workspace per user in v1. Source URL, build `status`, `owner = auth.uid()`.
- **brand_files** — one row per markdown file → Storage path, `type`, editable content.
- **brand_assets** — logos/images in Storage, with `role` and `source` (uploaded | scraped).
- **assets** (ad objects) — copy + media + placement/format + `state` (draft/approved/publishing/published/failed).
- **channels** *(v2)* — client-connected publish targets (Meta, Google PMax) + connection info.
- **publications** *(v2)* — one row per asset-to-channel publish, external IDs + status.
- **metrics** *(v3)* — per-publication performance over time.

RLS policy shape: every tenant table carries `brand_id` (or `owner`) and policies restrict to rows owned by `auth.uid()`. The worker uses the Drizzle service connection and sets the owner explicitly.

---

## 12. Risks & required spikes

### 12.0 Spike results (June 2026)

Two de-risking spikes were run before committing the plan; both came back positive. Harness: `aiwebatelier-spec/spikes/ai-marketing/scrape-probe.mjs`.

- **Scrape quality — GREEN (with caveat).** Probed 5 real sites across stacks. Raw HTML (no JS render) yielded **6–7/7** of the brand signals we need on 4/5 (Shopify `allbirds`, WordPress, Next `vercel`, Squarespace) — title, meta, og:image, inline colors, fonts, images, ample text. Only a non-site control scored low. **Implication:** start v1 with **plain fetch + parse**; add a rendering scrape API only as a *fallback* for low-signal/pure-SPA sites and when a page screenshot is needed for Claude vision. This removes a hard v1 dependency. *Caveat:* the sample was polished sites, not tiny Belgian SMBs — re-run the harness on 5 real target/client URLs to confirm before finalizing.
- **Higgsfield backend API — GREEN.** Confirmed a **Cloud API** (cloud.higgsfield.ai): REST, **Bearer API-key auth**, **webhooks** (`webhook_url` / `X-Webhook-URL`) *and* submit-and-poll, official **Node.js/TS SDK** + Python SDK. Catalog includes purpose-built, **brand-kit-aware** ad models — `ms_image` ("DTC Ads", `brand_kit_id` param, up to 14 reference images, batch ≤20), `marketing_studio_image`, `marketing_studio_video` (Reels/TikTok, 4–15s) — covering all needed aspect ratios (1:1, 4:5, 9:16, 16:9). **Implication:** Higgsfield is suitable for unattended backend gen; map our brand kit → Higgsfield `brand_kit_id` for conditioning. Still confirm the **bring-your-own-account credit + rate-limit** economics.

### 12.1 Remaining risks
1. **Cost guardrails** *(v1)*. Brand identification (Claude vision + any fallback scrape API) and creative gen (Higgsfield credits) cost real money on *our* accounts in v1. Needs per-account quotas, email-verify gate, and rate limits to prevent abuse.
2. **Meta via MCP for a SaaS** *(v2)*. Confirm which create/publish ops the hosted MCP exposes and whether token lifetime/refresh suit multi-tenant SaaS. The client still needs a Business account, ad account, connected Page, payment method. Fallback: Meta Marketing API as Tech Provider (heavier).
3. **Google PMax** *(v2)*. Confirm API access + auth model; plan a per-channel adapter.
4. **Social scraping**. Instagram/social actively block scraping. v1 = website URL only; any social context later needs the official Instagram Graph API with client-connected accounts.

---

## 13. Open / deferred (decide later)

- **Monetization** of create-only: free lead magnet vs paid tier (out of scope here, but needed before launch given per-use cost).
- Multi-brand workspaces; competitor-URL input; GitHub project connection; multiple URLs / social links.

---

## 14. Build order summary (v1 = steps 1–6)

1. Supabase Auth wiring in the Next app (`supabase-js`, session middleware) + the data model + RLS policies.
2. The AI Marketing landing page: URL field, screenshot upload, **signup-first** flow.
3. **Function 1: brand identification** (Cloud Tasks + worker route). URL → brand kit. *Priority.*
4. **Brand Guidelines** tab: view + edit the kit (edits re-read at gen time).
5. **Function 2: creative generation** + the **Creative** tab + asset library.
6. **Home** dashboard (creation-side counts).
— v1 ships here —
7. *(v2)* Function 3: publishing + **Channels** tab. Meta first (client-connected), then Google PMax.
8. *(v3)* Function 4: monitoring + performance, then AI-assisted bidding.
