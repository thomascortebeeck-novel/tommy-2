# IT CONNECT — round-2 feedback pass

12 comments, 10 comps, all `Needs Review`. Mode: **feedback** — the delivered
`IT_WL_AMF_2026_360 Tree_Connect pillar.aep` is edited surgically. No
`build_jobs.py`, no `run_localize.py`.

Baselines fetched (Frame.io, not local renders — four of IT's 31 local MP4s are
already older than the IT aep, so local is not evidence of what shipped):

- `00_source/delivered_reference/CONNECT_v2/IT/` — the head, what she commented on
- `00_source/delivered_reference/CONNECT_v1/IT/` — the older stack member
- pairs at each comment's own frame in `01_work/qc/IT_R2/pair_*.png`
  (left = V1, right = V2)

## One defect explains seven of the twelve

The 2026-08-26 re-localize narrowed the headline boxes across IT. Two-layer
headlines that used to break as *(wide line) / (wide line)* now over-wrap, so the
upper layer grows an extra line **downward into the layer beneath it** — and
because both layers are absolutely positioned, they print on top of each other.

It is the same defect ES hit on `API Feed_3` and DE on `TecDoc_3`, and the fix is
the same shape every time: widen the box back until the authored line structure
returns, re-centre (these are centre-justified, so a wider box grows rightward),
then even the pitch between the two layers. No size reduction — the boxes, not
the type, are what shrank.

Confirmed on the frames:

| comp | what V2 renders | what it should be |
|---|---|---|
| API Feed_2 @146 | `ACCESSO AL / DATABASE` printing **through** `CONCESSO / ATTRAVERSO / CHIAVE API` | `ACCESSO AL DATABASE` / `CONCESSO ATTRAVERSO` / `CHIAVE API` (her words) |
| Reco Tool_3 @145 | `PER` stranded on line 3, overlapping the cyan line | 2 navy lines + 1 cyan, as V1 |
| TecDoc_3 @188 | 4 lines, last one on the image card | `VANTAGGI DERIVANTI` / `DALL'UTILIZZO` / `DEGLI STESSI DATI` |
| TecDoc_5 @170 | headline smaller, and a gap between `CONTINUAMENTE` and `TRAMITE` | bigger, the two blocks closed up |

## The rest

| comp | @f | ask | note |
|---|---|---|---|
| API Feed_4 | 54 | headline back to V1 | "The rest is good" — headline only |
| Market Analyzer_4 | 89 | box text `Individuazione delle…` back to V1 size | V1 is 4 lines and clearly larger; V2 wording differs (deck change) and stays |
| Range Analyzer_1 | 226 | last bullet → `Individua i nuovi veicoli per cui fare scorta di prodotti` | pure copy replacement |
| Range Analyzer_2 | 147 | legend under the graph + the text below it back to V1 | |
| Range Analyzer_4 | 127 | `MENO CODICI ARTICOLO` capitalised, drop `(SKU`, the `A` of `COPERTURA` is cut off | the cut-off `A` is the container-edge bug |
| Reco Tool_4 | 216 | all USPs bigger; bullet 2 → `AUmenta la fiducia` / `dei clienti` | her capitalisation of "AUmenta" is a typo — use `Aumenta` |
| TecDoc_5 | 170 | box text bigger, 3 lines as before (4 if it looks better) but inside the box | |
| TecDoc_5 | 326 | bigger again, and `in base ai codici articolo` moved up next to `disponibili` | |

## Two typos in the REVIEWER's own instructions — take the structure, not the spelling

Both were checked against the client's copy deck (`translations_master.json`)
rather than corrected on instinct:

| she wrote | deck says | verdict |
|---|---|---|
| `Reco Tool_4 @216` → `AUmenta la fiducia` | `Aumenta la fiducia dei clienti e` | caps slip — ship **`Aumenta`** |
| `TecDoc_3 @188` → `VANAGGI DERIVANTI` | `VANTAGGI\nDERIVANTI DALL'UTILIZZO\n…` | missing T — ship **`VANTAGGI`** |

`VANAGGI` is not a word in Italian; `VANTAGGI` ("advantages") is, and it is what
the client's own deck carries. Copying her instruction verbatim would put a
visible misspelling in a delivered video, so the rule for this pass is: **her
LINE STRUCTURE is authoritative, the deck's SPELLING is authoritative.**

Note also that `Reco Tool_4`'s deck line ends `…dei clienti e` — a trailing
conjunction. That is the same dropped-trailing-word pattern found on DE
`Reco Tool_4`, so check whether the rendered layer is missing it before
re-breaking the line.

Her requested break for `TecDoc_3` (`VANTAGGI DERIVANTI` / `DALL'UTILIZZO` /
`DEGLI STESSI DATI`) differs from the deck's own (`VANTAGGI` / `DERIVANTI
DALL'UTILIZZO` / `DEGLI STESSI DATI`). Hers wins — the deck's breaks were
chosen for EN line widths, and she is looking at the rendered Italian.

## Watch for

- **The totem header fix must NOT be reverted.** V1 says `CONNECT / TECDOC`,
  V2 says `CONNETTERE / TECDOC`. V2 is correct — it is the header fix delivered
  on 08-27. "Change it back to V1" means the body copy, never the header.
- **Copy changes between V1 and V2 are the client's own deck edits** (`lacune` →
  `carenze`, `Classifica del prodotto` → `Rilevanza dei prodotti`). Restore V1's
  SIZE and LINE STRUCTURE, never V1's wording.
- V1's font sizes are not recoverable from the project — the 08-26 re-localize
  overwrote them. They have to be measured off the V1 frames and applied to the
  current layers.

## Measured V1/V2 ratios

`python 01_work/scripts/size_ratio_v1_v2.py IT "<comp>" <frame> <y0> <y1> [x0 x1]`
finds the text ink rows in the same band of both cuts and reports line count and
line pitch. **Pitch is the ratio to trust** — it is the leading, which scales
exactly with font size, whereas line HEIGHT depends on which glyphs happen to
carry ascenders or descenders (on `Market Analyzer_4` the two agree, 1.254 vs
1.283; on `Reco Tool_3` they disagree wildly, 0.949 vs 0.615, because the
overlapping lines merge into one detected row).

Keep the x window off the frame's dark left gradient or every row reads as ink
and the whole band comes back as a single 609 px "line".

| comp | @f | V1 pitch | V2 pitch | verdict |
|---|---|---|---|---|
| Market Analyzer_4 | 89 | 79 | 63 | **size**: apply ×1.25, expect 4 lines as V1 |
| TecDoc_5 | 170 | 119 | 109 | **size**: apply ×1.09, then close the block gap |
| API Feed_2 | 146 | 151 | 154 | **not size** — V2 is the same size, it has an extra line |
| Reco Tool_3 | 145 | 148 | 156 | **not size** — same |
| API Feed_4 | 54 | 127 | 151 | **size, DOWNWARD**: apply ×0.835 — see below |

So three of the five "change it back" notes are about size and two are not.
`API Feed_2` and `Reco Tool_3` measure the same in both cuts (151 vs 154, 148 vs
156): those are the over-wrap defect — same type, one line too many, printing
through the layer below — and widening the box fixes them with no resize.

**`API Feed_4` was mis-read on the first pass.** The measurement was right
(V2 pitch 151 against V1's 127) but the conclusion drawn from it — "not size" —
was backwards. V2's headline is 19 % LARGER, and that is precisely the defect:
the fourth line `ACQUISTI` no longer clears the image card and renders on top of
the photograph. "Change it back to V1" here means shrink, not grow. Confirmed on
the paired frame, not inferred: `01_work/qc/IT_R2/pair_API Feed_4_f54.png`.
Apply **×0.835** (V1 within-headline pitch 126.5 vs V2 151.5) and re-check that
line 4's bottom clears the card's top edge.

The general lesson for this pass: *"restore the previous version" does not imply
"make it bigger."* Three of the four size notes across IT and RU grow the type
and this one shrinks it. Measure the direction; never assume it.

### `Range Analyzer_2` @147 — drive this one by LINE COUNT, not by a ratio

The paired crop (`01_work/qc/_r2m/ra2_pair.png`) shows both blocks failing the
same way as everything else in round 2, but harder:

- the first legend entry wraps to `Copertura principale dei / prodotti`, and the
  SECOND entry's first line prints straight through that `prodotti`;
- the paragraph runs to three lines with `copertura` stranded alone on line 2.

Pixel ratios are unreliable here precisely BECAUSE of the collision: the merged
lines come back as single tall bands, so cap height says ×0.60 and pitch says
×0.75 for the same block. Neither is trustworthy.

So do not hard-code a ratio. **The note has an exact structural target** — V1
puts each legend entry on ONE line and the paragraph on TWO — so use the
line-count shrink loop from `fix_de_percomp_r2c.jsx` (`lineModel` / `linesNow`)
and stop as soon as the target count is reached. That converges on the largest
size that satisfies the note, which is also Thomas's standing preference.
Expect it to land near ×0.78; treat anything below ×0.70 as a signal that the
box, not the type, is what shrank.

Keep V2's wording: `ottimale` → `principale` is the client's own deck edit.

`TecDoc_5 @170` also needs the gap closed: V1's pitches are `[112, 193, 119]`
and V2's `[102, 164, 109]` — both carry a ~60-80 px hole between
`CONTINUAMENTE` and `TRAMITE`. She is asking for something V1 did not have
either, so match the within-block pitch across all four lines rather than
copying V1.
