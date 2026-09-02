# Security Audit — kidsnovel (2026-05-29)

**Scope:** Secret Manager bindings · Cloud Run service-account least-privilege · committed secrets · pre-commit gating.

**Sources:** local repo audit · `gitleaks` git-history scan · `.github/workflows/*.yml` review · `backend/deploy-all.sh` review.

**Not yet covered (requires `gcloud auth login thomas.cortebeeck@kids-novel.com`):** live Secret Manager IAM bindings, Cloud Run runtime SA per service. Run `bash scripts/security/gcp-iam-audit.sh` after reauth — output lands in `.tmp-audit/`.

---

## Severity legend
🔴 critical · 🟠 high · 🟡 medium · 🟢 fixed in this PR

---

## Findings

### 🟢 F1 — Root `.env*` files committed to git history

**Evidence:**
- `git ls-files` returns `.env`, `.env.development`, `.env.production` (added in commits `0a6eaa0`, `d1257d9`).
- `gitleaks` flagged the `VITE_FIREBASE_API_KEY` values as `gcp-api-key` in `.env.development:2` and `.env.production:2`.
- `.gitignore` only excluded `*.local` and `backend/.env`.

**Risk:** Firebase web API keys are bundled into the client JS by design — public exposure on its own is low risk **if** Firebase Console restrictions and App Check are enabled. **They are not (verify in console).** Without referrer locking, the key can be lifted and used to issue auth calls / Firestore reads under your project's quota.

**Done in this PR:**
- `.gitignore` now excludes `.env`, `.env.*` (with `!.env.example` exception).
- `gitleaks` pre-commit hook + CI block any future re-add.

**Outstanding owner actions:**
1. `git rm --cached .env .env.development .env.production` and commit the deletion.
2. **Firebase Console → Project settings → Web API key → Restrictions:** add HTTP-referrer allowlist (`kidsnovel.com`, `*.kidsnovel-6080e.web.app`, `localhost`) and bundle-ID allowlist for the iOS/Android apps.
3. Enable **Firebase App Check** (reCAPTCHA Enterprise for web, Play Integrity / DeviceCheck for mobile) on all callable functions, Firestore, Storage.
4. After (2)–(3), the keys in git history are mitigated; routine rotation not required (see runbook §D).

---

### 🟠 F2 — `backend/deploy-all.sh` omitted `--service-account`

**Evidence:** Original script ran `gcloud run deploy` without `--service-account=`, so any service deployed via this path bound to the **default Compute Engine SA** (`<PROJECT_NUMBER>-compute@developer.gserviceaccount.com`), which has `roles/editor` on the project by default.

**Risk:** Any RCE inside any of the 8 services would have project-Editor blast radius — full read/write on Cloud SQL, Storage, Secret Manager, Firestore, deploy permissions.

**Done in this PR:**
- `backend/deploy-all.sh` rewritten to fail-fast unless each per-service runtime SA exists, and binds `--service-account=kidsnovel-<svc>-svc@…`.
- Added `scripts/security/bootstrap-service-accounts.sh` to create the 8 SAs with documented minimum role sets.

**Outstanding owner actions:**
1. `bash scripts/security/bootstrap-service-accounts.sh` (prod) and `--dev` for the dev project.
2. Update `.github/workflows/deploy-backend.yml` so the `gcloud run deploy` step also passes `--service-account=` (currently absent — same gap exists in CI). Suggested matrix variable: read SA email from the same map as in `deploy-all.sh`.
3. Re-deploy every service once SAs are in place.
4. **Then** revoke `roles/editor` from the default Compute SA:
   ```bash
   gcloud projects remove-iam-policy-binding kidsnovel-6080e \
     --member="serviceAccount:633811229890-compute@developer.gserviceaccount.com" \
     --role="roles/editor"
   ```
5. Audit-confirm with `bash scripts/security/gcp-iam-audit.sh` — `findings.txt` should report zero Cloud Run services on default Compute SA.

---

### 🟠 F3 — `.github/workflows/deploy-backend.yml` also missing per-service runtime SA

**Evidence:** The CI deploy step constructs `SECRETS_FLAG` per service but never sets `--service-account=`. Same root cause as F2 in CI.

**Outstanding owner action:** Mirror the SA mapping into the workflow. Sketch:

```yaml
- name: Compute runtime SA
  id: sa
  run: |
    case "${{ matrix.service }}" in
      01-auth-profile) NAME="kidsnovel-auth-profile-svc${PREFIX:+-dev}" ;;
      02-characters)   NAME="kidsnovel-characters-svc${PREFIX:+-dev}" ;;
      # …
    esac
    echo "email=${NAME}@${PROJECT_ID}.iam.gserviceaccount.com" >> "$GITHUB_OUTPUT"

- name: Deploy to Cloud Run
  run: |
    gcloud run deploy "${PREFIX}kidsnovel-${{ matrix.service }}" \
      --service-account="${{ steps.sa.outputs.email }}" \
      ${SECRETS_FLAG} \
      …
```

---

### 🟡 F4 — `github-actions@kidsnovel-6080e.iam.gserviceaccount.com` permissions unverified

**Evidence:** Both `deploy-backend.yml` and `deploy-frontend.yml` impersonate this SA via Workload Identity Federation — good. We have not verified its bound roles.

**Outstanding owner action:** Run the audit script and inspect `.tmp-audit/findings.txt`. Expected minimum roles:
- `roles/run.developer` (deploy services)
- `roles/cloudbuild.builds.editor` (submit builds)
- `roles/artifactregistry.writer` (push images)
- `roles/iam.serviceAccountUser` *on each runtime SA only* (to act-as) — **not project-wide**
- `roles/firebasehosting.admin` (frontend only)

If you find `roles/editor` or `roles/owner` on this SA, replace with the explicit list above.

---

### 🟡 F5 — `_DEV`-suffixed secrets share a single GCP project with prod

**Evidence:** `deploy-backend.yml` reads `DATABASE_URL_DEV`, `STRIPE_SECRET_KEY_DEV`, etc. — same project as prod.

**Risk:** Single project = single IAM blast radius. A misconfigured binding could expose prod secrets to dev SAs.

**Outstanding owner action:** Verify per-secret IAM policies via `audit.sh` — for every `*_DEV` secret, the only `secretAccessor` member should be the corresponding dev runtime SA, NOT the prod one (and vice-versa). Long-term: separate dev into its own GCP project.

---

### 🟡 F6 — No pre-commit secret-scanning enforcement (until this PR)

**Done in this PR:**
- `.husky/pre-commit` runs `gitleaks protect --staged` before every commit.
- `scripts/security/install-gitleaks.sh` auto-downloads the gitleaks binary on first run (works on Linux, macOS, Git Bash on Windows).
- `.gitleaks.toml` allowlist excludes `node_modules/`, `dist/`, build artefacts, `backend/.env.example`, and runbook docs.
- `.github/workflows/security-scan.yml` runs gitleaks on every push and PR — blocks merge on any finding.
- `package.json` adds `husky` devDep + `prepare` script so the hook installs on every `npm install`.

**Owner action after merge:**
```bash
npm install           # installs husky + activates hooks
npm run security:scan # smoke-test full-history scan
```

---

### 🟡 F7 — Stripe webhook rotation has no documented dual-secret path

**Evidence:** The repo accepts both live + test signatures (commit `83e620a`) but no parallel "old + new" acceptance during a planned rotation. A webhook secret rotation today would drop events for ~minutes.

**Done in this PR:** Section B of `docs/security/key-rotation-runbook.md` documents the dual-secret cutover pattern. Code change still needed.

**Outstanding owner action:** Extend `05-payments` signature verifier to try `STRIPE_WEBHOOK_SECRET` then `STRIPE_WEBHOOK_SECRET_V2` (env-driven, both optional). Skipped here — out of scope for this audit but logged.

---

### 🟢 F8 — `backend/.env.example` flagged by entropy heuristic

**Evidence:** `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` keys present; values are placeholders (`sk_test_xxxx`, `whsec_xxxx`).

**Done in this PR:** `.gitleaks.toml` allowlists `backend/.env.example` and placeholder prefixes (`sk_test_xxx`, `whsec_xxx`, `YOUR_*_HERE`).

---

### 🟢 F9 — Runbook false-positive (`generic-api-key` in `docs/superpowers/runbooks/2026-05-12-image-quality-review-runbook.md:426`)

**Evidence:** Line 426 was `gcloud secrets list --project=kidsnovel-6080e --filter="name:*_REVIEW"` — a documentation example, no real key. File no longer exists in working tree; remains in commit `98a60df`.

**Done in this PR:** `.gitleaks.toml` allowlists `docs/superpowers/runbooks/`.

---

## What this PR ships

```
.gitignore                                   updated
.gitleaks.toml                               new — repo-wide gitleaks config + allowlist
.husky/pre-commit                            new — staged-files gitleaks scan
.github/workflows/security-scan.yml          new — CI gitleaks on push/PR
backend/deploy-all.sh                        rewritten — explicit per-service SA, --no-allow-unauthenticated
scripts/security/install-gitleaks.sh         new — portable installer for the hook
scripts/security/bootstrap-service-accounts.sh  new — create 8 runtime SAs + bind min roles
scripts/security/gcp-iam-audit.sh            new — secret IAM + Cloud Run SA audit
docs/security/SECURITY_AUDIT.md              new — this file
docs/security/key-rotation-runbook.md        new — per-secret rotation steps
package.json                                 husky devDep + scripts
```

## Owner action queue (in order)

1. `npm install` (activates pre-commit hook).
2. `gcloud auth login thomas.cortebeeck@kids-novel.com`.
3. `bash scripts/security/gcp-iam-audit.sh` — review `.tmp-audit/findings.txt`.
4. `bash scripts/security/bootstrap-service-accounts.sh` (prod + `--dev`).
5. Migrate Secret Manager bindings from default Compute SA → per-service runtime SAs (per-secret loop, see comments at top of `bootstrap-service-accounts.sh`).
6. Mirror `--service-account=` injection in `.github/workflows/deploy-backend.yml`.
7. Re-deploy every backend service.
8. Revoke `roles/editor` from the default Compute SA.
9. Firebase Console: add HTTP-referrer / bundle-ID restrictions on the web API key + enable App Check.
10. `git rm --cached .env .env.development .env.production` and commit.
11. Re-run the audit script — confirm `findings.txt` lists no Cloud Run service on the default Compute SA and no over-broad bindings remain.
