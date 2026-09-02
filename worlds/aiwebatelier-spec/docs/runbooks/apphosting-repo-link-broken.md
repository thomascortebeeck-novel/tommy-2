# App Hosting is deploying three-month-old code — diagnosis and fix

*2026-08-26. Written while production was serving a build from 2 June.*

## Symptom

`firebase apphosting:rollouts:create agency-site-prod --git-branch main` succeeded and
deployed `8895c9b9` — a commit from **2 June 2026**, 49 commits behind `main`. The whole
`/diensten` section 404s on the live site.

Deploying the correct commit explicitly is rejected outright:

```
Error: Unrecognized git commit 745a253ddc7956d46eedd1551dce05b98d5a837c.
```

## Root cause

All three backends point at a Developer Connect repository link whose clone URI is the
**old repository name**, and whose mirror has not fetched since before 10 June.

```
connection : apphosting-github-conn-v3j67z          installState = COMPLETE
repo link  : thomas-aiwebatelier-aiwebatelier
cloneUri   : https://github.com/thomas-aiwebatelier/aiwebatelier.git
updateTime : 2026-08-14T13:45:24Z
webhookId  : none                                    ← nothing tells it about pushes
```

The repo was renamed `aiwebatelier` → `aios` in June (`main-aios-rebrand-2026-06-10` is
still on the remote). GitHub redirects the old name for clones, so the link did not break
loudly — it just froze.

Proof it is frozen: ask the link which branches it can see, and compare to the remote.

| Developer Connect sees | GitHub actually has |
|---|---|
| `develop`, `main`, `feat/agency-firebase-migration`, `feat/ai-marketing`, `feat/blog-admin-crud`, `feat/blog-routes-agency`, `feat/blog-rss-and-seo`, `feat/blog-schema`, `feat/blog-svgs-and-first-post`, `feat/cf-pages-hosting`, `feat/phase-a-social-discovery` | `develop`, `main`, `feat/video-studio`, `main-aios-rebrand-2026-06-10` |

It is listing branches that were deleted months ago and missing every branch created since.
Its idea of `main` is the June 2 commit, which is exactly what `--git-branch main`
deployed.

There is also a **second, half-finished connection** sitting at
`PENDING_INSTALL_APP` — `apphosting-github-conn-p2h3ks4`, "Please follow the link to
install the Firebase GitHub App". Someone started this repair before and did not finish
it.

All three backends are affected:

| Backend | Root directory | Serving |
|---|---|---|
| `agency-site-prod` | `apps/agency-site` | `build-2026-08-25-001` (= 2 June code) |
| `agency-site-dev` | `apps/agency-site` | — |
| `aiwebatelier` (admin) | `/apps/admin` | `build-2026-06-02-006` |

The admin backend has been serving 2 June code since 2 June.

### Why the GitHub Actions path did not cover for it

`deploy-agency-dev.yml` and `deploy-admin.yml` authenticate with
`secrets.GCP_WIF_PROVIDER` / `secrets.GCP_SA_EMAIL`. `gh secret list` on the repo returns
nothing — the secrets were never set, so both workflows die at the auth step in ~12
seconds. Every dev deploy since June has failed this way.

So there are two independent broken deploy paths, and neither has worked since the rename.

## Fix, in order

### 1. Restore the site first

The mirror still knows the commit that was live this morning, so this works today:

```bash
firebase apphosting:rollouts:create agency-site-prod --git-commit ef1d53e --project aiwebatelier-spine
```

Faster and with no rebuild: Firebase Console → App Hosting → `agency-site-prod` →
Rollouts → roll back to `build-2026-06-10-002`, which is already `READY`.

That returns production to its pre-incident state. It is not the new release.

### 2. Repair the repository link

The connection itself is healthy — `apphosting-github-conn-v3j67z`, install stage
`COMPLETE`, Firebase GitHub App installation **132204880**. What is stale is the
*repository list* that installation reports. Asking it live which repositories it can link
returns one answer, and it is the wrong one:

```
fetchLinkableGitRepositories → https://github.com/thomas-aiwebatelier/aiwebatelier.git
```

`aios` is repo id `1255084117` — the same repository, renamed. GitHub redirects clones of
the old name, which is why nothing broke loudly, but the installation's cached listing
never caught up and the mirror stopped fetching.

**Try the cheap fix first — it is a GitHub setting, not an infrastructure change.**

1. Open <https://github.com/settings/installations/132204880>.
2. Under **Repository access**, make sure `aios` is selected. If it is on "Only select
   repositories", add `aios` (or switch to "All repositories"), and save.
3. Re-check what the connection can see. It should now list `aios.git`:

   ```bash
   gcloud auth print-access-token
   ```

   then `fetchLinkableGitRepositories` on connection `apphosting-github-conn-v3j67z`.

**If that does not refresh it**, reconnect in the console:

1. Firebase Console → App Hosting → `agency-site-prod` → Settings → the GitHub repository.
2. Disconnect, then connect again, choosing **`thomas-aiwebatelier/aios`**, live branch
   `main`.
3. Repeat for `agency-site-dev` (branch `develop`) and `aiwebatelier` (branch `main`).
4. Delete the stale `apphosting-github-conn-p2h3ks4` connection — it has been stuck at
   `PENDING_INSTALL_APP` since 14 May.

**Last resort:** rename the GitHub repository back to `aiwebatelier`. It fixes everything
at once because every cached reference becomes correct again, but it undoes the June
rebrand, so treat it as the fallback rather than the fix.

A repaired link has a non-empty `webhookId`. The current one has none, which is the other
half of why nothing auto-deploys.

Confirm the repair before trusting it:

```bash
gcloud auth print-access-token
```

then fetch the link's branches again and check `feat/video-studio` appears. A healthy link
also has a non-empty `webhookId`.

### 3. Deploy the release

```bash
firebase apphosting:rollouts:create agency-site-prod --git-commit 745a253ddc7956d46eedd1551dce05b98d5a837c --project aiwebatelier-spine
```

Then verify — these must all be true:

| Path | Expected |
|---|---|
| `/diensten/video` | 200 |
| `/diensten/market` | 200 |
| `/onboarding` | 200 |
| `/diensten/educate` | **404** (admin-only) |
| homepage nav | Website · Content · Marketing · Prijzen · Blog |

### 4. Pick one deploy path and delete the other

Two half-working paths is how this stayed broken for three months. Either:

- **Let App Hosting do it.** Once the link has a webhook, pushes to `main` roll out on
  their own. Delete `deploy-agency-dev.yml` and `deploy-admin.yml`.
- **Or keep GitHub Actions.** Set `GCP_WIF_PROVIDER` and `GCP_SA_EMAIL` as repo secrets
  and turn auto-rollout off in the console.

The first is less machinery. Whichever you choose, the other should go.

## Lesson

`--git-branch` resolves through Firebase's mirror of the repo, not through GitHub. When the
mirror is stale that flag will silently deploy old code and report success. Prefer
`--git-commit`, and treat "rollout succeeded" as a claim to verify against the live site,
not a result.
