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
- 2026-08-14 — **aiwebatelier.com down (uniform 404): root cause = billing.**
  Billing account "My Billing Account" (01E9E5-9F76A0-77C7F3) is CLOSED →
  `aiwebatelier-spine` has billingEnabled=False → Firebase App Hosting stopped
  serving ALL backends (apex, dev.aiwebatelier.com, hosted.app). Cloud Run
  services + code intact, no data loss. Fix = reopen billing account (fix
  payment method) or link another billing account, at
  console.cloud.google.com/billing. www 525 = pre-existing Namecheap parking,
  unrelated. Closure-reason emails are in the thomas@aiwebatelier.com mailbox.
- 2026-08-13 — world note created from machine survey.
