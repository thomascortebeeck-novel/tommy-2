# WL ENABLE — round-2 feedback pass (plan, 2026-08-31)

**MODE: FEEDBACK.** ENABLE v2 was delivered 2026-08-29 (115 files stacked,
186/186 current). Ground truth is **each language's own delivered v2 cut** plus,
for the "go back to the previous version" notes, its **v1**. The EN master is not
involved. Follows `FEEDBACK_PASS_PLAYBOOK.md`.

Sister docs: `WL_ENABLE_FEEDBACK_PLAN_0827.md` (round 1 — what was done),
`WL_ENABLE_RERENDER_BACKLOG.md` (pre-existing defects), `CLAUDE.md` (hard rules).

---

## 1. Baseline — the latest aep per language, confirmed

All six live in `00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Enable pillar folder/`.
**These are the files to work forward from**, and they exist only on this PC
(`00_source/` is not in git).

| lang | working aep (`{LANG}_WL_AMF_2026_360 Tree_Enable pillar.aep`) | round-1 snapshot |
|---|---|---|
| RU | 2026-08-29 14:05 | `RU_..._frozen_0827.aep` |
| DE | 2026-08-29 14:21 | `DE_..._frozen_0827.aep` |
| IT | 2026-08-29 15:25 | `IT_..._frozen_0827.aep` |
| ES | 2026-08-29 16:02 | `ES_..._frozen_0827.aep` |
| FR | 2026-08-29 16:15 | `FR_..._frozen_0827.aep` |
| NL | 2026-08-29 16:29 | `NL_..._frozen_0827.aep` |

The `_frozen_0827` copies are the **pre-round-1** state — i.e. exactly the cut
Wolf approved as v1. That matters: six of this round's notes say *"go back to the
previous version"*, and the frozen aep is where that layer still lives.

Local renders: 186 mp4s in `02_renders/{LANG}/WL_ENABLE/`, and both 08-29 upload
failures (IT `Technical Services_1`, RU `Co-Visits_3`) **did land on retry** —
both stacks carry a head created 2026-08-29T16:41, and a sweep for orphaned
`created` stubs found **0**. No delivery gap to repair.

> **Do not run `build_jobs.py` or `run_localize.py` on any ENABLE language.**
> They re-derive all 31 comps from the EN master through today's fitter and would
> silently re-fit the 135 approved videos.

---

## 2. Scope — by HEAD review status, live from the API

`python 01_work/frameio/pillar_round.py ENABLE round3_0831` (new; walks
`{LANG}/WOLF service/ENABLE/{tool}` only, resolves each stack's `head_version`,
and reads the review status of **that** cut — not of every stack member, which
double-counts).

| | ES | FR | NL | IT | DE | RU | total |
|---|---|---|---|---|---|---|---|
| **Needs Review — in scope** | 2 | 16 | 17 | 7 | 7 | 2 | **51** |
| Approved — leave alone | 29 | 15 | 14 | 24 | 24 | 29 | **135** |

Round 1 was 110 Needs Review; **59 comps were approved by this round.** The work
list is a file, not a paragraph: `01_work/enable_r2_worklist.json`, and per
language `01_work/scope/enable_r2_{LANG}.txt`.

Two scope checks that could have gone wrong and did not:

- **Approved comps carrying a new comment: 0.** No contingent approvals, so
  rule 1 applies cleanly — the 135 approved files get no edit, no re-render, no
  new version.
- **Needs Review comps with no new comment: 0.** Every one of the 51 has at
  least one note, so nothing is in scope on silence alone.

### Status matrix (R = in scope, A = leave alone)

```
comp                          ES  FR  NL  IT  DE  RU        comp                     ES  FR  NL  IT  DE  RU
Co-Visits_1                    A   A   A   A   A   A        P&O Training_1            A   A   R   A   A   A
Co-Visits_2                    A   R   R   A   R   A        P&O Training_2            R   A   A   A   A   A
Co-Visits_3                    A   R   A   A   A   A        P&O Training_3            A   R   A   A   R   A
Co-Visits_4                    A   R   A   A   A   A        P&O Training_4            R   R   R   A   A   A
Co-Visits_5                    A   R   R   A   A   A        P&O Training_5            A   R   A   R   A   A
Co-Visits_6                    A   A   R   R   A   A        P&O Training_6            A   A   R   A   A   A
Co-Visits_7                    A   A   R   A   A   A        PTA_1                     A   R   R   R   R   A
Lubriscan Oil Analysis_1       A   A   R   A   A   A        PTA_2                     A   R   A   A   R   R
Lubriscan Oil Analysis_2       A   R   A   R   A   A        PTA_3                     A   R   A   A   R   A
Lubriscan Oil Analysis_3       A   A   A   A   R   A        PTA_4                     A   R   A   A   A   A
Lubriscan Oil Analysis_4       A   A   A   A   A   A        PTA_5                     A   A   A   A   A   A
Lubriscan Oil Analysis_5       A   R   R   R   A   A        PTA_6                     A   A   R   A   A   A
Lubriscan Oil Analysis_6       A   A   R   A   A   A        Technical Services_1      A   R   R   A   A   A
                                                            Technical Services_2      A   R   R   A   A   A
                                                            Technical Services_3      A   R   R   R   R   R
                                                            Technical Services_4      A   A   A   R   A   A
                                                            Technical Services_5      A   A   R   A   A   A
                                                            Technical Services_6      A   A   R   A   A   A
```

---

## 3. The comments — 78 new, one reviewer

302 comments in the tree; **78 written after the 08-29 delivery** = this round.
The other 224 are round 1 and were actioned — they are kept because they sit on
the superseded versions and prove nothing was lost.

**Every one of the 78 is from Julissa Silverio.** Round 1 had seven reviewers
across the languages; this round she reviewed all six herself. So there is no
cross-language authorship signal to read — the only cross-language signal is a
note's own wording.

### Drawings: zero this round, and that zero is trustworthy

| round | comments | carrying a drawing |
|---|---|---|
| 1 | 224 | **131 (58 %)** |
| 2 | **78** | **0 (0 %)** |

Round 1 being non-zero **in the same sweep file** is what licenses trusting the
zero: the field works, so the absence is real and **text-only triage is legitimate
for this round**. Do not carry this over to any other tree — DE CONNECT was
158/158 drawn. It is also not a loss here: Julissa's round-2 notes are
line-by-line explicit ("*'Les modules couvrent la' should be in line 1,
'technologie de lubrification,' on line 2…*"), which is why she stopped drawing.

---

## 4. The pattern — this is largely a REGRESSION round

Classification of the 78 (a comment can hit more than one lane):

| lane | n | comps | ES | FR | NL | IT | DE | RU |
|---|---|---|---|---|---|---|---|---|
| **P2 wrong / unwanted line break** | **42** | 35 | 1 | 15 | 15 | 4 | 6 | 1 |
| **P1 words removed by round 1** | **13** | 13 | – | 2 | 9 | 1 | 1 | – |
| P5 bold / colour run lost or half-applied | 13 | 12 | – | 6 | 4 | 2 | 1 | – |
| P4 not centred on its checkmark icon | 13 | 13 | 1 | 3 | 3 | 4 | 1 | 1 |
| P3 "go back to the previous version" | 9 | 9 | 2 | 4 | – | 2 | 1 | – |
| P3b …then reduce font 1–2 pt | 8 | 8 | 2 | 5 | – | – | 1 | – |
| P6 font too small — expand box, +2–4 pt | 6 | 6 | – | 1 | 1 | – | 4 | – |
| P8 NL outro: "add NAAR next to OM" | 5 | 5 | – | – | 5 | – | – | – |
| P7 split the headline into 2–3 lines | 4 | 4 | 1 | 1 | – | – | 2 | – |
| P9 NL top-left service name split | 3 | 3 | – | – | 3 | – | – | – |
| P0 plain wording replacement | 4 | 4 | – | – | 2 | 1 | 1 | – |

`python 01_work/scripts/analyze_enable_round2.py` regenerates all of this.

### 4a. Root cause of P1/P2 — found, and it is ours

Julissa writes *"You removed words and should never do that"* 13 times, and
*"you did a big mistake"* / *"you didn't apply the feedback"* six more. She is
right, and the cause is mechanical rather than editorial:

**round 1 implemented "add a line break between X and Y" by retyping the whole
layer text, and words were lost in the retype.** From our own edit log,
`enable_edits_NL_wording.json`, NL `Co-Visits_2` L7:

```
current: …ondersteunen je salesteam ter plaatse\rmet technische en commerciële expertise.
new:     …ondersteunen je salesteam ter plaatse\rmet \rcommerciële expertise.
reason:  add a line break between "technische en" and "commerciële expertise."
```

"technische en" is simply gone. No comment asked for it.

`python 01_work/scripts/check_dropped_words.py` (new) diffs the **word multiset**
of `current` vs `new` for every recorded text edit and flags any drop that no
`replace`/`remove` note authorised. It returns **20 such edits**, and it
reproduces her complaints from our side of the ledger:

| checker found | she flagged |
|---|---|
| NL `Technical Services_6` L4, `P&O Training_6` L4, `PTA_6` L4 — dropped **NAAR** | "Add NAAR next to OM" ×5 |
| NL `PTA_1` L9 — dropped **medewerkers** | "Add medewerkers after 'nieuwe'" |
| NL `Technical Services_5` L11 — dropped **vragen van klanten** | "Bulletpoint three should be: Beantwoord vragen / van klanten met vertrouwen" |
| NL `Technical Services_2` L4 — dropped **Wolf** | "fix text … Neem contact op met Wolf- / specialisten…" |
| NL `P&O Training_1` L10 — dropped **voor zelfvertrouwen** | "you removed words … go back to how it was" |

That is five independent confirmations, so P1 is a proven class, not a reading of
her tone. **The remedy is uniform: restore the missing words from the
`_frozen_0827` baseline and re-break the line by moving the break character
only — never by retyping the paragraph.**

Two caveats the checker itself raises: it has no manifest for **FR** or **ES**
(round 1 changed those geometrically — `enable_spec_FR.json` is 22 `fitRightBox`
items, no text ops), yet FR carries *"you removed 'de produits' for no reason"*.
So for FR the change list has to come from a project-text diff, not from a log —
see Phase 1. And two of its 20 hits are false positives (a legitimate
de-hyphenation and an instructed rewording); each is judged, not batch-applied.

### 4b. Root cause of FR/ES P2 + P3 — the box narrowing re-wrapped the text

FR's round-1 pass was **geometry only**: 22 `fitRightBox` items narrowing boxes
that the fitter had widened past the card. Narrowing a box changes where AE wraps
it, which is exactly the 15 "wrong line break" notes and the six "go back to the
previous version and just reduce the font 1–2 points" notes. She is telling us
the *ranking*: **a slightly smaller font beats a re-flowed paragraph.** That is a
new standing rule for this project and it reverses the round-1 preference (which
kept the size and accepted the re-wrap).

### 4c. Cross-language classes

Same comp flagged in ≥2 languages. Fix the class once, apply it **only** to the
non-approved instances.

| comp | langs flagged | ES | FR | NL | IT | DE | RU |
|---|---|---|---|---|---|---|---|
| **Technical Services_3** | 5 | a | **R** | **R** | **R** | **R** | **R** |
| **PTA_1** | 4 | a | **R** | **R** | **R** | **R** | a |
| PTA_2 | 3 | a | **R** | a | a | **R** | **R** |
| P&O Training_4 | 3 | **R** | **R** | **R** | a | a | a |
| Lubriscan Oil Analysis_5 | 3 | a | **R** | **R** | **R** | a | a |
| Co-Visits_2 | 3 | a | **R** | **R** | a | **R** | a |
| Technical Services_1 / _2 · PTA_3 · P&O Training_3 / _5 · Lubriscan_2 · Co-Visits_5 / _6 | 2 each | | | | | | |

`Technical Services_3` is again the pilot class — flagged in five languages, and
this time with an explicit recipe. DE: *"Layout of languages is completely wrong,
go back to previous version and just adapt NIEDERLÄNDISCH to 2 lines:
NIEDER- / LÄNDISCH."* That is a direct verdict on round 1's fix, which shrank all
four language labels uniformly. The right fix is: **restore the v1 label layout,
then break only the one word that overflows.** IT, NL and RU add "…and move the
labels down so they are centred on their icons."

**Two roll-outs the reviewer authorised herself** (not inference):

- NL `Technical Services_1` @158: *"Top left service name should be split: Inbox
  technische (line 2) / diensten (line 3). **Apply to all of these videos.**"* —
  repeated on `_2` and `_3`.
- Round-1's still-live cascade: DE `PTA_6` @100 *"cascade this across all the …"*
  (outros).

---

## 5. The shared-precomp trap — one decision needed before Phase 2

The NL header split lands in a **shared** `HEADER_Technical Services_*_EN`
precomp: on ENABLE, the round-1 Co-Visits header fix put a new version on 7
approved comps for exactly this reason. NL Technical Services statuses are
`_1 R · _2 R · _3 R · _4 A · _5 R · _6 R`, so editing that precomp **also changes
NL `Technical Services_4`, which Wolf has approved.**

Recommendation: **accept it and report it.** She asked for the split on "all of
these videos", and leaving `_4` on the old header would ship NL with two
different service names. The cost is one re-approval; version-stacking destroys
nothing. The alternative — duplicating the precomp for the five non-approved
comps — creates a permanent divergence in the project for one file.

**This is the DE CONNECT lesson in advance:** the push scope must be the **union**
of (comps this session edited) and (comps that use a precomp this session
edited). Scoping by the per-comp work log alone is what left 20 DE CONNECT files
undelivered on 08-30. Phase 4 derives the scope that way, and
`aep_save_manifest.json` gets an entry per ENABLE save — it currently has **none**
(all 12 entries are WLCONNECT), which is a gap that will otherwise condemn every
correctly-untouched render as stale.

---

## 6. Execution

### Phase 0 — baselines (no AE) · ~40 min, mostly download

```bash
python 01_work/frameio/download_enable_v2.py FR      # the cut she commented on
python 01_work/frameio/download_enable_v1.py FR      # for the "go back" notes
```
Both new; per language, un-approved comps only, magic-byte checked. v2 is the
baseline every "this is wrong now" note is judged against; v1 is what six of the
notes ask us to return to. Do **not** substitute `02_renders` for v2 — in five of
the six languages only ONE local mp4 post-dates its own aep (IT: five of 31).

### Phase 1 — what did round 1 actually change? (ONE AE session) · ~45 min

Dump the text of all six `_frozen_0827` aeps **and** all six current aeps in a
single AE session (`dump_bounds_enable.jsx` already opens all 7 projects at once)
and diff them per layer, word level. This is the ground truth that
`check_dropped_words.py` can only approximate, and it is the **only** source for
FR and ES, which have no text-edit manifest. Output: one restore list per
language — every word round 1 dropped without being asked.

Getting AE up is the fragile step; pay it once (`ae_start.sh`, and screenshot
before diagnosing a "wedge" — it is the Crash Repair modal, answered with
**Continue**, never *Reset Preferences*).

### Phase 2 — edit, per language, on the delivered aep

Order — **DE pilot**, then NL → FR → IT → ES → RU:

| # | lang | comps | comments | why here |
|---|---|---|---|---|
| 1 | **DE** | 7 | 11 | small, every note a line-by-line spec, and DE is the fitting reference. Proves the "restore + re-break without retyping" mechanism before it is used 40 more times. |
| 2 | NL | 17 | 27 | the biggest mechanical class (9 word-drops, 5 outro NAAR, 3 header splits) — most of it is a checker-driven restore |
| 3 | FR | 16 | 24 | largest judgement load: 15 line-break notes, no manifest, needs the Phase-1 diff |
| 4 | IT | 7 | 10 | |
| 5 | ES | 2 | 4 | |
| 6 | RU | 2 | 2 | |

Per language: snapshot the aep as `{LANG}_..._frozen_0831.aep` first, then one
edit session for all of that language's comps, in lane order — **P1 restores
first** (they change the text the later lanes have to fit), then P0 wording, then
P7/P9 headers, then P2 line breaks, then P5 bold/colour, then P4 centring, then
P3b/P6 size. Frame-verify each fix before moving on; the first geometric guess is
usually 10–50 px off.

Standing rules for this round, both new and both from her notes:
- **Never retype a paragraph to re-break it.** Move the break character.
- **A 1–2 pt font reduction beats a re-flowed paragraph.** She says so six times.

### Phase 3 — verification, three gates

1. **Mechanical.** `check_dropped_words.py` must return 0 for the round's own
   edits. Then the coverage checker pattern (`check_wording_lane.py`): for every
   "replace X by Y", assert X gone **and** Y present in the project's dumped
   text, carrying each layer's enabled state. Watch for comment **chains** — one
   comment's *new* is a later comment's *old*; several of her notes restate an
   earlier one ("Feedback before was not fully taken so I'm writing it again").
   Read `examined N of M` beside the failure count — a low examined-count is
   itself the red flag.
2. **Numeric.** `verify_edited.sh {LANG}` against `edited_{LANG}.txt` — **not**
   `verify_renders_enable.sh`, which asserts all 31 are newer than the aep and
   would condemn the 135 correctly-untouched comps as stale. That mistake cost
   three hours on CONNECT round 2.
3. **Visual.** delivered-v2 | new frame pairs at **each comment's own timestamp**
   (her timestamps are frames — divide by fps; a timestamp equal to the clip
   length means the last frame, extract with `-sseof`). Plus `linecount_drift.py`
   — several notes ask for a size increase, and a block that grows into an extra
   line is the regression, not the fix.

### Phase 4 — render · the long pole

**51 comps at PAR=1** (+1 if the NL header precomp cascade is accepted). At
6–16 min per 4K comp that is **≈8–12 hours**, best run overnight.

- `PAR=1`, full stop. This machine cannot hold 2 × AE commit on these comps.
- Purge watchdog **detached** (`purge_watchdog.ps1`), and **restart it** on a
  stale heartbeat — a warning nobody is awake to read protects nothing.
- **Nothing else runs on the machine during the render.** Frame extraction and
  PIL row-scans alongside a render is what made three RU CONNECT comps come back
  fully black. Fully black ≠ black tail: fully black is an allocation failure,
  and `aerender -mem_usage 20 40` is the direct remedy — do not re-queue it.
- Record every save in `aep_save_manifest.json` with the comps it touched.

### Phase 5 — deliver as new versions (needs your explicit GO)

```bash
python 01_work/frameio/status.py --pillar ENABLE --json status_enable_prepush_0831.json   # BASELINE FIRST
python 01_work/frameio/upload_versions_enable.py DE --only-list=01_work/scope/push_DE.txt          # dry run
python 01_work/frameio/upload_versions_enable.py DE --only-list=01_work/scope/push_DE.txt --go
python 01_work/frameio/verify_versions_enable.py DE --only-list 01_work/scope/push_DE.txt
python 01_work/frameio/audit_push_vs_status.py
```

`--only-list` and `verify_versions_enable.py` are new today — the ENABLE uploader
had no scope-file option and there was no ENABLE version-stack verifier at all.
The verifier takes the same list, because it compares head-vs-local-mtime and
would otherwise report every deliberately-unpushed file as a failure.

**Never `--replace`** — it trashes the delivered file and its whole comment
thread. The pre-push `status.py` sweep is not optional: without it
`audit_push_vs_status.py` has no baseline to prove no approved work was re-opened.

---

## 7. Decisions needed from Thomas

1. **NL `Technical Services_4` (Approved) will get a new version** if the shared
   header precomp is edited, as the reviewer's "apply to all of these videos"
   implies. Accept (recommended) or duplicate the precomp?
2. **"A 1–2 pt smaller font beats a re-flowed paragraph"** — she states this
   six times on FR/ES. Adopt it as the standing rule for ENABLE, or keep it
   scoped to the comps she wrote it on? (Playbook says a note that *reads* like
   a general rule still applies only to its own comp; this one is repeated
   across six comps and three languages, which is why it is worth asking.)
3. **`P&O Training_4` headline split** ("FORMACIÓN / DE FORMADORES",
   "FORMATION / DES FORMATEURS") is asked for in ES and FR. NL is also in scope
   for that comp but she did not mention the headline there. Apply the split to
   NL too, or only where asked?
4. Still open from round 1, unchanged: retroactive Open Sans for CONNECT RU; the
   two typos in Wolf's own EN copy (`P&O Training_4` "internall",
   `PTA_5` "antime").

---

## 8. Tooling built for this round

| file | what it does |
|---|---|
| `01_work/frameio/pillar_round.py` | status + comments in one walk, **any pillar** (was CONNECT-only) |
| `01_work/frameio/round_to_sweep.py` | flattens it into the row shape `show_annotation.py` reads, any pillar |
| `01_work/frameio/download_enable_v1.py` / `_v2.py` | pull the v1 and v2 delivered cuts of un-approved ENABLE comps |
| `01_work/frameio/verify_versions_enable.py` | **new** — proves the ENABLE version-stack push, with `--only-list` |
| `01_work/frameio/upload_versions_enable.py` | gained `--only-list` (scope by name, not mtime) |
| `01_work/scripts/analyze_enable_round2.py` | scope, round split, drawing proof, cross-language classes |
| `01_work/scripts/check_dropped_words.py` | **the class check** — word-multiset diff over round-1 text edits |
| `01_work/enable_r2_worklist.json`, `01_work/scope/enable_r2_{LANG}.txt` | the scope, as files |
