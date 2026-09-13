---
world: video-gen
tags: [world, venture]
created: 2026-09-13
status: active
path: ~/video-gen
---

# video-gen — AI Video Studio

Turns photos + a story form into multi-scene AI films: character sheets →
director briefing → angle images → Seedance 2.5 scenes → ffmpeg assembly.
Standalone Firebase app, ~8k LOC TypeScript. Remote
`github.com/thomascortebeeck-novel/video-gen`, `main` @ `d8b3b28` (2026-08-24).

- Frontend React 18 + Vite 6 + Tailwind 4 (`web/`); backend Cloud Functions v2,
  Node 22, `europe-west1`, 16 callables; Firestore + Storage under `users/{uid}/`.
- Director is Claude `claude-opus-5`. Video: ModelArk → fal.ai → Higgsfield →
  mock. Images: OpenAI GPT Image 2 → nano-banana → Seedream → mock.
- Live at **https://aiwebatelier-spine.web.app** (verified 200, 2026-09-13).
  `studio.aiwebatelier.com` does not resolve yet — the custom-domain cutover is
  still open (step 6 of the deploy runbook).
- Firebase project **`aiwebatelier-spine`**, shared with [[aiwebatelier]].

## The account trap

The studio lives under **thomas@aiwebatelier.com**. The Firebase CLI on the Mac
is logged in as `thomas@novel-experience.com`, which does **not** see
`aiwebatelier-spine` at all (18 projects listed, not among them), and `gcloud`
is not installed here. Any inspection of this project needs a reauth first.
`~/aiwebatelier-spec/docs/runbooks/video-studio-deploy.md` documents the same
trap from the Windows side, where gcloud defaults to the kids-novel account.

## Relationship to aiwebatelier-video-studio — deliberate duplication

`worlds/video-gen` and `worlds/aiwebatelier-video-studio/services/video-studio`
are the same codebase at two stages, and both are kept on purpose.

Measured 2026-09-13 across the 55 files: **42 byte-identical**, 10 diverged,
4 present only in the studio copy. The differences are exactly the P1 hardening
from the import spec — `auth-blocking.ts`, `reparent-uid.mjs`,
`configure-auth.ps1`, plus rewrites of `firebase.ts`, `index.ts`, `config.ts`,
`App.tsx`. So `services/video-studio` is a strict superset.

**The important difference is auth.** `video-gen` @ `d8b3b28` still calls
`signInAnonymously` — the "open wallet" the import spec flagged as P0. The
studio copy replaced it with `signInWithPopup` + `GoogleAuthProvider` and an
email allowlist. If you read auth code here, check which copy you are in.

Which one is deployed at `aiwebatelier-spine.web.app` is **not known** — that
needs the `thomas@aiwebatelier.com` Firebase access nobody has from the Mac.

## Open risks

- **The repo is public.** It maps this whole infrastructure — project id,
  region, secret names, engine chain — for anyone who finds it. The deploy
  runbook's last step is "archive `github.com/thomascortebeeck-novel/video-gen`".
  Still public as of 2026-09-13.
- `ANTHROPIC_API_KEY` is deliberately blank in the deployed functions, so
  automatic take verification silently no-ops in production. By choice, not a
  bug — but it means verdicts only appear when driving things locally.

## Next actions
- Decide: archive the public repo, or make it private.
- Finish the fold into [[aiwebatelier]] as `services/video-studio` — the import
  spec's phases 1–6 are implemented on `feat/video-studio`; 0 and 7–10 are
  admin-only and waiting.
- Point `studio.aiwebatelier.com` at a dedicated Hosting site.

## Log
- 2026-09-13 — added to the router and vendored into `worlds/video-gen` from the
  GitHub remote (55 files, 1.1 MB). Until today it sat on the manifest's "not
  vendored" list as a non-world repo. Machine note: on this Mac only `video-gen`
  exists — `~/aiwebatelier` and `~/aiwebatelier-video-studio` are not checked out
  here, so the fold-in work cannot be done from this machine yet.
