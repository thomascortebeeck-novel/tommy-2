# 2026-08-26 all-six CONNECT feedback render — state as of 04:25

## Where things are
- All six languages re-localized overnight in ONE AE session (`localize_all6_0826.log`,
  `ALL6-LOCALIZE-DONE fail=0`). Every report clean: pills grown, API Feed_3 bars
  equalized to 572px, counter-format `_expr` subs applied (DE/NL), zero errors.
- Post-localize hand fixes applied to the SAVED aeps and verified on rendered frames:
  - RT_2 pill key3 (hold-end boundary bug) bumped NL/DE/IT/ES; DE pill height 302→515
    for the two-line VIN word; RU key4 +98px (trailing word had no key).
  - RA_2 + RA_3 label/counter overlap: counters shifted right to labelR+45px, all
    languages except FR (fits). NB position units ≠ comp px: RA_2 parent scales ×0.285,
    RA_3 ×2.66. RA_3 was broken mid-process by slide-out-poisoned measurements and
    reverted + redone; final geometry frame-verified (DE RA_2/RA_3, ES RA_3).
- All hand fixes are reproducible on future re-localizes: `_pos` override (new
  mechanism in build_jobs.py + ae_localize.jsx), `keyHeightBumps` in `_pill`,
  hold-end + coverage-pass fixes in the jsx pill pass. The dead `maxRightPx` label
  caps were REMOVED from `_fit` (never worked on point text; superseded by `_pos`).

## Running now (started 04:18)
`render_all6_0826.sh` (bg task ba3vo4q3f, log `01_work/render_all6_0826.log`):
ES subset (8) → FR subset (11, incl TecDoc_1 caught by fit-diff) → RU subset (7),
then NL → DE → IT full 31. PAR=1 throughout. Verify-until-clean per language
(subset mode tolerates STALE outside the subset ONLY). Monitors armed:
chain milestones (bbra2trgc) + purge-watchdog keeper (b3oisy1r7).
ETA: subsets ~07:00, all six ~16:00-17:00.

## After the chain
1. Frame QC at reviewer timestamps (RA_2 f431, RA_3 f63-68, pills ES RT_2 f201 /
   FR MA_2 f566 / FR RT_2 f138, AF_3 f134/135 bars, DE Reco_1 highlight, outros,
   stacked headlines, ES TecDoc_5 f55).
2. Frame.io: build version-stack support into upload_wl.py (v4, cursor pagination),
   dry-run first, NO upload without Thomas's explicit OK.
3. Open items for Thomas: ES MA_3 "POR" pill, ES "Wolf→Champion USP 4", baked chart
   artwork (TIER/YEARS/TOTAL/OTHERS) stays with Wolf's motion designer.
