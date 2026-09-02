# AI Video — service import & hardening spec

**Date:** 2026-08-25
**Status:** approved · phases 1–6 implemented on `feat/video-studio` (unpushed) ·
phases 0, 7–10 are admin-only and waiting on Thomas
**Source project:** `github.com/thomascortebeeck-novel/video-gen` (public, TypeScript, ~8k LOC)
**Target project:** `github.com/thomas-aiwebatelier/aios` (the `aiwebatelier` monorepo)
**GCP/Firebase project:** `aiwebatelier-spine` — already shared by both

---

## 0. TL;DR

Add **AI video generation** as a fifth public service on aiwebatelier.com (€249 for a
30-second commercial, done-for-you), and fold the existing `video-gen` studio into the
`aiwebatelier` monorepo as an **admin-only** production tool.

Three things must happen, in this order:

1. **P0 — close the open wallet, today.** The studio at `aiwebatelier-spine.web.app`
   currently signs in *anyone* anonymously and lets them call functions that spend
   Anthropic / ModelArk / fal / OpenAI credits. One console toggle stops it; no code
   needed. Capture the anonymous uid **before** flipping it (§5.5).
2. **P1 — consolidate and harden.** Vendor the studio into the monorepo at
   `services/video-studio/`, then do the real auth work once, in the new home: Google
   sign-in, a server-side email allowlist, a sign-up blocking function, and a script to
   re-parent existing data onto the new uid.
3. **P2 — publish the offer.** New `/diensten/video` page, Studio Human styling, Dutch
   nl-BE copy, `/#contact` CTA. Pure content, no backend — runs in parallel with P1.

---

## 1. What is actually there today

### 1.1 `video-gen` — the studio

A Firebase app, standalone repo, deployed to `aiwebatelier-spine.web.app`.

| Layer | Detail |
|---|---|
| Frontend | React 18 + Vite 6 + Tailwind 4, React Router. `web/` |
| Backend | Cloud Functions v2, Node 22, `europe-west1`. 16 callables in `functions/src/index.ts` |
| Data | Firestore + Cloud Storage, everything under `users/{uid}/…` |
| Director | Claude `claude-opus-5` writes character sheets, briefing, scene prompts |
| Video | BytePlus ModelArk (`seedance25_ark`, ≈$0.23/s @720p) → fal.ai → Higgsfield v1 → mock |
| Images | OpenAI GPT Image 2 → Higgsfield nano-banana → Seedream 5.0 Pro → mock |
| Voice | ElevenLabs (scaffolded, v2) |
| Assembly | `ffmpeg-static`, concat + loudness normalisation |

Pipeline: `analyzeSubjects → planBriefing → asset pass (angles/environments/voice) →
human review → generateScene ×N → assembleFinal`. Plus `verifyScene` (grades a take
with vision + transcription before you pay for a re-roll) and `planRegeneration`
(prices a re-roll before you press the button). Those two are the cost-control design
and they are good — keep them.

### 1.2 `aiwebatelier` — the live site

- `apps/agency-site` — Next.js marketing site + `/app` customer portal. Firebase App
  Hosting backends `agency-site-prod` (aiwebatelier.com) and `agency-site-dev`.
- `apps/admin` — Next.js admin. App Hosting backend `aiwebatelier`. Gated in
  `apps/admin/middleware.ts` on Supabase session + `profiles.role === 'admin'`.
- `apps/local-worker` — background jobs.
- pnpm workspace, globs `apps/*`, `packages/*`, `skills/*`.

### 1.3 The two mismatches with the brief

| You said | Reality |
|---|---|
| "two services: website creation, consulting" | **Four** live: Build, Market, Operate, Educate (`apps/agency-site/app/diensten/content.ts`). Video is the **fifth**. |
| "import into aiwebatelier-spec" | `aiwebatelier-spec` is planning + brand source of truth (per its `CLAUDE.md`). The spec lives here; the **code goes in `aiwebatelier`**. |

---

## 2. Decisions

| # | Decision | Status |
|---|---|---|
| D1 | Delivery model: **done-for-you**. Customer briefs via `/#contact`, Thomas produces in the studio, delivers the MP4. Customer never touches the studio. | **Confirmed by user** |
| D2 | Placement: vendor `video-gen` into the monorepo at `services/video-studio/`; gate with Firebase Google sign-in + server-side email allowlist. | **Confirmed by user** |
| D3 | Price: €249 for one 30-second commercial. | From brief |
| D4 | The studio stays a Vite SPA. No rewrite into Next.js. | Recommendation |
| D5 | Data stays in Firestore + Cloud Storage in `aiwebatelier-spine`. The only migration is re-parenting existing docs/objects from the anonymous uid to the Google uid. | **Confirmed by user** (see §5.6) |

The alternative to D2 — porting ~2,000 lines of Vite/React-Router UI into `apps/admin`
as a Next.js section so it reuses the existing Supabase `profiles.role='admin'` gate —
gives one identity system instead of two, but costs several days and risks breaking a
working pipeline. Rejected in favour of the ~1-day vendor path.

---

## 3. P0 — Security: the studio is currently an open wallet

### 3.1 The hole

`web/src/lib/firebase.ts`:

```ts
export function ensureSignedIn(): Promise<User> {
  // …
  await signInAnonymously(auth);
}
```

`functions/src/fire.ts`:

```ts
export function requireAuth(request: CallableRequest): string {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in required.');
  return uid;
}
```

Every one of the 16 callables uses `requireAuth` and nothing else. Anonymous sign-in is
enabled on the project. So the chain is:

> anyone opens `aiwebatelier-spine.web.app` → gets a real Firebase uid → can call
> `planBriefing` (Claude Opus, 900s timeout), `generateAngles` (1800s), `generateScene`
> (1800s, 2 GiB) → **spends your money.**

They do not even need the UI — the callable endpoints are public HTTPS. Firestore and
Storage rules are correct (strict per-uid), but those are data rules, not spend rules.
The blast radius is your API credit balance on Anthropic, ModelArk, fal, OpenAI,
Higgsfield and ElevenLabs, plus Cloud Functions compute.

### 3.2 The fix — five layers

**L1. Turn off the tap (do this first, takes 30 seconds).**
Firebase Console → Authentication → Sign-in method → **disable Anonymous**, enable
**Google**. This alone stops the bleeding while the rest is built. Existing anonymous
users are orphaned, which is fine — no real project data is under them.

**L2. Server-side allowlist — the real gate.**
Add to `functions/src/config.ts`:

```ts
/** Comma-separated admin emails. Set with:
 *   firebase functions:config / apphosting param ADMIN_EMAILS  */
export const ADMIN_EMAILS = defineString('ADMIN_EMAILS', { default: '' });
```

Replace `requireAuth` with `requireAdmin` in `functions/src/fire.ts`:

```ts
export function requireAdmin(request: CallableRequest): string {
  const uid = request.auth?.uid;
  const email = (request.auth?.token.email ?? '').toLowerCase();
  const verified = request.auth?.token.email_verified === true;
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in required.');

  const allow = ADMIN_EMAILS.value()
    .split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  if (!verified || !allow.includes(email)) {
    throw new HttpsError('permission-denied', 'Admin access only.');
  }
  return uid;
}
```

Then swap all 16 call sites (`index.ts` `wrap()` + the two hand-rolled handlers
`planRegeneration` and `getEngineInfo`). Because everything funnels through `wrap()`,
this is a two-line change plus the two outliers.

`ADMIN_EMAILS` is a **non-secret** param — put it in `functions/.env`, which is exactly
what that file is for. Fail closed: an empty allowlist denies everyone.

**L3. Blocking functions — stop accounts existing at all.**
`beforeUserCreated` rejects any sign-up whose email is not on the allowlist, and
`beforeUserSignedIn` rejects sign-ins too — so removing someone from `ADMIN_EMAILS`
locks out an account that already exists, not just new ones. Without these, strangers
can still create Google-backed accounts on the project (they just cannot do anything),
which is noise in your user list and a standing invitation.

⚠ Blocking functions require **Firebase Authentication with Identity Platform** (a free
upgrade under Authentication → Settings). Without it they deploy but never fire. That is
survivable precisely because L2 is the real gate — this is the second layer.

**L4. Client sign-in screen.**
Replace `ensureSignedIn()` with `signInWithPopup(auth, new GoogleAuthProvider())` and
render a sign-in card when signed out. This is UX, **not** security — L2 is what
actually protects you. Also add `noindex` on the studio and a `robots.txt` disallow.

**L5. Spend guardrails (belt and braces).**
- GCP **billing budget + alert** on `aiwebatelier-spine` at, say, €50/mo and €150/mo.
  This is the backstop that catches anything the other layers miss.
- Keep `setGlobalOptions({ maxInstances: 10 })` — already there.
- Optional later: **Firebase App Check** (reCAPTCHA Enterprise) on the callables.

### 3.3 Post-incident checks

Since the app was world-reachable, before shipping anything else:

1. **Billing** — GCP Billing → Reports, filtered to `aiwebatelier-spine`, plus the
   usage dashboards on Anthropic / ModelArk / fal / OpenAI / Higgsfield. Look for spend
   you cannot account for since the deploy.
2. **Firestore** — count docs under `users/`. Anything beyond your own uid is a
   stranger's project. Delete after review (row deletion needs your explicit OK per
   the global rules).
3. **Storage** — same sweep on `users/{uid}/`.
4. **Key rotation** — likely unnecessary: keys are `defineSecret` values, never sent to
   the client, and `functions/.env` holds only non-secret params. Confirm nothing else
   leaked into the public repo's history before deciding.

---

## 4. P1 — The public service tab

Adding a service to the site is genuinely small — the model is data-driven.

### 4.1 Files to touch

| File | Change |
|---|---|
| `apps/agency-site/app/diensten/content.ts` | Add `"video"` to the `slug` union, `"video"` to the `icon` union, and one `ServiceContent` object |
| `apps/agency-site/components/ServiceIcon.tsx` | Add a `video` key to `paths` (24×24 stroke icon, matching the existing four) |
| `apps/agency-site/components/ServicesOrbital.tsx` | Add a fifth entry to the hardcoded `items` array (homepage orbital widget) |
| `apps/agency-site/components/Nav.tsx` | No change — nav links to `/diensten`, not to individual services |

`/diensten` (overview grid), `/diensten/[slug]` (detail page) and `sitemap.ts` all derive
from `services` / `serviceSlugs`, so they pick the new one up for free.

**Check the orbital layout at five nodes.** `ServicesOrbital.module.css` positions four
nodes around a circle; a fifth may need the angles recomputed. This is the only visual
risk in P1.

### 4.2 Copy (draft — Dutch nl-BE, je/jij, ik)

> ⚠️ **Superseded on 2026-08-25.** This draft quotes €249; the shipped price is **€99
> per video, excl. btw**. The implemented copy lives in
> `apps/agency-site/app/diensten/content.ts` under `slug: "video"` and is the source of
> truth. The structure below still describes what the page contains.

Follows `brand/PERSONALITY.md` and the locked voice: informal, first person, real
numbers, no banned words.

- **navTitle:** `Video` · **eyebrow:** `Video` · **icon:** `video`
- **title:** "AI-commercials die er professioneel uitzien"
- **heroLead:** "Ik maak een commercial van 30 seconden met AI. Vaste prijs: €249. Jij stuurt je foto's en je verhaal, ik lever de video."
- **heroCtaLabel:** "Vraag je video aan" → `/#contact`
- **intro:** "Een professionele AI-commercial van 30 seconden voor €249."

**problemTitle:** "Waarom je nog geen video hebt"
**problemBody:** "Je weet dat video werkt. Op Instagram, op Facebook, op je eigen
homepage. Maar een videograaf vraagt €2.000 en een draaidag, je moet acteurs regelen en
zelf voor de camera staan, en drie weken later krijg je één clip terug. Dus blijft het
bij foto's van je gsm. Ondertussen scrollt je klant voorbij aan de concurrent die wél
een filmpje heeft."

**solutionTitle:** "Hoe ik het maak"
**solutionBody:** "Je stuurt me foto's van je product of van jezelf en vertelt wat je
wil verkopen. Daaruit leg ik eerst vast hoe je product er van elke hoek uitziet, zodat
het in elke scène hetzelfde blijft. Daarna schrijf ik het scenario en de beeldrichting,
en die keur jij goed vóór ik iets genereer. Pas dan maak ik de scènes en monteer ik ze
aan elkaar, met geluid en stem erbij. Geen draaidag, geen acteurs, geen studio."

**includes:**
- "Een commercial van 30 seconden, in jouw huisstijl"
- "Vaste prijs van €249, je weet vooraf wat je betaalt"
- "Je product of jezelf herkenbaar in beeld, van elke hoek"
- "Stem en geluid mee gegenereerd"
- "Klaar in 5 werkdagen"
- "Eén iteratieronde: één scène opnieuw"
- "Geleverd in 1080p, klaar voor Meta, Instagram en YouTube"
- "De video is van jou, je mag ze commercieel gebruiken"

**process:**
1. *Brief* — "Je vertelt me wat je wil tonen en aan wie. Eén paragraaf volstaat."
2. *Materiaal* — "Je stuurt foto's van je product of van jezelf. Hoe scherper, hoe beter."
3. *Scenario* — "Ik schrijf het scenario en de beeldrichting. Jij keurt goed voor er iets gegenereerd wordt."
4. *Productie* — "Ik genereer de scènes, controleer elke take en monteer alles aan elkaar."
5. *Oplevering* — "Je krijgt je video, plus één ronde om één scène bij te sturen."

**faq:**
- "Wat kost het precies?" → "€249 voor één commercial van 30 seconden, inclusief één iteratieronde. Wil je meerdere versies of een langere video, dan spreken we een prijs af."
- "Hoe lang duurt het?" → "5 werkdagen nadat ik je foto's en je brief heb."
- "Blijft mijn product er hetzelfde uitzien?" → "Ja. Ik leg je product eerst vast van elke hoek, en die referenties gebruik ik in elke scène. Dat is precies waarom het niet gaat zweven zoals bij een losse AI-prompt."
- "Moet ik zelf voor de camera?" → "Nee. Foto's volstaan. Wil je zelf in beeld, dan kan dat ook, met foto's van jou."
- "Van wie is de video?" → "Van jou. Je mag ze commercieel gebruiken, op eender welk kanaal."
- "Wat als ik ze niet goed vind?" → "Je krijgt één iteratieronde: ik maak één scène opnieuw met jouw opmerkingen erin."

**ctaTitle:** "Klaar voor je eerste commercial?"
**ctaBody:** "Stuur me kort wat je wil tonen en aan wie. Binnen 5 werkdagen staat je video klaar."
**ctaLabel:** "Vraag je video aan"
**seoTitle:** "AI-commercial van 30 seconden voor €249 — AI Web Atelier"
**seoDescription:** "Een professionele AI-commercial van 30 seconden voor €249. Ik maak je video met AI, klaar in 5 werkdagen. Vraag vandaag je video aan."

### 4.3 Copy caveats to settle before publishing

- **BTW.** €249 excl. or incl.? The €499 Build copy does not say either. Decide once and
  apply to both.
- **"5 werkdagen"** is a promise. The pipeline can hit it, but only if the customer's
  photos arrive on day 0. The copy says "nadat ik je foto's heb" — keep that clause.
- **Likeness rights.** If a customer sends photos of a person, they must have the right
  to use that person's image. Add one line to `/terms` before launch.
- **AI disclosure.** EU AI Act transparency obligations for synthetic media are
  tightening. The copy is openly "met AI gemaakt", which is the right posture; consider
  a visible marker or metadata on delivered files.
- **Show, don't tell.** This page needs a real demo reel above the fold. Ship the page
  with at least one finished 30-second example — a service page for video with no video
  on it will not convert.

---

## 5. P2 — Monorepo consolidation

### 5.1 Where the code lands

```
aiwebatelier/
  services/
    video-studio/          ← NOT under apps/, on purpose
      web/                 ← from video-gen/web
      functions/           ← from video-gen/functions
      shared/              ← from video-gen/shared
      firestore.rules
      firestore.indexes.json
      storage.rules
```

**Why `services/` and not `apps/`:** `pnpm-workspace.yaml` globs `apps/*`. Dropping an
npm-lockfile project in there makes pnpm try to adopt it and breaks both dependency
trees. `services/` is outside every glob, so `video-gen` keeps its own `npm install`
and nothing about the existing monorepo build changes.

Import as a **squashed vendor commit**, not a submodule or subtree — the history is
short and the repo becomes read-only after the move.

### 5.2 `firebase.json` at the repo root

Currently App Hosting only. It gains `functions`, `hosting`, `firestore` and `storage`
blocks pointing at `services/video-studio/…`. All additive — the existing
`apphosting` block and the three App Hosting backends are untouched.

Firestore is currently unused by the agency site (that runs on Supabase), so adding
Firestore rules to the project introduces no conflict.

### 5.3 Hosting target

Today the studio occupies the project's **default** Hosting site,
`aiwebatelier-spine.web.app`. Recommendation: create a dedicated site and point
`studio.aiwebatelier.com` at it, `noindex` + `Disallow: /`. A guessable default URL on
your production project is not where an admin tool should live.

### 5.4 Deploy path

Per the global rules, **prod deploys are admin-only and never automated by the AI.** So
no GitHub Action for this one. Document a runbook instead:

```bash
firebase deploy --only functions,hosting:studio,firestore:rules,storage --project aiwebatelier-spine
```

Runbook goes in `docs/runbooks/` here and `DEPLOY.md` in the code repo.

### 5.5 Data migration — re-parent the anonymous uid

**Nothing physically moves.** Firestore and Cloud Storage for the studio already live in
`aiwebatelier-spine`, the same project as the agency site. There is no cross-project
copy, no export/import, no downtime.

The real migration is a consequence of the auth fix. Every document and object is keyed
by uid:

```
Firestore   users/{uid}/projects/{projectId}/{subjects,scenes,environments}/…
Storage     users/{uid}/…
```

Today that `{uid}` is an **anonymous** Firebase uid. After L1/L4 (anonymous off, Google
on), signing in as `thomas@aiwebatelier.com` produces a **different** uid — so every
existing project silently disappears from the dashboard. The data is not lost, it is
orphaned.

**Migration script:** `services/video-studio/functions/scripts/reparent-uid.mjs`, run
once with the Admin SDK. It lives under `functions/` so Node resolves
`firebase-admin` from that workspace's `node_modules` with no extra install and no
build step.

1. `--from <anonUid> --to <googleUid>`, both required, no defaults.
2. **Dry run by default.** Prints the document and object counts it *would* move.
   `--apply` performs the write.
3. Firestore: recursive copy of `users/{from}/**` → `users/{to}/**` in batched writes,
   preserving document ids so every `projectId` / `sceneId` reference stays valid.
   `storagePath` fields inside documents are rewritten to the new prefix.
4. Storage: `bucket.getFiles({ prefix: 'users/{from}/' })` → `file.copy()` to the new
   prefix. Copy, never move — the originals stay put.
5. **Verification pass:** re-count both trees and compare before reporting success.
6. **Nothing is deleted.** The old tree is left in place. Deleting it is a separate,
   explicit step that needs a human OK (global rule on row deletion).

**Finding the uids:** the anonymous uid is visible in the Firebase Console under
Authentication → Users (or in the browser console on the live app via `__fb.auth.currentUser.uid`,
which `web/src/lib/firebase.ts` exposes). Grab it **before** disabling anonymous auth —
disabling the provider hides those users from the console. If it is already too late,
the uid is recoverable from the Firestore `users/` collection ids.

**Order matters:** capture the anonymous uid → disable anonymous auth → ship Google
sign-in → sign in once to mint the Google uid → run the script.

### 5.6 Retire the old surface

Once the studio is live and locked at its new URL, redirect or take down
`aiwebatelier-spine.web.app` and archive the `video-gen` GitHub repo (it is **public**
today; archiving it read-only also removes a standing map of your infrastructure).

---

## 6. Secrets — Secret Manager, as asked

**You are already there.** `functions/src/config.ts` uses `defineSecret`, which is
Firebase's binding to Cloud Secret Manager. `functions/.env` is committed but holds only
non-secret runtime params (`VIDEO_ENGINE`, `ARK_BASE_URL`, `IMAGE_ENGINE`,
`OPENAI_IMAGE_QUALITY`). Nothing to migrate. What is needed is wiring and hygiene.

### 6.1 Secrets to set

| Secret ID | Provider | Needed? |
|---|---|---|
| `ANTHROPIC_API_KEY` | Anthropic | **Yes** — the director |
| `ARK_API_KEY` | BytePlus ModelArk | **Yes** — cheapest Seedance 2.5, ≈$0.23/s @720p, ≥$30 top-up to unlock |
| `OPENAI_API_KEY` | OpenAI | **Yes** — GPT Image 2 for angle/environment images |
| `FAL_KEY` | fal.ai | Optional fallback (≈2× ModelArk, zero signup friction) |
| `HIGGSFIELD_API_KEY` / `_SECRET` | Higgsfield | Optional — nano-banana images, v1 video fallback |
| `ELEVENLABS_API_KEY` | ElevenLabs | Optional — per-character voices (v2) |

Any missing key silently degrades that provider to mock mode, so you can bring them up
one at a time and the pipeline keeps running.

```bash
firebase functions:secrets:set ANTHROPIC_API_KEY --project aiwebatelier-spine
```

The Firebase CLI creates the Secret Manager secret and grants the functions runtime
service account `secretmanager.secretAccessor` on deploy. No manual IAM.

### 6.2 Two naming conventions, deliberately kept

| Consumer | Convention | Example |
|---|---|---|
| Cloud Functions (`defineSecret`) | `UPPER_SNAKE` | `ANTHROPIC_API_KEY` |
| App Hosting (`apphosting.yaml`) | `lower-dashed` | `supabase-anon-key` |

They coexist in one project. **Do not unify them** — renaming breaks both deploy paths
for no benefit. Document the split and move on.

### 6.3 Gotcha: gcloud is authenticated as the wrong account

Verified during this analysis:

```
ERROR: (gcloud.secrets.list) [thomas.cortebeeck@kids-novel.com] does not have
permission to access projects instance [aiwebatelier-spine]
```

Before any secret work: `gcloud config set account <aiwebatelier account>` and
`gcloud config set project aiwebatelier-spine`. This matches the known multi-account
gotcha already documented for the GitHub remotes.

### 6.4 Rules

- Never put a key in `functions/.env` — it is committed.
- Local emulator keys go in `functions/.secret.local` (gitignored).
- `ADMIN_EMAILS` is a param, not a secret — `.env` is the right home for it.

---

## 7. Unit economics — sanity check on €99

> **Repriced 2026-08-25: €249 → €99 per video.** The table below was built for €249.
> At €99 excl. btw (≈ $107) against an all-in cost of ≈$25–40, the margin is still
> healthy at roughly 60–75% — but the headroom is gone. A video that needs several
> re-rolls at 1080p can reach $50–60, taking the margin under 50%.
>
> Two consequences worth deciding on:
> 1. **`verifyScene` and `planRegeneration` stop being nice-to-have.** Grading a take
>    for cents before spending dollars on a re-roll is what keeps this profitable.
>    Do not remove them, and consider making `verifyScene` mandatory before the
>    regenerate button unlocks.
> 2. **The free iteration round in the Video copy is now a real cost.** Build lost its
>    free round in the same repricing; Video kept one ("één scène opnieuw") because you
>    only asked to change the price. At €99 that round is a meaningful share of margin —
>    flagging it rather than changing it unilaterally.
>
> Defaulting to 720p (≈$0.23/s, so ≈$7 for 30s) instead of 1080p roughly halves the
> video line and would restore most of the headroom, at a quality cost.

### The €249 baseline, for reference

| Item | Cost |
|---|---|
| Video, 30s @1080p, ModelArk | ≈$12 (≈$0.41/s promo) |
| Video, 30s @720p, ModelArk | ≈$7 (≈$0.23/s) |
| Angle + environment images, GPT Image 2 `high` | a few $ |
| Claude Opus director pass | ~$1–3 |
| `verifyScene` grading (vision + STT) | cents |
| Re-rolls, realistically 1–2 scenes | +$5–10 |
| **All-in per delivered video** | **≈$25–40** |

At €249 that is roughly an 85% gross margin before your time. The `planRegeneration`
price-before-you-press design and the `verifyScene` grade-before-you-re-roll step are
what keep the tail from eating it — do not remove them.

Note: `ENGINE_CAPS` caps a single generation at 30s, so a 30-second commercial is either
one generation or a few stitched scenes. Both are in budget.

---

## 8. Sequencing

Security fixes land **in the vendored copy**, not in `video-gen` — otherwise the same
work gets done twice. The hole is closed immediately by phase 0, which is a console
toggle and needs no code.

| Phase | Work | Owner | Status |
|---|---|---|---|
| **0a** | Capture the current anonymous uid (Console → Authentication → Users) | Thomas | ⬜ **do first** — disabling the provider hides these rows |
| **0b** | Disable Anonymous sign-in, enable Google | Thomas | ⬜ **do today** |
| **0c** | Billing budget + alerts on `aiwebatelier-spine` | Thomas | ⬜ |
| **0d** | Audit billing + Firestore `users/` for stranger activity | Thomas | ⬜ |
| **1** | Vendor `video-gen` → `services/video-studio/` | AI | ✅ `968cf2f` |
| **2** | `ADMIN_EMAILS`, `requireAdmin`, 16 call sites, blocking functions | AI | ✅ `968cf2f` — `tsc` clean |
| **3** | Google sign-in screen; drop `signInAnonymously`; noindex + robots | AI | ✅ `968cf2f` — `vite build` clean |
| **4** | `reparent-uid.mjs` (dry-run default, verify pass, no deletes) | AI | ✅ `968cf2f` |
| **5** | Root `firebase.json`: functions + hosting + firestore + storage | AI | ✅ `968cf2f` |
| **6** | Service tab: `content.ts`, `ServiceIcon`, `ServicesOrbital` | AI | ✅ `e870b24` — renders 200, 5 orbital nodes |
| **7** | Set secrets; deploy runbook | Thomas + AI | 🟡 runbook written; secrets pending |
| **8** | Push + PR; deploy; sign in; `reparent-uid --apply`; verify | Thomas | ⬜ needs per-push approval |
| **9** | Dedicated Hosting site + `studio.aiwebatelier.com`; retire `.web.app` | Thomas | ⬜ |
| **10** | Archive the public `video-gen` repo | Thomas | ⬜ |

Verification actually run for phases 1–6: `tsc` on the functions workspace (exit 0,
`noUnusedLocals` on), `tsc -b && vite build` on the studio web app (exit 0), `tsc
--noEmit` on `agency-site` after building workspace deps (exit 0), and a live dev server
returning HTTP 200 for `/diensten/video` with the expected title and copy, 5 cards on
`/diensten`, and 5 `aria-label` nodes in the homepage orbital.

**Not verified, and cannot be from here:** nothing has been deployed, so `requireAdmin`
has not been exercised against a real Firebase token, and the blocking functions have
not been observed firing. Both need phase 8.

Phases 1–5 are the studio track; phase 6 is the marketing track and blocks on nothing.
Phases 8–10 are admin-only by the global rules (deploys, DNS, repo settings) — the AI
prepares them, Thomas presses the buttons.

---

## 9. Open questions

Resolved: D2 (vendor path) and D5 (data stays in Firestore, re-parent only).

Resolved 2026-08-25: prices are **excl. btw** site-wide, and `ADMIN_EMAILS` is
`thomas@aiwebatelier.co`.

Still open — none of these block phases 1–6:

1. ⚠️ **`.co` or `.com`?** `ADMIN_EMAILS=thomas@aiwebatelier.co` was given explicitly,
   but `apps/admin`'s `apphosting.yaml` has used `ADMIN_EMAIL=thomas@aiwebatelier.com`
   all along. One of the two is a typo. If the allowlist is wrong you are locked out of
   your own studio — confirm against the actual Google account before deploying.
2. **Does Video keep its free iteration round?** Build lost its free round in the
   repricing; Video still promises one at a third of the old price (see §7).
3. **Studio hostname** — `studio.aiwebatelier.com`, or keep it on a `*.web.app` URL?
4. **Where does the video service sit in the orbital's ordering** on the homepage, and
   does the 4-node CSS layout survive a fifth node without a redesign?
5. **Demo reel** — is there a finished example video to embed, or does one need making
   before this page goes live?

---

## 10. Files this touches

**In `aiwebatelier-spec` (here):**
- `docs/design/ai-video-service-import-spec.md` — this file
- `docs/runbooks/video-studio-deploy.md` — to be written in step 8
- `CLAUDE.md` — add the video offer to the "Offer & voice (current — locked)" block

**In `aiwebatelier` (the code repo):**
- `apps/agency-site/app/diensten/content.ts`
- `apps/agency-site/components/ServiceIcon.tsx`
- `apps/agency-site/components/ServicesOrbital.tsx` + `.module.css`
- `firebase.json` (root)
- `services/video-studio/**` (new, vendored)
- `DEPLOY.md`

**In `aiwebatelier`, inside the vendored `services/video-studio/`:**
- `functions/src/fire.ts` — `requireAuth` → `requireAdmin`
- `functions/src/config.ts` — `ADMIN_EMAILS` param
- `functions/src/index.ts` — 16 call sites
- `functions/src/auth-blocking.ts` — new `beforeUserCreated`
- `functions/.env` — `ADMIN_EMAILS=`
- `web/src/lib/firebase.ts` — anonymous → Google
- `web/src/App.tsx` — sign-in screen
- `web/index.html` + `web/public/robots.txt` — `noindex`, `Disallow: /`
- `scripts/reparent-uid.ts` — the uid migration

**In `video-gen`:** nothing. It is frozen at import and archived at phase 10.
