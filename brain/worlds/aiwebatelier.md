---
world: aiwebatelier
tags: [world, venture]
created: 2026-08-13
status: active
path: C:/Users/ThomasCortebeeck/aiwebatelier
---

# AI Web Atelier

Two-folder world:
- Code: `~/aiwebatelier` — Next.js, Firebase App Hosting (remote confusingly
  named `aios.git`, branch `develop`, 2026-06-05)
- Brand/spec: `~/aiwebatelier-spec` — `spec/`, `brand/`, `aios/`, `blog/`
  (⚠️ not under git — planning work is unversioned)

Brand folder is a mining source for the [[aiwebatelier]] voice overlay.

## Next actions
- (fill in — consider: git-init aiwebatelier-spec so planning is versioned)

## Log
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
