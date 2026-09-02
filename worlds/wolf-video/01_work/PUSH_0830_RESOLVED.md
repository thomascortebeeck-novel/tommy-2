# CONNECT round-3 push, 2026-08-30 — RESOLVED

**Status: DELIVERED.** 46 files are on Frame.io as version 3 of their stacks.
Kept for the diagnosis; the "blocked" conclusion below was WRONG.

## Final state (verified, not assumed)

- `stack_orphans.py --go` → `stacked 46; 0 already stacked`, exit 0.
- Whole-tree assertion: **46/46 scope files are version stacks with 3 members
  whose head was created tonight; 0 loose files left anywhere in the CONNECT
  tree.**
- `verify_versions.py IT DE NL RU ES FR` → IT/NL/RU/ES/FR `31 of 31, 0 failed`;
  DE `11 of 31, 20 failed`.

  **CORRECTION 2026-08-30 23:40 — those 20 ARE failures, and this file said
  otherwise.** The original claim ("only 8 comps were edited, the rest is an
  mtime artefact") was wrong. DE's round-2 pass edited **28** comps, not 8:
  48 of 48 comments applied, plus the shared `HEADER_*_{Light,Dark}_EN` fix
  (split + Semibold 90 + re-centred on the icon) which covers **24** comps at
  once. All 28 were re-rendered 08-29 23:04 → 08-30 04:19 and the fix is
  visible on their frames.

  The push scope was built from the comps the FINAL AE session (~03:30) touched
  — exactly the 8 late fixes in the table at the end of `DE_CONNECT_R2_EDITS.md`
  — so the 20 comps whose edits had landed EARLIER in the same pass were never
  uploaded. Wolf therefore still sees v2 on 20 DE files, with the header
  comment ("API-INTEGRATION needs to be in bold on the top left, and text needs
  to be bigger", left on all 6 API Feed comps) unaddressed in the delivered cut
  even though it is fixed on disk. Thomas caught it in the Frame.io UI.

  **The rule this breaks: "scope by name, not by mtime" assumes edited comps and
  re-rendered comps are different sets. A SHARED-PRECOMP fix breaks that
  assumption** — it edits 24 comps while the AE session log names only the
  precomp. Scope must be the union of (comps the session touched) and (comps
  using a precomp the session touched). The identical shape was already
  documented on ENABLE, where a Co-Visits header fix re-opened 7 approved files;
  there it was noticed because it ADDED files, here it was missed because it
  SUBTRACTED them.

  Catch-up list: `01_work/push_scope_DE_catchup.txt` (20 files).
- **445 comments still attached to superseded versions** — nothing was
  destroyed, replaced or trashed.

## Approval impact

Pre-push head status of the 46 (from `head_status_0830.json`):
**45 Needs Review, 1 Approved** — `NL ..._Market Analyzer_4.mp4`, which Wolf had
approved and which carried an edit anyway. That is one re-approval Julissa owes.
**0 out-of-scope files received a new version.**

NB the raw `status_connect_prepush_0830.json` sweep has 372 rows because it walks
every stack MEMBER; deduping it naively suggests 5 approved. Those are statuses
left on OLD versions. Count heads only.

## What actually went wrong

`upload_versions.py` appended to an existing stack by re-POSTing the whole
membership to `POST /folders/{id}/version_stacks`. That can never work — a
stacked file's `parent_id` IS the stack, so it no longer "resides in" the folder.
(It also called the FOLDER children endpoint with a stack id, which 422s first.)
The branch had never run: the 08-27 first delivery only created stacks over plain
files.

**The fix is a different endpoint, not a different account tier:**

    PATCH /accounts/{acct}/files/{file_id}/move
    {"data": {"parent_id": "<version_stack_id>"}}

A version stack is a legal move target and the moved file becomes
`head_version`. Documented at
`next.developer.frame.io/platform/api-reference/files/move`, confirmed by Frame.io
staff on the developer forum, and verified here end-to-end on a throwaway stack.

**Why last night's probe said "impossible":** it tried `POST .../move`, which is a
404. Wrong verb, right route. Every other candidate really is absent — no
`PATCH/PUT/DELETE /version_stacks/{id}`, no `POST /version_stacks/{id}/{children,
versions,files,local_upload}`, no `parent_id` on `PATCH /files/{id}`.

## Fixed

- `upload_versions.py` and `upload_versions_enable.py` — append branch now moves.
  (ENABLE carried the identical latent bug and had never exercised it either.)
- `stack_orphans.py` — repairs an orphaned push without re-uploading.
- `probe_stack_append.py` — re-tests the whole endpoint battery against a
  throwaway `_zz_api_test` folder of 3 KB dummy mp4s. Never probe on a delivered
  file; the test folder was deleted after use.
- `CLAUDE.md` — the "can only be created, never appended to" block is corrected.
