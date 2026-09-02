# Wolf Match It Up — Deploy Runbook (Windows / PowerShell)

Step-by-step PowerShell commands to take this repo from local-dev to live.

> Prereqs done already: Firebase project `wolf-match-it-up` exists, web app
> registered, `.env.local` written. The CLI is installed (`npm install -g
> firebase-tools`).

All commands below assume you are inside the project directory:

```powershell
cd C:\Users\ThomasCortebeeck\wolfoil\wolf-match-it-up
```

---

## Step 1 — Push the code to GitHub (3 min)

The remote is already set to `https://github.com/thomascortebeeck-novel/wolf-oil.git`.
The first push failed because your machine is authenticated to GitHub as
`momento-community`. Re-auth as `thomascortebeeck-novel`:

```powershell
# Install GitHub CLI if you don't have it
winget install --id GitHub.cli -e

# Log in with the correct account
gh auth login
# Pick: GitHub.com → HTTPS → Yes (auth git) → Login with a web browser
# When the browser opens, sign in as thomascortebeeck-novel.

# Now push
git push -u origin main
```

Verify on GitHub: https://github.com/thomascortebeeck-novel/wolf-oil

---

## Step 2 — Log into Firebase CLI (1 min)

```powershell
firebase login
# Browser opens. Sign in with the same Google account you used to create the
# Firebase project.

# Confirm the active project
firebase use wolf-match-it-up
firebase projects:list
```

You should see a green checkmark next to `wolf-match-it-up`.

---

## Step 3 — Enable required Firebase services (5 min, browser)

These need to be turned on in the Firebase console (CLI cannot enable them):

1. **Firestore** → https://console.firebase.google.com/project/wolf-match-it-up/firestore
   → "Create database" → location **`eur3 (europe-west)`** → "Start in production mode"
2. **Cloud Functions** → https://console.firebase.google.com/project/wolf-match-it-up/functions
   → click "Get started" → on the upgrade prompt, switch to **Blaze (pay as you go)**
   plan. **Set a budget alert** at €5/month — this game's traffic will stay well
   under the free quota; the alert is just a safety net.
3. **Hosting** → already enabled when you registered the web app, no action needed.

---

## Step 4 — Set the Cloud Function secrets (2 min)

The functions need two random secrets. PowerShell one-liners to generate them:

```powershell
# Generate HMAC secret
$hmac = -join ((1..32) | ForEach-Object { '{0:x2}' -f (Get-Random -Maximum 256) })
Write-Host "HMAC_SECRET=$hmac"

# Pass it to Firebase
firebase functions:secrets:set HMAC_SECRET
# When prompted, paste the value printed above.

# Generate IP-hash salt
$salt = -join ((1..32) | ForEach-Object { '{0:x2}' -f (Get-Random -Maximum 256) })
Write-Host "IP_HASH_SALT=$salt"

firebase functions:secrets:set IP_HASH_SALT
# Paste this one too.
```

Verify both are set:

```powershell
firebase functions:secrets:access HMAC_SECRET
firebase functions:secrets:access IP_HASH_SALT
```

(They'll print the values back — proof the secrets are stored.)

---

## Step 5 — Build the client + functions (2 min)

```powershell
# Client
npm run build
# → produces dist/

# Cloud Functions
cd functions
npm install
npm run build
cd ..
# → produces functions/lib/
```

If either build errors, **stop and fix before deploying** — don't push broken
code to production.

---

## Step 6 — Deploy everything (5 min)

```powershell
firebase deploy --only firestore:rules,firestore:indexes,functions,hosting
```

What you should see:

- `✔ firestore: rules deployed`
- `✔ firestore: indexes deployed` (the composite index may say "Building"; that
  takes ~2 min in the background, the deploy continues)
- `✔ functions[europe-west1-getSession]: Successful create operation`
- `✔ functions[europe-west1-submitScore]: Successful create operation`
- `Hosting URL: https://wolf-match-it-up.web.app`

**Open that URL on your phone** to smoke-test.

---

## Step 7 — Live smoke test (5 min)

On your phone:

1. Open `https://wolf-match-it-up.web.app`
2. Accept the privacy notice
3. Enter a nickname → tap CONTINUE → read how-to-play → tap START GAME
4. Tap a bottle for each banner → tap SUBMIT
5. Open the leaderboard route → your name should appear

If submit fails with `permission-denied / Invalid session`, the secrets weren't
set — re-run Step 4 then `firebase deploy --only functions`.

If the leaderboard says **"Showing demo data — leaderboard backend not
configured yet"** in production, the Firestore index is still building. Wait
2 min, refresh.

---

## Step 8 — Custom domain (optional)

When Wolf gives you a domain like `match.wolflubricants.com`:

1. Firebase console → Hosting → "Add custom domain"
2. Enter the domain → Firebase shows TXT + A records
3. Add those records at the DNS provider where the domain is hosted
4. SSL provisions in ~24 h

---

## Common pitfalls

| Symptom | Cause | Fix |
| --- | --- | --- |
| `Permission denied (publickey)` on git push | Wrong GitHub account | `gh auth logout` then `gh auth login` as `thomascortebeeck-novel` |
| `firebase deploy` says "Quota exceeded" | Spark plan still active | Upgrade to Blaze in Step 3 |
| `functions/internal` error in browser | Secrets not set | Step 4 again |
| Leaderboard infinite-loading on prod | Composite index still building | Wait 2 min, hard-refresh |
| `bad-words` build error | Wrong version | `cd functions && npm i bad-words@3` |

---

## What to do after every change

```powershell
# Make code edits, run tests
npm test
cd functions; npm test; cd ..

# Build + deploy
npm run build
cd functions; npm run build; cd ..
firebase deploy --only hosting,functions

# Commit + push (re-runs CI when you wire it up later)
git add -A
git commit -m "feat: <what changed>"
git push
```
