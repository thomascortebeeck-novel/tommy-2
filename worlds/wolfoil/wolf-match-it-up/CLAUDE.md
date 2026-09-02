# CLAUDE.md — Wolf Match It Up

Project context for future Claude Code sessions. Keep this file lean —
these lines get read on every session start.

---

## What this is

Mobile-first PWA mini-game for **Wolf Lubricants**, played on-site at the
Wolf Power Space during WRC 2026 events and always-on at the URL below.
Drag-and-drop 5 rounds picked from a pool of **8 car parts**, each round
shows 3 bottles picked from a **15-product Wolf catalogue** (1 correct +
2 distractors), 20 s timer, medal + percentile ranking, single-entry
per-device leaderboard.

- **Live URL:** https://wolf-match-it-up.web.app
- **Repo (private):** https://github.com/thomascortebeeck-novel/wolf-oil
- **Firebase project:** `wolf-match-it-up` (EU: Firestore `eur3`, Functions `europe-west1`)
- **Owner / Wolf contact:** Toni (Wolf marketing)
- **Full PRD:** [`docs/PRD-v1.md`](docs/PRD-v1.md) — read before scope changes

## Tech stack (do not swap without a PRD update)

- Vite 8 + React 19 + TypeScript 6 + Tailwind 3
- Zustand (game + player state), Framer Motion, React Router 6
- Firebase JS SDK (Firestore + Cloud Functions v2, Node 20)
- vite-plugin-pwa (Workbox), Vitest
- Python + pypdfium2 for the offline part-image extraction pipeline

## Push & deploy rules

**⚠️ Direct pushes to `main` are blocked.** `main` = prod (GHA auto-deploys
on every push). Every change goes on a feature branch → PR → user
merges in the GitHub UI. That's baked into the workspace guardrails; if a
push fails with "prod merges are admin-only", you're pushing to `main` —
open a PR instead.

**Every push needs the user's explicit OK.** Say what will ship, wait for
"push it", then push the feature branch and `gh pr create` on it.

Typical branch names in the history: `feat/week1-…`, `fix/parts-centered-crop`,
`feat/week2-dedup-medals-percentile`, `feat/week3-ambassador-feedback`.

**CI/CD:** `.github/workflows/deploy.yml`. On push to `main` GHA runs
tests, builds client + functions, `firebase deploy --only
firestore:rules,firestore:indexes,functions,hosting`. Deploy uses the
`FIREBASE_SERVICE_ACCOUNT` GitHub secret (a JSON key for the
`github-deploy@wolf-match-it-up.iam.gserviceaccount.com` service account
with `firebase.admin`, `iam.serviceAccountUser`, `secretmanager.admin`,
`cloudfunctions.admin`, `run.admin`, `cloudbuild.builds.editor`,
`artifactregistry.writer`, `serviceusage.serviceUsageConsumer`).

## Repo layout

```
wolf-match-it-up/
├── src/
│   ├── routes/           # Landing, Nickname, HowToPlay, Game, Result, Leaderboard, Terms, Feedback
│   ├── components/       # BannerView (3D flip card), BottleRow, WrcCalendar, MedalBadge, BoothPrompt, AmbassadorCallout, etc.
│   ├── lib/              # store.ts (Zustand), matching.ts, game.ts, firebase.ts, api.ts, wrc.ts, device.ts
│   └── types.ts          # BannerId | BottleId | Medal + medalFor()
├── functions/            # Cloud Functions v2 (getSession, submitScore)
├── public/
│   ├── parts/            # 8 car parts (auto-cropped luminosity crop to 3:4)
│   ├── bottles/          # 15 Wolf products (matrix confirmed Jul 2026)
│   ├── ambassador-marcus.webp
│   ├── brand/            # match-it-up.webm + still.png (Wolf hero animation)
│   ├── wrc/              # calendar-2026.webp
│   └── icons/            # PWA icons
├── assets-inbox/         # GIT-IGNORED. Raw Wolf drops go here; I process into public/
│   └── README.md         # sub-folders per asset type
└── docs/PRD-v1.md        # the source of truth for scope
```

## Firebase

- **Secrets** (Secret Manager, wired via `firebase functions:secrets:set`):
  - `HMAC_SECRET` — signs session tokens
  - `IP_HASH_SALT` — for rate-limit ipHash
- **Firestore collections:**
  - `leaderboard/{deviceId}` — dedup by doc ID; merge policy is "keep best score" (`correctMatches` DESC, `timeMs` ASC), always overwrite nickname
  - `feedback/{auto-id}` — 1-star fun rating; rules-validated direct client writes
- **Rate limit:** 10 submits per hour per IP (hashed with `IP_HASH_SALT`)
- **Percentile:** three parallel Firestore `count()` aggregates (total, higher correct, same correct + lower time). Client hides percentile below 20 total plays
- **Composite indexes** (`firestore.indexes.json`):
  - `(correctMatches DESC, timeMs ASC)` — leaderboard read
  - `(correctMatches ASC, timeMs ASC)` — percentile query
  - `(ipHash ASC, createdAt ASC)` — rate limiter

## Local commands

```bash
npm test                       # 21 client tests
npm run build                  # tsc + vite build
npm run dev                    # localhost:5173

cd functions && npm run build  # tsc for Cloud Functions
cd functions && npm test       # 15 function tests
```

**Matching model** (`src/lib/matching.ts` + `src/lib/game.ts`):

- `MATCHES: Record<BannerId, BottleId[]>` — 1 to 3 products per part.
- `pickRoundBottles()` picks one correct (random from the part's array) +
  2 distractors from parts other than the current one, per round.
- `isCorrectMatch(bannerId, bottleId)` centralises the array-includes
  check — use it instead of `MATCHES[id] === bottleId`.
- `score()` accepts the `BottleId[]` matrix shape — any product from
  the part's set counts as correct.

Preview screenshot tool is flaky in this project (framer-motion paint
churn). Use `preview_eval` DOM queries as a substitute — they always
return promptly.

## Content rules

- **English only** in v1 (D10). Copy keys structured for future i18n but
  not wired.
- **Hero on Landing** is a `<video autoplay loop muted playsinline>` of
  the Wolf-supplied `match-it-up.webm` (146 KB VP9), poster is a still
  from the same MP4. Do not swap without keeping both.
- **BannerView is a 3D flip card**: front shows part image + "WHAT DOES
  IT NEED?" prompt, back shows big name in Titillium Web Black on a
  teal (correct) or red (wrong) fill. 500 ms rotateY on drop.
- **Landing rally order** is upcoming-first, then a "PAST RALLIES"
  divider, then past chronological (see `WrcCalendar.tsx`). Do not sort
  by round number.
- **Scrollable content** on Landing uses the `scrollbar-hide` utility
  class in `index.css @layer utilities` — no browser scrollbar over the
  navy.

## Brand tokens (Tailwind)

```
wolf-primary  #043559   dark navy (chrome / bg)
wolf-cyan     #00B7FF   primary accent (CTAs, focus, medals)
wolf-teal     #01E0D2   "correct" markers
wolf-error    #E74C3C   "wrong" markers only
wolf-dark     #021F36   card interiors
```

Heading font: **Titillium Web** (Wolf brand stack).

## Assets pipeline

- Wolf drops raw stuff (PDFs, MP4s, PSDs, high-res PNGs) into
  `assets-inbox/{logo,parts,bottles,wrc,ambassador,rewards,about}/`.
- I process into `public/`. Recipes worth remembering:
  - **Car parts** — Python + pypdfium2 renders each PDF page, luminosity
    mask (`Y > 110`) finds the bright metallic part, 6 % margin, pad to
    3:4 aspect using the sampled navy background, thumbnail to 900×1200
    LANCZOS. RGB-distance masks DO NOT work — the PDF has faint
    decorative diagonal lines that trip the threshold.
  - **Wolf hero animation** — ffmpeg trim to ~8 s, `-c:v libvpx-vp9
    -crf 34 -b:v 0 -an`, scale to 720p → ~150 KB WebM. Still frame at
    frame 90 → PNG poster.
  - **Bottle packshots** — Wolf ships PNGs at 8000+ px, some 12+ MB.
    Python + Pillow LANCZOS-resize to max 800 px wide, PNG kept for
    transparent-background variants, JPEG q85 for solid-background
    ones. Anything >2 MiB breaks the Workbox precache (silent build
    failure).
- Big files (>100 MB) stay in Dropbox; keep the URL in `docs/PRD-v1.md` §9.

## Outstanding TODO(wolf-…) items

- **Marcus Grönholm short video** — the photo is live in
  `AmbassadorCallout.tsx`, but the MP4 in `assets-inbox/ambassador/` is
  not yet used. Consider swapping the static portrait for a muted
  autoplay loop of the brand-ambassador commercial once trimmed <200 KB.
- **`TODO(wolf-asset)` remaining** — refined About Wolf blurb in
  `AboutWolf.tsx`, WRC logo swap in Landing top bar.
- **Pro-driver leaderboard seed** — Wolf will provide WRC1 / Junior WRC
  driver rows. Write them directly to Firestore via a one-off Node
  script + admin key. Placeholder set: Grönholm + Katsuka.
- **Terms email** — `privacy@wolflubes.com` placeholder in
  `src/routes/Terms.tsx`; confirm with Wolf legal.

## Sanity checks before you claim done

- `npm test` green + `cd functions && npm test` green + `npm run build`
  clean → then push.
- On visual changes: hard-refresh the live URL (Ctrl+Shift+R desktop,
  long-press reload on iOS) or the PWA service worker will serve stale
  bundles. This bites in almost every session.
- After merging: `gh run watch <run-id>` until deploy is green + fetch
  the deployed JS bundle and grep for the strings you shipped
  (`fetch(url).then(r => r.text())` inside `ctx_execute` — that's
  what the user is running as their proof).
