# Round-2 CONNECT — visual verification, 2026-08-30

Two gates. The numeric sweep passed all 9 pass-3 comps (`failed 0`) while three
of them carried defects Thomas found by eye. So this file records the SECOND
gate: every re-rendered comp looked at on a rendered frame, v2 | new, at native
resolution, at its own edit frame AND a settled frame.

Sheets: `01_work/qc/r2_verify/` and `01_work/qc/fix4v/CMP_*.png`.

## Pass 4 — Thomas's three notes (rendered 20:52–21:03, verify exit 0)

| comp | note | verified |
|---|---|---|
| IT API Feed_2 | 3 lines, `CHIAVE API` clear of the box | 3 lines; block ends y1006 vs card top y1115; centres 1081/1079/1077 |
| RU TecDoc_1 | revert to v2, smaller so it clears the checkbox | v2's 8-line break pattern at 119.6 pt (was 130); ends y1747 vs circle top y1843 |
| RU TecDoc_4 | split the pill line in 2 | 2 lines inside the pill; centred on the magnifier to within 1 px |

Side effect worth knowing: restoring RU TecDoc_1 from the frozen aep also fixed
`ДAННЫЕ,` (Latin A). The bold run was still pinned to char 32 after hard breaks
had shifted the text under it — see the run-displacement rule in CLAUDE.md.

## Pass 3 — the other six, checked here for the first time

| comp | edit | verified |
|---|---|---|
| IT TecDoc_3 | headline re-broken | 4 lines -> 3; no longer clipped by the photo card |
| IT Range Analyzer_1 | bullet 3 copy + runs | 3 lines -> 2; bold run matches bullets 1-2 |
| RU Range Analyzer_3 | chart title + box widen | one line, ends ~30 px inside the card |
| NL Market Analyzer_1 | headline copy | 3 lines, inside the card |
| NL Reco Tool_2 | shift | `SECONDEN` no longer overprints `HET JUISTE PRODUCT` |
| FR Range Analyzer_4 | caps | matches `MEILLEURE COUVERTURE` below it |

## Not defects (do not re-open)

- RU/FR Range Analyzer country + manufacturer labels are English. Flattened
  Illustrator artwork in all six delivered languages — answer owed to Wolf, see
  `01_work/RU_FR_NL_CONNECT_R2_EDITS.md`.

## Push status

NOT PUSHED. `/goal` says do not push; the earlier instruction says push the
updated ones. Held pending Thomas.
Staged: 46-file manifest `01_work/push_scope_0830.txt`, pre-push status baseline
`01_work/frameio/status_connect_prepush_0830.json` (45 Needs Review, 1 Approved =
NL Market Analyzer_4).
