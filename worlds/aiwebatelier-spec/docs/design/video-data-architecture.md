# Firebase and Supabase — what actually happened, and what to do next

*Written 2026-08-25, after the video studio import landed on `main` (`745a253`).*

Short answer to "how did these merge / get migrated": **they didn't, and that was
deliberate.** Nothing moved between the two databases. Nothing was converted. The two
systems hold different things and are joined by a single one-way copy at the moment a
video is delivered.

---

## 1. Who holds what

| | **Firebase** — `aiwebatelier-spine` | **Supabase** — `owooqqxnuluddvizkrzt` |
|---|---|---|
| Product | The studio. Where videos get made. | The business. Leads, brands, the client portal. |
| Store | Firestore, tree-shaped: `users/{uid}/projects/{projectId}/{subjects,environments,scenes}` | Postgres, relational: 20 tables, RLS on 21 of them |
| Media | Cloud Storage: `users/{uid}/projects/{projectId}/…` | Storage bucket `deliverables` |
| Auth | Firebase Auth — admin only, e-mail allowlist | Supabase Auth — customers, Google + password |
| Who writes | The 16 Cloud Functions callables | The admin app and the workers (service role) |
| Who reads | You, in the studio UI | Customers, read-only |

They were never one database and there is no schema in common. Firestore holds a deeply
nested document tree with real-time listeners driving the studio UI; Postgres holds
relational business records with row-level security. Each is doing the thing it is
actually good at.

## 2. The only bridge

`apps/admin/app/(admin)/video/actions.ts` → `publishVideo`.

You pick a client, point it at the finished MP4 (studio URL or file upload), and it:

1. downloads the bytes,
2. uploads them to Supabase Storage under `deliverables`,
3. writes a `video_deliverables` row the customer's portal can read.

One direction, one handoff, on your action — never on a customer's request path.

**Why it copies the bytes instead of storing a link.** ModelArk result URLs expire in 24
hours, fal's in about one. Even a Firebase download token dies if the studio project ever
goes away. A client's video should not depend on any of that.

## 3. "Make sure we don't lose the generated videos"

**They are not at risk, and here is the evidence.**

Every provider result is downloaded and written into Firebase Storage — the provider URL
is a transient input, never the store of record:

```
functions/src/pipeline.ts:563   await saveBuffer(outPath, vid, 'video/mp4')
functions/src/pipeline.ts:580   await saveBuffer(outPath, video, 'video/mp4')
functions/src/pipeline.ts:962   await saveBuffer(outPath, vid, 'video/mp4')
functions/src/pipeline.ts:1095  await saveBuffer(outPath, video, 'video/mp4')
```

Finals land at `users/{uid}/projects/{projectId}/final/final_v{n}.mp4`
(`shared/types.ts` → `storagePaths.finalVideo`). Scene takes, screen tests, previz,
angles, environments and audio all have their own durable paths beside them.

**The one real hazard is the uid, not the bytes.**

Both the Firestore paths and the Storage paths are keyed by the Firebase uid. The studio
used to sign everyone in *anonymously*, so all existing work sits under an anonymous uid.
The moment sign-in becomes Google, you get a **new** uid and the studio looks empty — the
files are all still there, just under a prefix nothing points at any more.

That is what `functions/scripts/reparent-uid.mjs` is for. It:

- copies Firestore documents depth-first, **preserving document ids** (projectId,
  sceneId and subjectId are referenced by other documents and by storage paths — renaming
  them breaks the app),
- rewrites every string containing `users/{old}/` to `users/{new}/`,
- copies the Storage objects to the new prefix with `file.copy()`,
- counts both trees afterwards and reports the difference,
- **copies, never moves. It deletes nothing.** The old tree stays until you remove it by
  hand.

Dry-run is the default:

```bash
node functions/scripts/reparent-uid.mjs --project aiwebatelier-spine --from <oldUid> --to <newUid>
```

Add `--apply` when the dry-run numbers look right.

### ⚠ Capture the old uid before you flip the auth switch

The anonymous uid lives in the browser's local storage for the session that created it.
Get it written down first — while you can still open the studio as that anonymous user:

```js
// browser console on aiwebatelier-spine.web.app, before switching auth
firebase.auth().currentUser.uid
```

If it is already too late, the data is still findable — list the top-level prefixes in the
bucket and match on the project you recognise:

```bash
gsutil ls gs://aiwebatelier-spine.firebasestorage.app/users/
```

Identity Platform can be configured to purge inactive anonymous **accounts** after 30
days. That removes the account, not the Firestore documents or the Storage objects, so
the work survives either way — but the mapping gets harder to recover.

### What is actually in there (measured 2026-08-25 21:45 CEST)

Firebase Auth holds **10 accounts, every one of them anonymous** — no e-mail, no provider.
Google sign-in has not been switched on yet, so the auth change described above is still
ahead of you, not behind you. Ten anonymous accounts in three days is the open-wallet
problem in numbers: every visitor got one.

Only two of those uids have any data, and they hold **the same data twice**:

| uid | created | objects | bytes | newest object |
|---|---|---|---|---|
| `TOME9sRbSBYULrdL89kRABCry0z1` | 22 Aug 11:20 | 83 | 429,487,062 | 24 Aug 17:04 |
| `hm9JFu5CIdNTQl00lT257O1w99n1` | 24 Aug 20:30 | 83 | 429,487,062 | 24 Aug 20:52 |

Identical object counts and identical byte counts: `hm9JFu5…` is an exact copy of
`TOME9sR…`, made around 24 Aug 20:52 — a reparent that has already run once, from one
anonymous session to another. **`hm9JFu5…` is the live tree.**

Both hold the same four projects, and Firestore agrees:

```
dVq8ESEeD6yeWvMbN5Mp   Champion — Win Every Turn
kidsnovel15s           KidsNovel — Tonight's Story        ← has finalVideoPath
noveldj7hixawlb        novel? — It Starts With One Message
pricey8fe434eg         Pricey — Mis Nooit Meer Een Promotie
```

`kidsnovel15s` alone has ten finished renders in `final/` — v1 through v4, 16×9 and 9×16,
music and voice-over cuts.

### Backups taken — 2026-08-25

Both are done, in `gs://aiwebatelier-spine-backups` (EU multi-region, to match Firestore's
`eur3`):

| What | Where | Result |
|---|---|---|
| Firestore | `20260825/` | `SUCCESSFUL`, 96 documents |
| Storage | `20260825-media/users/…` | 166 objects, source and copy both 166 |

859 MB total. Roughly half of that is the duplicate tree — worth reclaiming once the
reparent to the Google uid is done and verified.

### Two settings worth turning on

Firestore currently reports `DELETE_PROTECTION_DISABLED` and
`POINT_IN_TIME_RECOVERY_DISABLED`. Delete protection is free; PITR buys a 7-day rollback
window for a small cost:

```bash
gcloud firestore databases update --database="(default)" --delete-protection --project=aiwebatelier-spine
```

```bash
gcloud firestore databases update --database="(default)" --enable-pitr --project=aiwebatelier-spine
```

### Belt and braces — the commands, for next time

Neither of these deletes anything, and both are worth having before any auth change:

```bash
gcloud firestore export gs://aiwebatelier-spine-backups/$(date +%Y%m%d) --project=aiwebatelier-spine
```

```bash
gsutil -m cp -r gs://aiwebatelier-spine.firebasestorage.app/users ./firebase-backup
```

Both need an account with access to `aiwebatelier-spine`. Neither
`thomas@novel-experience.com` nor `thomas.cortebeeck@kids-novel.com` has it — see §0 of
`docs/runbooks/video-studio-deploy.md`.

## 4. Is the generation logic intact after the import?

**Yes — verified file by file against upstream `thomascortebeeck-novel/video-gen`.**

All 16 callables are exported, with identical names:

```
analyzeSubjects  assembleFinal      buildPrevizScript  generateAngleImage
generateAngles   generateEnvironment generateScene     generateScreenTest
generateVoiceSample  getEngineInfo  ingestPreviz       planBriefing
planRegeneration refreshScene       regenerateScene    verifyScene
```

Diffing every source file in `functions/src/`, `shared/` and `web/src/` against upstream,
exactly six differ — and all six are the security layer:

| File | Why it differs |
|---|---|
| `functions/src/config.ts` | adds `ADMIN_EMAILS` |
| `functions/src/fire.ts` | adds `requireAdmin()` |
| `functions/src/index.ts` | exports the blocking functions |
| `web/src/App.tsx` | sign-in UI instead of silent anonymous sign-in |
| `web/src/lib/firebase.ts` | Google provider |
| `web/src/lib/hooks.ts` | auth state |

Every generation module — `ark`, `claude`, `elevenlabs`, `fal`, `higgsfield`, `media`,
`openai_image`, `pipeline`, `providers`, `stt` — and all of `shared/`
(`assemble`, `cost`, `previz`, `types`, `verify`) is **byte-identical** to upstream.

Only two upstream files were left behind, both on purpose: `.firebaserc` and
`firebase.json`, which the monorepo owns at its root.

Three files are new: `auth-blocking.ts`, `reparent-uid.mjs`, `configure-auth.ps1`.

## 5. Should you simplify to one database?

**No. Keep both.** Collapsing them is the largest piece of work available and the customer
would not see a thing.

Porting the studio to Postgres means rewriting the nested document model in
`shared/types.ts`, replacing the real-time `onSnapshot` listeners the studio UI is built
on, and touching all 14 function modules — the ones that are currently byte-identical to a
codebase that already works. Every one of those edits is a chance to break generation.

Going the other way is worse: the business data is relational, has RLS, and the portal
depends on it.

### What is actually worth doing

1. **Write down the boundary and stop thinking of it as a migration.** Firestore is the
   studio's workbench. Postgres is the shop floor. `publishVideo` is the only door, and it
   only opens outward.

2. **Put a lifecycle rule on the Firebase bucket.** Keeping everything forever is the real
   running cost, and most of the volume is scaffolding, not deliverables. Expire
   `angles/`, `screen_tests/`, `previz/` and `verify/` after 90 days; keep `final/`,
   `scenes/` and `uploads/` indefinitely. That is the simplification with an actual number
   attached to it.

3. **Treat the allowlist as the load-bearing wall.** `ADMIN_EMAILS` in
   `services/video-studio/functions/.env` is the only thing between the public and paid
   Claude / ModelArk / fal / OpenAI calls. It fails closed — empty list means nobody gets
   in — and there is a billing alarm behind it. Do not let a future change route around
   `requireAdmin()`.

4. **Revisit unified identity only if customers ever enter the studio.** Today they never
   do: it is done-for-you, and the client only sees the finished MP4 in the portal. Two
   auth systems is the correct answer for two audiences with no overlap. If that product
   decision changes, this is the first thing to reopen.
