---
world: aiwebatelier
tags: [world, venture]
created: 2026-08-13
status: active
path: C:/Users/ThomasCortebeeck/aiwebatelier
---

# AI Web Atelier

Three-folder world:
- Code: `~/aiwebatelier` — Next.js, Firebase App Hosting (remote confusingly
  named `aios.git`, branch `develop`, 2026-06-05). 3 uncommitted (CLAUDE.md,
  `.claude/`, a superpowers spec).
- Video studio: `~/aiwebatelier-video-studio` — **newest active work**
  (2026-08-26). Monorepo (`apps/`, `packages/`, `infra/`), Firebase App
  Hosting, Docker. Shares the same `aios.git` remote. Clean tree.
- Brand/spec: `~/aiwebatelier-spec` — `spec/`, `brand/`, `aios/`, `blog/`,
  plus `docs/design/` and `docs/runbooks/` (⚠️ still not under git — planning
  work is unversioned)

Brand folder is a mining source for the [[aiwebatelier]] voice overlay.

## Next actions
- git-init `aiwebatelier-spec` so the design docs and runbooks are versioned.
- Resolve the App Hosting repo-link breakage documented in
  `aiwebatelier-spec/docs/runbooks/apphosting-repo-link-broken.md` (2026-08-26).

## Log
- 2026-09-13 — `~/aiwebatelier-video-studio` was an **empty gitlink** in tommy-2,
  not the 9.5M the manifest claimed. Re-vendored from `aios` @ `8119a28` (476
  files) — the commit this note records as its last. `aios` `main` has since
  moved to `4e5fb735`, so the copy is a snapshot, not the head. Its
  `services/video-studio` is the hardened successor to [[video-gen]], now also
  vendored; the overlap is deliberate and measured in that note.
- 2026-09-02 — machine re-survey. New sibling repo `~/aiwebatelier-video-studio`
  became the active front (last commit 2026-08-26, `fix(auth): keep @types/node
  in prod deps so the admin build survives --prod`; PRs #2/#3 merged 2026-08-25
  from `develop` and `feat/video-studio`). `aiwebatelier-spec` gained
  `docs/design/` (video data architecture, AI video service import spec,
  client-platform & lead-capture plan) and `docs/runbooks/` (video-studio
  deploy, apphosting repo-link broken), 2026-08-25/26. Added both to the router.
- 2026-08-14 — **RESOLVED same day:** Thomas opened new billing account
  "Firebase Payment" (0192CF-DD9004-4324A4); linked to `aiwebatelier-spine`
  (with OK) → apex + dev back to HTTP 200 within a minute, correct content
  served. Old closed account 01E9E5… left unlinked. Follow-up: check
  thomas@aiwebatelier.com mailbox for why the old account closed (card?).
  Budget alerts on new account (2026-08-14): "Firebase Payment monthly guard"
  €10/mo @50/90/100% + pre-existing "Firebase Project aiwebatelier-spine" €5 —
  consider deleting one (duplicate alerts).
- 2026-08-14 — **aiwebatelier.com down (uniform 404): root cause = billing.**
  Billing account "My Billing Account" (01E9E5-9F76A0-77C7F3) is CLOSED →
  `aiwebatelier-spine` has billingEnabled=False → Firebase App Hosting stopped
  serving ALL backends (apex, dev.aiwebatelier.com, hosted.app). Cloud Run
  services + code intact, no data loss. Fix = reopen billing account (fix
  payment method) or link another billing account, at
  console.cloud.google.com/billing. www 525 = pre-existing Namecheap parking,
  unrelated. Closure-reason emails are in the thomas@aiwebatelier.com mailbox.
- 2026-08-13 — world note created from machine survey.
