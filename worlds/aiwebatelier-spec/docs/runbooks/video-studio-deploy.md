# Runbook — AI video studio: secrets, deploy, uid migration

Covers the admin-only steps for `services/video-studio/` in the `aiwebatelier`
repo. Deploys, DNS and repo settings are **admin-only** — the AI prepares them,
you press the buttons.

Firebase project: `aiwebatelier-spine` · Functions region: `europe-west1`

---

## 0. Prerequisites — the account trap

`gcloud` on this machine defaults to `thomas.cortebeeck@kids-novel.com`, which
has **no access** to `aiwebatelier-spine`. Every command below fails with a
confusing IAM error until you fix it:

```bash
gcloud auth list
```

```bash
gcloud config set account <your-aiwebatelier-account>
```

```bash
gcloud config set project aiwebatelier-spine
```

```bash
firebase login --reauth
```

---

## 1. Console steps (once, before deploying)

Firebase Console → **Authentication → Sign-in method**:

1. **Copy your current anonymous uid first.** Authentication → Users. Disabling
   the provider hides those rows, and you need this uid for step 5. If you miss
   it, the uid is also recoverable as a document id under Firestore `users/`.
2. **Disable** Anonymous.
3. **Enable** Google.
4. Add the studio's domain under **Authorized domains**.

Firebase Console → **Authentication → Settings → Blocking functions**: this
needs *Firebase Authentication with Identity Platform* (a free upgrade). Without
it, `gateSignUp` / `gateSignIn` deploy but never fire. `requireAdmin()` still
protects every callable either way — the blocking functions are the second
layer, not the first.

GCP Console → **Billing → Budgets & alerts**: create a budget on
`aiwebatelier-spine` with alerts at, say, €50 and €150/month. This is the
backstop that catches whatever the other layers miss.

---

## 2. Set the secrets

Already Secret-Manager-backed via `defineSecret` — nothing to migrate, just
values to set. A missing key degrades that provider to **mock mode** rather than
failing, so you can bring them up one at a time.

```bash
firebase functions:secrets:set ANTHROPIC_API_KEY --project aiwebatelier-spine
```

```bash
firebase functions:secrets:set ARK_API_KEY --project aiwebatelier-spine
```

```bash
firebase functions:secrets:set OPENAI_API_KEY --project aiwebatelier-spine
```

Optional: `FAL_KEY` (fal.ai fallback, ~2× ModelArk), `HIGGSFIELD_API_KEY` +
`HIGGSFIELD_API_SECRET` (nano-banana images, v1 video), `ELEVENLABS_API_KEY`
(per-character voices).

The Firebase CLI creates the secret and grants the functions runtime service
account `secretmanager.secretAccessor` on deploy. No manual IAM.

**Two naming conventions coexist in this project and that is fine:** Cloud
Functions use `UPPER_SNAKE` (`ANTHROPIC_API_KEY`), App Hosting uses
`lower-dashed` (`supabase-anon-key`). Do not unify them — renaming breaks both
deploy paths for no benefit.

**Never put a key in `functions/.env`** — that file is committed. It holds only
non-secret params (`VIDEO_ENGINE`, `ARK_BASE_URL`, `ADMIN_EMAILS`, …). Emulator
keys go in the gitignored `functions/.secret.local`.

---

## 3. Check the allowlist before deploying

`services/video-studio/functions/.env`:

```
ADMIN_EMAILS=thomas@aiwebatelier.com
```

This must be the address on the **Google account** you sign in with, which is
not necessarily where mail lands. Empty means nobody gets in — that is the
intended failure mode, not a bug.

---

## 4. Deploy

From the repo root:

```bash
npm --prefix services/video-studio/web run build
```

```bash
firebase deploy --only functions:videostudio,hosting,firestore:rules,storage --project aiwebatelier-spine
```

The `functions` predeploy hook runs `tsc` for you. `--only` keeps this away from
the three App Hosting backends (`agency-site-prod`, `agency-site-dev`,
`aiwebatelier`), which deploy on their own paths.

**Smoke test before going further:** open the studio in a private window. You
should get the sign-in card, not a dashboard. Sign in with a *non*-allowlisted
Google account — it must be refused.

---

## 5. Migrate the data (once)

Your existing projects live under the old **anonymous** uid. Google sign-in
mints a **different** uid, so until this runs the dashboard looks empty. Nothing
is lost — it is orphaned.

Sign in to the studio once with the admin account, then read the new uid from
Authentication → Users.

```bash
gcloud auth application-default login
```

```bash
cd services/video-studio/functions && node scripts/reparent-uid.mjs --from <anonUid> --to <googleUid> --project aiwebatelier-spine
```

That is a **dry run** — it prints what it would copy and writes nothing. When
the counts look right:

```bash
cd services/video-studio/functions && node scripts/reparent-uid.mjs --from <anonUid> --to <googleUid> --project aiwebatelier-spine --apply
```

It copies, never moves, then re-counts both trees and compares. The old tree
stays exactly where it was.

**Do not delete `users/{anonUid}` until** you have signed in and confirmed every
project is present and every clip plays. Deleting it is a separate, explicit
decision (and per the global rules, needs a human OK).

Known caveat: token-bearing download URLs cached in documents are not repaired —
a copied Storage object gets a fresh token, so the old URL is dead either way.
The app regenerates them on demand via `publicUrl()`.

---

## 6. After it works

- Create a dedicated Hosting site and point `studio.aiwebatelier.com` at it,
  instead of leaving the studio on the project's default `.web.app` URL.
- Archive `github.com/thomascortebeeck-novel/video-gen`. It is **public** today,
  and it maps this infrastructure for anyone who finds it.

---

## Rollback

The vendored code is one squashed commit on `feat/video-studio`. Reverting it
removes the functions and hosting config; the Firestore/Storage data is
untouched by any of this. Re-enabling anonymous auth would reopen the spend
hole — don't, use `ADMIN_EMAILS` to add people instead.
