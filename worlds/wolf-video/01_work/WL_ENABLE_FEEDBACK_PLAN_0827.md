# WL ENABLE — feedback pass plan (2026-08-27)

**MODE: FEEDBACK.** ENABLE was delivered to Frame.io on 2026-08-21 and has never
been re-delivered (no version stacks in the WOLF service/ENABLE tree — every
comment sits on v1). Ground truth is therefore **each language's own delivered
cut**, not the EN master.

Follows `FEEDBACK_PASS_PLAYBOOK.md`. Sister docs: `WL_ENABLE_RERENDER_BACKLOG.md`
(known pre-existing defects — merged in below), `WL_ENABLE_PLAN.md` (pipeline).

## Baseline — confirmed present and valid

| | state |
|---|---|
| aeps | all 6 in `00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Enable pillar folder/{LANG}_WL_AMF_2026_360 Tree_Enable pillar.aep` |
| delivered renders | all 186 in `02_renders/{LANG}/WL_ENABLE/`, **every mp4 newer than its aep** |
| comment sweep | `01_work/frameio/comments_enable_0827.json` (361 comments), inventory `01_work/enable_comment_inventory.json` |

Because every local mp4 post-dates its aep, **the local renders ARE the delivered
cut** — no download from Frame.io is needed for the baseline (playbook step 3 is
already satisfied).

## Scope

Sweep returned **361 comments** across the whole `ENABLE` name-space. Cutting it
down:

| filter | comments | note |
|---|---|---|
| all ENABLE | 361 | |
| − `Champion service/ENABLE` | −137 | D1 — out of scope |
| = `WOLF service/ENABLE` | **224** | on 119 of 186 comps |
| − 2 DE comments already checkmarked (`completed_at`) | −2 | |
| − comments sitting on **Approved** comps | −8 | 7 IT "ok" sign-offs + ES Lubriscan_4 |
| + ES Lubriscan_4, re-opened by D5 | +1 | |
| = **actionable** | **215** | across **114 comps** |

**The work list is STATUS-scoped**: the 110 "Needs Review" comps + 1 with no
status (see D2) + the 3 approved instances D5 re-opens. The other 72 are
Approved and are touched by nothing: no edit, no re-render, no new version.
Built by `python 01_work/scripts/build_enable_worklist.py` →
`01_work/enable_worklist.json`, so the scope is a file, not a paragraph.

Per-language work list (comps / open comments):
**ES 9/10** · FR 21/39 · NL 26/50 · IT 24/60 · DE 26/48 · RU 8/8.

## Lane classification

`python 01_work/scripts/classify_enable_comments.py` (regex triage; the DRAWING
is the authority — 174 of 361 comments carry one).

| lane | n | fixed where | ES | FR | NL | IT | DE | RU |
|---|---|---|---|---|---|---|---|---|
| wording | 96 | `overrides.json` payload | | 17 | 22 | 32 | 24 | 1 |
| linebreak / redistribute | 62 | `_fit` reflow, authored breaks | 1 | | 28 | 9 | 22 | 2 |
| container (text out of box) | 35 | `_fit` container edge | 8 | 21 | 1 | 2 | 1 | 2 |
| fontsize | 15 | `_fit` group size | 3 | | 1 | | 9 | 2 |
| vertical centring | 9 | `_fit` `recenterY` | 2 | | 2 | | 5 | |
| audio | 2 | out of pipeline — **resolved, see D4** | | | | 2 | | |
| art | 2 | out of pipeline — D4 | | 1 | | | | 1 |
| unclassified | 9 | manual triage w/ drawing | | | | 7 | 1 | 1 |

Reviewers: Toni Van Dessel (96, DE+NL), Frederic (59, FR), Julissa Silverio (54,
mostly Champion + a few WL), Francesca Alvino (39, IT), Giorgio Guerra (31, IT),
Pieter Van Geel (23, NL), Kateryna Streltsova (8, RU), and 49 authorless (IT/RU —
a review-link guest; in IT these are mostly the "ok" sign-offs and restatements
of Giorgio's replacements, so **dedupe IT before authoring**).

## The cross-language layout classes (fix the CLASS, do these FIRST)

Playbook rule 3: layout notes go cross-language; wording stays per-language.
Comps carrying layout comments in ≥3 languages — the reviewers stopped writing
once they made the point, so the fix is scoped to the comp **in all six
languages**, then frame-checked per language:

**A cross-language fix may only be applied to language-instances that are NOT
approved.** That is the whole point of reading status: the same comp can be
Needs Review in four languages and Approved in two, and applying the class fix
to the approved two is exactly the un-asked-for change rule 1 forbids.
`R` = Needs Review (apply), `A` = Approved (**skip**), `?` = no status;
UPPERCASE = that language flagged it itself.

| comp | flagged | ES | FR | NL | IT | DE | RU |
|---|---|---|---|---|---|---|---|
| **Technical Services_3** | **6** | **R** | **R** | **R** | **R** | **R** | **R** |
| Co-Visits_3 | 4 | **R** | **R** | **R** | **R** | r | a |
| Co-Visits_4 | 4 | **R** | **R** | **R** | r | **R** | a |
| Lubriscan Oil Analysis_2 | 4 | **R** | **R** | r | **R** | r | **R** |
| Lubriscan Oil Analysis_3 | 4 | a | **R** | **R** | **R** | **R** | a |
| P&O Training_1 | 4 | **R** | **R** | **R** | r | **R** | r |
| PTA_3 | 4 | a | **R** | **R** | r | **R** | **R** |
| Co-Visits_2 | 3 | a | **R** | **R** | r | **R** | a |
| Co-Visits_6 | 3 | a | a | **R** | **R** | **R** | a |
| Co-Visits_7 | 3 | a | a | **R** | a | **R** | **R** |
| Lubriscan Oil Analysis_1 | 3 | a | r | **R** | r | **R** | ? |
| Lubriscan Oil Analysis_5 | 3 | a | **R** | **R** | **R** | r | a |
| P&O Training_4 | 3 | **R** | **R** | r | r | **R** | a |
| PTA_1 | 3 | a | **R** | **R** | r | **R** | a |
| Technical Services_1 | 3 | a | **R** | **R** | r | **R** | a |
| Technical Services_2 | 3 | a | **R** | **R** | r | **R** | a |

**`Technical Services_3` is the one clean six-language fix** — flagged by every
reviewer and Needs Review in all six. It goes first, and it is the best possible
pilot for the whole pass.

Only **3 layout comps were flagged in a single language** — the feedback is
overwhelmingly systemic, which matches the known backlog below.

**Two explicitly-scoped roll-out instructions** (the reviewer authorised the
cascade themselves, so these are not inference):
- NL Technical Services_1 @28 (Toni): *"…and apply for all Technical Services
  videos on the top left corner"*.
- DE PTA_6 @100 (Toni): *"…Cascade this across all the …"* (outros).

## Merge with the known backlog

`WL_ENABLE_RERENDER_BACKLOG.md` predicted exactly what came back:

- **§1 ES/FR/NL predate the container-edge fix** → FR has **21** "text
  overlapping box" comments and ES **8**. Confirmed by the client. **D3.**
- **§2 IT predates the vertical re-fit** → IT's 9 linebreak notes and
  "text distributed weirdly" (Technical Services_4).
- **§3b RU ragged paragraphs** → Kateryna's PTA_3 and Lubriscan_2 notes are
  exactly this. RU only got 8 comments, so the reviewer barely engaged; treat
  RU's known defects as unreviewed rather than accepted.
- **§4 client-copy typos** ("internall", "antime") — still unraised with Wolf.

## Decisions (D1 settled; D2–D4 open)

**D1 — Champion service/ENABLE: SETTLED 2026-08-27, OUT OF SCOPE** (Thomas:
"Only focus on Wolf Enable as instructed"). There is a parallel
`{LANG}/Champion service/ENABLE/` tree on Frame.io with Champion-branded ENABLE
videos (`{LANG}_CH_AMF26_360Tree_HOME-ENABLE-…`) carrying 137 comments (IT 63,
DE/ES/FR 20 each, RU 12, NL 2). This repo has no sources for them anyway —
`00_source/aep_sources/` holds only the two Wolf pillar folders. **Do not touch
that tree**: no edits, no renders, no uploads. Recorded here only so a future
sweep does not "discover" it and assume it was missed.

**D2 — approval status: SOLVED 2026-08-27, no browser needed.** The status IS
in the API — just not on the file object (which carries only the transcode
status; that is what misled every earlier attempt). It is a mutable `select`
metadata field:

    GET /accounts/{acct}/files/{id}/metadata
      -> {"field_definition_name":"Status", "field_type":"select",
          "mutable":true, "value":[{"display_name":"Needs Review"}]}

Swept with `python 01_work/frameio/status.py --pillar ENABLE`:

| | ES | FR | NL | IT | DE | RU | total |
|---|---|---|---|---|---|---|---|
| **Needs Review** | 8 | 21 | 25 | 24 | 26 | 6 | **110** |
| Approved | 23 | 10 | 6 | 7 | 5 | 24 | 75 |
| no status | | | | | | 1 | 1 |

**The work list is STATUS, not comments** — 110 Needs Review + 1 unknown = **111
comps, 206 actionable comments**. Cross-checking the two answers your worry
directly:

- **"Needs Review but no comment" — 0 comps.** Every un-approved video does
  carry at least one comment, so nothing would have been missed. That is now
  measured rather than assumed.
- **"Approved but carries a comment" — 1 comp: ES `Lubriscan Oil Analysis_4`**
  (Julissa: *"Reduce font size so text can fit in the white box. 'traves' is
  coming off here as well."*). She commented and then approved it. Rule 1 says
  leave it; the comment says it overflows. **Flagged for you — one word.**
- **RU `Lubriscan Oil Analysis_1` has NO status** and two Kateryna comments, so
  it is treated as un-approved and included (the safe direction).

**D3 — SETTLED 2026-08-27: surgical, on the existing WL ENABLE aeps.** (Thomas:
*"I follow recommendation but make sure you use wolf enable aep file as basis"*.)
The backlog's §1 "must re-localize" is **overruled for this pass**. Every edit
opens the already-delivered
`{LANG}_WL_AMF_2026_360 Tree_Enable pillar.aep` and changes only the layers the
comments name. **`build_jobs.py` and `run_localize.py` are not to be run for any
ENABLE language** — they re-derive all 31 comps from the EN master through
today's fitter and would silently re-fit the 75 approved videos.
Snapshot each aep as `*_frozen_0827.aep` before its edit session.

**D5 — SETTLED 2026-08-27: `Lubriscan Oil Analysis_4` and `Technical Services_3`
go in ALL SIX languages** (Thomas: *"can be rerendered for all languages"*), which
overrides the do-not-touch-Approved rule for these two comps only:

- `Technical Services_3` was already Needs Review in all six, so this changes
  nothing — it stays the pilot for the cross-language class.
- `Lubriscan Oil Analysis_4` is **Approved in ES, NL and RU** and carries a
  comment only in ES. Those three instances are now in the work list.
  Judgement recorded so it can be overruled: a language whose text already sits
  inside its card gets **no edit** — re-rendering an untouched comp reproduces
  the same file and buys nothing but a version number. The measurement decides,
  per language; ES is `right +55px` and does need it.

**D4 — out-of-pipeline items** (cannot be fixed by the localization pipeline):
- IT Co-Visits_4 @267 and Co-Visits_5 @100, *"the sound of the audio is on
  here"* — **CLOSED, ignore** (Thomas 2026-08-27: "you can ignore the audio.
  Doesn't matter"). It was measured anyway and is not ours: IT Co-Visits_4 is
  mean −24.3 dB / max −2.5 dB and Wolf's **own EN master is identical**
  (−24.3 / −2.4); _5 matches the EN master too (−48.1 / −25.0).
- FR Lubriscan Oil Analysis_1 @95 — *"the icons should be changed to reflect the
  segment"*: an art change, not text.
- RU PTA_2 @87 — *"background animation is too bright"*: art/animation.

## Execution plan

**Phase 0 — drawings (before triaging anything).** 174 of the comments carry a
shape. `01_work/frameio_comments_enable_0827.json` is already in place for the
tool; verified working on ENABLE:
```bash
python 01_work/scripts/show_annotation.py DE "Co-Visits_1" --pillar ENABLE
```
Run it for all 112 work-list comps; write the resolved layer per comment into the
inventory. A drawn comment triaged without its drawing is guessed, not triaged.

**Phase 1 — cross-language layout classes.** Fix `Technical Services_3` first
(all 6 languages), then the 4-language and 3-language comps. One `_fit` change
per comp, applied to all six aeps, frame-verified per language.

**Phase 2 — per-language wording + local layout.** One edit session per language,
all of that language's comps at once, on the frozen-snapshot aep.
**Order: ES first** (Thomas), then FR → NL → IT → DE → RU. ES is the natural
pilot anyway: 8 comps, and its 10 comments are **100 % layout, zero wording** —
so it exercises the container/centring/size machinery that the other five
languages then reuse, with the least copy risk.

**Phase 3 — verification, both gates.**
1. mechanical: `check_wording_lane.py` / `check_enable_comments_coverage.py`
   pattern — for every "replace X by Y", assert X gone **and** Y present in the
   project's dumped text. Watch for comment CHAINS (one comment's *new* is a
   later comment's *old*) — IT and DE both have restatements.
2. numeric: `verify_renders_enable.sh {LANG}` + mtime-vs-aep staleness.
3. visual: delivered|new frame pairs at each comment's own timestamp.
   A passing gate is not a passing render.

**Phase 4 — render.** Only the touched comps. **PAR=1**, purge watchdog
detached and heartbeat-checked. One comp's fix re-saves the whole project, so
record `aep_save_manifest.json` or the mtime rule will condemn correct renders.

**Phase 5 — deliver as NEW VERSIONS.**
```bash
python 01_work/frameio/upload_versions.py DE NL IT FR ES RU        # dry run
python 01_work/frameio/upload_versions.py DE NL IT FR ES RU --go   # on your OK
python 01_work/frameio/verify_versions.py DE NL IT FR ES RU        # prove it
```
`upload_versions.py` is CONNECT-shaped — its folder layout constant must be
pointed at `ENABLE` before use. Never `--replace`: it destroys the comment
thread.

## Tooling fixed today (all three were silent failures)

- **`comments.py` read `completed`, which does not exist in v4.** The checkmark
  is `completed_at` / `completer_id`. Every comment therefore came back
  "not completed" — the filter you asked for would have been a no-op.
- **`comments.py` fetched no owner.** v4 returns the owner block only with
  `?include=owner`; without it, rule 3 (who wrote it, hence cross-language vs
  per-language) cannot be applied at all.
- **The walk descended all 186 CONNECT version stacks it was going to discard**,
  tripping HTTP 429 mid-walk — and the walk has no checkpoint, so it loses
  everything. It now prunes on the path filter.

---

## Phase 0 — DONE 2026-08-27 (measurement, all six languages + EN)

Every comment now resolves to a LAYER and a NUMBER, not a guess.

| artefact | what it is |
|---|---|
| `enable_worklist.json` | the status-scoped scope, 114 comps / 215 open comments |
| `enable_annotation_times.json` | {LANG: {comp: [frames]}} — every commented frame, drawn or not |
| `{lang}_enable_layer_bounds.json` | every layer's comp-space ink rect at those frames, **incl. one level of precomp** and each layer's in/out + `vis` |
| `en_enable_layer_bounds.json` | the same for the EN master — EN's own ink is the design bound |
| `{LANG}_ENABLE_TRIAGE.md` | per comment: card overflow in px, icon centring, and the drawing's layer candidates |

New tools: `build_enable_worklist.py`, `build_enable_annotation_times.py`,
`dump_bounds_enable.jsx` (all 7 projects in ONE AE session; `enable_bounds_only.txt`
narrows it to one language for the verify loop), `triage_enable.py`,
`probe_enable.jsx`, `plan_enable_edits.py`, `apply_enable_edits.jsx`.

Measured overflows found, before any edit: **FR 29, NL 26, IT 18, ES 7, DE 5, RU 0**
comments with text crossing its card. FR/NL/ES being the worst is exactly what
`WL_ENABLE_RERENDER_BACKLOG.md` §1 predicted.

### Five things the measurement changed about how to fix these

1. **The card is a LAYER** (`Rounded box shape` / `Tab shape` / `Tab`), so
   containment is measurable rather than inferred from the art. No guessing where
   the designer drew the edge.
2. **A right overflow on BOX text is a BOX problem, not a font problem.** AE wraps
   to the box width, so the ink can never be narrower than the box: shrinking the
   font just refills the same width. The fitter had widened these boxes 150–210 px
   PAST the card. Narrowing the box re-wraps the text and keeps the type size —
   which is Wolf's other standing complaint ("font size needs to increase as
   original version"). `op: boxW`.
3. **…and then the block must be re-centred.** The re-wrap adds a line, so the
   block grows downward and lands below the card and below its icon. On ES this
   turned 4 right-overflows into 2 bottom-overflows in one pass. Every `boxW` edit
   needs a `moveXY` behind it.
4. **Every text block animates 100 % → 108 % scale over ~20 s.** A fix that only
   just holds at the commented frame fails later in the same clip, so the planner
   carries a 0.97 safety factor.
5. **A layer outside its in/out range still measures a rect.** ES Lubriscan_2 L7
   is gone by f261 and the comment on the OTHER block is at f356 — measuring L7
   there mis-centred it by 52 px. Bounds now carry `vis` and triage skips
   invisible layers.

## Phase 2 — ES: edits applied 2026-08-27 (3 rounds, 29 edits, 9 comps)

Baseline frozen as `ES_..._frozen_0827.aep` before the first edit.

| comp | comment | fix |
|---|---|---|
| Co-Visits_3 | "text is overlapping the white box, decrease font size" | font 87.5 → 79.7 (L7 + its sibling L6), both re-centred on their checkmarks |
| Co-Visits_4 | "move the text a bit higher, staying within the light box" | L5 up 55 px — now dead-centre on its icon, 33 px clear of the card |
| Lubriscan Oil Analysis_2 | "mineria / transmision / hidraulicos coming off" | boxes 1443→1212 and 1344→1147, font 74.8→70.3, both blocks re-centred |
| Lubriscan Oil Analysis_4 | "'traves' is coming off" (Approved — re-opened by D5) | box 1351→1244, block up 60 px |
| Technical Services_3 | "NEERLANDES is overlapping with the icon" | all four language labels 86.5 → 68.8; NEERLANDÉS now clears the circle by 53 px (it overlapped by 62) |
| P&O Training_1 | "align the 2nd bulletpoint to the middle of the icon" | all three bullets re-centred (−33/+24/−70 px) |
| P&O Training_2 | "'tecnicos' coming off — move to the next line" | box 1360→1271, block up 34 px |
| P&O Training_4 | "'tecnicos' and 'mantenlos' out of the box" | box 1429→1288, block up 61 px |
| P&O Training_5 | "only the first is aligned, fix the rest" | bullets 2–5 re-centred (+27/−13/+25/−20); bullet 1 left alone — she called it correct |

**Numeric gate: every commented block is now inside its card**, and every bullet
is within 1 px of its icon's centre. Visual gate pending the render.

Two deliberate widenings, both recorded so they can be overruled:
- **Co-Visits_3 L6** was not flagged, but it shares L7's font size and Wolf
  expects sibling text at ONE size, so it was resized with it.
- **P&O Training_1** — Julissa named the 2nd bullet; all three were off their
  icons (+33/−24/+70) and re-centring only the one she counted would leave the
  worst of the three visibly wrong.

Left alone, and listed here rather than silently fixed — un-flagged blocks that
sit off their icon in comps we did touch: Lubriscan_4 L6 (−106 px),
P&O Training_4 L5 (−47 px), P&O Training_2 L5 (−65 px).

**D5 closed out for NL and RU**: their `Lubriscan Oil Analysis_4` is Approved
with zero comments (the other two forced-approved instances). Pulled the
delivered frame at f89 for both — text sits cleanly inside the card in each,
comfortable padding, nothing to fix. **No edit, no re-render** for those two;
re-rendering an unchanged comp would only cost render time for an identical
file. FR/IT/DE already carry their own real comments on this comp and are
handled in their normal per-language pass, not by D5.

**Render round 1 (PAR=1): 6 of 9 clean, 3 requeued.** `Co-Visits_3`,
`Technical Services_3`, `P&O Training_1/2/4` rendered DONE first try.
`Co-Visits_4` came back BLACK and `Lubriscan Oil Analysis_2/4` FAILed —
consistent with this machine's known intermittent Error 6662 (frame-random,
resolves on requeue per CLAUDE.md); requeued serially, in progress.

## Phase 2 — ES: closed out 2026-08-28 (6 more rounds, verified clean)

Rendering surfaced three real defects the numeric fit report couldn't see —
all caught by the mandatory rendered-frame check, none visible in
`overrides`/bounds data:

1. **Orphan comma-lines** (`Lubriscan Oil Analysis_2` L6/L7, `_4` L7). Narrowing
   a box (`fitRightBox`) re-wraps the text, but the translator's own mid-sentence
   `\r` breaks don't move — so a break that used to land mid-line now falls right
   at the new (narrower) wrap point and strands the next word alone
   ("transmisión," / "mineria," / "de la plataforma HORIZON®." each on their own
   line). Fix: for body text with no punctuation-terminated breaks, drop the
   internal `\r`s (replace with spaces) and let AE re-wrap the whole block fresh.
   Same family as the documented paragraph-reflow rule, just not the same code
   path — `apply_enable_edits.jsx`'s `boxW` op only resizes, it doesn't reflow.
2. **Thomas caught this one from a screenshot, not from the plan**:
   `Technical Services_3`'s FRANCÉS/ALEMÁN column sat 77 px / 102 px below its
   checkmark-icon pair while INGLÉS/NEERLANDÉS was centred — present in the
   ORIGINAL triage data (measured 2026-08-27) but never turned into a fix because
   the spec only covered the horizontal icon-collision comment, not vertical
   centring. Measured the two-line block's midpoint against the average of its
   top/bottom icon centres and moved it down 55 px (L12) / 30 px (L13).
   **Lesson: a comp having ONE named comment doesn't mean every measured problem
   on it got a line in the spec — cross-check the full triage dump before calling
   a comp done, not just the comments that got typed up.**
3. **Real regression, self-inflicted**: `apply_enable_edits.jsx`'s `text` op
   preserved style runs by **font SIZE only** (`runsOf()`), not font FAMILY. Bold
   is implemented here as a font swap (`Titillium-Semibold` vs `-Regular`) at the
   SAME size, so a same-size bold span was invisible to the grouping — and
   setting `TextDocument.text` on the whole layer resets AE's per-character
   styling, so after the reflow-fix text swap, "POLARIS Laboratories®" (Lubriscan
   Oil Analysis_4) and the bold lead phrases on Lubriscan_2 L6/L7 silently lost
   their bold. Caught by comparing the fixed render against EN, not by any
   checker. **Fixed in the script** (`runsOf()` now groups by size+font, the
   `text` op reapplies both) so this can't recur, then repaired the 3 already-hit
   layers directly. One repair attempt overshot (`characterRange(0,N).font=X`
   with only the bold sub-range specified bled into the WHOLE layer on
   Lubriscan_2, not just Lubriscan_4 where the same one-run patch happened to
   work) — fixed by specifying BOTH runs explicitly rather than leaving the
   "rest of the layer" implicit. Verified via `probe_enable.jsx` against the
   frozen pre-edit aep (`ES_..._frozen_0827.aep`) to recover the correct
   original run boundaries, then re-probed the live aep after each fix attempt
   before re-rendering — never trusted the "SAVED" log line alone.
4. **Never run an AE GUI script while `aerender` is rendering the same project.**
   Contention between a `probe_enable.jsx` call and an in-flight render batch is
   the likely cause of one `Lubriscan Oil Analysis_2` render FAIL this round.
   Not proven, but treated as true going forward: no `AfterFX.exe -r` call while
   `(Get-Process aerender).Count` is non-zero.

**All 9 comps re-verified after every fix**: numeric sweep (non-black,
non-missing) plus a fresh EN|ES frame-pair render comparison at each comment's
own timestamp for every one of the 9 — including the two defects above that
weren't in the original spec. ES is done.

## Phase 2 — FR: applied 2026-08-28 (17 wording + 3 layout rounds, 20 comps, rendering)

Followed the ES pattern end-to-end, generalized into reusable scripts
(`build_fr_wording_edits.py` matching Frederic's quoted "Replace 'X' by 'Y'"
comments to the actual probed layer via substring search — never guessed from
comp-name heuristics; `build_fr_layout_spec.py` aggregating `enable_triage.json`
into per-rule spec items keyed on the WORST measurement across every comment
frame on that comp).

1. **17 wording edits** applied and verified. 4 needed a manual case fix: a
   literal replace inserted lowercase French into an ALL-CAPS headline
   (`Co-Visits_3` L4, `Technical Services_3` L14, `P&O Training_3` L4, `PTA_3`
   L8) — caught by scanning `current` for >80% uppercase before applying, fixed
   by uppercasing the inserted text. `PTA_1`'s full-paragraph "replace and
   redistribute" comment didn't match the quoted-phrase pattern at all (by
   design — the matcher only handles clean phrase-for-phrase swaps) and was
   applied by hand from the comment's own literal final text.
2. **`build_fr_layout_spec.py` initially dropped `Technical Services_3`'s
   icon-collision case** — the generator only emitted `centreIcon` for L12/L13,
   which doesn't touch a horizontal collision. Caught before applying; added a
   `clearRight` rule (`worst_collide` dict keyed off `rightCollide` triage data,
   `limit = min(iconLeft) - 12`) so a right-side collision gets a group
   font-shrink, not just a re-centre.
3. **`Technical Services_3` needed hand analysis, same as ES** — this 2×2
   language-checkmark grid recurs every language and needs BOTH fixes every
   time: `clearRight` for L12/L13's own-icon horizontal collision, and vertical
   icon-pair centring against the average of the top/bottom icon centres. New
   finding this round: **the layer is LEFT-anchored, not centre-anchored** — a
   font-size shrink only pulls the RIGHT edge in, so round 1's shrink fixed
   L13's right collision but did nothing for either layer's LEFT-side collision
   with its own icon. Round 2 added an explicit rightward `moveXY dx` shift
   (L12 +54px, L13 +30px) computed from freshly measured icon-left positions —
   a shrink alone can't fix a left-edge collision on left-anchored text.
4. **`Co-Visits_3` L7: repeated box-narrowing made the vertical problem WORSE,
   not better.** Two rounds of `fitRightBox` chasing a small +11px right
   overflow each added a wrapped line (non-linear wrap behaviour), growing the
   block downward until it overflowed the card bottom by +53px with no room
   left for a `moveXY` correction. Fixed by switching to a `fontScale` (0.91)
   instead of a third narrowing pass — a size scale shrinks width AND height
   together without adding more wraps. **New rule for future languages: once a
   second box-narrow pass is needed on the same layer, stop narrowing and use a
   font shrink instead.**
5. **Heuristic `bullets.dy` readings are unreliable after a layer has already
   moved** — after confirming (via direct raw-rect math) that `Technical
   Services_3` L12/L13 were centred to within 0.1px, the generic icon-matching
   heuristic still reported `dy=-131.3` for both (an icon-reassignment
   artifact). Similarly `P&O Training_4` L5 / `PTA_3` L5 showed large `dy` at
   OTHER layers' comment frames while reading `dy=0.0` at their own — direct
   geometric measurement at the layer's own settled frame is the ground truth,
   not the heuristic's frame-agnostic scan.

Converged after 3 measure-edit-remeasure rounds (17 wording, 28 round-1 layout,
22 round-2, 3 round-3 = 70 edits total) to **zero measured overflow across all
39 FR comments**. `Lubriscan Oil Analysis_1` ("icons should reflect the
segment") is a creative asset-swap request, out of scope for a text/layout
feedback pass, left untouched and flagged for Thomas.

Rendering 20 touched comps now (PAR=1, `01_work/rerender_FR_ENABLE_round1.log`).
Two-gate verification (numeric sweep + EN|FR frame-pair comparison, particular
scrutiny on the `Co-Visits_3` font-shrink and `Technical Services_3`
clearRight+centreIcon combo) still to run once the render batch clears.

## FR — 2 comps still unresolved after 7 render rounds (2026-08-28, escalate to Thomas)

`Lubriscan Oil Analysis_3` and `PTA_3` (both index `_3`) have failed **every one
of 7 rounds** since their edits were applied — the other 18 touched FR comps
all rendered clean on round 1 or the round-2 requeue. This is well past the
normal "requeue until clean" convergence point (the worst case documented
before this was 4 rounds), so it is flagged here rather than retried further.

Diagnosed, not guessed — read aerender's own log every time per the hard rule:
- Round 1: both BLACK (dark tail) — the standard intermittent signature.
- Round 2: both came back **FAIL**, and the watchdog log showed free disk hit
  **0 MB** at the same timestamp (11:07:58–11:08:31) — a `bash: fork: Resource
  temporarily unavailable` cascade, the documented zero-disk failure mode, not
  a real defect in either comp. Disk recovered to 29 GB after.
- Round 3: `Lubriscan Oil Analysis_3` FAIL again (same pattern? not confirmed),
  `PTA_3` BLACK.
- Round 4: `Technical Services_2` (a 3rd comp swept up in round 2's disk event)
  finally cleared. The two `_3` comps: both BLACK again.
- Solo diagnostic (no PAR, no `> /dev/null` redirect, so the real error is
  visible): **`Lubriscan Oil Analysis_3` gave a genuine AE out-of-memory error**
  — *"Unable to allocate 1525.038 MB of memory... (12803 / BM WORLD)"* — at
  frame ~152/325, consistently, even running alone (rules out PAR contention,
  which is the usual fix for a repeatedly-failing single comp).
  **`PTA_3` gave a different error**: *"An existing connection was forcibly
  closed by the remote host... Unable to receive at line 518"* — the
  aerender↔AfterFX.com IPC link dying mid-render, at frame ~74.
- Tried `-mfr OFF 0` (disabling Multi-Frame Rendering) on `Lubriscan_3` per
  AE's own error-message suggestion — **did not help**: still OOM, this time
  failing at an even smaller allocation (132 MB) and an earlier frame (126).
  Rules out MFR overhead as the cause.
- Checked for confounds and ruled them out: no orphaned/zombie AE processes,
  disk healthy (26–31 GB free) at every check, commit-free healthy (~12 GB) at
  rest. The pagefile cap Thomas set on 2026-08-25 is still in place
  (Initial 8192 / Max 32768 MB), not reverted.
- Checked whether MY edits could be the cause: `enable_spec_FR.json` shows
  only modest fixes on these two — `Lubriscan_3` L4 a 9px box-narrow,
  `PTA_3` L4 a 173px box-narrow plus L5 a 38px icon-recentre. Nothing
  resembling a runaway scale/size value that would explain an OOM crash.
- Round 7 (default settings again, after a 20s cooldown pause): **both FAIL**
  again.

**Working theory**: these two are simply the heaviest comps in FR's touched
set (same family as the previously-documented "ES Market Analyzer_2 is just
the heaviest comp" pattern), and this session's available memory happens to
sit right at the edge where they fail more often than not — but unlike that
precedent, solo rendering and MFR-off did NOT reliably fix it here, so there
may be something specific to these two comps' effect stack that's more
memory-hungry post-edit, or a session-wide memory constraint (many background
apps, multiple Claude Code sessions) that wasn't present when the ES precedent
was resolved.

**Not resolved. Deliberately not retried a 8th time** — per the standing
instruction to keep the overall six-language plan moving rather than get stuck
on two comps. All other 18 touched FR comps are rendered clean; these 2 are
the only gap in FR's re-render. `02_renders/FR/WL_ENABLE/...Lubriscan Oil
Analysis_3.mp4` and `...PTA_3.mp4` are **currently missing** (deleted after
each failed attempt) — the delivered/pre-edit versions are gone from local
disk, though the version on Frame.io (pre-feedback-pass) is untouched. Needs
Thomas's attention: possibly a system restart to clear whatever memory
fragmentation is causing this, or accept these 2 comps stay on hold for a
later attempt when the machine isn't running as many concurrent sessions.
`01_work/rerender_FR_ENABLE.txt` is left pointing at these 2 comps
(`Lubriscan Oil Analysis|3` / `PTA|3`) so a future `rerender_enable.sh FR 1`
picks them straight back up.

**RESOLVED 2026-08-27 evening, after a machine reboot.** The reboot Thomas
performed reset the pagefile allocation and freed disk (26.5 -> 50.3 GB free,
pagefile `AllocatedBaseSize` back to 8192 MB, commit free ~27 GB) — both
`Lubriscan Oil Analysis_3` and `PTA_3` rendered clean on the very next attempt.
Confirms the working theory above: this was session-wide memory/commit
pressure (many background apps, multiple Claude Code sessions, an unbounded
pagefile), not a defect in either comp or in the edits applied to them. No
further action needed on these two; FR is complete — `checked 31 of 31
expected, 0 missing, 0 black`. The 11 remaining STALE flags in FR's verify are
untouched comps (confirmed against the touched worklist), except
`Lubriscan Oil Analysis_1`, which is a deliberately-deferred creative
icon-swap request (different icons per segment) still awaiting Thomas's call
— not a rendering gap.
