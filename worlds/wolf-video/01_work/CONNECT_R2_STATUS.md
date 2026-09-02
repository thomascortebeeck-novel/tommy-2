# WL CONNECT round 2 — status

Overnight of 2026-08-29/30. **Nothing has been pushed to Frame.io.**

Scope: the 106 comments Julissa and Toni left on 2026-08-28/29, joined to each
file's review status. Canonical list: `01_work/connect_round2_worklist.json`.
Edits are specified as data in `01_work/r2_edits_spec.json`, one entry per
comment, each carrying the comment verbatim and the reason for the edit.

## Where each language stands

| lang | comments | edits applied | rendered | verified |
|---|---|---|---|---|
| ES | 7 | all | yes | frames checked |
| DE | 48 + 8 follow-up fixes | all | 8/8 fix comps | `verify_edited.sh DE` exit 0 |
| IT | 12 | 9 of 12 | 7/7 | `verify_edited.sh IT` exit 0 |
| RU | 17 | 7 of 13 entries | 1/4, 3 re-rendering | pending |
| FR | 10 actionable | 5 of 10 | 4 queued | pending |
| NL | 8 actionable | 6 of 8 | 4 queued | pending |

Every remaining edit is now SPECIFIED — 13 of the 14 open items were worked out
from the probe and the delivered frames during the renders. Only one is still
genuinely open, and it needs a decision rather than more work (below).

## The one thing that needs Thomas

**RU `Range Analyzer_3` @216 — the 15 country names cannot be translated as
asked.** They are not text. Inside
`WL_Range Analyzer_Infographic_Parc Coverage Summary` the layer is `TEXT_Brands`
with no text property at all, sitting beside `LINE GREY Outlines` and
`Grey tips Outlines` — Illustrator art, despite the name. A grep of the whole
7,105-line probe for `GERMANY` / `GREAT BRITAIN` / `NETHERLANDS` returns zero
hits in any language, which is also why they are English everywhere: nothing
ever localized them because there was nothing to localize.

Options, cheapest first: tell Wolf the labels are baked artwork; rebuild 15 text
layers for RU only, as the comment literally asks; or rebuild for all six so the
chart is not inconsistent between languages. Not started.

## Decisions already taken, for the record

- **Three comments sit on APPROVED files** — NL `Market Analyzer_4` @132 and
  @286, FR `Market Analyzer_5` @28. Untouched, per the standing rule. Worth
  knowing the reviewer left actionable notes on files she also approved.
- **FR `Market Analyzer_4` @97 is a question to Julissa**, not an instruction.
  No edit.
- **Two typos in the reviewer's own instructions**, both checked against the
  client's deck: `VANAGGI` → **VANTAGGI**, `AUmenta` → **Aumenta**. Her line
  structure is authoritative, the deck's spelling is.
- **FR `Market Analyzer_3` @180 needs no edit** — it duplicates the @25 note.
  Measured at f180 the pill label is 3.5px off centre, i.e. correct; only
  SEGMENT (@25) is misplaced.
- **RU pill text is bolded but NOT enlarged.** Her measured V1 size is x1.26,
  but she also requires it not to overlap the cyan shape, whose `Rect Size` is
  keyframed and cannot simply grow. Applying the increase blind would break the
  constraint she set. Needs the DE `Reco Tool_2` treatment — keyframe dump plus
  frame-measured constants — or a decision that the pill cannot hold V1's size.

## What the frames caught that the gates did not

DE's pass reported 48/48 applied and every numeric gate passed. The frames found
**two outright misses** (`API Feed_1`'s `Fahrzeugkompatibilitäts­date/n` still
broken mid-word; `Range Analyzer_4` still overlapping and clipped) and **six
partials** — `Reco Tool_3` and all five outros had their line spacing reduced
but not evened, which is not what "no line spacing between them" asks for.

The `Range Analyzer_4` cause is worth keeping: the clipped line is bounded
neither by its textbox nor by the frame edge but by an **alpha matte sized for
the English phrase**, which the German overruns. And its layer is parented to
the one above it, which is why the earlier "move it higher" edit did nothing.
The same shape recurred on IT `Range Analyzer_4`, RU `API Feed_2`, FR
`API Feed_2` and NL `Reco Tool_2`.

## Errors caught before they reached a render

- **IT `TecDoc_3`** — the headline is two layers; the edit would have rendered
  `VANTAGGI` twice.
- **RU `TecDoc_1`** — both halves of her note live in ONE layer, so the second
  step deleted the first half of the headline. The dry run could not see it:
  each step matched exactly one layer. A check for multiple steps hitting one
  layer now exists.
- **NL `API Feed_4`** — the bold target came from `translations_master.json`,
  but the delivered project has different wording (`Point-Of-Sale-tablet`, not
  `winkeltablet`). In feedback mode the project is the source of truth.
- **The render chain** used the creation-mode verifier, which flags every comp
  older than the aep. After DE's fixes it declared 23 untouched comps stale and
  began re-rendering them. Killed mid-flight; `verify_edited.sh` now scopes to
  what the round actually edited.

## Machine notes from tonight

- **`@` inside a `//` comment is a syntax error in ExtendScript.** The whole
  file fails to parse, the script's own try/catch cannot trap it, and the
  resulting modal blocks every later `AfterFX.exe -r` — so it presents as "AE
  has hung". Cost about 40 minutes before a screenshot of the dialog settled it.
- **Renders failed on memory, not disk.** RU came back fully black (dark from
  0.15, not a black tail) with `FreeVirtualMemory` at 2.27 GB of 63.69 GB and a
  single `AfterFX.com` holding 25.59 GB of commit. Free disk was 21–27 GB
  throughout. Running frame extraction and image analysis alongside the render
  contributed; so did leftover AE processes from a killed chain.
  RU is now re-rendering with `aerender -mem_usage 20 40`, which holds AE to
  ~40 % of RAM and leaves ~12.7 GB of commit free.

## Next

1. Finish RU's three re-renders, then FR and NL.
2. Apply the 13 newly specified edits in one AE session, re-render those comps.
3. Frame-verify every comment against `00_source/delivered_reference/CONNECT_v2/`.
4. Hold for Thomas on the RU country names, and on whether the RU pill shapes
   should be widened to take V1's text size.
5. Upload is NOT part of this — explicitly excluded.
