# Key Rotation Runbook

Zero-downtime rotation for every secret bound to a kidsnovel Cloud Run service.
All rotations use Secret Manager versioning — new version → redeploy → disable old.

| Secret | Vendor console | Rotation cadence | Webhook? |
|---|---|---|---|
| `STRIPE_SECRET_KEY` / `_DEV` | Stripe Dashboard → Developers → API keys | 90 days | – |
| `STRIPE_WEBHOOK_SECRET` / `_DEV` | Stripe Dashboard → Developers → Webhooks → endpoint | 90 days | yes |
| `OPENROUTER_API_KEY` / `_DEV` | https://openrouter.ai/keys | 60 days | – |
| `OPENROUTER_READ_KEY` / `_DEV` | https://openrouter.ai/keys (read-only) | 60 days | – |
| `FAL_KEY` / `_DEV` | https://fal.ai/dashboard/keys | 60 days | – |
| `LINEAR_API_KEY` / `_DEV` | Linear → Settings → API | 90 days | – |
| `SLACK_WEBHOOK_URL` / `_DEV` | api.slack.com → app → Incoming Webhooks | on incident | – |
| `DATABASE_URL` / `_DEV` | Cloud SQL → users (or rotate password) | 180 days | – |
| `UNSUBSCRIBE_SECRET` / `_DEV` | self-generated (HMAC) | 365 days | – |
| `COST_REFRESH_SECRET` / `_DEV` | self-generated | 365 days | – |
| `VITE_FIREBASE_API_KEY` (web) | Firebase Console → Project settings | on compromise only* | – |

\* Firebase web API keys are embedded in the client JS bundle; their security
   comes from Firebase Console restrictions (HTTP referrers, bundle IDs) and App
   Check. Rotate only if compromise is suspected, after referrer-locking the
   new key.

---

## A. Stripe API key (`STRIPE_SECRET_KEY`)

```bash
PROJECT=kidsnovel-6080e
SECRET=STRIPE_SECRET_KEY        # add _DEV for dev rollout

# 1. Create a NEW restricted key in Stripe Dashboard with the same permissions
#    as the current one. Copy the value.

# 2. Add as a new Secret Manager version (does not affect running services yet).
printf '%s' '<paste-new-stripe-key>' \
  | gcloud secrets versions add "$SECRET" \
      --project="$PROJECT" \
      --data-file=-

# 3. Re-deploy every service that binds this secret — they pin :latest in
#    deploy-backend.yml, so a no-op redeploy refreshes the bound version.
#    Affected services: 01-auth-profile, 05-payments
gh workflow run deploy-backend.yml \
  -f service=05-payments \
  -f environment=prod
gh workflow run deploy-backend.yml \
  -f service=01-auth-profile \
  -f environment=prod

# 4. Smoke-test: trigger a $0.50 test charge OR call /api/payments/health.
#    Verify Cloud Logging shows the new version was picked up:
gcloud logging read \
  'resource.type=cloud_run_revision AND resource.labels.service_name="kidsnovel-05-payments"
   AND textPayload:"stripe" AND timestamp>="-PT5M"' \
  --project="$PROJECT" --limit=20

# 5. Revoke the OLD key in Stripe Dashboard.

# 6. Disable the old Secret Manager version (keeps audit trail, blocks accidental rollback).
OLD_VERSION=<n-1>
gcloud secrets versions disable "$OLD_VERSION" --secret="$SECRET" --project="$PROJECT"
```

---

## B. Stripe webhook signing secret (`STRIPE_WEBHOOK_SECRET`)

**The webhook secret is per-endpoint and cannot be rotated without webhook
downtime — unless you accept *both* secrets during cutover.** The repo
already does this (see `feat(payments): accept both live and test Stripe
webhook signatures`). The same pattern accepts old + new during rotation.

```bash
PROJECT=kidsnovel-6080e

# 1. In Stripe Dashboard, rotate the webhook signing secret. Copy NEW value.

# 2. Add the new value as STRIPE_WEBHOOK_SECRET_V2:latest (parallel slot).
printf '%s' '<paste-new-whsec>' \
  | gcloud secrets versions add "STRIPE_WEBHOOK_SECRET_V2" \
      --project="$PROJECT" --data-file=-

# 3. Re-deploy 05-payments binding BOTH:
#      STRIPE_WEBHOOK_SECRET=STRIPE_WEBHOOK_SECRET:latest
#      STRIPE_WEBHOOK_SECRET_V2=STRIPE_WEBHOOK_SECRET_V2:latest
#    Code should try each in order, accept whichever validates.

# 4. After ≥ 24h with V2 active, swap V2 → STRIPE_WEBHOOK_SECRET (new latest)
#    and remove the V2 env var. Disable old version as in A.6.
```

---

## C. OpenRouter API key (`OPENROUTER_API_KEY`)

```bash
PROJECT=kidsnovel-6080e
SECRET=OPENROUTER_API_KEY  # or _DEV

# 1. Create new key at https://openrouter.ai/keys (set spend cap matching old).

# 2. Add new version.
printf '%s' '<paste-new-openrouter-key>' \
  | gcloud secrets versions add "$SECRET" \
      --project="$PROJECT" --data-file=-

# 3. Re-deploy affected services:
#    02-characters, 03-story-preview, 04-story-generation
for svc in 02-characters 03-story-preview 04-story-generation; do
  gh workflow run deploy-backend.yml -f service="$svc" -f environment=prod
done

# 4. Verify a story-preview call succeeds end-to-end (image + text gen).

# 5. Delete the old key in OpenRouter dashboard.

# 6. Disable old Secret Manager version.
```

---

## D. Firebase web API key (`VITE_FIREBASE_API_KEY`)

**Do NOT rotate routinely.** The key is embedded in the static JS bundle and
public by design. Security relies on:

1. **Firebase Console → Project settings → Web API key → restrictions:**
   set HTTP referrer allowlist to `kidsnovel.com`, `*.kidsnovel-6080e.web.app`,
   `localhost`.
2. **Firebase App Check** (Play Integrity / DeviceCheck / reCAPTCHA Enterprise)
   on every Firestore read and callable.
3. **Firebase Security Rules** that assume the API key is public.

If rotation IS needed (e.g. you suspect bundle theft + restrictions were
missing):

```bash
# 1. In Firebase Console, regenerate the web API key (this immediately
#    invalidates the old one — there is no overlap window).
# 2. Update the GitHub Secret `VITE_FIREBASE_API_KEY` with the new value.
# 3. Push to main → deploy-frontend.yml rebuilds with the new key.
# 4. Users currently mid-session may need to reload.
```

---

## E. Self-generated secrets (`UNSUBSCRIBE_SECRET`, `COST_REFRESH_SECRET`)

These are HMAC keys; rotation invalidates any tokens minted with the old
value (unsubscribe links in already-sent emails will break).

```bash
PROJECT=kidsnovel-6080e
SECRET=UNSUBSCRIBE_SECRET

# 1. Generate a strong new value.
NEW=$(openssl rand -hex 32)

# 2. Add as new version.
printf '%s' "$NEW" | gcloud secrets versions add "$SECRET" \
  --project="$PROJECT" --data-file=-

# 3. Re-deploy services that consume it (01-auth-profile, 04-story-generation,
#    05-payments).

# 4. For UNSUBSCRIBE_SECRET specifically: accept BOTH old + new for the next
#    30 days (longest expected email-in-inbox lifetime) before disabling the
#    old version. Implement dual-verify in code.
```

---

## F. Database URL / password (`DATABASE_URL`)

```bash
PROJECT=kidsnovel-6080e

# 1. In Cloud SQL Console, create a NEW user OR rotate the existing user's
#    password. Construct the new connection string.

# 2. Add new version of DATABASE_URL.

# 3. Re-deploy EVERY service (all 8 bind DATABASE_URL).
gh workflow run deploy-backend.yml -f service=all -f environment=prod

# 4. Monitor connection-error count for 1h.

# 5. Delete the OLD user (or invalidate old password) in Cloud SQL.

# 6. Disable old Secret Manager version.
```

---

## After every rotation

- [ ] Old secret version disabled (not destroyed — keeps audit trail).
- [ ] Old credential revoked in the vendor console.
- [ ] Smoke-tested the affected user flow on production.
- [ ] Logged the rotation in this runbook (date + secret + operator).

## Rotation log

| Date | Secret | Operator | Notes |
|---|---|---|---|
| _yyyy-mm-dd_ | | | initial bootstrap |
