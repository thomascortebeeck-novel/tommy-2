# Slice 1 — Hosting Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up `apps/agency-site` on Cloudflare Pages with prod at `aiwebatelier.com` and persistent dev at `dev.aiwebatelier.com`. Hybrid SSR via `@astrojs/cloudflare` adapter. No new content — only the existing Hero / Pricing / Process / privacy / terms pages.

**Architecture:** Astro 5 in default `static` output mode with the Cloudflare adapter installed for future `prerender = false` opt-ins. Cloudflare Pages native git integration deploys from the existing `aiwebatelier` GitHub repo. `main` branch → prod project. `develop` branch → dev project. PR branches → preview URLs. Cloudflare DNS already manages `aiwebatelier.com`, so DNS records are added in the same dashboard.

**Tech Stack:** Astro 5, `@astrojs/cloudflare` adapter, Cloudflare Pages (free tier), Cloudflare DNS, GitHub git integration on Cloudflare side, pnpm 9 (workspace already configured).

**Workspace note:** All changes live inside the `aiwebatelier` git repo (the live monorepo). Specifically:
- Code changes touch `apps/agency-site/` only.
- Cloudflare Pages config + DNS are manual one-time ops in the Cloudflare dashboard.
- Branch `develop` does not yet exist — create it as part of this slice.

**Reference doc:** `aiwebatelier-spec/docs/superpowers/specs/2026-06-01-agency-site-blog-aios-intake-design.md` (section 6, "Hosting" + "Astro Cloudflare adapter config").

---

## Task 1: Create `develop` branch on the `aiwebatelier` repo

**Files:** None.

- [ ] **Step 1: Create and push `develop` from `main`**

```bash
cd "C:/Users/ThomasCortebeeck/aiwebatelier"
git checkout main
git pull origin main
git checkout -b develop
git push -u origin develop
```

- [ ] **Step 2: Verify both branches exist on remote**

```bash
git ls-remote --heads origin
```

Expected: both `refs/heads/main` and `refs/heads/develop` listed.

- [ ] **Step 3: Switch back to a feature branch for the slice 1 work**

```bash
git checkout -b feat/cf-pages-hosting
```

---

## Task 2: Install `@astrojs/cloudflare` adapter

**Files:**
- Modify: `apps/agency-site/package.json`
- Modify: `apps/agency-site/astro.config.mjs`

- [ ] **Step 1: Add the adapter dependency**

```bash
cd "C:/Users/ThomasCortebeeck/aiwebatelier"
pnpm --filter agency-site add @astrojs/cloudflare
```

Expected: `apps/agency-site/package.json` now lists `"@astrojs/cloudflare"` under `dependencies` (version `^12.x` or similar — let pnpm pick the latest compatible with Astro 5).

- [ ] **Step 2: Update astro.config.mjs**

Replace the contents of `apps/agency-site/astro.config.mjs` with:

```js
import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import cloudflare from "@astrojs/cloudflare";

export default defineConfig({
  site: "https://aiwebatelier.com",
  output: "static",
  adapter: cloudflare({
    platformProxy: { enabled: true },
  }),
  integrations: [sitemap()],
});
```

- [ ] **Step 3: Verify the build still works locally**

```bash
pnpm --filter agency-site build
```

Expected: build completes, `dist/` populated with the 3 existing pages, no adapter errors. If Astro complains about a missing peer dep, install it per the error message.

- [ ] **Step 4: Commit**

```bash
git add apps/agency-site/package.json apps/agency-site/astro.config.mjs pnpm-lock.yaml
git commit -m "agency-site: add cloudflare adapter for hybrid SSR"
```

---

## Task 3: Add a build-output marker for verification

**Files:**
- Create: `apps/agency-site/public/_health.json`

Purpose: a tiny static file we can curl post-deploy to confirm the site serves correctly.

- [ ] **Step 1: Create the file**

```json
{ "ok": true, "service": "agency-site", "slice": "1-hosting-foundation" }
```

- [ ] **Step 2: Commit**

```bash
git add apps/agency-site/public/_health.json
git commit -m "agency-site: add _health.json deploy marker"
```

---

## Task 4: Merge into `develop` to trigger the dev build (after Cloudflare project exists)

This task depends on Task 6 — keep the feature branch open until the Cloudflare projects exist.

- [ ] **Step 1: Merge `feat/cf-pages-hosting` into `develop`**

```bash
git checkout develop
git merge --no-ff feat/cf-pages-hosting
git push origin develop
```

- [ ] **Step 2: Wait for Cloudflare to build (visible in dashboard)**. Expect 1-3 min.

- [ ] **Step 3: Curl the dev URL** (after Task 6 sets DNS)

```bash
curl https://dev.aiwebatelier.com/_health.json
```

Expected: `{ "ok": true, "service": "agency-site", "slice": "1-hosting-foundation" }`.

---

## Task 5: Cloudflare Pages — create two projects (manual one-time setup)

**Manual operator task in the Cloudflare dashboard. No code changes.**

- [ ] **Step 1: Log into Cloudflare → Workers & Pages → Create application → Pages → Connect to Git**

- [ ] **Step 2: Authorize Cloudflare on the `aiwebatelier` GitHub repo** (if not already connected for a prior project)

- [ ] **Step 3: Create the prod project**

- Project name: `aiwebatelier-prod`
- Production branch: `main`
- Framework preset: Astro
- Build command: `cd apps/agency-site && pnpm install && pnpm build`
  *Note: if Cloudflare auto-detects the pnpm workspace correctly, the standard `pnpm install && pnpm --filter agency-site build` may work. Adjust on first build if needed.*
- Build output directory: `apps/agency-site/dist`
- Root directory: leave blank (repo root)
- Environment variables: none yet for slice 1
- Node version: pin to `20` (Cloudflare default may be older)

- [ ] **Step 4: Create the dev project**

- Project name: `aiwebatelier-dev`
- Production branch: `develop`
- All other settings identical to prod

- [ ] **Step 5: First build on each project**

Trigger via the dashboard's "Retry deployment" button on each, OR push an empty commit to each branch. Wait for green. Note the `*.pages.dev` URLs Cloudflare assigns (e.g. `aiwebatelier-prod.pages.dev`, `aiwebatelier-dev.pages.dev`).

- [ ] **Step 6: Verify default URLs serve**

```bash
curl https://aiwebatelier-prod.pages.dev/_health.json
curl https://aiwebatelier-dev.pages.dev/_health.json
```

Both should return the health JSON.

---

## Task 6: Cloudflare DNS — point custom domains at the projects

**Manual operator task in the Cloudflare dashboard.**

- [ ] **Step 1: Apex `aiwebatelier.com` → prod project**

In `aiwebatelier-prod` project → Custom domains → Set up a custom domain → enter `aiwebatelier.com`. Cloudflare adds the necessary CNAME flattening on the apex (since the zone is already in Cloudflare DNS).

Proxy status: **proxied (orange cloud)**.

- [ ] **Step 2: `dev.aiwebatelier.com` → dev project**

In `aiwebatelier-dev` project → Custom domains → Set up a custom domain → enter `dev.aiwebatelier.com`. Cloudflare auto-creates the CNAME record pointing to `aiwebatelier-dev.pages.dev`.

Proxy status: **proxied (orange cloud)**.

- [ ] **Step 3: Wait for SSL certificates to provision** (~5-15 min for both)

- [ ] **Step 4: Verify the custom domains serve**

```bash
curl https://aiwebatelier.com/_health.json
curl https://dev.aiwebatelier.com/_health.json
```

Both should return the health JSON. If either returns a 404 or SSL error, wait another 10 min for cert provisioning.

---

## Task 7: Gate `dev.aiwebatelier.com` behind Cloudflare Access (basic auth)

Prevents `dev.` from being indexed by Google and from being accessible to anyone with the URL. Free with Cloudflare Pages.

**Manual operator task in the Cloudflare dashboard.**

- [ ] **Step 1: Cloudflare Zero Trust → Access → Applications → Add an application → Self-hosted**

- Application name: `agency-site-dev`
- Subdomain: `dev`
- Domain: `aiwebatelier.com`
- Session duration: 24 hours

- [ ] **Step 2: Policy**

- Policy name: `Thomas only`
- Action: Allow
- Include rule: Emails → `thomas.cortebeeck@streamz.be` (or whichever Google account Thomas uses for ops)

- [ ] **Step 3: Identity provider**

- Use the default One-Time-PIN identity provider (no Google OAuth setup needed for slice 1)

- [ ] **Step 4: Verify**

Open `https://dev.aiwebatelier.com` in a private browser window. Expected: Cloudflare Access login prompt. Enter Thomas's email, receive a one-time PIN via email, enter it. Site loads.

- [ ] **Step 5: Open from Thomas's main browser**

Expected: same flow. Cookie sets for 24h. Subsequent visits within 24h are passwordless.

---

## Task 8: Merge to `main` for first prod deploy

- [ ] **Step 1: Open a PR `feat/cf-pages-hosting` → `main`**

```bash
gh pr create --base main --head feat/cf-pages-hosting `
  --title "agency-site: hosting foundation on Cloudflare Pages" `
  --body "Slice 1 of 5. Adds @astrojs/cloudflare adapter, health endpoint. CF Pages projects + DNS configured manually per docs/superpowers/plans/2026-06-01-slice-1-hosting-foundation.md."
```

- [ ] **Step 2: Cloudflare creates a preview URL for the PR**

Visible as a PR status check. Verify the preview URL serves `_health.json`.

- [ ] **Step 3: Merge the PR**

```bash
gh pr merge --merge
```

- [ ] **Step 4: Verify prod build completes**

Watch the Cloudflare dashboard for the new deployment on `aiwebatelier-prod`. Should complete in 1-3 min.

- [ ] **Step 5: Curl prod**

```bash
curl https://aiwebatelier.com/_health.json
curl https://aiwebatelier.com/
```

Both should return content. The `/` response should contain the existing Hero / Pricing / Process / Contact / Footer sections.

---

## Task 9: Add a `DEPLOY-AGENCY.md` documenting the setup

**Files:**
- Create: `aiwebatelier/DEPLOY-AGENCY.md`

Mirrors the existing `DEPLOY.md` pattern but for the agency-site → Cloudflare Pages flow.

- [ ] **Step 1: Author the doc**

The doc must cover:
- The two Cloudflare Pages projects (`aiwebatelier-prod`, `aiwebatelier-dev`)
- Build command + output dir + root + Node version
- The branch model (`main` → prod, `develop` → dev, PRs → previews)
- DNS records mapping
- Cloudflare Access policy for `dev.aiwebatelier.com`
- Rollback procedure (in CF dashboard: Deployments → pick old → "Rollback")
- The `_health.json` smoke-test pattern

Keep it short — 1-2 pages, like a runbook, not exhaustive.

- [ ] **Step 2: Commit and push**

```bash
git checkout main
git pull
git checkout -b docs/deploy-agency
# author the file
git add DEPLOY-AGENCY.md
git commit -m "docs: add agency-site deploy runbook"
gh pr create --base main --head docs/deploy-agency --title "docs: agency-site deploy runbook"
gh pr merge --merge
```

---

## Self-review checklist (before declaring slice 1 done)

- [ ] `https://aiwebatelier.com/` serves the existing agency-site home page.
- [ ] `https://aiwebatelier.com/_health.json` returns `{ ok: true, ... }`.
- [ ] `https://dev.aiwebatelier.com/` is gated by Cloudflare Access and serves the same content for logged-in Thomas.
- [ ] A PR opened on the repo gets a preview URL from Cloudflare.
- [ ] `DEPLOY-AGENCY.md` exists and is accurate.
- [ ] `develop` branch exists on the remote.
- [ ] The `firebase.json` `apps/agency-site/**` ignore entry is **still in place** (admin deploy must continue working — verify by running `firebase apphosting:rollouts:list admin --project=aiwebatelier-spine` shows the latest admin rollout is still healthy).
