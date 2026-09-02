# Feedback-pass rule book (all brands, all folders)

The general rule book for implementing Frame.io feedback on ANY delivered
folder — Wolf (CONNECT, ENABLE, GROW…) and Champion (product families) alike.
Started 2026-08-26 from the WL CONNECT restart; **add new learnings here as
they happen**. Concrete instance for CONNECT: `WL_CONNECT_SURGICAL_PLAN.md`.

## The end-to-end process, and the ONE decision that changes it

Decide the MODE before anything else — it changes what "correct" even means:

- **Creation mode** — a family/language never delivered. Ground truth is the
  client's **EN reference**. The language aep is REGENERATED from the EN master
  on every localize run, applying the current `overrides.json`; the aep file is
  an OUTPUT, not something you build forward from. What accumulates between runs
  is the CONFIG (fit rules, guards, overrides), never the aep.
- **Feedback mode** — a re-cut answering Frame.io comments on something already
  delivered. Ground truth is **that language's own delivered cut**, not the EN
  master. The delivered `{LANG}_...aep` IS the source and you edit it surgically
  (rule 4). Re-running `build_jobs.py`/`run_localize.py` here is the known
  regression generator.

**As of 2026-08-27 every WL CONNECT language is delivered, so CONNECT work is
feedback mode from here on** — the per-language aeps on this PC (and the MP4s
they produced, now on Frame.io as version stacks) are the baseline to build
forward from. Creation mode still applies to a genuinely new pillar (GROW).

The shape, both modes:

    plan (incl. MODE) -> author the mapping -> build/edit the aep -> render
      -> numeric gate -> visual + comment verification -> deliver -> prove it

Two notes the shape hides:

- **Authoring the mapping is its own step, before AE opens.** `build_jobs.py`
  maps every text unit via KEEP-list -> `overrides.json` -> auto-alignment
  against the workbook -> a PENDING report for whatever it cannot place. Drive
  it to `pending: 0` BEFORE localizing; you are building the data the AE script
  will apply, not warming up for it.
- **Verification is TWO gates, and the first one is not the second.** A numeric
  gate (durations, brightness/black-tail sweep, safe-area, geometry) runs first
  and must pass. Then, separately, a human looks at frames — against the EN
  reference in creation mode, against the delivered cut plus the specific
  comments in feedback mode. **A passing gate is not a passing render**:
  paragraph overlaps, clipped last lines and a headline printing through the
  layer below it have all shipped behind a perfectly clean numeric sweep. The
  gate is necessary and not sufficient, every time.

## The rules, in order

1. **Approved vs not approved.** Only videos WITHOUT approval get worked on.
   Check every file's Frame.io approval status first; approved files are left
   completely alone — no edits, no re-render, no new version — regardless of
   any drift in the local project. This is also the efficiency rule: the work
   list is exactly the un-approved files.
   **The approval status IS readable from the API** — corrected 2026-08-27,
   this rule previously said it was not. It is not on the file object (which
   carries only the TRANSCODE status, the thing that misled us); it is a
   mutable `select` field named "Status" in the file's METADATA:
   `GET /accounts/{acct}/files/{id}/metadata` -> "Needs Review" / "Approved".
   `01_work/frameio/status.py [--pillar ENABLE] [LANG...]` sweeps it.
   **Status and comments are independent, and status wins.** A file can be
   un-approved with zero comments (a reviewer withholding sign-off silently),
   and a file can be APPROVED while carrying an unaddressed comment — on ENABLE
   both happened. Scope by STATUS, then use comments to say what to change.
   And a comment like "Approved but <one thing>" means approval is
   CONTINGENT: make exactly that one change and nothing else.

2. **Analyse ALL comments first, before touching anything.** Collect every
   comment for the folder in one read-only sweep (snapshot to JSON — comments
   get deleted and Frame.io keeps no history), then classify each one into a
   written inventory with statuses. Only then start fixing.
   **Read them as a SET and fix the CLASS, not the instance.** In every round so
   far the reported files have been a SUBSET of the affected files: reviewers
   stop writing once they have made the point. So after grouping the comments,
   go looking for the same defect in the languages and comps nobody flagged, and
   scope the fix to the class you actually found. (Counter-rule, and it is not
   in tension: a note that merely READS like a general rule — "font size needs
   to increase as original version" — still applies only to the comp it was left
   on. Rolling THAT out is a new decision for Thomas. Search for the same
   *defect*; do not generalise someone's *instruction*.)
   **Once a folder has been re-delivered, comments live on MULTIPLE versions**
   — Frame.io attaches each comment to the version it was written on, so a sweep
   that reads only the current version silently loses every earlier round. The
   sweep must walk version-stack members (see the trap under Technical
   learnings; `comments.py` does this since 2026-08-27).

3. **Types of comments** (the hierarchy):
   - **Cross-language layout** — explicitly says it applies to one video in
     ALL languages (Julissa usually writes these, on the ES version).
     → apply to that video in every language's project.
   - **Local layout** — any other layout comment applies only to the video it
     is on, unless its text says otherwise.
   - **Translation** — text changes for that video only. See rule 5.

4. **Start from the existing localized AEP per language** — never from the EN
   master, never via a fresh full localization. The latest saved
   `{LANG}_...aep` is the shared basis; snapshot it (`*_frozen` copy) before
   each edit session. Re-running the full pipeline on a delivered language
   re-fits every layer and creates regressions in videos nobody commented on
   (this is what broke CONNECT's first feedback attempt). All changes are
   targeted per-layer edits.

5. **How to act on translation comments** — a text change is a design change:
   - **Capitalization / sentence integrity**: after a removal or replacement,
     fix the capital of a new sentence start, stranded spaces, double spaces,
     orphaned punctuation. Audit the override payload too, not just the
     rendered text.
   - **Bold**: check the delivered frame for which words are bold/colored;
     surviving words keep their weight; new words are interpreted — do they
     extend the emphasized phrase or the plain one?
   - **Fitting boxes**: longer copy must stay inside its container — widen
     only within the card/pill bound, re-break lines like the delivered
     layout, shrink only as a last resort. A copy change in a TITLE is the
     known killer: always frame-check titles after title copy changes.
   - **Alignment & uniformity**: keep icon centring, bullet gaps, and ONE
     size across sibling text (titles with titles, body with body).

6. **Judge only on rendered frames.** The delivered Frame.io MP4s are the
   client-approved baseline: download the delivered originals of the files
   being worked on, and verify every fix on a rendered test-frame snippet
   against them. Never trust configs, fit reports, or uploader counts.

7. **Work efficiently**: pilot ONE language fully and show Thomas before the
   rest; fix all of a video's comments in one edit session; render only the
   touched videos; no deliverable rendering and no upload without Thomas's
   explicit GO (test snippets are always allowed).

8. **Uploading = add a NEW VERSION on Frame.io, never replace.** Every
   re-delivery is uploaded as a new version onto the EXISTING file's version
   stack, so every previous version stays in place WITH its comments — no
   comment is ever lost, and the review history stays auditable. Never
   delete, trash, or re-create a delivered file (that is what destroys
   comments); untouched videos get no new version at all, so drift can never
   reach the client. Process: dry-run first (print exactly which files get a
   new version), upload only on Thomas's explicit OK, then prove the upload
   with the per-file `status == "transcoded"` check. Snapshot the comments to
   JSON before uploading, as a belt-and-braces backup of the feedback.

   **The tooling exists as of 2026-08-27** — `01_work/frameio/upload_versions.py
   {LANG...}` (dry run by default, `--go` to run), proved by
   `01_work/frameio/verify_versions.py`. Both were written for CONNECT and are
   family-agnostic apart from the folder layout at the top. `replace` mode
   (`upload_wl.py --replace`) is ONLY ever correct for a genuinely first
   delivery into an empty folder; on a delivered file it trashes the original
   and its whole comment thread, unrecoverably.

   **Do NOT verify an upload by byte size.** It is the intuitive check and it
   cannot work here: `file_size` is what WE declare when creating the file, so a
   half-uploaded or stuck-in-processing file still reports the full, correct
   size — the exact failure the check is meant to catch is the one it cannot
   see. The instinct behind it is right (never trust the transfer log), the
   mechanism is wrong. Frame.io's OWN per-file `status` is the evidence:
   `transcoded` means it arrived and processed, `created` means it is stuck. That
   also covers the "silently short upload" case, because a truncated file never
   reaches `transcoded`.

## Process per language (the loop)

1. Scope: un-approved files with comments = the work list.
2. Freeze: snapshot the language's aep.
3. Baseline: download those files' delivered MP4s from Frame.io.
4. Audit video by video: side-by-side delivered|current frames at each
   comment's frame number (comment timestamps are FRAMES — divide by fps;
   a timestamp equal to the clip length means the LAST frame) plus a settled
   frame. Verify each comment is implemented; list every other visible
   difference as a regression to repair. NB "current" frames from old local
   renders are only valid if the mp4 is newer than the aep — otherwise render
   a fresh snippet.
5. Fix surgically (targeted script per video, log every change, record in
   `overrides.json` where a mechanism exists). Frame-verify each fix before
   moving on; iterate — the first geometric guess is often 10–50px off.
6. **Close the loop mechanically before declaring the language done**: dump the
   project's actual text (with per-layer enabled state) and assert every
   replace/remove comment against it — `check_fr_comments_coverage.py {LANG}`.
   The frame audit is necessary and not sufficient: it rubber-stamped a comment
   that had never been applied, because the old text was gone (restructured
   away) while the new text was never added. Exit 0 with 0 FAIL is the gate.
7. All verified → report to Thomas → Gate A (render touched videos, serial,
   watchdog, verify until clean) → Gate B (dry-run version-stack upload,
   show the list, wait for OK).

## Technical learnings (keep appending)

- `sourcePointToComp()` evaluates at the comp's CURRENT time — set
  `comp.time = t` before measuring, or slide-in layers are measured parked
  off-screen.
- Position values are PARENT-space: self-calibrate every shift (probe +100
  units, measure the comp-px delta, apply the remainder).
- Sample only SETTLED times: a frame mid slide-in/out poisons alignment math.
- Text lives in three places: static Source Text, Source-Text KEYFRAMES, and
  outline art. Match with indexOf, not exact prefixes — invisible characters
  (leading space, NBSP) defeat exact matches and are themselves defects.
- Track mattes: a layer matted for a REVEAL must not be moved, but its text
  can be re-broken and its box resized in place.
- Pill/bar art: "equalize widths" mechanisms match the widest BAR and are
  blind to the matted TEXT's width — after any pill copy change, re-check the
  text against the bar in every language. Bars here are 2-vertex
  right-anchored stroked lines; widen by moving the left vertex.
- A per-layer change that affects siblings (uniform size groups, dependent
  reflow) must be re-checked against ALL its siblings on the frame.
- Extract frames at native resolution and frame the WHOLE container when the
  question is "does it cross an edge".
- Windows: UTF-8 stdout + file reads everywhere; aerender needs absolute
  paths; never run aerender in a foreground command that can time out.
- Frame.io v4: cursor pagination only (`?page=N` → 422); `file_size` proves
  nothing — only per-file `status == "transcoded"` proves an upload;
  downloads must be magic-byte-checked (a bad path returns HTML with 200).
- **Version stacks DO exist on the stable v4 API** — the published docs and the
  developer forum both say creation is "coming soon", and that is out of date.
  Probing the live API settled it in two calls (a bogus id returns 404/422 from a
  real endpoint, 501/405 from a missing one), and the schema fell out of the
  validation errors:

      POST /accounts/{acct}/folders/{folder_id}/version_stacks
      {"data": {"file_ids": [<older>, ..., <newest>]}}      # minItems 2

  Order is oldest → newest and the LAST id becomes `head_version` (what the
  reviewer opens by default). Confirm by reading `head_version` back, not by
  reading the children order — `/version_stacks/{id}/children` returns NEWEST
  FIRST, which reads like the stack is upside-down when it is not.
  `api-version: alpha` is now rejected outright ("Invalid api version"), so
  anything written against the alpha tier is dead. **When docs and the live API
  disagree, believe the API** — but probe with bogus ids first, never by writing
  to the client's project.
- **A `version_stack` is a THIRD child type, and every walker that knows only
  `folder`/`file` breaks silently on it.** This bit the moment CONNECT was
  re-delivered: `comments.py`'s `walk()` matched `folder` then `file` and fell
  through on `version_stack`, visiting nothing — and a sweep that visits nothing
  reports **0 comments, exit 0**, which is indistinguishable from "this folder
  has no feedback yet". Same family as the verifier that globbed what existed.
  Two rules fall out:
  - descend into stacks (`/version_stacks/{id}/children`) and collect the
    MEMBERS, because comments live on the version they were written on. Asking
    the STACK id for comments is an **HTTP 400** — a stack is not a file.
  - give every such walker an `else` that SHOUTS on an unknown type. The bug was
    invisible precisely because the fall-through was silent.
- Re-stacking is not idempotent unless you check the HEAD. A second run over an
  already-stacked file will happily push a duplicate version on top; compare the
  local mtime against `head_version.created_at`, not against the stack's.
- Comment sweeps must store AUTHOR names, or cross-language classification
  (rule 3) is impossible later. The v4 comments endpoint returns NO owner
  unless you add `?include=owner` — that returns full name + email. On
  CONNECT each language had exactly one reviewer (Frederic=FR, Julissa=ES,
  Kateryna=RU), so author ≈ language; the cross-language signal is the
  comment's own wording ("in all videos"), not just who wrote it.
- One language's reviewer may leave most comments on their own language and
  still expect obvious cross-language items (headers, totem naming) fixed
  everywhere — when a defect is clearly shared, check the sibling languages
  before scoping the fix to one video.
- Style-mapped overrides (seg payloads) are where bold dies: a replacement
  phrase mapped wholesale to the regular letter silently drops the bold the
  delivered frame carried (three FR layers in one round). Audit the letter
  mapping against the delivered frame, not just the wording.
- A reviewer timestamp EQUAL to the clip length means the LAST frame — they
  paused at the end. Extract with `-sseof`, don't skip it as past-the-end.
- **A MISS/SPLIT from an apply script is an open task, never a line to delete.**
  The RA_1 subtitle comment reported MISS ("no layer renders that phrase" — the
  phrase spanned a line break and curly apostrophe), the note was removed from
  the notes file, and the pass shipped with the comment silently unapplied.
  Reconcile every MISS by hand (find the layer, fix it, frame-verify) and keep
  the note in the file until it is applied. Then close the loop mechanically:
  for every 'replace X by Y' comment, assert X is GONE and Y is PRESENT in the
  project's actual text (dump all layers via jsx, normalize curly quotes/NBSP/
  line breaks, compare) — the frame audit alone can rubber-stamp a miss when
  the layout looks plausible (`check_fr_comments_coverage.py` is the pattern).
- A "replace X by Y" comment can target text the localize has since RESTRUCTURED
  away (a subtitle layer repurposed to hold title overflow). The delivered
  frame defines what X was and where it lived; restore that structure, then
  apply the replacement — don't map the comment onto the current layout.
- **On BOX text, `sourceRect` is the BOX, not the ink — so it cannot size
  anything.** Calibrating RA_1's fontSize against sourceRect width produced
  1275 px, matching the delivered widest line exactly, and was still ~33 % too
  large: the text was wrapping inside the box. Derive size from INK measured on
  the two frames (cap height and line width of the same word), never from a
  measurement that a wrap leaves unchanged. Same trap as the authored-line
  rule, one level up.
- **Compare like with like.** AE's `sourceRect` height includes the full line
  box (ascender+descender padding) while a frame measurement is ink; iterating
  one against the other cannot converge (it burned 20 iterations before the
  clamp made it obvious). The quantity that IS comparable between project and
  frame is the line PITCH — set leading from it directly.
- **Check whether a property is KEYFRAMED before setting it.** A layer's
  Position may carry the slide-in; `setValue` on it silently destroys the
  animation. Shift every key by the same delta instead, and re-verify the
  reveal MID-animation, not only on the settled frame.
- **One comp's fix re-saves the whole project, which makes every sibling look
  STALE.** The mtime rule (mp4 older than aep ⇒ stale) then condemns correctly
  rendered files — 14 of them in one afternoon. Record what each save actually
  touched (`aep_save_manifest.json`) and let the verifier exempt comps a save
  provably did not touch; anything unlisted stays stale, which is the safe
  direction.
- **`-v error` suppresses `metadata=print`**, so a brightness sweep written as
  `ffmpeg -v error … signalstats,metadata=print:…` reads EVERY clip as black.
  Use `-v info`, and make the checker report NOYAVG when it parsed no number —
  a checker that cannot distinguish "black" from "no data" is worse than none.
- **A mechanical coverage check needs to know what is VISIBLE and WHERE.**
  Text on a disabled layer does not render (so it is not a failed removal), and
  a word removed on one frame is often re-introduced by another comment's
  approved replacement on a different layer. Match per layer, carry the
  enabled state in the dump, and keep documented exceptions narrow — a loose
  substring exception silently swallowed an unrelated comment on its first run.
- **Reviewers do not share a phrasing, and a checker that knows only one of
  them reports a clean sweep having examined almost nothing.** Frederic writes
  "replace X by Y", Julissa writes "Change X to Y" (sometimes with a stray
  leading `|`). ES first ran at **1 ok out of 49 comments** and looked green;
  teaching it the second form is what surfaced RT_2's never-applied change.
  **A low examined-count is itself the red flag** — so the checker now prints
  `COVERAGE: examined N of M`, lists every comment it could not judge, and says
  outright that a low count is not a clean sweep. Never read `0 fail` without
  reading the count beside it.
- **Most layout feedback is not text feedback, and no dump can settle it.**
  "Increase the font size", "align to the middle of the icon", "expand the cyan
  shape" assert nothing about the project's text. Those belong to a THIRD lane:
  a delivered-vs-current frame at the reviewer's own timestamp, with the verdict
  written into the comment inventory. Headers are the lane in between — they
  ARE mechanically provable, via `check_totem_headers.py --connect {LANG}`,
  which on ES covered 28 of the 49 comments on its own.
- **Ask the EN reference before "fixing" what a reviewer described.** Julissa
  asked for MA_3's cyan pill to be widened to fit "POR CATEGORÍA DE PRODUCTO".
  The EN design keeps "BY" at the end of the HEADLINE and the pill holds the
  noun alone — which is exactly what the current ES build already did. She was
  quoting the clipped string in front of her, not specifying the layout. One EN
  frame turned a keyframed-shape surgery into no work at all. The same frame
  settled RT_2's "POR NÚMERO VIN": EN's pill reads "VIN NUMBER", so the layer
  gets the bare noun.
- **A re-fit that enlarges text can break the very rule that asked for it.**
  Julissa's note carries its own qualifier — "increase … **if the translation
  fits the same number of lines**" — so a block that grew until it took an
  extra line, or stranded a bold run's first word on the preceding line, is the
  regression, not the fix. Count the lines rather than eyeballing 40 composites
  (`linecount_drift.py`), then judge each flagged frame against EN. On ES this
  found four such regressions inside changes that otherwise all read as wins.
- **A pill's width was bumped FOR a specific word, so changing that word means
  recomputing it.** `_pill` widens keyframes by (translated ink − EN ink) and
  the fit report records the delta per layer. To shorten the label, rebuild the
  key from the EN baseline (`current − recorded delta`) rather than nudging it:
  the absolute ink widths cancel and only the source-space difference is needed,
  which a throwaway POINT-text layer measures exactly. Never measure ink with
  `sourceRectAtTime` on box text — it reports the box.
- **Not every miss is worth fixing, and "it was like that when they approved
  it" is a real answer.** RT_1's first bullet sits 67 comp px off its icon
  centre; the delivered frame Julissa approved had it at 35, and the layer is a
  matte-revealed slide-in — moving those is precisely how ENABLE lost a line of
  text. Record the measurement and the reasoning in the inventory instead of
  making an unrequested change to a frame nobody complained about.

- **The v4 comment "resolved" checkmark is `completed_at`, NOT `completed`.**
  There is no `completed` key at all, so reading one returns `None` for every
  comment and the whole sweep reports "nothing is resolved" — a filter built on
  it is a silent no-op. `completer_id` says who ticked it. Found on ENABLE
  2026-08-27, where the true count was 2 of 361; `comments.py` now stores
  `completed_at`/`completer_id` and derives `completed` from them.
- **A bare "ok" IS the approval signal from some reviewers.** On IT ENABLE the
  review-link guest left `ok` / `all good` on 7 comps and nothing else. Those are
  sign-offs, not empty comments: a comp whose every comment is an "ok" must be
  treated as APPROVED and left alone. Scoring it as "has comments ⇒ needs work"
  puts approved videos back on the work list, which rule 1 exists to prevent.
- **Prune the walk by the path filter, don't filter after it.** `comments.py`
  filtered its file list only AFTER walking the whole project — so an ENABLE-only
  sweep still descended all 186 CONNECT version stacks, one API call each, and
  tripped HTTP 429 mid-walk. The comment fetch has a checkpoint; **the walk does
  not**, so a 429 there loses everything.

## Step 0 (do this BEFORE reading a single comment): pull the drawings

Reviewers draw. Across the whole project **more than half of all comments carry
a shape**, and in two trees it is every single one (DE CONNECT 158/158, IT CH
product 18/18; NL CONNECT 149/173, DE CH product 67/127, ES CH product 36/54).
Their text leans on the drawing — "Replace this by that", "here as well", "move
this down" — so **text-only triage is guessing**, and it will confidently mark a
comment satisfied while the reviewer's box sits over a different element.

1. **Re-fetch the comments** if the sweep predates 2026-08-26. Older sweeps kept
   `annotation: true` and threw the shape away; `comments.py` now also stores
   `annotation_raw` (the shape JSON) and `attachments` (pasted images).
2. **Render each drawing back onto its frame:**
   ```bash
   python 01_work/scripts/show_annotation.py NL "API Feed_1"
   python 01_work/scripts/show_annotation.py DE "CH_COOLANT_11" --champion
   ```
   For every comment it writes the delivered frame at that comment's own
   timestamp with the shapes drawn on, next to the current render.
3. **Only then classify** the comment into the wording / layout / header lanes.
   The shape is what tells you WHICH layer the note is about — and its
   normalised `x,y,w,h` multiply by comp width/height into the very comp px the
   fitter and the layer positions use, so it also tells you where the element is
   supposed to sit.

A drawn comment triaged without its drawing is not triaged. Treat "the text
alone is ambiguous" as the normal case, not the exception.

### …but PROVE the sweep captured drawings before concluding there are none

"This round has no drawings" and "this sweep did not capture drawings" produce
an identical result — zero — and the second one silently sends you off guessing
which element every note meant. Same family as every other false pass in this
repo: a checker given nothing to check reports success.

The proof is free, because one sweep file holds both rounds. Count
`annotation_raw` per round in the SAME file:

```python
rnd = "round2" if day in ("2026-08-28", "2026-08-29") else "round1"
per[rnd][0] += 1
if c.get("annotation_raw"): per[rnd][1] += 1
```

On `comments_connect_0829.json` that returns **round 1: 264 of 457 drawn (57 %),
round 2: 0 of 106**. Round 1 being non-zero is what licenses trusting the zero —
the field works, so the absence is real and text-only triage is legitimate for
that round. Had round 1 also come back 0, the sweep would have been the
problem, not the reviewers.

Do this per round, never once per project: CONNECT round 1 was 57 % drawn and
round 2 is 0 %, so a habit formed on either one is wrong about the other.

## Round 2+ (learned 2026-08-27 → 08-29, CONNECT r1 + ENABLE r1)

Everything above assumed ONE feedback round. Once a folder has been re-delivered
and reviewed again, four new things bite:

- **Scope by the HEAD version's status, and diff the comments — do not re-read
  them.** On a stacked tree every walker returns a row per MEMBER, so `status.py`
  reports one file as two and the "Needs Review" count is inflated. The status a
  reviewer set belongs to the cut they were looking at = `head_version`. And the
  comments hanging off older members are round 1, already actioned: **the round-N
  work list is the comments whose `created_at` is after the previous delivery**,
  which is why the pre-delivery snapshot is not optional. `connect_round2.py`
  does status + comments in one pass, keyed per entry with the member list.
- **A "Needs Review" file with NO new comment is still in scope.** Reviewers stop
  writing once they have made a point in one language — most often on ES, where
  Julissa reviews. The silence is the cross-reference, not an all-clear.
- **A failed multipart upload leaves an orphaned stub that makes the retry lie.**
  The part PUT fails after the file record exists, so a file sits at
  `status: "created"` with the SAME NAME as the delivered one; the next run's
  name lookup finds the stub, compares mtimes and prints `already current`. The
  push reads as complete with two files never stacked. Tell: a `FAILED` line in
  round 1 and those same files "already current" in round 2. Fix: delete the
  `created` stub (it carries no comments), then re-run. Prefer the `transcoded`
  entry in any name lookup.
- **Auditing "we only touched un-approved files" needs a PRE-push status sweep**
  (`status.py --json`), joined afterwards by `audit_push_vs_status.py`. Expect a
  non-zero approved count and explain it: **a fix in a SHARED precomp legitimately
  changes approved comps** — the ENABLE round put a new version on 9 approved
  files, 7 of them because the Co-Visits fix lived in `HEADER_Co-Visits_*_EN`,
  which every Co-Visits comp uses. Stacking destroys nothing, but each one costs
  a re-approval, so report the number instead of rounding it to zero.

Two process learnings from the same stretch, both about mistaking slow for broken:

- **A long API sweep that prints nothing looks exactly like a hung one.** This
  account runs ~1–3 s per call, so a whole-project walk is 10+ silent minutes —
  and a healthy sweep got killed at 25 min on that evidence alone. Print progress
  DURING the walk, not only after it, and check the checkpoint file before
  concluding anything. (Same family as the watchdog whose death was invisible.)
- **Navigate the known path; don't walk the project and filter.** Pruning after
  the walk was already a rule here; even a pruned walk pays ~100 folder calls for
  trees you will discard. `{LANG}/WOLF service/{PILLAR}/{tool}` is 49 calls.
- **`aep_save_manifest.json` answers "was this language ever actually edited?"**
  RU CONNECT's only entry is the 08-26 full re-localize — so its aep is the
  regenerated one, with no surgical work on it at all, while the other five carry
  hand edits. Check this before assuming a language's aep is a hand-tuned
  baseline; a language whose newest aep is a re-localize has round-1 comments that
  were satisfied by the DECK refresh, not by anyone's edit.

## Folder-specific notes

- **WOLF ENABLE**: read `WL_ENABLE_RERENDER_BACKLOG.md` FIRST and merge it
  with the new comments; ES/FR/NL predate the container-edge fix and were
  delivered with known deviations Wolf was expected to flag.
- **Champion (CH product)**: built on macOS — same rules, AE automation via
  osascript (`STATE.md` has the state). "See comments provided for Wolf"
  placeholders on CH copies of Wolf videos are NOT CH product comments —
  scope by folder path. **Step 0 applies in full**: Champion feedback is heavily
  drawn (DE 67/127, RU 59/77, ES 36/54, IT 18/18), so run `show_annotation.py`
  with `--champion` before triaging any of it.
- **GROW / never-delivered pillars**: this rule book only applies after
  delivery + first feedback; before that it is a fresh localization
  (build_jobs → localize → render).

## Comment CHAINS: the last word wins, and the first one passing hides it

DE `Market Analyzer_2` L8 carries two comments on the same layer:

    1. "Replace getriebeflüssigkeit by GETRIEBEÖL"   <- applied
    2. "Replace GETRIEBEÖL with ACHSÖL"              <- never applied

The layer reads `GETRIEBEÖL`, so comment 1 verifies green while the reviewer's
actual final wording, `ACHSÖL`, is missing. One comment's replacement is the
next comment's target - the reviewer refined their mind in a second pass.

Check for it directly: **if any comment's `new` string equals another comment's
`old` string on the same comp, the later comment is the live one** and the
earlier one passing means nothing. `check_wording_lane.py` reports the FAIL
because it tests both comments independently; a checker that stopped at the
first satisfied comment per layer would have called this comp clean.

Related trap already recorded above: a capture must have SUBSTANCE. The same
checker first reported confident FAILs for `'.'` and `','` because the regex
matched punctuation-only "replace , by ;" notes and then found a comma on five
layers. Anything under ~4 characters, or with no run of 3 letters, goes to the
frame audit instead of being asserted.

## A creation-mode verifier will WRECK a feedback pass (learned 2026-08-30)

`verify_renders.sh {LANG}` asserts all 31 expected comps exist, are non-black,
and are **newer than the aep**. That last rule is what makes it right for a
creation pass and dangerous for a feedback one.

In feedback mode you save the aep to fix a handful of comps. Every comp you
correctly did NOT touch is now older than that aep, so the verifier reports them
all as STALE. On CONNECT round 2 that read:

```
DE verify exit=1 :: checked 31 of 31 expected, failed 23 (0 missing, 23 stale)
DE round 1: re-queueing 23
```

The eight real fixes had rendered and verified clean. The chain then began
re-rendering **23 comps nobody had asked to change** — roughly three hours, and
at the end of it 23 fresh files that would each go to Frame.io as a new version
and cost the client a re-review for identical content. It had to be killed
mid-render, which cost one more comp a restart.

**Scope the verifier to what the round actually edited.**
`01_work/scripts/verify_edited.sh {LANG}` reads `edited_{LANG}.txt` — written by
the apply script from the comps it really changed — and asserts present, newer
than the aep, and non-black, for those only. It also refuses to pass on an empty
manifest, because a checker handed nothing to check otherwise prints a clean
summary and exits 0.

Two general points fall out of it:

- **"Stale" is a claim about intent, not just about timestamps.** The same
  mtime comparison means "not re-rendered yet" in creation mode and "correctly
  left alone" in feedback mode. A check inherited across modes silently changes
  meaning.
- **Any loop that re-queues a checker's failures inherits that checker's
  assumptions.** The re-queue logic was right; it was fed by the wrong oracle.
  Before wiring verify → re-render, ask what the verifier believes SHOULD exist.

## Do not run heavy analysis WHILE a render is going (learned 2026-08-30)

CONNECT round 2, same chain, same night:

| language | window | result |
|---|---|---|
| DE | 03:35–04:03 | 8 of 8 clean |
| IT | 04:23–05:18 | 7 of 7 clean, verify exit 0 |
| RU | 05:18– | 3 of 3 **fully black** |

Nothing about RU's project changed between those windows. What changed is what
else the machine was doing. From ~05:00 the analysis work ran flat out beside
the render — ffmpeg frame extractions, PIL row-scans over 2160x3840 stills,
repeated `Get-CimInstance` sweeps, one Python interpreter per call — while
`AfterFX.com` was asking for **25.6 GB of commit** for a single 4K comp.

Measured at the failure: `FreeVirtualMemory` = **2.83 GB of 63.69 GB**, free RAM
0.81 GB. The shell itself started failing with
`bash: fork: Resource temporarily unavailable` and
`Starting the CLR failed with HRESULT 80004005`.

Two tells worth separating:

- **Fully black is not a black tail.** A black TAIL (dark only at the late
  sample points) is the intermittent Error 6662. Dark from 0.15 onward means AE
  produced almost nothing — it failed at startup, which is what an allocation
  failure looks like. Do not re-queue a fully-black comp expecting 6662's
  self-healing; fix the memory first.
- **Free disk and free RAM both look fine while this happens.** Disk was
  21–27 GB. The number that mattered was commit.

So: while a render is running, the machine is not available for anything else.
Frame extraction, image measurement and process polling are exactly the work
that feels harmless and is not. Do the analysis BEFORE starting the render, or
pause the render to do it. If analysis genuinely must run alongside, keep it to
file reads and text processing, and poll at minutes rather than seconds.

### CONFIRMED: `-mem_usage` fixes the allocation failure (2026-08-30, 07:43)

`RU Market Analyzer_2` failed FULLY BLACK three times uncapped. With
`aerender -mem_usage 20 40` it rendered clean at **76 MB — byte-for-byte the
size of the delivered baseline (76.5 MB)**. Free commit held at ~12.7 GB
throughout instead of collapsing to 2.3 GB.

This does NOT contradict CLAUDE.md's "`-mem_usage` ruled out". That was tested
against **Error 6662** — intermittent, frame-random black TAILS — where it
genuinely makes no difference. This is a different failure with a different
signature, and the flag is the direct remedy for it:

| | Error 6662 | allocation failure |
|---|---|---|
| darkness | tail only, late sample points | from ~0.15 onward, near-total |
| repeatability | frame-RANDOM across runs | same comp fails every time |
| output size | varies | often identical across attempts |
| free disk | can be low | fine (21-27 GB here) |
| free commit | fine | **< 3 GB of 63.7** |
| fix | re-run until it converges | cap AE's memory, or free some |

Cost: it is slower. A 45-second 4K comp took ~95 min capped. That is still
infinitely faster than a black file rendered three times.

Diagnose with `(Get-CimInstance Win32_OperatingSystem).FreeVirtualMemory` (KB)
BEFORE assuming 6662, and check what a single `AfterFX.com` is holding —
`Get-Process | Sort PagedMemorySize64 -Desc`. Uncapped it took 25.59 GB here,
well past the ~16.4 GB CLAUDE.md records for TecDoc comps.

## Never RETYPE a paragraph to re-break it (learned 2026-08-31, ENABLE round 2)

The single largest class in ENABLE's round-2 feedback — 13 comments, and the only
one the reviewer raised her voice about ("**You removed words and should never do
that**") — was not an editorial judgement. It was mechanical:

    reason:  add a line break between "technische en" and "commerciële expertise."
    current: …ter plaatse\rmet technische en commerciële expertise.
    new:     …ter plaatse\rmet \rcommerciële expertise.

A line-break instruction was implemented as a whole-text `setText`, and "technische
en" was lost in the retype. Nobody noticed because the frame audit judges LAYOUT —
the paragraph looked correctly broken — and the wording checker only asserts the
strings a *replace* comment named, so a word no comment mentions is invisible to
both gates.

- **A break-only edit must be word-preserving.** Move the `\r`; never re-emit the
  paragraph. If the apply script can only `setText`, diff the word multiset of the
  old and new strings and refuse the edit on any drop.
- **`check_dropped_words.py` is the class check**: word-multiset diff over every
  recorded `op: text` edit, flagging drops that no replace/remove note authorised.
  Run it over the round's OWN edit log before rendering. On ENABLE round 1 it
  returned 20 hits and independently reproduced five of the reviewer's complaints
  from our side of the ledger — including three she had not yet found.
- **It only works if the pass keeps an edit manifest.** FR and ES round-1 kept
  none (their pass was geometry-only), so their word drops were invisible to it and
  had to come from a frozen-vs-current project text diff instead. Every edit
  session writes its manifest, always.

**Corollary — the reviewer's own ranking, stated six times across FR/ES:**
*"Go back to the previous version and reduce font size 1 to 2 points."* A slightly
smaller font beats a re-flowed paragraph. Round 1 had the opposite preference
(keep the size, accept the re-wrap, `wrapAccepted`), and every comp where it did
that came back. Treat a box-narrowing fix as a LAYOUT change the reviewer will
re-read, not as a containment win.
