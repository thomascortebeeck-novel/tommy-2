# WL ENABLE (Wolf pillar 2) — live state

Sister workstream to WL CONNECT (`WL_CONNECT_PLAN.md`). Same machine, same
pipeline, same Windows gotchas — read the CONNECT plan and the Windows rules in
`CLAUDE.md` before resuming. **31 comps × 6 languages (ES FR NL IT DE RU) = 186
MP4s**, 2160×3840@25, exactly the CONNECT shape.

## OPEN — ES/FR/NL must be re-localized in a future pass (Thomas, 2026-08-20)

**ES, FR and NL were rendered BEFORE the container-edge fix**, so all 93 of those
MP4s still contain the defect Thomas reported: text crossing the boundary of the
card around it. They verify clean (`checked 31 of 31 expected, failed 0`) because
the brightness sweep cannot see layout — **no automated check here will ever
flag them.** IT/DE/RU were re-localized with the fix and are not affected.

Thomas's decision: **do NOT re-render them now.** Wolf will send more feedback,
and he wants those languages re-rendered once, together with whatever the
feedback requires, rather than twice.

When that feedback arrives:
- treat ES/FR/NL as needing a **full re-localize, not just a re-render** —
  fitting is baked into the `.aep` at localize time, so re-rendering the existing
  aeps would reproduce the defect exactly;
- do all the localizes in ONE AE session (getting AE up is the fragile step);
- budget ~90 min localize + ~2.5–4.5 h render per language;
- gate on `check_containment.py`, then confirm on a rendered frame.

## Status 2026-08-19

| Step | State |
|---|---|
| Translations (6 xlsx) | **done** — `00_source/translations_wolf_enable/` |
| Totem menu (top-left titles) | **done** — `00_source/translations_wolf_totem/`, checker green for ES |
| `translations_master.json` → `WL_ENABLE` | **done** — 31 sections, 0 missing, 0 EN drift |
| EN source package (aep + `_Export` + 23 GB footage) | **done** — verified 77/77 source files |
| `WLENABLE` family wired into `build_jobs.py` / `run_localize.py` | **done** |
| Fit changes for Thomas's brief | **done** (code) — not yet proven on a frame |
| AE inventory (`ae_inv3_WLENABLE.json`) | **done** — 2.1 MB |
| Authoring, ALL SIX languages | **done** — `pending: 0` everywhere, 126 edits each |
| **ES** | **DONE — 31/31, verified `failed 0 (0 missing)`** |
| FR NL IT DE | authored + jobs built; **blocked: AE will not launch** |
| RU | authored; also needs Open Sans installed (brand rule) |

## Sources

- Package: `00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Enable pillar folder/`
  — `WL_AMF_2026_360 Tree_Enable pillar.aep` (140 MB), `_Export/` (31 EN
  reference MP4s = QC ground truth), `(Footage)/` (23 GB).
- Translations: `00_source/translations_wolf_enable/{LANG}_Wolf Pillar 2 - Enable_new_correction_rev.xlsx`.
- Both pulled from Thomas's Dropbox links. **Dropbox folder links cannot be
  fetched headlessly** — `dl=1` serves a JS page, and curl/wget are hook-blocked.
  The working route is the browser pane: open the folder, click Download, then
  click "Or continue with download only" (the login modal), and pick the file up
  from `~/Downloads` as a GUID-named `.tmp`. `dbx_install.sh` / `dbx_install_file.sh`
  wait for the download to go quiet and unpack/move it into the package.
- Big folders must be pulled **piecewise**: a zip download needs double the disk
  transiently, and `PTA Screens` alone is 8.7 GB in one .mov. Single files were
  fetched individually (no zip, so no doubling) and mapped back to their names
  **by exact byte size**.

## The 31 comps

`{LANG}_WL_AMF26_360Tree_HOME-ENABLE-<MID>_<TOOL>_<n>` — the table lives in
`01_work/scripts/wl_enable_tools.sh` and every ENABLE script sources it.

| MID | comp tool token | n | `_Export` / delivery folder |
|---|---|---|---|
| TECH SUP+CONSULT | `Co-Visits` | 1–7 | `ENABLE_TECH SUP+CONS_Co-Visits` |
| TECH SUP+CONSULT | `Lubriscan Oil Analysis` | 1–6 | `ENABLE_TECH SUP+CONS_Lubriscan Oil Analysis` |
| TECH SUP+CONSULT | `Technical Services` | 1–6 | `ENABLE_TECH SUP+CONS_Technical Services Inbox` |
| TRAINING | `P&O Training` | 1–6 | `ENABLE_TRAINING_Physical+Online Training` |
| TRAINING | `PTA` | 1–6 | `ENABLE_TRAINING_Product Training Academy` |

**The comp token is not the folder name** (`Technical Services` →
`…Technical Services Inbox`, `P&O Training` → `Physical+Online Training`,
`PTA` → `Product Training Academy`). Guessing this is how CONNECT nearly shipped
into a duplicate Frame.io tree.

Unlike CONNECT, **every** comp has xlsx rows — including each tool's
"TAP HERE TO RETURN TO THE MAIN MENU" outro — so there is no outro exception list.

## Thomas's fitting brief (2026-08-19)

> text should always fit in the box around it and should be aligned in the
> centre so that padding above and below is the same. Try to avoid decreasing
> the size of text but in case no other options are there then size it as
> minimal as possible so the text is the largest possible while fitting the
> surrounding box.

Implemented as three changes, none of them yet verified on a rendered frame:

1. **`recenterY` is job-wide for WLENABLE** (`build_jobs.py`), not per-layer as
   on CH/CONNECT — that is the "equal padding above and below" half.
2. **`recenterY` now skips matte-revealed layers** (`ae_localize.jsx`, guarded on
   `layer.hasTrackMatte`). Enabling centring globally would otherwise move layers
   whose reveal is geometry-tuned, and a moved line vanishes from the render —
   the exact failure that lost a CONNECT headline. Skips are logged as
   `recenterY-skipped:trackMatte` in the fit report.
3. **Largest-that-fits refinement** (`ae_localize.jsx`): the shrink loops step by
   a fixed ~6 %, so the first size that fits is routinely well below the largest
   size that would have fit. After the loop converges the scale is bisected back
   upward (5 steps), keeping only sizes that still clear `maxBottom`/`maxRight`.
   It can never end smaller than the loop left it, nor larger than 1. Logged as
   `regrow:<pct>`.

Per-layer `allowGrowDown` still has to be set from the **measured** container
capacity once QC frames exist — CLAUDE.md is emphatic that this is the knob that
actually preserves the designed gaps, and that 0 is almost always wrong.

## Containment fix — text outside the card (Thomas, 2026-08-20 evening)

**What he saw:** `NL_WL_AMF26_360Tree_HOME-ENABLE-TRAINING_PTA_1` renders "hou je
kennis op peil," hanging *outside* the card. His rule: *"Text should never cross
the boundaries of the box around it."* He also saw it on other videos, and was
explicit that these do not need re-rendering now — the logic must be right for
the videos still to come.

**Root cause.** The fitter had exactly one horizontal bound,
`maxRight = comp.width - sideMargin` (2120 px on a 2160-wide comp). That is the
COMP edge, not the container. So the wrap repair added on 2026-08-20 morning —
which widens a box to undo a one-word spill — was free to widen straight out
through the card art. It fired on **42 NL layers**, some widened to 1549 px, and
10 NL layers ended with ink past even the 2120 margin (`STILL-OVERFLOWS` with
`newBottom` comfortably *inside* `maxBottom`, i.e. purely a right-edge failure —
that combination in a fit report is the signature of this bug).

**Fix** (`ae_localize.jsx`): the cards are art, so nothing in the comp geometry
marks their edges — but for box text **the EN box IS the wrap boundary the
designer drew for that card**. `containerRight`/`containerLeft` are now derived
from the EN box via `boxTextPos`, and `widenHeadroom()` measures from the BOX
edge rather than the ink edge, so a box already at the card boundary has zero
headroom and cannot grow. All three widening paths (`boxWidthFactor`,
`widenWord`, `lineWiden`) go through it.

The derivation is clamped so a misread cannot produce a wrong render: never
tighter than the EN ink (`enM.rightComp`), never wider than the comp margin. A
bad `boxTextPos` reading therefore degrades to either the old behaviour or to an
over-conservative bound, not to text outside the card.

Two deliberate behaviour changes, in the priority order of Thomas's brief:

- **An extra wrapped line now beats a smaller font.** Recovering the authored
  line count is worth only `lineScaleFloor` (0.90); past that the fitter restores
  the size and logs `wrapAccepted`. The block has already cleared the vertical
  fit by then, so the extra line is cosmetic while the size is the brief.
- **`minFontScale` is a taste floor, not a licence to overflow.** A final
  `contain:` pass shrinks past it (to `hardMinScale`, 0.55) when the block is
  still outside its container. Containment beats every size preference.

New per-layer knobs: `maxRightPx` / `maxLeftPx` (explicit container, wins over
the derived edges), `boxEdgeTolerance` (4), `lineScaleFloor` (0.90),
`hardMinScale` (0.55).

**Audit before rendering:** `python 01_work/scripts/check_containment.py {LANG}
WLENABLE`. Fit records now carry `newRight` / `maxRight` / `enRight`. The
invariant is `newRight <= maxRight` everywhere; and `maxRight` should sit well
*above* `enRight` — if the two are equal on nearly every layer the container has
collapsed onto the EN ink, meaning `boxTextPos` was misread, and the checker
fails on that too. It is a pre-flight gate, **not** a substitute for looking at a
frame: the report cannot know where the card art actually is.

**Sequencing consequence.** IT/DE/RU were already localized, so the old fitting
was baked into their `.aep`s. They were parked as `{LANG}_prebound.aep.bak` in
the aep folder, which makes `render_all_enable.sh` skip them ("SKIP - not
localized yet") rather than spend ~7.5 h rendering known-bad output. They must be
**re-localized** before rendering. ES/FR/NL carry the same defect and are
delivered-quality only in the black-tail sense; re-doing all six is the
consistent end state, but that is Thomas's call.

## Fitting: the wrap fix (Thomas's feedback, 2026-08-20)

The first ES render came back with three complaints, all one root cause:
a paragraph read as two, text touched the bottom of its box, and blocks were
not vertically centred.

**Cause.** AE wraps box text to the box width, so a translated line only a few
pixels too wide silently spills ONE WORD onto a line of its own —
"Desarrolla habilidades prácticas / en situaciones reales" became
"Desarrolla habilidades / prácticas / en situaciones reales". The extra line
pushes the block past its container and destroys the vertical centring. Nothing
in the fitter could see it: rendered width equals the box width either way.

**Fix** (`ae_localize.jsx`). Measure the same text in a box far too wide to wrap
(`authoredHeight()`); if the real box is taller, it wrapped. Then repair in the
order the brief demands — widen the box first (`lineWiden`, bounded by the right
margin and `lineWidenFactor`, default 1.35), and only scale down (`lineScale`)
once there is no width left. The `regrow` bisection also refuses any size that
would re-introduce a wrap.

**Result on ES**: 38 layers were wrapping, **all 38 fixed by widening**, only 2
needed any shrink at all, `STILL-WRAPS: 0`. `recenterY` went from 18 layers to
53 — blocks are now the height they were authored to be, so centring has
something to centre. Judge this on a frame, never on the report.

## Top-left titles come from the totem menu

`00_source/translations_wolf_totem/AMF_services_totem_translations.xlsx`
(sheet `WOLF - Service Totem Menu`) is the naming authority for the header in
the top left of each video — the pillar word plus the service name. Verify with:

```bash
python 01_work/scripts/check_totem_headers.py
```

**ES matches the totem on all five headers**, so ES needed no header override.
Two mismatches remain, both outside ES, and the totem wording wins on both:

| lang | tool | copy deck | totem (authoritative) |
|---|---|---|---|
| FR | Physical & Online Training | FORMATIONS EN PRÉSENTIEL ET EN LIGNE | Formation en présentiel & en ligne |
| IT | Lubriscan Oil Analysis | L'ANALISI DELL'OLIO LUBRISCAN | Analisi dell'olio Lubriscan |

Two normalisation traps are already handled and should not be re-chased: the
totem cells contain non-breaking spaces, and the art line-breaks inside
hyphenated compounds (`LUBRISCAN-
OLIEANALYSE` is the same string as
`Lubriscan-olieanalyse`). Both produced false mismatches at first.

## Footage: no _WINFIX needed (unlike CONNECT)

154 of 314 footage items do not resolve, but that number is a red herring: they
still point at the designer's own machine
(`C:/Users/kayleevermeiren/Library/CloudStorage/Dropbox-...`) and they belong to
the totem NAVIGATION comps (HOME menus, language buttons, the CONNECT and 2024
projects nested under `Imported comps`) — none of which we render.

`ae_probe_deliverable_footage.jsx` walks the layer tree of each of the **31
deliverable comps** instead, and finds only **3 distinct missing items
(`C1_Technical support.ai`, `C2_Oil analysis.ai`, `C4_Co-visits.ai`), every one
of them on a DISABLED layer**. Disabled layers do not render, so the
deliverables are clean and ENABLE needs no `_WINFIX` master. Judge this by that
per-comp walk, never by the project-wide missing count.

Because a few unresolved items remain in the project, `render_enable.sh` passes
`-continueOnMissingFootage`; `verify_renders_enable.sh` plus the EN|ES QC pairs
are what actually prove the frames are right.

## Fonts are a brand rule, and unchecked fonts cost a full pass

`Titillium-Bold` was used by Technical Services_3 but never installed
machine-wide, so AE substituted a **serif** face — and the fit report still
said `missingFonts: 0`. Two hours of localize+render were wasted before a QC
frame showed it. `install_fonts_admin.ps1` now also installs the Titillium OTFs
(registered as `(OpenType)`, not `(TrueType)`, or the engine ignores them).

**`check_fonts.py {LANG} WLENABLE` now runs first in `run_language_enable.sh`**
and aborts the language if any face is missing. Never skip it.

**RU = Open Sans** (Thomas, 2026-08-20: "All Wolf product & services are").
`build_jobs.py` maps Titillium→`OpenSans-*` for RU. Open Sans is **not on this
machine**, so RU is blocked: `check_fonts.py RU` reports 4 missing faces
(SemiBold 42 runs, Light 11, Regular 7, Bold 1). Needed:
`fonts/OpenSans/OpenSans-{Light,Regular,SemiBold,Bold,ExtraBold}.ttf`, then run
the admin installer and restart AE. NB the delivered **CONNECT** RU videos were
rendered with Noto Sans, before this rule existed.

## Two client-copy typos worth flagging to Thomas

Both defeated automatic alignment (the unit came back UNPLACED) and the Spanish
was taken from the section block instead:

- `P&O Training_4` EN: "Train your key people to transfer knowledge **internall**."
- `PTA_5` benefit EN: "Learn anywhere, **antime**, on any device"

Also `Technical Services_1` ES has a missing space: "devoluciones,disputas de
garantía". Left as the client wrote it — flag rather than silently fix.

## Blocker (RESOLVED): After Effects would not launch

Two consecutive launches (21:44, 21:56) sat for 7–8 minutes each with **no window
of any kind** (verified by `EnumWindows` over the AfterFX pid, not just
`MainWindowTitle`), 19 threads, ~1.7 s CPU total, `Responding=True`. No UXP log
has been written since 19:57 — AE is blocked *before* it creates any UI.

Context: AE was hard-killed at ~19:58 (the halted nav-header test) and
`Adobe Crash Processor` was still resident; killing it and relaunching did not
help. Prefs were deliberately NOT reset — the custom output-module template
`H.264 - Match Render Settings - 15 Mbps` lives there and losing it would break
rendering.

**Resolved** by killing the leftover `Adobe Crash Processor` AND the hung
AfterFX, then launching AE bare and waiting for a real window before sending any
script. AE came up in ~2 min with 20 s of CPU (a hung one sits at <2 s and
creates no window at all — that is the tell). Prefs were never reset: the custom
output-module template `H.264 - Match Render Settings - 15 Mbps` lives there.

## New tooling

- `wl_enable_tools.sh` — the expected-set table (single source of truth).
- `verify_renders_enable.sh {LANG}` — brightness sweep over the **expected** 31,
  MISSING counts as failure, prints `checked N of 31 expected`. Never run it
  through a pipe you then test.
- `render_enable.sh {LANG} [PAR=2]`, `qc_frames_enable.sh {LANG} [TOOL]`.
- `build_translation_master_enable.py`, `dbx_install.sh`, `dbx_install_file.sh`.
- `check_totem_headers.py {LANG}` — header wording vs the totem menu.
- `author_es_enable.py` — the ES emphasis decisions. It records only WHICH
  phrases are bold; the Spanish text is read back from the PENDING report and
  the assembled `seg` must rebuild it character for character, so a mistyped
  phrase is a hard error instead of a mangled line.
- `ae_probe_missing.jsx` / `make_winfix_map.py` — footage diagnosis (why an item
  is unresolved: wrong path vs >260 chars).
- `ae_probe_deliverable_footage.jsx` — the check that actually matters: missing
  footage reachable from the 31 deliverable comps.
- `ae_close_project.jsx` — close a dirty project WITHOUT saving before the next
  `app.open()`, so no "Save changes?" modal appears. A modal silently blocks all
  further scripting and the only recovery is killing AE.
- `check_fonts.py {LANG} {FAM}` — asserts every face the job needs is registered
  in HKLM, resolving through the RU font map first.
- `ae_start.sh [tries]` — launch AE and PROVE it started. After a force-kill the
  next launch often wedges before creating any window (~2 s CPU, 19 threads, no
  window, "Responding" still true); killing the surviving
  `Adobe Crash Processor` and relaunching clears it. Has fixed it every time.
- `author_enable.py {LANG}` — the other five languages. The emphasis STRUCTURE
  (style letters, which span is emphasised, how many) is language-independent
  and comes from `author_es_enable.py`; this file supplies only the phrases, so
  a miscounted emphasis pattern is a hard error rather than a silent mismatch.
- `pending_targets.py {LANG}` — compact per-language authoring input (~90 blocks
  instead of the 850-line worksheet).
- `run_language_enable.sh {LANG} [PAR]` — fonts → jobs → seams → localize →
  render → verify → re-queue, up to 4 rounds. `SKIP_LOCALIZE=1` resumes.
- `run_all_enable.sh LANG...` — chains languages, holding ONE purge watchdog
  open for the whole batch. One language at a time: a third AE-family process
  beside two aerenders reliably produces failures.

## Render throughput, measured

~4.5 min per comp wall-clock at PAR=2 on these 2160×3840 comps (the light
benefit/outro comps mislead — the video-heavy ones dominate). So **~2.3 h render
+ ~35 min localize ≈ 3 h per language**, and roughly 15–18 h for all six.

## Delivery (when it gets there)

Frame.io `{LANG}/WOLF service/ENABLE/{tool}` — mirroring CONNECT, with the tool
folders as bare names (`Co-Visits`, `Lubriscan Oil Analysis`,
`Technical Services Inbox`, `Physical+Online Training`,
`Product Training Academy`). `upload_wl.py` needs an ENABLE variant; keep its
dry-run-by-default behaviour, which is what caught the wrong folder name last time.

## Disk

Thomas chose "proceed piecewise and accept tight disk". After the ENABLE package
landed, **C: has ~15 GB free**. CLAUDE.md's measured threshold is that ~40 GB ran
31/31 clean while ~12 GB failed ~40 % of comps with Error 6662. Expect a high
re-queue rate, keep the purge watchdog running for every batch, and revisit
freeing space (CONNECT's 19 GB of footage is the obvious candidate — it is
delivered and re-downloadable) before starting the six-language run.


## BLOCKER 2026-08-20 04:20 — After Effects will not launch at all

ES finished and verified clean (31/31). FR then aborted because **AE stopped
starting entirely**: 8+ consecutive launches wedge with no window, ~2 s CPU,
"Responding" true. `ae_start.sh`'s kill-and-retry, which had fixed this twice
before, now fails 3/3 every time.

Diagnosis so far (all ruled OUT):
- not RAM (18 GB free), not disk (14 GB free), not network (Adobe IMS reachable)
- not the Adobe service stack — killed and let it respawn, no change
- not AE's dialog prefs / cache / workspaces — moved aside (backup in
  `%APPDATA%\Adobe\After Effects.3_backup_0405`), no change
- **`Plugin Loading.log` has not been written since 03:08**, so the recent
  launches hang BEFORE plugin initialisation — i.e. in the early Adobe
  services/licensing handshake, not in a plugin.

The one anomaly that persists and cannot be cleared programmatically: an
**orphaned elevated `consent.exe` (pid 9540)** — a UAC prompt from an attempt to
run `install_fonts_admin.ps1`. It survives its requester being killed and
`Stop-Process` returns "Access is denied" (Windows UIPI blocks a non-elevated
process from touching it). Adobe Desktop Service consulting a pending elevated
operation would explain a pre-plugin hang, and the timeline fits: every launch
before that prompt appeared eventually succeeded; none since has.

**What a human needs to do (either):**
1. Dismiss the UAC prompt on screen — clicking **Yes** also installs Open Sans
   and unblocks RU in the same move; or
2. Reboot, which clears the orphaned `consent.exe`.

**Resume afterwards with one command** (ES is already done, so it is skipped):

```bash
bash 01_work/scripts/run_all_enable.sh FR NL IT DE
```

and once Open Sans is installed (`python 01_work/scripts/check_fonts.py RU
WLENABLE` must exit 0):

```bash
bash 01_work/scripts/run_language_enable.sh RU 2
```
