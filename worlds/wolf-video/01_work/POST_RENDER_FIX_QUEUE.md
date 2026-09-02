# Post-render fix queue — CONNECT (written 2026-08-27 07:50, updated 20:02)

Everything here needs AE, so it waits until `finish_connect.py` is done. Starting
AE beside `aerender` is what this machine punishes (2 AE-family processes ->
pagefile expansion -> disk to 0 -> both renders frozen), so: **one AE session at
the end, then re-render only the comps it touches.**

**STATUS 2026-08-27 20:02: `finish_connect.py` is done — 186/186 rendered,
`ALL LANGUAGES CLEAN`.** All 6 languages are uploaded to Frame.io as Frame.io
**version stacks** (new script `01_work/frameio/upload_versions.py` — the
delivered file is retained as the prior version, so its comment thread survives;
never use `upload_wl.py --replace`, which trashes it). See
`01_work/WL_CONNECT_PLAN.md` for the full delivery note. **Nothing below has
been fixed yet.** Start here next session — read this file plus
`RESIDUAL_TRIAGE_0827.md` before opening AE, since several items were already
satisfied by the 08-26 deck refresh and re-fixing them would be a regression.

## E. NEW — headline wraps to 2 lines and overlaps the subhead (IT + RU only)

Found during 08-27 triage, on the delivered (current) render — **not yet fixed,
not yet reported to Thomas.** `API Feed_2`'s cyan headline ("DATABASE ACCESS" in
EN — a 2-word title the layer is sized for as ONE line) wraps to two lines in IT
(`ACCESSO AL` / `DATABASE`) and RU (`ДОСТУП К БАЗЕ` / `ДАННЫХ`) only — ES/FR/DE/NL
all stay on one line. The second line prints directly on top of the dark subhead
text below it (IT: cyan "DATABASE" overlaps dark "CONCESSO"; RU: cyan "ДАННЫХ"
overlaps the digit "13" of the subhead). Confirmed animated, not a crossfade
artifact — sampled at 5 points through the reveal
(`01_work/qc/IT_chk/af2_40/55/75/95/130.png`, stacked in `af2_strip.png`) and
cross-language in `01_work/qc/IT_chk/cmp_all.png` (EN/ES/FR/DE/NL/RU; RU shows
the same overlap, IT strip is the `af2_*` set).
Fix: same family as `A` above — either shrink the headline enough to hold one
line, or widen its box/container so it doesn't wrap; verify by re-rendering and
looking at a frame, per the method note below. Not yet determined whether this
predates the 08-26 re-localize (the pre-08-26 local renders were overwritten,
and downloading the Frame.io originals needs permission not yet asked for).

## A. Mid-word / wrap fits (measured, ready)

A word wider than its box MUST break inside itself. Ratios from
`find_midword_breaks.jsx`; plans in `{LANG}_fit_plan.json`.

| lang | comp | layer | from | to | verdict |
|---|---|---|---|---|---|
| DE | API Feed_1 | L10 | 77.41 | 76.8 | apply alone (0.8%) |
| NL | API Feed_3 | L14 | 43.2 | 42.5 | apply alone (1.6%) |
| DE | API Feed_3 | L14 | 43.2 | 37.2 | **HOLD** — 14% on a LIST item |
| RU | Reco Tool_3 | L18 | 64.8 | 60.8 | **HOLD** — 6.1% on a LIST item |

The two HOLDs are not "unfinished", they are a rule: a >3% cut on one item of a
list makes it visibly smaller than its neighbours, and Thomas's standing
expectation is that sibling text on a frame is ONE size. Measure the siblings and
shrink the group together, or widen the box instead.

## B. Needs measurement first

- **DE TecDoc_1 L5** — renders `PRODUKTKATALOGISIERU / NG`. The reviewer wrote
  "make sure the G stays on the same line", so this is the literal ask.
- **DE Market Analyzer_4 L13** — `ERSCHLIESSBAREN MARKTPOTENTIAL` takes a 4th
  line; the note's whole point was to get it to 3.
- **IT TecDoc_3 L6** — CONFIRMED STILL BROKEN on the 06:55 re-render: the title
  shows 4 lines (`VANTAGGI / DERIVANTI / DALL'UTILIZZO / DEGLI STESSI DATI`) with
  the last against the card. L6 stores 2 authored lines; line 1 wraps. Make
  "DERIVANTI DALL'UTILIZZO" hold and it returns to 3.

## C. RU layout — re-verify on the NEW renders before touching anything

All four were judged on 08-25 PRE-re-localize files. IT already proved this
matters: `Market Analyzer_2`'s pill overflow ("cannot read Olio per ingranaggi")
is **GONE** on the re-render, so editing it would have been a pure regression.

- `API Feed_3` f152 — `РЕКОМЕНДУЕМЫЙ ПРОДУКТ` clipped by its blue box
  (this one was judged on a POST-re-localize render, so it is real).
- `Range Analyzer_4` f37/60/90/120 — two header texts printed over each other.
- `TecDoc_1` f242 — title 3 lines, reviewer asked for 2 and gave the split.
  Apply as space->`\r` swaps of EQUAL length so the styling runs keep offsets.
- `TecDoc_2` f168 — bottom paragraph hard against the card's lower edge.

## D. Still with Thomas

- NL header `MARKT-/ANALYSE`. Checked: NL rendered hyphenated BEFORE the
  re-localize too, so it is a typography choice, not a regression.
- IT `Market Analyzer_3` f74 — the whole comment is `"SEGMENTO"`, no drawing.
- IT `Range Analyzer_1` f226 — their quote has a doubled "i"; layer already reads
  correctly.
- RU art items (country names, pie-chart tiers) — baked artwork, Wolf's side.

## Method that caught the mistakes tonight, keep using it

1. Apply the edit. 2. RENDER the comp. 3. LOOK at the frame. 4. Only then call it
done. Steps 2-3 are what found the duplicated headlines (5 layers) and the
mid-word break; the project text, the fit report and the diff of what was applied
all looked perfect.
