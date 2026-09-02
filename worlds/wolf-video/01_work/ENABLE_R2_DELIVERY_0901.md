# WL ENABLE round 2 — delivered 2026-09-01

**49 of the 51 Needs Review comps pushed as new versions. 0 approved files touched.**

Pushed at 01:12–01:30 CEST (= 2026-08-31T23:12–23:28Z, which matters for the
audit — see below). Logs: `01_work/frameio/{dry,push,verify,audit}_0901.log`.

## What went up

| | ES | FR | NL | IT | DE | RU | total |
|---|---|---|---|---|---|---|---|
| pushed | 2 | 15 | 17 | 7 | 7 | 1 | **49** |

Lists: `01_work/scope/push_enable_{LANG}.txt`, derived from the round's own
render manifest (`01_work/r2_scope_{LANG}.txt`) with `.mp4` appended and every
name asserted against a file on disk before the push.

48 were appended to an existing stack via `PATCH /files/{id}/move`; RU `PTA_2`
was the one file not yet stacked, so it took the `POST .../version_stacks`
create path. Zero create-new-file actions — a duplicate beside the delivered
file is what that would have looked like.

## Not pushed, deliberately

- **FR `P&O Training_5`** and **RU `Technical Services_3`** — their only notes are
  icon-centring geometry, which needs the measured alignment pass, so they were
  never re-rendered. Pushing them would put a byte-identical cut on top of the
  delivered one and cost a re-approval for nothing.
- The **135 Approved** comps. Untouched, unrendered, unpushed.

## Verification

| gate | result |
|---|---|
| words (`check_words_r2.py`) | 54 edits, **0 rebreak losses** — round 1's dominant complaint class is mechanically gone |
| numeric (`verify_enable_edited.sh`) | 49/49 present, newer than the aep, non-black; ok-line count asserted |
| upload (`verify_versions_enable.py`) | **49 verified, 0 failed**, 178 comments preserved on superseded versions |
| approval (`audit_push_vs_status.py`) | **0 approved files received a new version** |

The approval audit was cross-checked a second way, against the round-3 HEAD
status sweep: all 49 pushed files read `Needs Review` there. Two independent
keys, same answer.

## Known residual defect in what shipped

**ES `P&O Training_2`** — *"que combinan conocimientos técnicos"* still crosses
the card's right edge by **12 px**:

```
line y1314-1390   x 642..1927   card right = 1915   OVERHANGS RIGHT by 12px
```

Julissa asked to "go back to the previous version and reduce font size 1 to 2
points to ensure it fits in the box and tecnicos doesn't come off of it". The
line-break restore landed and the stranded-`técnicos` break is gone; the size
reduction is roughly 1 pt short of clearing the edge. Shipped knowingly, at
Thomas's instruction to deliver now and let Wolf review manually.

**ES `P&O Training_4`** is unresolved rather than passed: the card edge is not
detectable on its frames at f82/f193 (the art sits over a bright, busy photo),
so `measure_card_fit.py` refuses to call it either way. Judge on a native crop.

## Gate 3 is incomplete

The visual gate was **started, not finished** — the push was brought forward.
All 79 delivered-v2 | new pairs are built and browsable
(`01_work/qc/r2_visual/{LANG}/index.md`, one image per comment at that
comment's own timestamp), but only ES and part of DE were actually reviewed.
Confirmed good so far: DE `PTA_3` (the 4 dictated line breaks land exactly, and
the delivered cut's dropped `technischen Inhalten aktualisiert.` is restored),
DE `PTA_2` f78, ES `P&O Training_4` headline split.

**The remaining ~64 pairs are unreviewed by us.** Wolf is reviewing manually,
so this is a known and accepted gap, not a silent one.

## Tooling added this round

- `01_work/scripts/qc_pairs_r2.py` — builds the delivered-v2 | new pairs.
  `qc_at_comments.py` could not: it is hardwired to CONNECT's filename prefix
  and output folder, so pointed at ENABLE it resolves nothing and reports every
  file unavailable.
- `01_work/scripts/measure_card_fit.py` — measures text-vs-card containment **on
  the rendered frame**. Nothing else here can: the fit report is AE geometry and
  has twice said "within bounds" on visibly clipped text, and the brightness
  sweep only sees black. It refuses to pass when it cannot locate the card edge.
- `01_work/scripts/verify_enable_edited.sh` — the scoped ENABLE numeric gate
  (`verify_edited.sh` is CONNECT-only; `verify_renders_enable.sh` would condemn
  the 135 untouched comps as stale).
- `audit_push_vs_status.py` now takes `--prior` and `--since` instead of a
  hardcoded 2026-08-27 baseline and push date.

## Two traps hit tonight, both fixed in the tools

1. **The audit compared against a two-round-old baseline.** `status_enable_0827.json`
   was hardcoded. Now `--prior`, and the run prints which baseline it used.
2. **`--push-date` in LOCAL time reported "0 files pushed"** on a push that had
   just moved 49 files. Frame.io `created_at` is UTC and this machine is CEST, so
   a 01:12 local push is the *previous* UTC day. Use `--since <ISO UTC>`; a run
   straddling local midnight spans two UTC dates and no single date can express it.

## Still open

- The measured alignment pass (FR `P&O Training_5`, RU `Technical Services_3`,
  plus the alignment halves of the ES/IT/NL notes).
- Finish gate 3 on the ~64 unreviewed pairs.
- `aep_save_manifest.json` still holds 12 WLCONNECT entries and **zero ENABLE**.
- Decisions never put to Thomas: the NL `Technical Services_4` shared-precomp
  cascade (would touch an Approved file — NOT done, so that comp's delivered mp4
  no longer matches its project), the "1–2 pt smaller font" rule scoped only to
  the comps it was written on, and the `P&O Training_4` headline split not
  extended to NL.
