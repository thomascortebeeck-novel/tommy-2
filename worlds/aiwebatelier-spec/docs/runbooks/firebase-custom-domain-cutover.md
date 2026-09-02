# Runbook — Firebase custom-domain cutover (DNS at Cloudflare)

> Reusable procedure for pointing any domain at a Firebase App Hosting backend, with DNS managed at Cloudflare.
> Used today to migrate `aiwebatelier.com` + `dev.aiwebatelier.com` from Cloudflare Pages → Firebase App Hosting.
> Use it again any time you add a new Firebase-hosted hostname (e.g., a new app gets its own subdomain).

---

## 0. Background

Domain registrar is **Namecheap**. DNS authority is **Cloudflare** (nameservers `gerardo.ns.cloudflare.com` + `princess.ns.cloudflare.com`). We never touch Namecheap during a cutover — it only knows "DNS lives at Cloudflare." All record changes happen at Cloudflare.

The cutover is a **hybrid workflow**:

```
Firebase Console (Thomas)        Cloudflare API (Claude, automated)
─────────────────────────        ──────────────────────────────────
Add custom domain
   │
   ▼
Get TXT challenge      ──────►   POST /zones/{id}/dns_records
   │                              (add TXT verification record)
   ▼
Firebase polls + verifies         Firebase reads the TXT via DNS
   │
   ▼
Firebase shows A records ───►    DELETE old CNAMEs to CF Pages
                                 POST new A records → Firebase IPs
                                 (proxied = false / orange cloud OFF)
                                  │
                                  ▼
                                 Live <domain> serves from Firebase
```

Zero downtime — the old CF Pages CNAMEs keep serving until the moment we swap them.

---

## 1. Pre-flight (one-time, verify before starting)

### 1.1 Firebase CLI auth (Thomas)

```powershell
firebase login:list
```

Expected: shows `thomas@aiwebatelier.com` as authenticated. If not, run `firebase login --reauth`.

### 1.2 gcloud auth (Claude, optional but useful for log debugging)

```powershell
gcloud auth list
```

Expected: shows `thomas@aiwebatelier.com` active. If not, `gcloud auth login`.

### 1.3 Cloudflare API token (Claude)

The token lives at `C:\Users\ThomasCortebeeck\aiwebatelier\.env.local` as `CLOUDFLARE_API_TOKEN`. It has scope `Zone:DNS:Edit` + `Zone:Zone:Read` on `aiwebatelier.com`.

Sanity check:

```powershell
$h = @{ "Authorization" = "Bearer $env:CLOUDFLARE_API_TOKEN"; "Content-Type" = "application/json" }
Invoke-RestMethod -Headers $h -Uri "https://api.cloudflare.com/client/v4/user/tokens/verify"
```

Expected: `success: True, status: active`.

### 1.4 Cloudflare zone ID (Claude)

`aiwebatelier.com` zone ID: `1ed70487166e9dfe81b791081c0b1d2c` (recorded slice 1). Verify it still resolves:

```powershell
Invoke-RestMethod -Headers $h -Uri "https://api.cloudflare.com/client/v4/zones/1ed70487166e9dfe81b791081c0b1d2c" |
  Select-Object -ExpandProperty result |
  Select-Object name, status, name_servers
```

Expected: `name: aiwebatelier.com, status: active, name_servers: [gerardo..., princess...]`.

### 1.5 Firebase backend exists with the right rootDir + branch (Claude)

```powershell
firebase apphosting:backends:list --project=aiwebatelier-spine
```

Expected: shows the target backend (`agency-site-prod` or `agency-site-dev`) in `europe-west4`. If missing, the backend must be created first (separate flow in the migration plan).

---

## 2. Per-domain procedure

Repeat for each `(DOMAIN, BACKEND_ID)` pair you want to cut over. Today:

| Domain | Firebase backend | Branch |
|---|---|---|
| `aiwebatelier.com` | `agency-site-prod` | `main` |
| `dev.aiwebatelier.com` | `agency-site-dev` | `develop` |

For each pair, do these steps in order.

### 2.1 Add the custom domain in Firebase Console (Thomas)

1. Open **https://console.firebase.google.com/project/aiwebatelier-spine/apphosting**
2. Click into the target backend (`agency-site-prod` or `agency-site-dev`)
3. Find the **"Custom domains"** section (sidebar or tab depending on console version)
4. Click **"Add custom domain"** or **"Connect domain"**
5. Enter the domain name exactly:
   - `aiwebatelier.com` for the prod backend
   - `dev.aiwebatelier.com` for the dev backend
6. Firebase displays one or two DNS records required for ownership verification. Format will be one of:

   **Option A — TXT verification (most common):**
   ```
   Type:  TXT
   Host:  _acme-challenge.<DOMAIN>   (or "firebase-verification.<DOMAIN>" or "@" with a "firebase-site-verification=..." value)
   Value: "<long-random-string>"
   ```

   **Option B — CNAME verification (rarer):**
   ```
   Type:  CNAME
   Host:  <DOMAIN>
   Value: ghs.googlehosted.com   (or similar)
   ```

7. **Copy the exact values Firebase shows.** Don't add them yourself at Cloudflare — paste them back to Claude, who'll add them via API for consistency and auditability.

### 2.2 Add the verification record at Cloudflare (Claude)

Given the values from step 2.1:

```powershell
$h = @{ "Authorization" = "Bearer $env:CLOUDFLARE_API_TOKEN"; "Content-Type" = "application/json" }
$zoneId = "1ed70487166e9dfe81b791081c0b1d2c"

$body = @{
  type    = "TXT"                                    # or "CNAME" per Firebase's instruction
  name    = "_acme-challenge.<DOMAIN>"               # exact host Firebase gave
  content = "<value-from-firebase>"
  ttl     = 300                                       # 5 min — short for fast verification
  proxied = $false                                    # MUST be false for verification records
} | ConvertTo-Json

Invoke-RestMethod -Headers $h -Method POST `
  -Uri "https://api.cloudflare.com/client/v4/zones/$zoneId/dns_records" `
  -Body $body
```

Expected: `success: True`, returns the record ID.

### 2.3 Wait for Firebase to verify (passive)

Firebase polls the new TXT record on its own schedule. Typical verification window: **1-15 minutes**. The console will refresh and either show:

- ✅ **"Verified"** → proceed to 2.4
- ⏳ **"Pending verification"** → keep waiting; refresh after 5 min
- ❌ **"Verification failed"** → check the TXT record content matches exactly via `nslookup -type=TXT _acme-challenge.<DOMAIN>` from PowerShell. Most failures are typos.

### 2.4 Get the A records from Firebase (Thomas)

In **App Hosting** the "Set up domain" panel shows ALL required records up front (verification TXT + DCV CNAME + the final A) — there is **no** verify-then-A two-phase. In **older Firebase Hosting** the A records appear only AFTER ownership verification. Either way, copy what the Console shows. Format:

```
Type:  A
Host:  <DOMAIN>            (or "@" for the apex)
Value: 35.219.200.110      (App Hosting europe-west4 — currently a SINGLE A, not multi-anycast)
```

Older Firebase Hosting sometimes shows 2-4 A records (anycast IPs). App Hosting typically shows ONE. Copy whatever is shown and paste back to Claude.

> **App Hosting note:** because the Console shows everything at once, this runbook splits the writes into **two batches** to minimise the visible TLS-error window: (1) add the verification TXT + DCV CNAME first → wait for Firebase to detect them and start cert minting; (2) swap the apex CNAME→CF Pages for the new A record. Done well, the cert is ready (or nearly so) by the time DNS for the A flips.

### 2.5 DNS cutover — delete old, add new (Claude)

This is the only step with user-visible impact. The site flips from CF Pages to Firebase the moment this completes + DNS propagates.

**Step 1: Find the existing record IDs at Cloudflare.**

```powershell
Invoke-RestMethod -Headers $h `
  -Uri "https://api.cloudflare.com/client/v4/zones/$zoneId/dns_records?name=<DOMAIN>" |
  Select-Object -ExpandProperty result |
  Select-Object id, type, name, content, proxied
```

This returns the existing CNAME (currently → `aiwebatelier-prod.pages.dev` or `aiwebatelier-dev.pages.dev`). Note its `id`.

**Step 2: Delete the existing CNAME.**

```powershell
$existingId = "<id-from-step-1>"
Invoke-RestMethod -Headers $h -Method DELETE `
  -Uri "https://api.cloudflare.com/client/v4/zones/$zoneId/dns_records/$existingId"
```

**Step 3: Add the new A records (one POST per IP).**

```powershell
$ips = @("199.36.158.100", "199.36.158.101")   # whatever Firebase gave

foreach ($ip in $ips) {
  $body = @{
    type    = "A"
    name    = "<DOMAIN>"
    content = $ip
    ttl     = 300                # 5 min initially; bump to 1 (auto) later
    proxied = $false             # CRITICAL: orange cloud OFF (Firebase issues its own TLS cert)
  } | ConvertTo-Json
  Invoke-RestMethod -Headers $h -Method POST `
    -Uri "https://api.cloudflare.com/client/v4/zones/$zoneId/dns_records" `
    -Body $body
}
```

**Why `proxied = $false`:** Firebase App Hosting issues its own Let's Encrypt cert and expects direct TLS connections. Leaving Cloudflare's proxy on (orange cloud) causes TLS chain mismatch / 525 errors. The trade-off is losing Cloudflare's CDN edge for that hostname — but Firebase App Hosting has its own CDN in front of Cloud Run, so net latency for European traffic is similar.

**Step 4: Flush local DNS cache (Thomas, on his machine).**

```powershell
ipconfig /flushdns
Clear-DnsClientCache
```

This isn't strictly required but speeds up local verification by clearing Windows's negative-cache.

### 2.6 Wait for Firebase to provision the TLS cert (passive)

After the A records resolve, Firebase auto-requests a Let's Encrypt certificate. Typical issuance: **5-15 minutes**. During this window:

- HTTPS may return TLS errors temporarily
- HTTP will redirect to HTTPS (no fallback)
- The console shows "Provisioning certificate"

Once issuance completes, the console flips to "Active" and the site serves cleanly.

### 2.7 Smoke test live (Claude)

```powershell
$DOMAIN = "<DOMAIN>"
$paths = @("/_health.json", "/", "/blog", "/blog/rss.xml")
foreach ($p in $paths) {
  $result = curl.exe -s -o NUL -w "%{http_code} %{size_download}b" "https://$DOMAIN$p"
  Write-Host "$p -> $result"
}
```

Expected: all return 200 with reasonable sizes. The `/_health.json` body should be the JSON marker.

Also verify the cert chain has moved:

```powershell
curl.exe -sv "https://$DOMAIN/" 2>&1 | Select-String "subject|issuer|Server:"
```

Expected: cert issuer mentions Let's Encrypt, `Server:` header changes from `cloudflare` to a Google-flavored string (`Google Frontend` or similar).

---

## 3. Rollback (if cutover goes sideways)

DNS records are the only user-visible change. To revert, restore the original CNAMEs and let Cloudflare Pages serve again.

```powershell
# Find + delete the Firebase A records you just added
$firebaseRecs = (Invoke-RestMethod -Headers $h `
  -Uri "https://api.cloudflare.com/client/v4/zones/$zoneId/dns_records?type=A&name=<DOMAIN>").result
foreach ($r in $firebaseRecs) {
  Invoke-RestMethod -Headers $h -Method DELETE `
    -Uri "https://api.cloudflare.com/client/v4/zones/$zoneId/dns_records/$($r.id)"
}

# Recreate the original CNAME → CF Pages
$body = @{
  type    = "CNAME"
  name    = "<DOMAIN>"
  content = "<DOMAIN>.pages.dev"    # e.g., aiwebatelier-prod.pages.dev
  ttl     = 300
  proxied = $true                    # CF Pages prefers proxied
} | ConvertTo-Json
Invoke-RestMethod -Headers $h -Method POST `
  -Uri "https://api.cloudflare.com/client/v4/zones/$zoneId/dns_records" -Body $body

# Purge Cloudflare cache to clear any stale state
$purge = @{ purge_everything = $true } | ConvertTo-Json
Invoke-RestMethod -Headers $h -Method POST `
  -Uri "https://api.cloudflare.com/client/v4/zones/$zoneId/purge_cache" -Body $purge
```

Site flips back to CF Pages within ~5 min (TTL was 300s). The CF Pages projects (`aiwebatelier-prod`, `aiwebatelier-dev`) stay intact until task 4 below explicitly deletes them — that's the rollback safety window.

---

## 4. Cleanup (after 24h+ of confirmed-stable cutover)

### 4.1 Delete the CF Pages projects (Claude)

These are no longer serving traffic and can be removed to keep the Cloudflare account tidy. **`local-worker`'s per-customer Pages projects stay** — those are unrelated.

```powershell
$accountId = "<CLOUDFLARE_ACCOUNT_ID from .env.local>"
foreach ($proj in @("aiwebatelier-prod", "aiwebatelier-dev")) {
  Invoke-RestMethod -Headers $h -Method DELETE `
    -Uri "https://api.cloudflare.com/client/v4/accounts/$accountId/pages/projects/$proj"
}
```

Verify:

```powershell
Invoke-RestMethod -Headers $h `
  -Uri "https://api.cloudflare.com/client/v4/accounts/$accountId/pages/projects" |
  Select-Object -ExpandProperty result | Select-Object name
```

Expected: only `local-worker`-managed customer projects remain.

### 4.2 Bump TTL back to auto (Claude)

The cutover ran with TTL 300 for fast rollback. Once stable, restore to `1` (Cloudflare auto, ~5min CDN-managed):

```powershell
$firebaseRecs = (Invoke-RestMethod -Headers $h `
  -Uri "https://api.cloudflare.com/client/v4/zones/$zoneId/dns_records?type=A&name=<DOMAIN>").result
foreach ($r in $firebaseRecs) {
  $body = @{ ttl = 1 } | ConvertTo-Json
  Invoke-RestMethod -Headers $h -Method PATCH `
    -Uri "https://api.cloudflare.com/client/v4/zones/$zoneId/dns_records/$($r.id)" -Body $body
}
```

### 4.3 Delete the TXT verification record (Claude, optional)

Once Firebase has confirmed "Active" for the domain, the TXT challenge is no longer needed. Cleaning it up keeps the zone tidy:

```powershell
$txtRecs = (Invoke-RestMethod -Headers $h `
  -Uri "https://api.cloudflare.com/client/v4/zones/$zoneId/dns_records?type=TXT&name=_acme-challenge.<DOMAIN>").result
foreach ($r in $txtRecs) {
  Invoke-RestMethod -Headers $h -Method DELETE `
    -Uri "https://api.cloudflare.com/client/v4/zones/$zoneId/dns_records/$($r.id)"
}
```

> ⚠ Don't delete TXT records until Firebase shows the domain as "Active" for >24h. Some providers re-verify on cert renewal.

---

## 5. Common pitfalls

| Symptom | Cause | Fix |
|---|---|---|
| Firebase says "Verification failed" after 30+ min | TXT record content doesn't match exactly (extra quote, trailing space, wrong host) | `nslookup -type=TXT _acme-challenge.<DOMAIN>` to inspect; recreate the record verbatim |
| Site returns Cloudflare 525 / TLS handshake error | A record is **proxied** (orange cloud ON) | PATCH the record with `proxied: false` |
| `curl https://<DOMAIN>` returns 404 from Cloud Run | Firebase backend's "Custom domain" still pending | Wait for Firebase console to show "Active"; check A record IPs match what Firebase displayed |
| Local browser shows old site, incognito shows new | Local DNS cache | `Clear-DnsClientCache` + flush browser DNS |
| Cert issuer is still Cloudflare's | Proxy wasn't disabled, or DNS still pointing to old target | Re-check the A record's `proxied` field via API |
| Firebase reports "Domain already in use" | Same domain was claimed by a different backend or different Firebase project | Find the prior claim in the other backend's "Custom domains" tab and remove it first |

---

## 6. Time budget

End-to-end per domain, when everything goes smoothly:

| Step | Time |
|---|---|
| 2.1 Add custom domain in Firebase | 1 min |
| 2.2 Add TXT record via CF API | 30 sec |
| 2.3 Firebase verification | 1-15 min (usually <5) |
| 2.4 Read A records from Firebase | 30 sec |
| 2.5 DNS cutover at CF | 1 min |
| 2.6 TLS cert provisioning | 5-15 min |
| 2.7 Smoke test | 1 min |
| **Total per domain** | **~10-30 min** |

Both domains in parallel takes the same wall-clock as one domain — the Firebase verify + TLS waits run concurrently.

---

## 7. Quick reference — values for today's cutover

| Variable | Value |
|---|---|
| CF API token | `$env:CLOUDFLARE_API_TOKEN` from `C:\Users\ThomasCortebeeck\aiwebatelier\.env.local` |
| CF zone ID | `1ed70487166e9dfe81b791081c0b1d2c` (aiwebatelier.com) |
| CF account ID | `$env:CLOUDFLARE_ACCOUNT_ID` (same .env.local) |
| Firebase project | `aiwebatelier-spine` |
| Firebase region | `europe-west4` |
| Prod backend | `agency-site-prod` ← `main` branch ← `aiwebatelier.com` |
| Dev backend | `agency-site-dev` ← `develop` branch ← `dev.aiwebatelier.com` |
| Admin backend (unrelated) | `aiwebatelier` ← `main` branch ← `admin.aiwebatelier.com` |

---

## 8. Confirmed runs

### `dev.aiwebatelier.com` → `agency-site-dev` (2026-06-05)
Final state:
- `A dev.aiwebatelier.com` → `35.219.200.110` (proxied=false, ttl=1)
- `TXT dev.aiwebatelier.com` `"fah-claim=016-02-367815ac-ad75-4f94-a234-a29305aabca0"`

### `aiwebatelier.com` → `agency-site-prod` (2026-06-09)

App Hosting Console flow (**not** the verify-then-A two-phase): the "Set up domain" panel listed every record up front. Cutover executed in two batches via the Cloudflare API.

**Batch 1 (additive, zero impact on the live site):**
- POST `TXT aiwebatelier.com` content `fah-claim=016-02-44008a88-9a2a-45c5-befb-988c13c3099d` (proxied=false, ttl=300) — App Hosting ownership.
- POST `CNAME _acme-challenge_goaabsql7whllflx.aiwebatelier.com` → `c6eb192c-bb5e-4e02-8b46-3a684640a16d.19.authorize.certificatemanager.goog` (proxied=false, ttl=300) — Google Certificate Manager DCV.

**Batch 2 (the flip):**
- DELETE existing `CNAME aiwebatelier.com` → `aiwebatelier-prod.pages.dev` (was proxied=true).
- POST `A aiwebatelier.com` → `35.219.200.110` (proxied=false, ttl=300).

**Smoke (after ~2 min):**
- Public DNS (1.1.1.1, 8.8.8.8) → `35.219.200.110` ttl=300.
- `https://aiwebatelier.com` → `HTTP 200`, `Server: envoy`, `x-powered-by: Next.js`, no `cf-ray`. `/_health.json` → 200 `application/json`.
- Cert trusted by Node `fetch` **before** the Console flipped from "Minting certificate" to "Active" — the Console UI lags reality. Verify from outside, not from the badge.

**Pre-flight lessons for next time:**
- Firebase CLI was already authed (`firebase login:list` showed `thomas@aiwebatelier.com`). No `firebase login --reauth` needed even after a long gap.
- gcloud active account was on a different identity. Fix is **non-interactive**: `gcloud config set account thomas@aiwebatelier.com` — the account was already authed; no browser flow needed.
- The CF API token reads `/zones/<id>` and `/zones/<id>/dns_records` fine, but `/user/tokens/verify` returns `success:false` because the token lacks `User:Read`. Not blocking — zone-scoped writes work.
- `agency-site-prod` raw `…hosted.app` returned HTTP 200 already (backend was serving `main`), so the "admin must deploy first" gating risk was N/A. Always check this first — if green, the whole cutover stays AI-driven.
- "Values to remove" the Console showed (`104.21.x` / `172.67.x` / `188.114.x` for A and `2a06:98c1:31xx::` for AAAA) were **Cloudflare proxy anycast IPs surfaced by the proxied CNAME — not records in the zone.** Deleting the proxied CNAME removes them automatically. Do not chase them as separate records.
- "Verify records" in the Console can keep saying "not yet detected" while Batch 1 is in but Batch 2 isn't — that's not a bug. Stop clicking; do Batch 2 and verify once.
- DCV format for App Hosting is `CNAME _acme-challenge_<RANDOM>.<DOMAIN>` → `<UUID>.<region>.authorize.certificatemanager.goog`, **not** the simpler `_acme-challenge.<DOMAIN>` TXT the older Firebase Hosting docs describe.
