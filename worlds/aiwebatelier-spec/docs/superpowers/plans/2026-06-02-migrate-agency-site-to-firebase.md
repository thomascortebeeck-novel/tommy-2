# Plan — Migrate agency-site from Cloudflare Pages → Firebase App Hosting

> **Status:** Draft, awaiting Thomas confirmation before execution.
> **Scope:** Move `aiwebatelier.com` (prod) and `dev.aiwebatelier.com` (dev) off Cloudflare Pages and onto Firebase App Hosting, alongside the existing admin app. Leave `local-worker`'s per-customer `*.pages.dev` projects untouched on Cloudflare Pages.

---

## 1. Goal & rationale

**Why this change:** Consolidate all "atelier-owned" surfaces on one platform (Firebase) so deploys, logs, secrets, and billing live in one place. Reserve Cloudflare Pages exclusively for the per-customer AI-generated micro-sites that `local-worker` ships — that's a different shape of workload (one CF project per lead, throwaway).

**End-state hosting map:**

| Surface | Platform | Backend / project | Branch |
|---|---|---|---|
| `aiwebatelier.com` | Firebase App Hosting | `agency-site-prod` (new) | `main` |
| `dev.aiwebatelier.com` | Firebase App Hosting | `agency-site-dev` (new) | `develop` |
| `admin.aiwebatelier.com` | Firebase App Hosting | `aiwebatelier` (existing) | `main` |
| `<slug>.pages.dev` | Cloudflare Pages | one per lead | n/a |

DNS continues to be managed by Cloudflare DNS (the zone stays at Cloudflare — we only change the records).

## 2. Architecture before vs after

**Astro runtime change** is the load-bearing piece. We currently run on Cloudflare's workerd runtime via `@astrojs/cloudflare`. Firebase App Hosting runs Node.js on Cloud Run via Google's buildpacks. That means:

- `@astrojs/cloudflare` → `@astrojs/node` (standalone mode)
- `Astro.locals.runtime.env` references → `process.env`
- `nodejs_compat` compatibility flag → irrelevant, dropped
- `wrangler.toml` / `_routes.json` / `_headers` (if present) → irrelevant, dropped
- The lazy `fileURLToPath` workaround in `packages/db/src/client.ts` → can stay (harmless on Node), no need to revert
- `getDb(runtimeEnv)` factory in `apps/agency-site/src/lib/db.ts` → can stay, it already falls back to `process.env` (verified — lines 22-25 of that file)

**No DB schema change.** Supabase connection works the same; only the consumer environment differs.

## 3. Key decisions (defaults flagged — push back if any feel wrong)

1. **Single Firebase project (`aiwebatelier-spine`) holds all three backends.** Lowest friction; admin's secrets are already there. Default: ✅
2. **Keep `dev.aiwebatelier.com` as its own backend** (`agency-site-dev`, develop branch). Matches current model so the slice 1 dev/prod split survives. Default: ✅
3. **Keep SSR for blog routes** (don't go full static). Same behavior as today; Astro Node adapter handles `prerender = false` natively. Trade-off: cold-start latency on first request (Cloud Run). For a marketing/blog site this is fine. Default: ✅
4. **No Cloudflare Access on `dev.aiwebatelier.com`.** Originally slice 1 deferred this. Firebase App Hosting doesn't have a free equivalent. Options later: Firebase Auth-gated middleware, or just leave dev URL discoverable + robots-noindex. Default: noindex + accept it's findable.
5. **Cloudflare Pages projects (`aiwebatelier-prod`, `aiwebatelier-dev`) get deleted** at the end (not paused). Cleanest. Default: ✅
6. **Cloudflare DNS zone stays at Cloudflare.** Only the records change. The Cloudflare API token already has Zone:Edit scope from slice 1 — we'll reuse it. Default: ✅

If any default flips, the plan adjusts but the skeleton stays the same.

## 4. Migration phases (overview)

```
Phase A  Code changes (adapter swap)            Tasks 1–4
Phase B  Firebase backend creation              Tasks 5–7  ← Thomas console actions
Phase C  First deploy to *.run.app                Tasks 8–9
Phase D  DNS prep (lower TTL)                    Task 10
Phase E  Custom domain claim at Firebase         Task 11   ← Thomas console action
Phase F  DNS cutover at Cloudflare               Task 12
Phase G  Verify + smoke test                     Task 13
Phase H  Decommission CF Pages projects          Task 14
Phase I  Docs + cleanup                          Task 15
```

Phases A–C can all happen on a branch with zero impact on the live site. Cutover risk is concentrated in Phase F. Phase D (TTL lowering) goes first so we can roll back fast if cutover misbehaves.

---

## Task 1: Pre-flight inventory (read-only, PowerShell)

**Goal:** confirm assumptions before touching anything.

- [ ] **Step 1.1: Confirm Firebase project and current backend**

```powershell
firebase projects:list
firebase apphosting:backends:list --project=aiwebatelier-spine
```

Expected: `aiwebatelier-spine` project exists; one backend (`aiwebatelier`) listed in region `europe-west1` (or whatever admin uses).

- [ ] **Step 1.2: Audit agency-site for CF-specific code references**

```powershell
Select-String -Path "C:/Users/ThomasCortebeeck/aiwebatelier/apps/agency-site/**/*.astro","C:/Users/ThomasCortebeeck/aiwebatelier/apps/agency-site/**/*.ts","C:/Users/ThomasCortebeeck/aiwebatelier/apps/agency-site/**/*.mjs" -Pattern "Astro.locals.runtime|platformProxy|nodejs_compat|wrangler" -Recurse
```

Output is the canonical edit list for Task 3.

- [ ] **Step 1.3: Confirm the develop branch tracks the right commit**

```powershell
git -C "C:/Users/ThomasCortebeeck/aiwebatelier" fetch origin
git -C "C:/Users/ThomasCortebeeck/aiwebatelier" log --oneline --decorate origin/main..origin/develop
git -C "C:/Users/ThomasCortebeeck/aiwebatelier" log --oneline --decorate origin/develop..origin/main
```

Either side should be empty or near-empty. If develop is behind main, we'll fast-forward it before creating the dev backend.

---

## Task 2: Branch + Astro adapter swap

**Files:**
- Modify: `apps/agency-site/package.json` (remove `@astrojs/cloudflare`, add `@astrojs/node`)
- Modify: `apps/agency-site/astro.config.mjs`

- [ ] **Step 2.1: New feature branch**

```powershell
git -C "C:/Users/ThomasCortebeeck/aiwebatelier" checkout main
git -C "C:/Users/ThomasCortebeeck/aiwebatelier" pull
git -C "C:/Users/ThomasCortebeeck/aiwebatelier" checkout -b feat/agency-firebase-migration
```

- [ ] **Step 2.2: Swap adapter dependency**

```powershell
cd "C:/Users/ThomasCortebeeck/aiwebatelier"; pnpm --filter agency-site remove "@astrojs/cloudflare"; pnpm --filter agency-site add "@astrojs/node"
```

- [ ] **Step 2.3: Rewrite astro.config.mjs**

Replace contents with:

```js
import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import node from "@astrojs/node";

export default defineConfig({
  site: "https://aiwebatelier.com",
  output: "static",
  adapter: node({ mode: "standalone" }),
  integrations: [sitemap()],
});
```

Note: `output: "static"` + Node adapter = "hybrid" behavior (static by default, SSR for `prerender = false` routes). Same shape as the current CF setup, just a different runtime.

- [ ] **Step 2.4: Local build smoke test**

```powershell
cd "C:/Users/ThomasCortebeeck/aiwebatelier"; pnpm --filter agency-site build
```

Expected: build succeeds, `dist/server/entry.mjs` exists (proof the Node adapter wired up).

- [ ] **Step 2.5: Local SSR smoke test**

```powershell
cd "C:/Users/ThomasCortebeeck/aiwebatelier/apps/agency-site"; $env:DATABASE_URL = (Get-Content ../../.env | Select-String "^DATABASE_URL=" | ForEach-Object { $_.Line.Substring(13) }); node ./dist/server/entry.mjs
```

In another PS window:

```powershell
curl http://localhost:4321/_health.json
curl http://localhost:4321/blog
curl http://localhost:4321/blog/een-eigen-ai-besturingssysteem-bouwen
```

All three should return 200. Kill the dev server when done (`Ctrl-C`).

---

## Task 3: Strip CF-specific runtime calls

**Files:** whichever Step 1.2 surfaces. Expected suspects:
- `apps/agency-site/src/pages/blog/index.astro`
- `apps/agency-site/src/pages/blog/[slug].astro`
- `apps/agency-site/src/pages/blog/rss.xml.ts`

- [ ] **Step 3.1: Replace `Astro.locals.runtime.env` with `process.env`**

Pattern to apply across every file Step 1.2 listed:

```diff
- const env = Astro.locals.runtime.env;
- const db = getDb(env);
+ const db = getDb(process.env);
```

(`getDb` already falls back to `process.env` if `runtimeEnv` is undefined — could even drop the arg. Passing `process.env` is explicit and clear.)

- [ ] **Step 3.2: Drop any `Locals` type augmentation**

If `apps/agency-site/src/env.d.ts` declares `App.Locals` with `runtime`, simplify it back to plain `{}`. The Node adapter doesn't populate `runtime`.

- [ ] **Step 3.3: Rebuild and re-run the local smoke test**

```powershell
cd "C:/Users/ThomasCortebeeck/aiwebatelier"; pnpm --filter agency-site build
```

Must still return 200 on all three blog URLs locally (same as Step 2.5).

- [ ] **Step 3.4: Commit**

```powershell
git -C "C:/Users/ThomasCortebeeck/aiwebatelier" add apps/agency-site pnpm-lock.yaml
git -C "C:/Users/ThomasCortebeeck/aiwebatelier" commit -m "agency-site: swap CF adapter for @astrojs/node"
```

---

## Task 4: Create `apphosting.yaml` for agency-site

Firebase App Hosting reads `apphosting.yaml` from the backend's `rootDir`. Admin doesn't have one (it relies on `firebase.json` defaults), but for agency-site we want explicit Node version + secret wiring.

**File:** Create `apps/agency-site/apphosting.yaml`

- [ ] **Step 4.1: Author the file**

```yaml
runConfig:
  minInstances: 0
  maxInstances: 2
  concurrency: 80
  cpu: 1
  memoryMiB: 512

env:
  - variable: NODE_VERSION
    value: "20"
  - variable: SUPABASE_DATABASE_URL
    secret: supabase-database-url
  - variable: DATABASE_URL
    secret: supabase-database-url
```

The secret name `supabase-database-url` should already exist in Google Secret Manager (admin uses it). Verify with Task 6.

- [ ] **Step 4.2: Extend `firebase.json` to register the new backends**

The current `firebase.json` has a single `apphosting` block. Convert it to an array so both the admin and agency backends are declared:

```json
{
  "apphosting": [
    {
      "backendId": "aiwebatelier",
      "rootDir": "apps/admin",
      "ignore": [
        "node_modules",
        ".git",
        "firebase-debug.log",
        "firebase-debug.*.log",
        "data/",
        "**/test-results/**",
        "**/playwright-report/**",
        "apps/agency-site/**",
        "apps/local-worker/**"
      ]
    },
    {
      "backendId": "agency-site-prod",
      "rootDir": "apps/agency-site",
      "ignore": [
        "node_modules",
        ".git",
        "firebase-debug.log",
        "firebase-debug.*.log",
        "apps/admin/**",
        "apps/local-worker/**"
      ]
    },
    {
      "backendId": "agency-site-dev",
      "rootDir": "apps/agency-site",
      "ignore": [
        "node_modules",
        ".git",
        "firebase-debug.log",
        "firebase-debug.*.log",
        "apps/admin/**",
        "apps/local-worker/**"
      ]
    }
  ]
}
```

(If Firebase CLI rejects the array form, fall back to creating each backend via console or `firebase apphosting:backends:create` — Task 5 covers that.)

- [ ] **Step 4.3: Commit**

```powershell
git -C "C:/Users/ThomasCortebeeck/aiwebatelier" add apps/agency-site/apphosting.yaml firebase.json
git -C "C:/Users/ThomasCortebeeck/aiwebatelier" commit -m "agency-site: add apphosting.yaml + register backends in firebase.json"
git -C "C:/Users/ThomasCortebeeck/aiwebatelier" push -u origin feat/agency-firebase-migration
```

---

## Task 5: Create the two new App Hosting backends — **Thomas action required**

Firebase backends need a GitHub repo authorization step that must happen in the browser. Once authorized, subsequent backends in the same project can be created via CLI.

> **Why this can't be fully PowerShell:** Firebase's GitHub OAuth handshake for App Hosting only runs interactively in the console. After the first repo-auth, the CLI can spawn new backends against that already-authorized repo.

- [ ] **Step 5.1: Open Firebase Console**

`https://console.firebase.google.com/project/aiwebatelier-spine/apphosting`

- [ ] **Step 5.2: Click "Create backend" → choose `aiwebatelier` GitHub repo** (already authorized for admin, should appear without re-OAuth)

Configure backend #1:
- **Backend ID:** `agency-site-prod`
- **Live branch:** `main`
- **Root directory:** `apps/agency-site`
- **Region:** `europe-west1` (same as admin — confirms in Step 1.1)
- **Custom domain:** skip for now (Task 11 handles it)

- [ ] **Step 5.3: Repeat for backend #2**

- **Backend ID:** `agency-site-dev`
- **Live branch:** `develop`
- **Root directory:** `apps/agency-site`
- **Region:** `europe-west1`

- [ ] **Step 5.4: Verify both backends listed**

```powershell
firebase apphosting:backends:list --project=aiwebatelier-spine
```

Expected: 3 backends — `aiwebatelier`, `agency-site-prod`, `agency-site-dev`. Note the assigned default URLs (`*.run.app` or `*.firebaseapp.com` form).

---

## Task 6: Wire the Supabase secret to the new backends (PowerShell)

- [ ] **Step 6.1: Confirm the secret exists in Secret Manager**

```powershell
firebase apphosting:secrets:list --project=aiwebatelier-spine
```

Expected: `supabase-database-url` (the name admin uses). If not, Thomas needs to identify which secret name admin uses today — check the admin backend's env config in the Firebase Console.

- [ ] **Step 6.2: Grant the new backends access to the secret**

```powershell
firebase apphosting:secrets:grantaccess supabase-database-url --backend=agency-site-prod --project=aiwebatelier-spine
firebase apphosting:secrets:grantaccess supabase-database-url --backend=agency-site-dev --project=aiwebatelier-spine
```

This is per-backend; admin's existing access doesn't extend automatically.

---

## Task 7: Push `develop` so dev backend can deploy

The feature branch is `feat/agency-firebase-migration`. The `develop` backend deploys from `develop`. We can merge to `develop` first to validate the adapter swap on a Firebase URL before touching `main`.

- [ ] **Step 7.1: Fast-forward `develop` to current `main` (if needed)**

```powershell
git -C "C:/Users/ThomasCortebeeck/aiwebatelier" checkout develop; git -C "C:/Users/ThomasCortebeeck/aiwebatelier" pull; git -C "C:/Users/ThomasCortebeeck/aiwebatelier" merge --ff-only origin/main
```

- [ ] **Step 7.2: Merge the migration branch into develop**

```powershell
git -C "C:/Users/ThomasCortebeeck/aiwebatelier" merge --no-ff feat/agency-firebase-migration; git -C "C:/Users/ThomasCortebeeck/aiwebatelier" push origin develop
```

- [ ] **Step 7.3: Watch the dev backend build in Firebase Console**

Or via CLI:

```powershell
firebase apphosting:rollouts:list agency-site-dev --project=aiwebatelier-spine
```

Expected: build kicks off automatically (the GitHub integration triggers on push to `develop`). 5-10 min to complete.

---

## Task 8: Smoke test dev backend on its default URL

- [ ] **Step 8.1: Get the default URL**

```powershell
firebase apphosting:backends:get agency-site-dev --project=aiwebatelier-spine
```

Look for the `uri` field (`https://agency-site-dev--aiwebatelier-spine.<region>.hosted.app` shape).

- [ ] **Step 8.2: Curl the three SSR routes**

```powershell
$base = "<paste uri from step 8.1>"
curl.exe "$base/_health.json"
curl.exe "$base/blog"
curl.exe "$base/blog/een-eigen-ai-besturingssysteem-bouwen"
curl.exe "$base/blog/rss.xml"
```

All four should return 200. The `/blog` HTML must contain the Dutch title "Een eigen AI-besturingssysteem bouwen" (proof DB read worked from Cloud Run).

- [ ] **Step 8.3: If any 5xx, check Cloud Run logs**

```powershell
firebase apphosting:rollouts:list agency-site-dev --project=aiwebatelier-spine
```

Or in the console → Logs. Most likely failure modes: secret not bound (Task 6 missed), or `getDb(process.env)` not picking up the right key — check the secret variable maps to both `SUPABASE_DATABASE_URL` and `DATABASE_URL` (Task 4.1).

---

## Task 9: Merge to main, deploy prod backend (still on default URL)

Once dev is green, push to main.

- [ ] **Step 9.1: PR feat → main**

```powershell
gh pr create --repo thomas-aiwebatelier/aiwebatelier --base main --head feat/agency-firebase-migration --title "agency-site: migrate to Firebase App Hosting" --body "Swaps @astrojs/cloudflare for @astrojs/node. Adds apphosting.yaml. See aiwebatelier-spec/docs/superpowers/plans/2026-06-02-migrate-agency-site-to-firebase.md."
```

- [ ] **Step 9.2: Merge**

```powershell
gh pr merge --merge --repo thomas-aiwebatelier/aiwebatelier
```

- [ ] **Step 9.3: Wait for `agency-site-prod` build (5-10 min)**

```powershell
firebase apphosting:rollouts:list agency-site-prod --project=aiwebatelier-spine
```

- [ ] **Step 9.4: Smoke test prod default URL**

Same four curls as Step 8.2 against the `agency-site-prod` URL. All 200 before proceeding.

**⚠️ At this point the SITE IS RUNNING on Firebase but `aiwebatelier.com` STILL points to Cloudflare Pages.** No user impact yet.

---

## Task 10: Lower DNS TTL on `aiwebatelier.com` records (PowerShell, prep)

Cuts rollback time from hours to minutes if Task 12 cutover goes sideways.

- [ ] **Step 10.1: Inventory current records**

```powershell
$zoneId = "1ed70487166e9dfe81b791081c0b1d2c"   # aiwebatelier.com zone, from slice 1
$h = @{ "Authorization" = "Bearer $env:CLOUDFLARE_API_TOKEN"; "Content-Type" = "application/json" }
Invoke-RestMethod -Headers $h -Uri "https://api.cloudflare.com/client/v4/zones/$zoneId/dns_records?per_page=50" | ConvertTo-Json -Depth 6
```

Expect to see CNAME `aiwebatelier.com` → `aiwebatelier-prod.pages.dev` and `dev.aiwebatelier.com` → `aiwebatelier-dev.pages.dev` (created manually in slice 1).

- [ ] **Step 10.2: PATCH each record's TTL to 120 seconds**

```powershell
# Replace $recId with the id from Step 10.1 for each record
$body = @{ ttl = 120 } | ConvertTo-Json
Invoke-RestMethod -Headers $h -Method PATCH -Uri "https://api.cloudflare.com/client/v4/zones/$zoneId/dns_records/$recId" -Body $body
```

If records show TTL `1` (Cloudflare "auto" for proxied records), they're already effectively low-TTL — proxied records cache at Cloudflare's edge, not at end-user resolvers. In that case skip this task.

---

## Task 11: Verify `aiwebatelier.com` at Firebase — **Thomas action required**

Firebase requires domain ownership verification before serving traffic for a custom hostname. This is a one-time browser dance that emits a TXT challenge.

- [ ] **Step 11.1: In Firebase Console → App Hosting → agency-site-prod → Custom domains → Add**

Enter `aiwebatelier.com`. Firebase will prompt with one of two options — pick **A record / verification only** (since we want to control the actual A/CNAME ourselves at Cloudflare).

- [ ] **Step 11.2: Firebase shows a TXT challenge — copy it**

Form: `_acme-challenge.aiwebatelier.com TXT <value>` or `firebase-domain-verification.aiwebatelier.com TXT <value>`.

- [ ] **Step 11.3: Create that TXT record at Cloudflare via PowerShell**

```powershell
$body = @{
  type = "TXT"
  name = "<challenge name from step 11.2>"
  content = "<challenge value>"
  ttl = 300
} | ConvertTo-Json
Invoke-RestMethod -Headers $h -Method POST -Uri "https://api.cloudflare.com/client/v4/zones/$zoneId/dns_records" -Body $body
```

- [ ] **Step 11.4: Back in Firebase Console, click "Verify"**

Firebase polls DNS; verification completes in 1-15 min. After verification Firebase shows the actual A/AAAA records you need to point at it.

- [ ] **Step 11.5: Repeat 11.1–11.4 for `dev.aiwebatelier.com` against `agency-site-dev`**

---

## Task 12: DNS cutover at Cloudflare — **the moment of truth** (PowerShell)

Tear down the CNAME → CF Pages records; replace with the A/AAAA records Firebase gave us in Step 11.4.

- [ ] **Step 12.1: Delete the CF Pages CNAMEs**

```powershell
# For each of the two CNAME records (apex aiwebatelier.com → aiwebatelier-prod.pages.dev, and dev.aiwebatelier.com → aiwebatelier-dev.pages.dev)
Invoke-RestMethod -Headers $h -Method DELETE -Uri "https://api.cloudflare.com/client/v4/zones/$zoneId/dns_records/$recId"
```

- [ ] **Step 12.2: Create the Firebase A records**

For each (apex + dev), create one A record per IP Firebase gave us, then any AAAA records if Firebase provided IPv6:

```powershell
$body = @{
  type = "A"
  name = "aiwebatelier.com"      # or "dev.aiwebatelier.com"
  content = "<IP from Firebase>"
  ttl = 300
  proxied = $false                # IMPORTANT: keep unproxied — Firebase handles its own TLS
} | ConvertTo-Json
Invoke-RestMethod -Headers $h -Method POST -Uri "https://api.cloudflare.com/client/v4/zones/$zoneId/dns_records" -Body $body
```

> **Why `proxied = $false`:** Firebase App Hosting issues its own Let's Encrypt cert and expects direct connections. If we leave the orange cloud on (proxied), we get a TLS chain mismatch / 525 error. The trade-off is losing Cloudflare's CDN edge cache for the apex — but Firebase has its own CDN in front of Cloud Run.

- [ ] **Step 12.3: Clear Cloudflare's edge cache (just in case)**

```powershell
$body = @{ purge_everything = $true } | ConvertTo-Json
Invoke-RestMethod -Headers $h -Method POST -Uri "https://api.cloudflare.com/client/v4/zones/$zoneId/purge_cache" -Body $body
```

- [ ] **Step 12.4: Local DNS flush**

```powershell
ipconfig /flushdns
Clear-DnsClientCache
```

(Same fix that surfaced in slice 1.)

---

## Task 13: Smoke test the live cutover (PowerShell)

- [ ] **Step 13.1: Wait 60s for DNS to propagate**, then curl prod

```powershell
curl.exe -v "https://aiwebatelier.com/_health.json"
curl.exe -v "https://aiwebatelier.com/blog"
curl.exe -v "https://aiwebatelier.com/blog/een-eigen-ai-besturingssysteem-bouwen"
curl.exe -v "https://aiwebatelier.com/blog/rss.xml"
```

All four should return 200. The `Server:` header should change from `cloudflare` to something Google-flavored (e.g. `Google Frontend`). The cert subject should now be a Firebase-issued LE cert.

- [ ] **Step 13.2: Same checks against dev**

```powershell
curl.exe -v "https://dev.aiwebatelier.com/_health.json"
curl.exe -v "https://dev.aiwebatelier.com/blog"
```

- [ ] **Step 13.3: Browser smoke test**

Thomas opens both in incognito + main browser. Verify the Dutch blog post renders with all SVGs (the SVGs are served as static assets — must still 200).

If anything fails, see Rollback section below.

---

## Task 14: Decommission Cloudflare Pages projects (PowerShell)

Only after Task 13 passes for 24h+ (optional safety window) or immediately if Thomas is confident.

- [ ] **Step 14.1: Delete `aiwebatelier-prod` and `aiwebatelier-dev` projects**

```powershell
$acctId = "<account id, slice 1>"
Invoke-RestMethod -Headers $h -Method DELETE -Uri "https://api.cloudflare.com/client/v4/accounts/$acctId/pages/projects/aiwebatelier-prod"
Invoke-RestMethod -Headers $h -Method DELETE -Uri "https://api.cloudflare.com/client/v4/accounts/$acctId/pages/projects/aiwebatelier-dev"
```

- [ ] **Step 14.2: Confirm gone**

```powershell
Invoke-RestMethod -Headers $h -Uri "https://api.cloudflare.com/client/v4/accounts/$acctId/pages/projects" | ConvertTo-Json -Depth 4
```

The result list should no longer include the two agency projects. Customer projects (`local-worker` deployments) untouched.

- [ ] **Step 14.3: Reset DNS TTLs back to "auto"** (the Step 10.2 lowering)

```powershell
# Get current Firebase A records, PATCH ttl back to 1 (auto)
$body = @{ ttl = 1 } | ConvertTo-Json
Invoke-RestMethod -Headers $h -Method PATCH -Uri "https://api.cloudflare.com/client/v4/zones/$zoneId/dns_records/$recId" -Body $body
```

---

## Task 15: Docs + cleanup (file edits)

- [ ] **Step 15.1: Update / write `DEPLOY-AGENCY.md`**

The slice 1 plan deferred this. Now is the right moment. Cover:
- 3 Firebase App Hosting backends (admin / agency-prod / agency-dev), rootDir + branch
- Rollback via Firebase Console (re-pin rollout)
- The `_health.json` smoke pattern
- DNS records (A → Firebase IPs, unproxied at Cloudflare)
- Where the Supabase secret lives (Secret Manager `supabase-database-url`)

- [ ] **Step 15.2: Delete stale CF-specific files** if any survive in `apps/agency-site/`

```powershell
Get-ChildItem "C:/Users/ThomasCortebeeck/aiwebatelier/apps/agency-site" -Recurse -Include "wrangler.toml","_routes.json","_headers" -File
```

If anything lists, `Remove-Item` it and commit.

- [ ] **Step 15.3: Update `aiwebatelier-spec` MEMORY with the new hosting map**

A single observation: "Agency-site moved off CF Pages to Firebase App Hosting on 2026-06-02. CF Pages now reserved for local-worker customer sites only."

---

## Rollback plan (if Task 13 fails badly)

The DNS records are the only user-visible change. Reverting them puts traffic back on Cloudflare Pages (which we haven't deleted yet — Task 14 is after this).

- Re-create the two CNAME records at Cloudflare via API:

```powershell
$body = @{ type = "CNAME"; name = "aiwebatelier.com"; content = "aiwebatelier-prod.pages.dev"; ttl = 120; proxied = $true } | ConvertTo-Json
Invoke-RestMethod -Headers $h -Method POST -Uri "https://api.cloudflare.com/client/v4/zones/$zoneId/dns_records" -Body $body
```

- Delete the Firebase A records you created in Task 12.2
- Purge cache + `ipconfig /flushdns`
- Site is back on CF Pages within ~2 min (TTL is 120 from Task 10)

Then diagnose what failed on Firebase (logs in console), fix, and re-attempt cutover. Cloudflare Pages projects stay intact until Task 14 explicitly deletes them — that gives us a safety window.

---

## Self-review checklist (before declaring migration done)

- [ ] `https://aiwebatelier.com/` returns 200 from Firebase (check `Server:` header)
- [ ] `https://aiwebatelier.com/blog` lists the Dutch post (DB read working from Cloud Run)
- [ ] `https://aiwebatelier.com/blog/een-eigen-ai-besturingssysteem-bouwen` renders all 4 SVGs
- [ ] `https://aiwebatelier.com/blog/rss.xml` is valid RSS 2.0
- [ ] `https://dev.aiwebatelier.com/` likewise green
- [ ] `https://admin.aiwebatelier.com/` still works (we did not break admin)
- [ ] CF Pages projects `aiwebatelier-prod` and `aiwebatelier-dev` deleted
- [ ] CF Pages projects from `local-worker` (customer sites) still listed and untouched
- [ ] `firebase apphosting:backends:list` shows exactly 3 backends
- [ ] `DEPLOY-AGENCY.md` exists and reflects the Firebase setup
- [ ] No `wrangler.toml` / `_routes.json` / `_headers` files left in `apps/agency-site/`
- [ ] `@astrojs/cloudflare` removed from `apps/agency-site/package.json`

---

## What needs Thomas in person vs scriptable

| Task | Mode | Who |
|---|---|---|
| 1 — pre-flight | PowerShell | Claude |
| 2 — adapter swap | PowerShell + Edit | Claude |
| 3 — strip CF code | PowerShell + Edit | Claude |
| 4 — apphosting.yaml + firebase.json | Edit | Claude |
| **5 — create Firebase backends** | **Firebase Console** | **Thomas** |
| 6 — grant secret access | PowerShell | Claude |
| 7 — push develop | PowerShell | Claude |
| 8 — smoke test dev | PowerShell | Claude |
| 9 — merge to main | PowerShell | Claude |
| 10 — lower TTLs | PowerShell | Claude |
| **11 — verify custom domains** | **Firebase Console + PowerShell** | **Thomas + Claude** |
| 12 — DNS cutover | PowerShell | Claude |
| 13 — smoke test cutover | PowerShell + browser | Claude + Thomas |
| 14 — delete CF Pages | PowerShell | Claude |
| 15 — docs + cleanup | Edit | Claude |

Two Thomas-required moments: **Task 5** (create the backends via Firebase Console) and **Task 11** (claim the two custom domains and copy verification challenges). Everything else is PowerShell-driven.

---

## Estimated wall-clock

- Code work (Tasks 1-4): 15-20 min Claude work
- Backend creation (Task 5): 5-10 min Thomas console clicks
- Firebase builds (Tasks 7, 9): 10-20 min wait
- Custom domain verification (Task 11): 5-15 min DNS propagation
- Cutover (Task 12) + verify (Task 13): 5-10 min
- Cleanup (Tasks 14, 15): 10 min

Total: ~1 hour active work, plus ~30 min of background build/DNS waits.
