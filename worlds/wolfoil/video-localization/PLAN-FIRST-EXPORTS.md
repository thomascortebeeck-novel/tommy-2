# First exports — Wolf Oil, Monday 10 Aug 2026

Agreed on the call of Thu 7 Aug: Wolf Oil send finalized EN masters and all six
translations, we return a first set for assessment before bulk localization.
The rules being applied are in `LOCALIZATION-RULES.md`.

## What the set contains

**126 videos: 21 compositions × 6 languages** (NL FR ES IT DE RU), each with its
`.aep` alongside, named per R1 — the EN master's name with the language token
swapped and nothing else changed.

```
EN_CH_E-PULSE MULTI E-ATF FLUID_12.mp4  ->  NL_CH_E-PULSE MULTI E-ATF FLUID_12.mp4
```

| product | frames |
|---|---|
| E-PULSE LC COOLANT · E-PULSE MULTI E-ATF FLUID | 12 |
| PRO RACING ESTER 0W-40 MS · 10W-60 FS | 6 |
| Wolf Connect pillar — API Feed, Market Analyzer | 3 |

Delivered as `delivery/<LANG>/<product>/`, one folder per language, so each
reviewer sees only their own.

## Why 21 and not 96

The projects contain 96 compositions that carry text and can render today, but
**only 21 of them are videos.** The rest are the building blocks the masters
leave unparented: the section templates (`_KEY BENEFITS`, `_PURPOSE`), the
floating product names (`ANTIFREEZE G12+ LL`), the navigation buttons
(`Button_Language_DE`), and per-frame sub-comps such as `..._4_title` sitting
beside the real `..._4`. Each would render a 20-second clip of a single word.

The test we apply is Wolf Oil's own naming: a delivered video ends in its frame
number. Everything that test excludes is listed in
`delivery/_reports/not_delivered.csv` rather than silently dropped — please
confirm the reading, since it is worth about a third of the programme's render
time.

## The decision this set is designed to surface

R6 says: **do not reduce font size for the first generation.** That is
implemented exactly — nothing is scaled down. Where a translation does not fit,
the pipeline reports it instead of quietly shrinking it.

`delivery/_reports/overflow.csv` lists all **322 cases**, worst first, grouped
so a repeated phrase reads as one decision:

| language | overflowing layers | worst |
|---|---|---|
| RU | 72 | 2.32× |
| FR | 60 | 2.05× |
| DE | 57 | 2.26× |
| ES | 54 | 2.18× |
| NL | 43 | 2.22× |
| IT | 36 | 2.17× |

The repeats matter more than the totals: `BELANGRIJKSTE VOORDELEN` appears on 6
screens, `КЛЮЧЕВЫЕ ПРЕИМУЩЕСТВА` on 6, `APLICACIÓN DEL PRODUCTO` on 4. Each is
one copy decision, not six.

So per phrase the choice is **shorter copy, or an approved size reduction**. The
mechanism for the second is still in place and is one constant
(`MIN_FIT_FACTOR`); the approved NL pilot used it at 0.54.

## One rule we extended, and why

R6a let a **one-line title** widen its text box rather than shrink. The first
exports showed that the real test is *"the designer's own line breaks are the
layout"* — one rendered line per segment the client wrote (R7).

The e-pulse purpose headline is three such lines, the middle one at 224 pt. In
Dutch that middle line becomes `ASSORTIMENT`, which at 224 pt is wider than the
box, so After Effects broke the word: `ASSORTIME / NT`. That is R4 ("avoid word
breaks"), reached in Dutch rather than German, and moving the word to the next
line cannot fix it because no line is wide enough. Widening the box puts it back
on one line at full size. A paragraph that wraps on its own is still never
widened.

This is also what removed 57 of the original 379 overflow cases.

## Known gaps in this set, and why

1. **Artwork — 197 of the in-scope compositions still cannot render.** After
   Effects fails these in 0.0 s with no message, so it is a hard limit rather
   than a quality question. Four files account for most of them:
   `Wolf_Background_splash_3005mm-200ppi.png`, `Champion toled left.png`,
   `Champion toled right.png`, `champion toled controllers.png`.
   **This is the single biggest lever on the delivery date.**
2. **COOLANT and Gear oil produce no frames.** Every frame composition in that
   project depends on missing artwork; only its shared building blocks render.
3. **11 frames referenced in the decks are absent from the masters** — almost
   all the new "WANT MORE? / Scan the QR code" end card, so the masters gained a
   closing frame after our copy was taken. Exact sheet/row list in
   `delivery/_reports/missing_frames_<LANG>.csv` and `EMAIL-MISSING-FRAMES.md`.
4. **Spanish placed nothing in the Coolant/Gear deck** and the Champion 360-tree
   deck matched nothing in any language. Under R8 those layers keep their
   English rather than being guessed.
5. **Copy that could not be placed** stays English — never invented. Per-language
   detail in `workbooks-client/_import_<LANG>.txt`.

## How it was produced

```
apply_all.py      text into all 30 project-languages, checked before rendering
                  1,398 layers placed, 0 missed, 0 font substitutions
verify_rules.py   R2 R3 R5 R6 + the LEADING and WORDCUT run-mapping invariants
run_batch.py      render -> encode -> cross-language QC, resumable
make_delivery.py  R1 names, one folder per language
```

The English round-trip — pushing the English copy back through the whole
pipeline and requiring the result to be pixel-identical to the master — passes
at 0.00 on every frame. It is the only check that catches a defect appearing in
all six languages equally, and it earned its keep this week.
