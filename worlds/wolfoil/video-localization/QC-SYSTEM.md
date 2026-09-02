# QC system — how defects are caught BEFORE Wolf Oil sees them

Built 12 Aug after round-4 feedback. Goal: 3,000+ videos, zero of the known
defect classes shipping. The EN version is the machine-checked baseline at
every stage — the same principle as rule set v3, now enforced by code, not
by eyeballs.

## The three walls

A defective video has to get through three walls, each cheaper than the
next reviewer's time:

### Wall 1 — the apply gate (before any render; ~35 min for all languages)

`apply_all.py` applies every language and REFUSES to let the chain render
("N PROBLEM(S) — do not render until these are answered") when any check
fails. Checks, each born from a real client-visible defect:

| Check                | Defect class it kills                          | Where |
|----------------------|------------------------------------------------|-------|
| `font-substituted`   | wrong typeface (µ→Greek-Mu class, missing fonts) | `ae_apply_workbook.jsx` setFontSafe + fontLocation verify |
| `row-mismatch`       | translation not on EN's rows (1 row where EN wraps 2) | ROWWARN: headOne line counts + factor-normalised height < 60% of EN |
| `emphasis-lost`      | EN bolds a word, translation all-plain          | `make_apply.py` EN-runs vs built-runs |
| `overflow`           | text leaves its box                             | existing fit search |
| `missed`             | layer got no translation                        | existing |
| caps re-assert       | ALL-CAPS arriving as small-caps two-height mix  | paint() td3 pass |

Import-side rules prevent rather than detect: `match_master_rows` (row-level
EN punctuation head+tail mirror — kills translator bullets and joining
dashes), `safe_upper` (font-safe uppercase), bold survival (a literal-shaped
bold that does not survive translation transfers proportionally), reflow to
EN rows, meaning-anchored styling.

### Wall 2 — the render gate (per video, at render time)

`ae_render_comp.jsx` **refuses to render** any comp that still uses missing
footage after the proxy pass ("BLOCKED ... render refused") — placeholder
art can no longer ship silently. Layer-scoped `.ai` footage
("FP-cog/CH_icon-ev.ai") is proxied by importing the file as a comp and
retargeting layers to the true layer item, never by flattening.

### Wall 3 — the EN-comparison QC (after encode, before upload)

`qc_batch.py` compares every rendered video against the client-approved EN
master export (`packages/EN-masters/`, from the mother folder's 00_Export):

- OUTSIDE the text zones (zones = AE-measured text-layer bounds,
  `qc_zones/<comp>.json`, generator `ae_qc_zones.jsx`): frames must match
  the EN master within encode tolerance. Same animation, same icons, same
  artwork — a wrong icon or a stand-in that should not be there fails here.
- INSIDE the zones: difference is REQUIRED (proves the translation applied).
- Missing master or missing zones is itself a failure (`NO-MASTER` /
  `NO-ZONES`) — the QC net must have no holes it doesn't announce.

Verdicts land in `delivery/_reports/qc_en_diff.csv`; `--strict` makes the
chain stop before `frameio_upload`. Incremental state means it can run
repeatedly while a batch renders.

## Known accepted differences

- The three toled display graphics render transparent BY CLIENT RULE — their
  zones will diff vs EN masters that still contain them. Accepted, listed,
  never "fixed".
- EN masters lag designer revisions occasionally; a QC fail can mean "our
  source aep is newer than the approved master" — that is a finding to
  surface, not to suppress.

## The fit contract (round 5 — one rule for every text layer)

Priority order, enforced in `ae_apply_workbook.jsx` for EVERY layer:
1. **No invisible text, ever.** AE hides text three ways — box text clips
   whole rows below the box (and `sourceRectAtTime` reports only the
   visible part), point text slides out of mattes sideways, and words too
   wide for a box get broken. Each has its own detector: clipped-vs-
   unclipped variance (`unclippedBoxHeight`, box 8× tall), the EN-width
   rule for point text, `widestWordWidth` for word breaks.
2. **Same rows as the EN example.** Fewer rows → `forceRows` repair;
   more rows → shrink further (see 3).
3. **Shrink until 1+2 hold — fit OUTRANKS the size floor** (Thomas,
   12 Aug), down to an absolute legibility stop of 0.35.
4. **No wider than the EN span** (Thomas, 12 Aug evening: "when the
   text doesn't fit the box => shrink").  Text can overrun the artwork
   BEHIND it while every box rule passes — NL COOLANT_8's banner line
   ran off the red shape at full size because the layer is point text
   (no box), and the R6 floor (minF=1.00) turned the width detector
   into an OVERFLOW report instead of a shrink.  Now a rendered width
   past the EN master's width × 1.04 joins the below-floor rescue:
   point text always; box text while the block renders clear of the
   box edge (authored-break lines narrow with the factor there —
   soft-wrapped paragraphs pin the box edge and are exempt, as are
   R6a-widened titles, which exist to exceed the EN span on purpose).
5. **Anything that still fails is a BLOCKING counter** (`row-mismatch`,
   `box-clipped`, `shape-wide`, `font-substituted`) — visible defect,
   never silent.

Why defects kept appearing: one template must re-fit 3,216 hand-designed
layouts, AE has no "does it fit" primitive, and its measurement API
actively LIES in two places (clipped box text reports as fitting; broken
words report as fitting). Every defect class was a measurement blind spot;
the contract above closes each one with its own detector, and Wall 3
(pixel comparison vs EN masters) remains the catch-all for the unknown.

## Comp-level render gate (`gate_filter.py`)

The apply gate is project-language wide, but defects are comp-local.
Before any batch render, `gate_filter.py <jobs> <out> <report>` splits
jobs into CLEAN (render now) / HELD (comp carries a warn) / language-HELD
(a shared precomp is warned — embedding comps unknown at gate level).
Nothing warned ever enters a render queue; nothing clean waits for
triage of someone else's warn.

## Substituted-asset geometry (round 5)

The aep stores .ai layer items cropped to their art; re-sent client files
import canvas-sized. `ae_render_comp.jsx` re-anchors/rescales every
layer-scoped proxy onto measured art bounds (`icon_art_bounds.txt`,
rasters measured once) and prints GEOMWARN for any substitution it cannot
compensate — a substituted asset either lands exactly on the authored
rect or announces itself.

## Proactive discovery — the standing loop (built 12 Aug evening)

The three walls catch what they were taught to see; this loop is how NEW
silent issues get found by the AI before Wolf does:

1. **No unjudged video can ship.** `make_delivery.py` refuses any video
   whose `qc_en_diff.csv` verdict is not PASS — including UNJUDGED,
   NO-MASTER and NO-ZONES, so a hole in the QC net blocks exactly like a
   defect does (`--no-qc` is an announced, admin-only bypass).
2. **A watcher runs while batches render**: `qc_batch.py` loops
   incrementally (~10 min cadence) and each NEW `QCFAIL` is surfaced to
   the AI immediately — a deviating video is known minutes after ffmpeg
   writes it, not at delivery time.  Before any delivery, one full sweep
   (no `--since`) rebuilds the complete CSV.
3. **Every flagged video gets eyes**: `qc_review_frames.py` writes
   side-by-side EN/localized frame pairs (`delivery/_reports/review/`)
   and the AI reads them — the step that caught the icon gap and the RU
   half-sentence, now standing.  `--sample-pass N` also spot-checks
   passing videos, so the pixel gate itself is audited.  A flag that
   survives review is recorded in `delivery/_reports/qc_reviewed_ok.csv`
   (comp,lang,who,why) and only then ships — the gate is never loosened,
   individual verdicts are overridden with a written reason.
   Known benign flag class: translations wider than the EN-measured zone
   (e.g. a longer headline) deviate "outside" by construction; per-language
   zone derivation from the localized aeps is the systemic fix (planned).
4. **Confirmed findings become Wall-1 detectors the same day** (operating
   rule 2), so each discovery is caught pre-render forever after.

**Reviewer rubric — check EVERY text element, headings first.**  Wolf
reported on 13 Aug that IT `E-PULSE LC COOLANT_6` shipped with its purple
outlined heading still in English.  Four languages of that comp had been
cleared with reasons like "body complete 3 rows" — the reviewer read the
body and never looked at the title, while other reviewers flagged the same
heading in DE/ES.  A verdict must therefore state the heading explicitly
("heading translated: <text>"), and OK is not allowed when any on-screen
string is unaccounted for.  The mechanical backstop is the per-zone paint
audit (`scripts/audit_headings.py`), because reviewer attention is not a
gate.

`check_progress.ps1` section 4 shows the verdict tallies live.

## Operating rules

1. Never render past a gate PROBLEM; never upload past a QC fail.
2. Every new client-visible defect becomes a NEW named gate check the same
   day — the gate only grows.
3. A killed chain is cheaper than a wrong batch (proven four times).
4. When communicating with Wolf about missing assets, always name the
   affected videos (per Thomas, 12 Aug).
5. Batch renders go through `gate_filter.py` — comp-level, not
   project-level, so one warned comp neither ships nor blocks its
   90 clean neighbours.
