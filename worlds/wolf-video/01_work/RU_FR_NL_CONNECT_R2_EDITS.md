# RU / FR / NL CONNECT — round-2 triage

39 comments (RU 17, FR 12, NL 10 — three of which are out of scope, below).
Mode: **feedback** — surgical edits to each delivered `{LANG}_*.aep`.
Baselines in `00_source/delivered_reference/CONNECT_v2/{LANG}/`, with V1 fetched
for the comps whose comments say "as before".

## Out of scope — do not act without Thomas

| lang | comp | comment | why held |
|---|---|---|---|
| NL | Market Analyzer_4 @132 | "Increase the font size of the first bullet point but stay within the box" | file status is **Approved** |
| NL | Market Analyzer_4 @286 | "Increase the font size of the second bullet point…" | file status is **Approved** |
| FR | Market Analyzer_5 @28 | "…the icons don't seem equally spaced" | file status is **Approved** |
| FR | Market Analyzer_4 @97 | "@Julissa Silverio are you happy with this title size and spacing?" | a question **to Julissa**, not an instruction |

The standing rule is that approved videos are not touched. Worth knowing that
the reviewer left actionable notes on files they also approved — three of them —
so those asks will go unanswered unless you say otherwise.

## RU — 17 comments

**Her 15-name list matches the chart's EXISTING order exactly — verified on the
frame, 2026-08-30.** She writes "follow this order, top down", which reads like a
re-ordering instruction and would mislabel every bar if it were one. It is not:
the RU chart already runs GERMANY, FRANCE, ITALY, GREAT BRITAIN, SPAIN,
NETHERLANDS, BELGIUM, SWEDEN, PORTUGAL, … and her list is that sequence
translated in place. So this is a pure per-label text swap and the bar values
stay correct. (The scare came from `Range Analyzer_2`'s chart, which starts
GREAT BRITAIN — a different comp with a different order. Check the chart you are
actually editing.)

Target, top down: ГЕРМАНИЯ, ФРАНЦИЯ, ИТАЛИЯ, ВЕЛИКОБРИТАНИЯ, ИСПАНИЯ,
НИДЕРЛАНДЫ, БЕЛЬГИЯ, ШВЕЦИЯ, ПОРТУГАЛИЯ, АВСТРИЯ, ШВЕЙЦАРИЯ, НОРВЕГИЯ,
ФИНЛЯНДИЯ, ИРЛАНДИЯ, ДАНИЯ.

**Scope: RU only.** The labels are English in every language, so this is not an
RU regression — but Thomas's standing instruction for this pass is to do exactly
what each comment says and nothing more, and the comment is on the RU file.
Rolling it out to the other five is a separate decision for him, not an
inference. Flag it; do not act on it.

Still unknown until the probe runs: whether the labels are editable text layers
at all. Some "text" in this project is Illustrator OUTLINE footage that has to
be rebuilt as text layers — if that is what these are, the item is not a text
edit and goes back to Thomas.

**The chart-label item is not an RU regression.** `Range Analyzer_3 @216` asks
for the 15 country names down the left of the chart to be translated. They are
in **English in ES and DE too** — checked on both delivered renders — so no
language ever localized them. Either they are Illustrator outlines (CLAUDE.md
records that some "text" here is outline footage that must be rebuilt as text
layers) or they were never in the copy deck. **Feasibility has to be checked in
the project before this one is promised.** Fixing RU alone leaves RU the only
language with translated labels; fixing all six is your call, not an inference
from one comment.

| comp | @f | ask |
|---|---|---|
| API Feed_2 | 51 | headline overlaps — `ПО КЛЮЧУ API` to one line, below `ДОСТУП К БАЗЕ ДАННЫХ` |
| Market Analyzer_2 | 161 | both headline sizes back to the previous version |
| Market Analyzer_2 | 161 | cyan-box text always **bold**, without overlapping the shape |
| Market Analyzer_3 | 91 | headline `ДИНАМИКА РЫНКА СМАЗОЧНЫХ МАТЕРИАЛОВ` bigger |
| Market Analyzer_3 | 91 | cyan-shape text badly formatted — bold, slightly bigger, inside the box |
| Range Analyzer_3 | 216 | `Сводка по покрытию автопарка` → `Полная база покрытия (для перекрёстных продаж)` |
| Range Analyzer_3 | 216 | translate + align the 15 country names (see the caveat above) |
| Range Analyzer_4 | 69 | `МЕНЬШЕ АРТИКУЛОВ` one line, all caps |
| Reco Tool_4 | 375 | bullets centred on their icons, text left-aligned |
| TecDoc_1 | 242 | `ОСНОВА КАТАЛОГИЗАЦИИ ПРОДУКТОВ` in 2 lines not 3, smaller if needed |
| TecDoc_1 | 242 | second part split `ДАННЫЕ,` / `НА ОСНОВЕ КОТОРЫХ` / `РАБОТАЮТ ВСЕ ОСТАЛЬНЫЕ СЕРВИСЫ` |
| TecDoc_4 | 158 | headline 2 lines: cyan bold `ДВА СПОСОБА РАБОТЫ` / navy `С ЕДИНЫМ ИСТОЧНИКОМ ДАННЫХ` |
| TecDoc_4 | 158 | `Нужна проверка в реальном времени?` must fit the white box, 2 lines allowed |
| TecDoc_4 | 276 | `Хотите интегрировать данные TecDoc…` stays 2 lines inside the white box |
| TecDoc_5 | 448 | font size back up |
| TecDoc_5 | 451 | first text all bold `ПОЛНЫЕ, АКТУАЛЬНЫЕ И` / `ГОТОВЫЕ К РАБОТЕ ДАННЫЕ`, second `СРАЗУ ПОСЛЕ` / `ЗАГРУЗКИ В ВАШУ СИСТЕМУ` |

`Reco Tool_4 @375` is word-for-word DE's `Reco Tool_4 @348`, so the DE method
transfers: left-align every bullet to the reference bullet's ink edge, then
centre each on its own gear ring.

## FR — 12 comments, 10 actionable

(Earlier drafts of this file said 8. That was a miscount: only TWO of the twelve
drop out — `Market Analyzer_5 @28` on an Approved file and `Market Analyzer_4
@97`, which is a question addressed to Julissa. The canonical list is
`01_work/connect_round2_worklist.json`, generated from the sweep and joined to
each file's review status, rather than counted by hand off this table.)

| comp | @f | ask |
|---|---|---|
| API Feed_2 | 49 | remove the extra spacing between `Accès complet` and `à la base de données` |
| API Feed_4 | 72 | bolden the third title line `DE VOS CLIENTS` |
| API Feed_4 | 393 | second bullet smaller so it clears the check icon and fits its box |
| Market Analyzer_3 | 25 | blue text block copy centred in the block — as version 1 |
| Market Analyzer_3 | 180 | same, at the second timestamp |
| Market Analyzer_3 | 286 | remove `haussières et baissières` from the paragraph |
| Range Analyzer_2 | 160 | `Meilleure couverture de produit` smaller so it fits one line |
| Range Analyzer_4 | 31 | `moins de références stockées,` to ALL CAPS |
| Reco Tool_4 | 262 | the 4 bullets are not equally aligned and the font is too small |
| TecDoc_3 | 40 | the title overlaps the image |

`API Feed_2 @49` is the same uneven-pitch defect as DE `Reco Tool_3` and the DE
outros: two headline layers whose gap exceeds the leading. `TecDoc_3 @40` is the
same over-wrap-into-the-card defect as IT `TecDoc_3`.

## NL — 10 comments, 8 actionable

| comp | @f | ask |
|---|---|---|
| API Feed_3 | 269 | `Productspecificaties` broken mid-word — keep it on one line |
| API Feed_4 | 175 | bolden `webshop`, `Point-Of-Sale-taber`, `beide` |
| API Feed_4 | 351 | second bullet smaller so it fits its block |
| Market Analyzer_1 | 120 | `DATAGEDREVEN MARKTINZICHT IN` → `GEKWANTIFICEERD INZICHT IN` |
| Market Analyzer_3 | 46 | `Segment` centred in the blue rounded block |
| Range Analyzer_2 | 707 | `Dekkingsgraad:` split as `Dekkings-` / `graad:` |
| Range Analyzer_4 | 350 | bolden `beter afgestemde voorraad` |
| Reco Tool_2 | 56 | `seconden` and `het juiste product` overlap |

### `API Feed_4 @175` — "Point-Of-Sale-taber" is not in the NL copy

She asks to bolden `webshop`, `Point-Of-Sale-taber` and `beide`. The NL line is
`Plug in op je webshop,\nje winkeltablet of beide.` — there is no
"Point-Of-Sale" string to match, so a literal search would bold two of three and
report success. She is naming the ENGLISH concept; NL renders it
**`winkeltablet`** (DE `Einzelhandel-POS-Tablet`, FR `tablette POS` — checked
across the deck, so the mapping is not a guess).

Bold targets: **`webshop`**, **`winkeltablet`**, **`beide`**.

`API Feed_3 @269` is character-identical to DE's `API Feed_3 @310`
(`Produktspezifikationen` broken as `Produktspezifikatio / nen`) — the box is
narrower than the single word, so AE breaks mid-word. DE's fix was to widen the
box by 60 units, no size change, because the three sibling bullets are at the
current size. `Market Analyzer_3 @46` is DE's `SEGMENT` pill-centring item.

## Measured V1/V2 targets (2026-08-30, from the delivered frames)

V1's font sizes are gone from the projects, so every "back to the previous
version" note was measured off the two cuts instead.

| lang | comp | @f | element | V1 | V2 | apply |
|---|---|---|---|---|---|---|
| RU | Market Analyzer_2 | 161 | headline (2 lines) | cap h 91, pitch 111 | 74 / 87 | **×1.23** |
| RU | Market Analyzer_2 | 161 | pill text | cap h 73 | 58 | **×1.26** |
| RU | TecDoc_5 | 448 | both blocks | cap h 73/74, pitch 109 | 62 / 92 | **×1.18** |
| FR | Market Analyzer_3 | 25 | pill text `SEGMENT` | cap h 96, ink cy 1004 | 78, cy 970 | **×1.23 + down 34 px** |

**Use cap HEIGHT, not pitch, when the text is all-caps Cyrillic.** The two
disagree on RU `Market Analyzer_2` (1.23 vs 1.28) because the re-localize
changed the leading independently of the size. Cyrillic caps carry no
descenders, so ink height IS cap height and tracks fontSize exactly, while
pitch also absorbs the leading change. The opposite was true on IT, where
mixed-case Latin made height unreliable — so the rule is per case, not global.
Watch for a comma: `ПОЛНЫЕ, АКТУАЛЬНЫЕ И` measures 13 px taller than its
sibling line purely from the comma's descender, which is what makes the
tallest-line cross-check read 1.33 against a true 1.18.

### The two that are NOT what the comment implies

- **RU `Market Analyzer_3` @91 — do NOT restore V1.** V1 is the broken cut: the
  headline overflows into the pill and the pill text is clipped at the pill's
  right edge (`КАТЕГОРИЯМ ПРОДУКТО|`). V2 is clean. Her note asks for the
  headline *bigger* and the pill text *bold, slightly bigger, inside the box* —
  so the target is "larger than V2 while still contained", and V1 is
  a counter-example rather than a reference. Restoring V1 here would ship the
  exact defect the re-localize fixed.
- **FR `Market Analyzer_3` @25 — the pill shape is identical in both cuts**
  (y 910..1107, x 690..1469, cx 1079.5, cy 1008.5 — measured, not from
  `sourceRectAtTime`). Only the text changed. So this is a pure text edit: no
  shape surgery, unlike RU `Market Analyzer_2`, whose pill DID change width and
  whose `Rect Size` is keyframed (the DE `Reco Tool_2` problem again).
  V1 puts the ink centre at 1004 against a pill centre of 1008.5 — caps read
  ~4 px high because they have no descenders, so 1004 is the target, not 1008.5.

## Cross-language pattern

Most of round 2 is the 2026-08-26 re-localize showing up as four repeating
defects, which is why the same fix keeps working:

1. **Box narrowed → headline over-wraps → the upper layer prints through the
   lower one.** IT API Feed_2 / Reco Tool_3 / TecDoc_3, FR TecDoc_3, RU API
   Feed_2 / TecDoc_1 / TecDoc_4, NL Reco Tool_2.
2. **Box narrower than a single long word → AE breaks mid-word.** DE and NL
   API Feed_3, DE TecDoc_1.
3. **Uneven pitch between two headline layers, read as a paragraph break.**
   DE Reco Tool_3 and the five DE outros, FR API Feed_2, IT TecDoc_5.
4. **Bullet rows not centred on their icons / not left-aligned.** DE, RU and FR
   Reco Tool_4 — the same comment in three languages.

Fixing a defect class across languages is still a per-comp edit each time: the
box widths, the line counts and the pitches are all different, and a note left
on one comp authorises that comp.

## BLOCKED — RU `Range Analyzer_3` @216, the 15 country names are OUTLINES

Answered by the probe, and the answer is that this is not a text edit at all.

The labels live in `WL_Range Analyzer_Infographic_Parc Coverage Summary` ->
**`TEXT_Brands`**, which has **no text property**. Its siblings in that precomp
are named `LINE GREY Outlines`, `LINE_BLUE Outlines`, `Grey tips Outlines` — the
"… Outlines" convention this project uses for Illustrator art converted to
shapes. `TEXT_Brands` and `TEXT_Values` follow the same pattern: the names say
TEXT, the layers are artwork.

Grepping the whole 7,105-line probe for `GERMANY` / `GREAT BRITAIN` /
`NETHERLANDS` returns **zero** hits in any language.

So the three things that follow:

1. **It cannot be done by editing text**, which is why it is English in every
   language — nothing ever localized it, because there was nothing to localize.
   That confirms the earlier finding rather than contradicting it.
2. Satisfying the comment means **rebuilding 15 labels as real text layers**,
   positioned to the existing bars. That is a different order of work from the
   rest of round 2, and CLAUDE.md already carries it as an open TODO for the
   LC_5..9 titles ("must be rebuilt as text layers, still TODO").
3. It is a **cross-language decision**. Doing RU alone leaves RU the only cut
   with translated country names while the other five stay English on the same
   chart.

**Needs Thomas.** Options, cheapest first: leave it and tell Wolf the labels are
baked artwork; rebuild them for RU only, as the comment literally asks; or
rebuild for all six. I have not started any of these — the standing instruction
is to do exactly what each comment says and nothing more, and this comment
cannot be done at all without a decision that reaches beyond it.

The other RU `Range Analyzer_3` comment (replace the headline with `Полная база
покрытия (для перекрёстных продаж)`) IS done — its Source Text was keyframed, so
it needed writing at every keyframe rather than a plain setValue.

---

## Thomas's decisions, 2026-08-30

### RU `Range Analyzer_3` @216 — the 15 country names: LEAVE THEM, and tell Wolf why

Closed. Not a text edit and not an RU regression. Wording for Wolf:

> The 15 country labels down the left of the Range Analyzer chart are not text in
> the project — they are Illustrator artwork that was flattened to shapes in the
> EN package we were given (`TEXT_Brands`, sitting beside `LINE GREY Outlines`
> and `Grey tips Outlines` in the same precomp). There is nothing there to
> translate, which is why they read English in **all six** delivered languages,
> not only Russian. Translating them means rebuilding fifteen labels as real
> text layers positioned to the existing bars, in every language, and re-opening
> a chart that has already been approved in five of them. Happy to do it as its
> own piece of work if you want it — it is not something we can pick up inside a
> round of copy feedback.

Same problem class as the `LC_5..9` titles CLAUDE.md already carries as an open
TODO. If it ever is commissioned, it is a **six-language** job — doing RU alone
leaves one cut with translated labels and five without, on the same chart.

### FR `Reco Tool_4` @262 — alignment AND size

Both halves of her note are now applied. Alignment first (four bullets centred
on their own gear ring, all four left edges set to the leftmost), then the size.

The line-count guard alone bought only x1.020 — 57.6 to 58.8 — which is not what
"font size is too small" means. **DE ships these same four bullets at 61.2**, and
DE is the reference for the current standard, so FR was taken to 61.2 exactly.
Not to the EN original of 90: four French bullets at 90 would gain lines
everywhere and stop matching the approved DE cut.

### NL `Market Analyzer_4` frames 132 and 286 — APPROVED file, edited deliberately

This is one of the three files Julissa marked **Approved** while still leaving
comments on it. Thomas authorised these two ("increase font size a bit"), so the
new version and the re-approval it costs are accepted on purpose.

Read off the delivered frames rather than the layer list, because the layer
names do not say which bullet is which:

| her words | layer | before | lines | after |
|---|---|---|---|---|
| first bullet point (f132) | L15 `Toont hiaten in je marktaandeel…` | 57.3 | 2 | **61.9** |
| second bullet point (f286) | L4 `Aangeboden via een interactief dashboard…` | 57.3 | 4 | **61.9** |

"Stay as one paragraph" is what sets the ceiling: growing box text never widens
it, it wraps, and the new line is what leaves the card. So each layer was grown
to the largest size that keeps its OWN line count (L15 could take 61.9, L4 could
take 66.5) and both were then held to the smaller of the two. They are never on
screen together, but they are the same element and a size difference between
them would read as a defect.

### The third approved file — FR `Market Analyzer_5` @28 — untouched

> "text is correct but the icons don't seem equally spaced. Not sure we can
> prompt this to change? Thanks"

A question, not an instruction, and she answers it herself. Left alone; raise it
with her if she wants the icon spacing looked at.
