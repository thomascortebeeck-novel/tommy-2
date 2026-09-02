# Plan: Self-Serve Platform — Build · Market · Operate (unified auth + one brand)

| | |
|---|---|
| **Owner** | Thomas |
| **Status** | Plan v1 (for build) |
| **Last updated** | 5 June 2026 |
| **Scope** | Umbrella plan unifying three products behind one auth + one brand. Market internals live in `ai-marketing-prd.md`; this doc is the platform spine. |

---

## 1. Context & goal

AI Web Atelier has three products, each with a public landing page (`/diensten/build|market|operate`) and, today, only an **admin-driven** delivery pipeline (lead-gen → research → generate → deploy). We're adding a **self-serve front door**: on each product page a visitor pastes **their website URL**, **authenticates**, and kicks off that product's flow. One account, one brand (from the URL), reused across all three. The **admin panel oversees everything** through Build/Market/Operate tabs.

**Locked decisions:**
1. **Unify on Supabase Auth** — customers *and* admin use one identity system. Admin is an elevated **role**; the admin app migrates off its current next-auth.
2. **One account + one shared brand.** The customer's URL builds a single `brands` workspace reused by all three products (the brand kit feeds everything).
3. **Operate v1 = intake/onboarding only** — questionnaire → `operate_project` + brief; Thomas builds the bespoke AI-OS manually.
4. **Build's generated sites stay on Cloudflare** (Pages) — unchanged. Only the *trigger* gains a self-serve path.
5. **Reuse the existing pipeline** — `pipeline_jobs` queue + Playwright/Claude processors (see `ai-marketing-prd.md` §0.1). Production runs on a **deployed worker** (Cloud Run, Playwright image, Anthropic API — not the laptop CLI).

---

## 2. Two delivery paths per product

| Product | Admin-initiated path (exists) | Self-serve path (new) | Output |
|---|---|---|---|
| **Build** | Lead-gen discovers → admin schedules research+generate+deploy | Visitor on `/diensten/build` enters URL + **auth** → request a site | AI site **deployed to Cloudflare** (unchanged) |
| **Market** | (n/a today) | Visitor on `/diensten/market` enters URL + **auth** → brand kit + ad creatives | Brand kit + on-brand ad assets (portal) |
| **Operate** | (n/a today) | Visitor on `/diensten/operate` enters URL + **auth** → intake questionnaire | `operate_project` + brief for Thomas |

Both paths converge on the **same data model + same worker queue**. Self-serve just means the *customer* (not the admin) is the actor and owner.

---

## 3. Architecture overview

```
PUBLIC (aiwebatelier.com, Next on Firebase)
  /diensten/build|market|operate  → URL field + signup/login (signup-first)
        │  (Supabase Auth)
        ▼
CUSTOMER PORTAL  /app/*  (same Next app, auth-gated, noindex)
  one account → one brand (from URL) → product modules:
     /app/build      request + site status (links to Cloudflare site)
     /app/market     brand kit (edit) · creative chat · asset library
     /app/operate    intake questionnaire · project status
        │  supabase-js (user JWT) → RLS-scoped reads/writes
        ▼
SHARED DB (Supabase Postgres, @atelier/db, Drizzle)  ── shared dev+prod ──
  profiles(role) · brands · brand_kit_files/assets · leads · generated_sites
  · operate_projects · pipeline_jobs(queue)
        ▲
        │  enqueue jobs (research/brand-kit/generate/deploy/creative)
ADMIN PANEL  apps/admin (Next on Firebase)  ── Supabase Auth, admin role ──
  tabs: Leads · Build · Market · Operate · Settings  (oversees ALL customers+jobs)
        │
DEPLOYED WORKER (Cloud Run container)  ── always-on, Playwright + Anthropic API ──
  polls pipeline_jobs; reuses site-crawler + extraction + generate + deploy
        └─ Build deploy target = Cloudflare Pages (unchanged)
```

Shared auth/client logic lives in a new **`packages/auth`** (`@atelier/auth`): Supabase client factory, session/middleware helpers, `requireUser()` / `requireAdmin()` — imported by both the agency-site portal and the admin app so auth is *identical* across surfaces.

---

## 4. Auth & identity (unified on Supabase Auth)

- **One Supabase Auth project** for everyone. Enable Auth (currently off) + providers (email/password + Google OAuth).
- **`profiles`** table extends `auth.users` (1:1): `id = auth.uid()`, `email`, `role ∈ {customer, admin}`, `created_at`. Role drives access; admins are seeded manually (you).
- **Customer access**: `/app/*` requires a logged-in user; all customer data is **RLS-scoped** to `owner_user_id = auth.uid()`.
- **Admin access**: admin panel requires `role = 'admin'`; admin queries use the **service role** (bypass RLS) to see across all customers. Admin UI gated by `requireAdmin()`.
- **Admin migration**: replace the admin app's next-auth password flow with Supabase Auth (admin-role check). One dedicated slice; existing admin features unchanged otherwise.
- **Customer vs operator separation** is by **role**, not by system — that's what "aligned" buys us: one login mechanism, one session library, one set of helpers.

---

## 5. Shared data model (additive to `@atelier/db`)

Already authored (branch `feat/ai-marketing`, migration `0007`, **not applied**): `brands`, `brand_kit_files`, `brand_kit_assets`, `pipeline_jobs.brand_id`.

This plan adds:
- **`profiles`** — `id` (= auth user id), `email`, `role`, `created_at`. (RLS anchor.)
- **`operate_projects`** — `id`, `brand_id` → brands, `intake` jsonb (questionnaire answers), `status` (`submitted|reviewing|scoped|building|live`), `brief` text, `created_at`, `updated_at`.
- **Build linkage** — reuse `leads` + `generated_sites` unchanged. For a self-serve Build request, create/link a `lead` owned by the customer's brand (via `brands.lead_id`) so the existing generate→deploy pipeline runs untouched; the customer sees status through their brand.
- **Market** — uses `brand_kit_files/assets` now; `ad_assets` (ad objects) added in the Market creative slice (per `ai-marketing-prd.md` §11).
- **RLS policies** (new migration, authored with the auth slice): every customer table keyed on `owner_user_id`/`brand_id`; policies restrict to `auth.uid()`; service role bypasses for the worker + admin.

`brands` is the **single shared workspace** per account; each product reads its brand kit / signals from it (Decision: one account + one brand).

---

## 6. Shared self-serve front door (signup-first)

Identical pattern on all three product pages (`/diensten/build|market|operate`):
1. Page shows a **URL field** (+ product-appropriate extras: Market = optional ad screenshots; Operate = none).
2. Submit → **signup/login** (Supabase Auth, email-verify + rate limit).
3. On auth: ensure the user's **brand** exists (created from the URL on first use; reused thereafter), then enqueue the product's first job (or open the intake form for Operate).
4. Land in the relevant **`/app/<product>`** module with a "building/processing" state.

No paid compute (scrape/LLM) runs for anonymous visitors — auth gates the job (per `ai-marketing-prd.md` Decision 9).

---

## 7. Per-product flows

### 7.1 Build (self-serve path)
- `/diensten/build`: URL field + "Vraag je site aan" → signup/login.
- On auth: create brand (from URL) + a linked **lead** (source = `self_serve`); enqueue the existing **`research` → `generate` → `deploy`** steps.
- Worker runs the **existing** pipeline; site **deploys to Cloudflare Pages** (unchanged).
- `/app/build`: shows request status + the live Cloudflare URL + the one iteration round.
- **Admin path stays exactly as-is** (lead-gen → admin schedules). The two paths share the pipeline; only the actor/owner differ.

### 7.2 Market
- `/diensten/market`: URL (+ optional screenshots) → signup/login.
- Brand-identification job (reuse Playwright + extraction) → **brand kit** (`brand_kit_files`); then creative generation (Claude copy + Higgsfield visuals).
- `/app/market`: Brand Guidelines (edit) · Creative chat · asset library · Home counts.
- Full internals in **`ai-marketing-prd.md`** (v1 = create-only; publish/monitor later).

### 7.3 Operate (intake-only v1)
- `/diensten/operate`: URL → signup/login → **guided questionnaire** (what tools you use, what repetitive tasks eat time, systems to connect, volumes).
- Creates an **`operate_project`** (intake jsonb, status `submitted`) + a generated **brief** (Claude summarizes the intake into a scoped proposal).
- `/app/operate`: shows submitted intake + status; Thomas reviews in admin and builds the bespoke AI-OS manually. **No automated system-building in v1.**

---

## 8. Admin panel (apps/admin) — tabs for all products

- Auth migrated to **Supabase Auth (admin role)**.
- Tabs: **Leads** (existing) · **Build** · **Market** · **Operate** · **Settings**.
  - **Build**: all site requests (admin + self-serve), pipeline status, generated sites, deploy/Cloudflare status.
  - **Market**: all brands + brand kits + generated ad assets; job status.
  - **Operate**: all `operate_projects` with intake + brief; status workflow (submitted → scoped → building → live).
- Admin reads across all customers via **service role**; same job queue + tables as the customer portal (one source of truth).

---

## 9. Worker & queue (production)

- **Reuse `pipeline_jobs`** + the existing processors (`research`, `generate`, `deploy`) and add `brand-kit` (Market render) + `creative` (Market gen). Operate intake is a synchronous form save (no heavy job) + an optional `brief` generation job.
- **Deploy the worker** as an always-on **Cloud Run container** (Playwright browser image; **Anthropic API key** replaces the Max-plan CLI) so self-serve customers get results 24/7. The laptop `local-worker` can remain for admin/dev.
- Status surfaced via row status columns (`brands.status`, `pipeline_jobs.status`, `operate_projects.status`); Realtime optional later.

---

## 10. Build sequencing (phases)

0. **Foundation (partly done).** Data model: `brands`/`brand_kit_*` + `pipeline_jobs.brand_id` ✅ (migration `0007`, not applied). Add `profiles` + `operate_projects` + RLS migration. **Enable Supabase Auth.** *(Gate: apply to shared dev+prod DB — your OK.)*
1. **Auth unification.** `packages/auth` (`@atelier/auth`); Supabase Auth in agency-site (customer) + migrate admin app off next-auth (admin role); middleware gating `/app/*` and admin.
2. **Front door + portal shell.** URL+signup on `/diensten/build|market|operate`; `/app` shell + brand creation from URL; product module routing.
3. **Market (create loop).** Brand-ID job (reuse Playwright/extraction) → brand kit; Brand Guidelines; creative gen (Claude + Higgsfield). *(Needs deployed worker + `ANTHROPIC_API_KEY`.)*
4. **Build self-serve.** Wire URL+auth → brand+lead → existing `research/generate/deploy` → Cloudflare; `/app/build` status.
5. **Operate intake.** Questionnaire → `operate_projects` + brief; `/app/operate`.
6. **Admin tabs.** Build/Market/Operate oversight in apps/admin.
7. **Deployed worker hardening.** Cloud Run image (Playwright + Anthropic API), secrets, monitoring.

---

## 11. Gates & risks (need you / flagged)

- **Apply migrations to the shared dev+prod Supabase DB** — every migration hits prod. Explicit OK per change.
- **Enable Supabase Auth** + choose providers (email + Google?). Prerequisite for everything self-serve.
- **Admin auth migration** off next-auth — one-time cutover; plan a fallback window.
- **`ANTHROPIC_API_KEY`** (worker) + **Higgsfield API key** (Market creative) + cost guardrails (per-account quotas, email-verify, rate limits) — paid compute on your accounts in v1.
- **Cloudflare unchanged** for Build outputs — no migration; the self-serve path reuses the existing deploy step.
- **Operate is the least-defined** — keep v1 to intake only; resist scope creep into automated building.

---

## 12. Out of scope (later)

Market publish/monitor (v2/v3, client-connected ad accounts — see `ai-marketing-prd.md`); automated Operate system-building; multi-brand per account; Educate's self-serve flow (not requested yet).

---

## 13. Implementation status (June 2026)

Built on branch `feat/ai-marketing` (in the `aiwebatelier` repo), all typechecking, **16 unit tests green**, nothing pushed. DB migrations `0007/0008/0009` **applied** to the shared Supabase DB.

| Phase | Status |
|---|---|
| 0 — data model | ✅ `brands`, `brand_kit_files`, `brand_kit_assets`, `profiles`, `operate_projects`, `ad_assets` + `pipeline_jobs.brand_id`; RLS/auth SQL authored (`packages/db/sql/rls-and-auth.sql`) |
| 1 — unified auth | ✅ `@atelier/auth`; agency-site login/signup + `/app` gating; admin migrated next-auth → Supabase admin role; tested |
| 2 — front door + portal | ✅ URL capture on `/diensten/{build,market,operate}` (signup-first); portal nav; Operate intake; Brand Guidelines editor |
| 3 — brand-kit worker | ✅ `brand-kit` processor (Playwright + node-vibrant + LLM); pure `renderBrandKit` + tests |
| 4 — Build self-serve | ✅ creates a lead + enqueues `research`; admin approval gate intact; status on `/app/build` |
| Market creative | ✅ `ad_assets` + `creative` processor (LLM copy + `higgsfield` CLI image); `/app/market` chat + asset library |
| admin oversight | ✅ Build / Market / Operate tabs |
| deploy hardening | 🟡 LLM abstraction done (`lib/llm.ts`: Claude CLI local / OpenRouter prod). **Pending:** containerize the worker (Dockerfile w/ Playwright image) + deploy as an always-on Cloud Run service; Higgsfield CLI/API auth in the container. Best done at actual deploy time with GCP decisions. |
| publish / monitor | ⬜ Deferred v2/v3 — needs client-connected Meta/Google OAuth, per-channel adapters, paused-spend safety. |

**Local model/auth:** worker uses the operator's `claude` + `higgsfield` CLI subscriptions (no API keys). Prod: `OPENROUTER_API_KEY` (+ `OPENROUTER_MODEL`) for copy; Higgsfield auth in-container.

**Remaining to actually run the loop** (operator): paste `rls-and-auth.sql` in Supabase SQL editor; add `NEXT_PUBLIC_SUPABASE_URL/ANON_KEY` + `SUPABASE_SERVICE_ROLE_KEY` to `apps/agency-site/.env.local`; `higgsfield auth login`; run `agency-site dev` + `local-worker start`.
