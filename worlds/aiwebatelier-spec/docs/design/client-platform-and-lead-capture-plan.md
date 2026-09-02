# Client platform & lead capture — plan

**Date:** 2026-08-25
**Status:** implemented on `feat/video-studio` (commit `2a5f928`, unpushed).
Code complete; the remaining steps are dashboard config and a migration run —
see §8.
**Repo:** `aiwebatelier` → `apps/agency-site` (+ `packages/db`, `packages/auth`)

---

## 0. TL;DR

Four service pages get a lead-capture form at the top. Filling it in creates an
account. The account opens a **read-only** client portal with four module tabs where we
deliver: the generated website, the video, the marketing setup.

The single most important finding: **most of this already exists.** `/app` is a working
Supabase-gated portal with Build/Market/Operate tabs, `UrlCaptureForm` already does the
URL→signup→pipeline handoff, and the database already has `leads`, `brands`,
`pipeline_jobs`, `generated_sites`, `ad_assets` and `operate_projects`.

So this is not a greenfield build. It is three things:

1. **A reversal.** The portal is currently *self-serve* — four server actions let a
   signed-in customer trigger pipelines, and one of them spends money. You now want
   read-only. That is the bulk of the work, and it has to be enforced in the database,
   not the UI.
2. **Three more capture forms** (video, marketing, consulting) on the pattern the build
   page already uses, plus a fourth tab in the portal.
3. **One hidden route** for the consulting questionnaire.

---

## 1. What already exists — do not rebuild

| Thing | Where | State |
|---|---|---|
| Customer auth (email + password) | `components/AuthForm.tsx`, `app/login/page.tsx` | ✅ works |
| OAuth callback route | `app/auth/callback/route.ts` | ✅ exists, unused |
| Portal gate | `middleware.ts` — `/app` redirects to `/login` when signed out | ✅ works |
| Portal shell + tabs | `components/PortalNav.tsx` | Build · Market · Operate (3 of 4) |
| Generic module page | `app/app/[product]/page.tsx` | Renders status per product |
| URL capture → signup → pipeline | `components/UrlCaptureForm.tsx` → `?url=` → `startFromUrl` | ✅ works for Build |
| Status vocabulary | `buildStatusLabel()` | discovered → researching → awaiting_approval → approved → generating → generated → deployed |
| Data model | `packages/db/src/schema.ts` | `leads`, `brands`, `brand_profiles`, `brand_kit_files`, `pipeline_jobs`, `generated_sites`, `ad_assets`, `operate_projects`, `profiles` |

**Four server actions are reachable by any signed-in customer today:**

| Action | File | Risk |
|---|---|---|
| `startFromUrl` | `lib/brand-actions.ts` | Kicks off the build/scrape pipeline |
| `createCreative` | `lib/creative-actions.ts` | **Generates ad creative — spends money** |
| `updateBrandFile` | `lib/brand-file-actions.ts` | Customer edits brand kit files |
| `submitOperateIntake` | `lib/operate-actions.ts` | Creates an operate project |

These are exactly what "they can't trigger any processes themselves" has to close.

---

## 2. The identity decision — read this before anything else

You asked to "add email & google authentication to the project via Firebase Auth."
Firebase Auth is the wrong home for **customers**, and here is why.

There are two identity systems in play:

| System | Who | What it guards |
|---|---|---|
| **Supabase Auth** | Customers + admin | `/app` portal, `apps/admin`, and every business table |
| **Firebase Auth** | Admin only | The video studio (`services/video-studio`) |

Supabase is the **system of record** — leads, brands, jobs, sites, ad assets all live in
Postgres behind RLS, and `profiles.role` is what `apps/admin` already checks. A customer
authenticated by Firebase would have no row in `profiles`, no RLS identity, and no way to
be authorised against any of that data. You would end up maintaining two user tables and
a mapping between them, forever, for zero benefit.

**Recommendation:**

- **Customers → Supabase Auth.** Email/password already works; add **Google** as a
  second provider. This is a small change, not a migration.
- **Admin video studio → Firebase Auth**, Google-only + `ADMIN_EMAILS` allowlist, exactly
  as built. It is an internal tool with its own data in Firestore.
- Enable Google in Firebase too — your screenshot shows Email/Password and Anonymous
  enabled, Google not. That is one toggle and the studio needs it regardless.

Two auth systems is fine **as long as the boundary is "customers vs internal tool"**, not
"some customers here, some there".

### 2.1 Adding Google to Supabase

Small, well-trodden path. Per the Supabase docs and the `@supabase/ssr` PKCE flow:

1. Create an OAuth 2.0 client in Google Cloud Console; add the Supabase callback to its
   authorised redirect URIs.
2. Paste client ID + secret into Supabase Dashboard → Authentication → Providers → Google.
3. In `AuthForm.tsx`, add a button calling
   `supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: `${origin}/auth/callback` } })`.
4. Add every origin (prod, dev, localhost) to the Supabase redirect allow-list.

`@supabase/ssr` handles PKCE automatically by stashing the code verifier in an HTTP-only
cookie, and `app/auth/callback/route.ts` **already exists** to exchange the code. Verify
it calls `exchangeCodeForSession` and that is essentially the whole job.

---

## 3. Read-only portal — the actual engineering

This is the part that needs care. "Read-only" enforced in React is not read-only: server
actions are HTTP endpoints, and a signed-in customer can invoke them directly.

Three layers, outside-in. **Only the third is a real gate.**

### L1 — remove the trigger UI
Drop the buttons and forms from the portal: `startFromUrl` confirm button in
`app/app/[product]/page.tsx`, `CreativeChat`, `BrandFileEditor`, `OperateIntakeForm`.
Cosmetic. Do it anyway so nobody is tempted.

### L2 — assert admin inside every server action
Each of the four actions starts by resolving the Supabase user and throwing unless
`profiles.role === 'admin'`. Cheap, and it means a stray import can't reopen the hole.
Mirrors the pattern `apps/admin/middleware.ts` already uses.

### L3 — revoke the grants, then write SELECT-only policies

This is the layer that actually holds, and the one most people get wrong. From the
Supabase docs and RLS guidance:

> Adding policies doesn't take those grants back. A table protected only by policies
> still hands `anon` an insert path if you never revoke the grant.

So RLS policies **alone are not enough**. The migration per customer-visible table:

```sql
-- 1. take back write access from the client roles
revoke insert, update, delete on public.brands from authenticated, anon;
-- 2. RLS on
alter table public.brands enable row level security;
-- 3. one SELECT policy, scoped to the owner
create policy "owner reads own brand"
  on public.brands for select
  to authenticated
  using (owner_user_id = (select auth.uid()));
```

No INSERT/UPDATE/DELETE policies at all — absence plus revoked grants is the read-only
guarantee. Writes continue to work because the workers and admin paths use the
**service-role key**, which bypasses RLS. `apps/agency-site/apphosting.yaml` already
carries `SUPABASE_SERVICE_ROLE_KEY` as a RUNTIME-only secret.

Apply to: `brands`, `brand_profiles`, `brand_kit_files`, `brand_kit_assets`,
`pipeline_jobs`, `generated_sites`, `ad_assets`, `operate_projects`, `leads`.

**One table stays writable — see §4.**

> ⚠️ **Supabase change landing 30 October 2026:** new tables in `public` will require an
> explicit Postgres grant before the Data API can see them at all. That default is
> friendlier than today's, but it means any new table added after that date needs a
> deliberate grant. Worth knowing before it surprises a deploy.

### Testing it
Write one integration test that signs in as a non-admin and attempts an insert/update on
each locked table through the anon key. It must fail. Without that test this quietly
regresses the first time someone adds a table.

---

## 4. Lead capture — one pattern, four pages

### 4.1 Research: what converts

- **3–5 fields maximum.** Each additional field costs roughly **5–10%** conversion.
- **Ask the minimum now, profile progressively later.** Collect the one thing that
  qualifies them, then enrich after they are in.
- **Multi-step beats one long form** — same number of questions feels smaller.

Your instinct is right on all four pages: ask one thing (URL, idea, audit request,
questionnaire), *then* ask who they are.

### 4.2 The mistake to avoid

`UrlCaptureForm` currently passes the URL through the redirect as `?url=`. If the visitor
bounces at the signup screen, **the lead is lost** — you never learn a prospect typed
their URL in. At the top of four service pages that is the most valuable signal on the
site.

**Fix: persist the intent before asking for identity.**

New table:

```
lead_intents
  id            uuid pk
  service       'build' | 'video' | 'market' | 'educate'
  payload       jsonb        -- the URL, the video idea, the questionnaire answers
  email         text null    -- captured at step 2 if they get that far
  first_name    text null
  last_name     text null
  user_id       uuid null    -- backfilled on signup
  status        'new' | 'claimed' | 'contacted' | 'converted' | 'abandoned'
  source_path   text
  created_at    timestamptz
```

Flow: step 1 writes a `lead_intents` row and returns its id → step 2 collects name +
email and updates that row → signup attaches `user_id`. Abandon at any step and you still
have the row, and something worth following up.

**As built (2026-08-25):** step 2 is its own route, `/onboarding?intent=…&service=…`, not
a second panel inside the service-page form. Two reasons. The service page keeps one job —
ask the qualifying question — and a dedicated URL is something you can link to, measure,
and come back to. `/onboarding` then runs two screens: name + e-mail (which updates the
intent row), then password or Google (which creates the account and claims the intent).
Components: `components/LeadCaptureForm.tsx` → `components/OnboardingFlow.tsx`.

This is the **one table customers may INSERT into** (and only insert — no select, no
update). Rate-limit it and add a honeypot field; an unauthenticated insert endpoint gets
found.

### 4.3 Per page

| Page | Step 1 asks | Step 2 | Then |
|---|---|---|---|
| `/diensten/build` | Current website URL **or** Facebook/Instagram/LinkedIn link | first + last name, email | "Ik stuur je binnen 24 uur een eerste ontwerp" |
| `/diensten/video` | Free-text: what the video should show | first + last name, email | Confirmation + portal access |
| `/diensten/market` | "Vraag een gratis audit" (one click, no field) | first + last name, email | Confirmation + portal access |
| `/diensten/educate` | Questionnaire (multi-step) | first + last name, email | Personal setup — **hidden, see §5** |

**Build note:** the input is currently `type="url"`, which rejects `facebook.com/mijnzaak`
without a scheme. Accept a bare domain or social handle and normalise server-side —
`lib/url-guard.ts` already exists and is the right place.

**24-hour promise:** this appears in copy the moment it ships. It is a commitment on
every build lead. Either wire a notification so you actually see them, or soften the
wording. (Note: sending mail is admin-only per the global rules — the AI will not build
an automated sender. A dashboard queue in `apps/admin` is the right shape.)

Build one shared `<LeadCaptureForm service="..." />` component. Four bespoke forms will
drift.

---

## 5. The hidden consulting questionnaire

Requirement: build it, but nobody except admins sees it in production.

**Don't use a `NEXT_PUBLIC_` flag** — it ships to the browser and the route still exists.
Layer it:

1. **Route:** `/diensten/educate/setup`, not linked from anywhere.
2. **Gate in `middleware.ts`:** the agency-site middleware already resolves the Supabase
   session. Extend it to read `profiles.role` (as `apps/admin` does) and return a real
   **404** — not a redirect — for non-admins. A 404 reveals nothing; a redirect to
   `/login` announces the route exists.
3. **`robots: { index: false, follow: false }`** in the page metadata.
4. **Exclude from `app/sitemap.ts`** — it derives from `serviceSlugs`, so a sub-route is
   safe by default; keep it that way.
5. **Server-side re-check in the page itself.** Middleware is not a security boundary on
   its own.

That gives you a real page you can walk a client through in a call, invisible to everyone
else.

---

## 6. The portal — four tabs, read-only

**Naming, as built (2026-08-25).** The tabs are customer-facing words, not internal
module names, and the public header and the portal use the same four:

| Public nav / portal tab | Slug | Visible to |
|---|---|---|
| Website | `build` | everyone |
| Content | `video` | everyone |
| Marketing | `market` | everyone |
| Consulting | `educate` (site) / `operate` (portal) | **admins only** |

Consulting is hidden the same way the questionnaire is (§5): `hidden: true` in
`app/diensten/content.ts` drops the tab and the card, and `middleware.ts` returns a real
404 on `/diensten/educate`, `/diensten/operate` and `/app/operate` for anyone who is not
an admin. The flag is cosmetic; the middleware is the gate.

The header itself stays statically prerendered — the two session-dependent links
(Consulting, Portaal) are filled in client-side by `components/NavSession.tsx`, so
reading the session never turns the whole marketing site dynamic.

Each tab shows status plus whatever has been delivered:

| Tab | Delivered artefact | Source |
|---|---|---|
| Build | Live site link + preview thumbnail | `generated_sites` |
| Video | Inline player + download | new `video_deliverables` table, populated from the studio |
| Market | Connected channels, campaign status, results | `ad_assets` + channel connections (§7) |
| Operate | Project status + the setup document | `operate_projects` |

**Status model.** `buildStatusLabel()` already maps pipeline states to friendly Dutch.
Generalise it into one shared `statusLabel(service, status)` so all four tabs speak the
same language, and keep the labels honest — "Ik bekijk je aanvraag" beats a fake progress
bar.

**Video bridge.** The studio writes to **Firestore**, the portal reads **Postgres**. Do
not have the portal read Firestore. When you finish a video, an admin action copies the
final MP4 to Supabase Storage and writes a `video_deliverables` row. One direction, one
handoff, no cross-cloud reads on a customer request path.

---

## 7. Future — connecting Google Ads and Meta

You asked about letting clients connect their ad accounts. Research says **do not build
per-client OAuth for v1.**

### Google Ads
- The agency standard is an **MCC (manager account) link at Standard access**, with
  Admin and billing staying with the client.
- A **developer token lives on the MCC and covers every linked client account** — one
  token, not one per client.
- Every API call needs both an OAuth 2.0 offline-scope token **and** the developer-token
  header.
- Token tiers gate you: **Explorer** ≈ 2,880 ops/day → **Basic** 15,000/day → **Standard**
  uncapped. Basic is plenty at your volume; apply early, approval is not instant.

### Meta
- Equivalent is a **System User** in a Business portfolio with the client's ad account
  assigned to it — long-lived token, no per-user refresh dance.

### Recommendation
**v1: no API integration at all.** Client grants access to your MCC / Business portfolio
through the normal invite flow, and the portal shows a "Connected ✓" state plus results
you paste or sync manually. That delivers the visible value with none of the OAuth,
token-refresh or review burden.

**v2:** read-only reporting pull (spend, impressions, conversions) into `ad_assets`, on a
schedule, using the MCC developer token.

**v3:** write access, if ever.

On "MCP" — if you meant **Model Context Protocol** servers for Google/Meta Ads, those do
exist now and are maturing, but they are a tool for *you* to drive ads conversationally,
not a way for clients to connect accounts to your platform. Different problem; worth a
separate look once v2 reporting exists.

---

## 8. Phasing

| Phase | Work | Size | Blocks |
|---|---|---|---|
| **1** | Google OAuth on Supabase + Google provider in Firebase | S | — |
| **2** | `lead_intents` table + shared `LeadCaptureForm` + build-page URL normalisation | M | — |
| **3** | Video, Market capture forms wired to `lead_intents` | S | 2 |
| **4** | **Read-only lockdown**: L1 UI, L2 action guards, L3 revoke + RLS + the regression test | **L** | — |
| **5** | Portal: Video tab, shared status vocabulary, deliverable panels | M | 4 |
| **6** | `video_deliverables` table + admin publish action from the studio | M | 5 |
| **7** | Hidden consulting questionnaire behind the admin 404 gate | M | 1 |
| **8** | Admin queue in `apps/admin` for new `lead_intents` (the 24h promise) | M | 2 |
| **9** | *Later:* MCC / System User connection status, then reporting pull | L | — |

**Implemented 2026-08-25 in commit `2a5f928`** — phases 1–8 all done, except the
studio→portal publish action (part of 6) which is noted below. Confirmed there
are **no real customers yet**, so phase 4 was routine rather than urgent; it
still shipped first.

### What is left, and none of it is code

| # | Step | Where |
|---|---|---|
| 1 | Create a Google OAuth 2.0 client; add the Supabase callback to its authorised redirect URIs | GCP Console → Credentials |
| 2 | Paste client id + secret into Authentication → Providers → Google | Supabase dashboard |
| 3 | Add prod / dev / localhost origins to the redirect allow-list | Supabase dashboard |
| 4 | ~~`pnpm --filter @atelier/db migrate`~~ — **done 2026-08-25**, `lead_intents` + `video_deliverables` exist | terminal |
| 5 | ~~Apply `packages/db/sql/rls-and-auth.sql`~~ — **done 2026-08-25** | Supabase SQL editor |
| 6 | Create a **public** Storage bucket named `deliverables` — the video publish action uploads there | Supabase dashboard → Storage |
| 7 | Disable Anonymous, enable Google on Firebase (video studio) | Firebase console, or `configure-auth.ps1` |
| 8 | ~~Push branch + open PR~~ — **done**, PR #1 → `develop` | GitHub |
| 9 | Merge PR #1 (dev rollout), then `develop` → `main` (prod rollout) | GitHub UI — admin-only |

**Step 5 was the one that mattered**, and it is applied. Verified live with the
public anon key: insert into `lead_intents` → 201, select from it → 42501,
insert into `brands` → 42501, update `profiles` → 42501. Note `DIRECT_URL` is
IPv6-only and unreachable from the office machine — run DDL through the session
pooler (same host, port `5432`) instead.

Two smoke-test rows sit in `lead_intents` from that verification
(`smoke-20260825a` and one from the UI walkthrough, both `status = 'new'`).
They will show in the admin queue; deleting rows needs explicit approval, so
they are still there.

### Both earlier gaps are now closed

- **Studio → portal publish** — `apps/admin/app/(admin)/video/`. Pick a client,
  paste the studio's download URL *or* upload the MP4, and it lands in Supabase
  Storage with a `video_deliverables` row. Deliberately **not** storing the
  Firebase URL: ModelArk results expire in 24h, fal's in ~1h, and even a durable
  Firebase token dies with the studio project. A client's video should not
  depend on any of that. "Open enkel een slot" creates a `requested` row so the
  Video tab shows progress from day one instead of nothing for four days.
- **New-lead notification** — a count badge on the `/leads` sidebar entry, since
  email is admin-only under the global rules. Computed as a `COUNT` in the admin
  layout, wrapped in try/catch: a badge is not worth taking the admin app down
  for.

### Still open

- **Ad-channel connection (§7)** — nothing built. MCC / System User invite flow
  first, reporting pull second.

---

## 9. Open questions

1. **Does the portal have real customers today?** Determines whether phase 4 is urgent or
   routine.
2. **The 24-hour promise** — notification path? Right now nothing tells you a lead landed.
3. **Video length in the studio.** Copy now says **15 seconds**; `ENGINE_CAPS` allows
   4–30s per generation, so 15s is comfortably in range — but the director prompt and
   scene planning assume a longer film. Needs a pass in `pipeline.ts`.
4. **Does the consulting questionnaire feed anything**, or is it a document you fill in
   during a call?
5. **Marketing "free audit"** — what does the client actually receive, and who produces
   it? That is the deliverable the Market tab has to show.
6. **`.co` vs `.com`** — still unresolved from the video-studio work, still blocking a
   safe studio deploy.

---

## 10. Sources

- [Securing your API — Supabase Docs](https://supabase.com/docs/guides/api/securing-your-api)
- [Row Level Security — Supabase Docs](https://supabase.com/docs/guides/database/postgres/row-level-security)
- [Supabase RLS Best Practices — Makerkit](https://makerkit.dev/blog/tutorials/supabase-rls-best-practices)
- [Breaking change: tables not exposed to Data API automatically — Supabase Changelog](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically)
- [Login with Google — Supabase Docs](https://supabase.com/docs/guides/auth/social-login/auth-google)
- [Google OAuth with Next.js App Router + Supabase](https://dev.to/mohamed3on/how-to-add-google-oauth-to-nextjs-app-router-with-supabase-auth-f0e)
- [Google API access for PPC agencies](https://www.slobodan-jelisavac.com/en/blog/google-api-access-guide-for-agencies)
- [Google Ads MCC access vs direct access](https://www.webtonic.io/blog/google-ads-mcc-access-vs-direct-access)
- [Google Ads access: how clients grant agency permissions](https://authhub.co/blog/google-ads-access-agency)
- [SaaS signup flow best practices](https://kompassify.com/blog/signup-flow-best-practices)
- [Progressive profiling playbook](https://www.poptin.com/blog/progressive-profiling-popups/)
- [Lead generation form best practices](https://monday.com/blog/crm-and-sales/lead-generation-forms/)
