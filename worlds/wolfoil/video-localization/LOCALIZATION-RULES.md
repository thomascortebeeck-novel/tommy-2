# Localization rules — binding

Agreed with Wolf Oil on the call of **2026-08-07** (Peter Van den Neucker), plus
the typographic rules we already enforce. Every rule here is checked by code, not
by eye. If a rule cannot be satisfied, the pipeline **reports** it — it never
silently does something else.

Languages, always two letters: **NL FR ES IT DE RU**.

---

## Rule set v3 — Thomas + Wolf Oil, 12 Aug 2026 (the current, simple form)

Five rules. Where they conflict with anything below, **v3 wins**.

**Round-4 amendments (12 Aug afternoon, from Thomas's screenshot review):**
rule 1 "same rows / same emphasis / EN punctuation" is now enforced
row-by-row and machine-checked (see `QC-SYSTEM.md`): translator bullets or
dashes the EN row does not show are dropped (`- Lage ...` →`Lage ...`,
`TOEKOMSTBESTENDIG —` → `TOEKOMSTBESTENDIG`); an EN bold whose word does
not survive translation still transfers its bold to the corresponding words
(FUTURE-PROOF → **TOEKOMSTBESTENDIG**); a translation may not occupy fewer
rows than the EN design any more than it may overflow; and no comp renders
with placeholder or flattened stand-in artwork — layered `.ai` slots get
their true layer, or the render refuses.

1. **The EN video is the reference design.** Every language mirrors it:
   same rows, same distribution of words over rows, same emphasis (bold /
   larger words stay bold / larger), same colours, same case. Always compare
   against the EN master when building or reviewing.
2. **Text must fit its box.** If a language runs longer, reduce the type
   size until it fits — never let text overflow borders or break words.
3. **Shrink consistently.** When any text on a screen must shrink, all text
   of the same size class on that screen shrinks by the same factor, so one
   video never mixes type sizes that the EN design shows as equal. Titles
   keep their own class — body copy never drags a title down.
4. **Hierarchy survives shrinking.** Words the EN design sets larger or
   bolder stay proportionally larger or bolder after any size reduction.
5. **The EN master's punctuation and case win** over the translator's cell,
   in both directions (Wolf Oil, 12 Aug: "all punctuations applied to EN
   versions are passed on to the translations"): the closing punctuation of
   every layer mirrors EN exactly — added where EN has it, dropped where EN
   does not; lower/upper case follows the EN layer so styled caps render
   identically. A `?` or `!` the translator wrote survives a bare EN ending.
6. **Special styling lands on corresponding words, or not at all**
   (Wolf Oil, 12 Aug, from the AEP design system): body text is ONE size.
   A master run styled differently (smaller bracketed aside, coloured word,
   larger headline segment) maps to the translation by MEANING — the same
   bracket pair, a surviving literal (0.3% ≈ 0,3%, 2-EHA, product names),
   or the same headline/body segment — never by character position. A
   special run with no such anchor does not smear across the body; the
   dominant style applies. Bold literals take the master's weight exactly,
   wherever the proportional guess landed.

Implementation: rows + case + punctuation + bold literals in
`import_client_copy.py` (`reflow_to_master`, `match_master_case`,
`match_master_tail`, `bold_markup`); anchored style mapping in
`make_apply.py` (`special_anchors`); consistent shrink in
`ae_apply_workbook.jsx` (cohort harmonization pass). Supersedes **R6**
(shrink is now authorized and expected — Wolf Oil confirmed 11 Aug) and
**R7** (the deck's line breaks hold only when they agree with the EN
master's row count; otherwise the EN structure wins).

---

## R1 — File naming: keep the EN name, swap the language token

> "Always keep the original EN file name, and replace EN with the language code."

The EN master's file name is the contract. We replace **only the `EN` token** —
delimited by `_`, `-`, space or string boundary — and change nothing else: no
re-casing, no re-spacing, no renumbering.

```
EN_CH_E-PULSE MULTI E-ATF FLUID_12.mp4  ->  NL_CH_E-PULSE MULTI E-ATF FLUID_12.mp4
```

Two traps this rule is written to avoid:

- **Never substring-replace `EN`.** `Engine oil HD` and `EN_...ENABLE...` both
  contain the letters; a naive replace corrupts them. Match the token only.
- If a master has **no `EN` token** (the Wolf service-totem names do not), prefix
  `<LANG>_` instead and keep the rest verbatim.

The same name is used for the `.mp4` and the delivered `.aep`.
Enforced in `scripts/lang_name.py` (single source of truth), used by
`make_delivery.sh` and the frame.io upload.

## R2 — A product name is never broken

> "Product name should always be in one line — avoid separating it or adding
> line breaks in between it."

A product name is an atomic typographic unit. It may move to the next line as a
whole; it may never wrap, split or take a line break inside it.

- Line-break marks inside a product name are **removed on import**.
- Every space inside a product name is bound with **NBSP (U+00A0)**, so After
  Effects cannot choose a break point inside it.
- After rendering we **measure** the product-name run; if it still occupies more
  than one line it is reported, never silently accepted.

Lexicon: `client/product-names.txt`, generated from the client's own deck
headers, so it stays in step with their naming. Enforced in `make_apply.py`.

**Open question for Wolf Oil.** Taken literally this rule contradicts the
English masters, which already set several product names on two lines:

| master layer | as designed |
|---|---|
| `E-PULSE MULTI E-ATF FLUID` | `E-PULSE` / `MULTI E-ATF FLUID` |
| `PRO RACING ESTER 0W-40 MS` | `PRO RACING` / `ESTER 0W-40 MS` |
| `COOLANT EVO LL -36°C` | `COOLANT` / `EVO LL -36°C` |
| `OEM SPECIFIC 80W-90 LS GL 5 ZF-N` | `OEM SPECIFIC` / `80W-90 LS GL 5 ZF-N` |

We read the rule as *never introduce a split the master did not have*, and so
we keep the designer's own line break and prevent any additional one. The
alternative reading — force every product name onto a single line — would
change the approved English layout in all six languages, which is not what
"keep the same footprint as the master" means elsewhere. Worth one sentence of
confirmation with the first exports.

In practice these title layers are not translated at all: product names stay in
English, so they arrive in the output byte-identical to the master. The rule
does real work where a product name appears **inside** a translated sentence,
and that is where the binding above applies.

## R3 — Cyrillic is Noto Sans

> "For Cyrillic/RU, we use Noto Sans."

Neither Geogrotesque nor Titillium Web has Cyrillic coverage (verified against
the installed files' cmap tables), which is why RU needs a substitute at all.
Noto Sans replaces the interim Bahnschrift for **both** brands.

Weight mapping — matched by weight, never defaulted to Regular:

| master | RU |
|---|---|
| Titillium Light / Geogrotesque Lt | NotoSans-Light |
| Titillium Regular / Geogrotesque Rg, Md | NotoSans-Regular |
| Titillium SemiBold / Geogrotesque SmBd | NotoSans-SemiBold |
| Titillium Bold / Geogrotesque Bd | NotoSans-Bold |

**Only runs that actually contain Cyrillic are substituted.** Latin product names
inside a Russian sentence keep the brand face — which is also what R2 requires.

## R4 — No word breaks, in any language

> "For German, avoid word breaks." (7 Aug)
>
> "We do notice that in NL it's possible that words get cut up like
> 'BELANGRIJKSTE'. This doesn't make any sense." (10 Aug)

German compounds are long enough to exceed a text box on their own, and After
Effects will then break mid-word. **The 10 Aug feedback made this general**: it
was a Dutch title, `BELANGRI / JKSTE / VOORDELEN`, on a delivered Pro Racing
video. We never hyphenate and never break inside a word, in any language.

**This rule outranks R6.** A broken word is always worse than smaller type, so
where the two collide the type gives way. The order is R4a below.

### R4a — the order when a title does not fit

Set by the client on 10 Aug, and it is the order the pipeline follows:

1. **Widen first.** Extend the area the title may occupy so the word stays on
   one row. This costs nothing: the frame, not the box, is the real limit.
2. **Only then reduce the size**, and by **as little as possible**. The importer
   takes the *largest* factor that works, never the first factor that fits.
3. **Never break a word** to satisfy either of the above.

Step 2 is not a search in the dark. Type width scales linearly with type size,
so the largest size that keeps every word whole is exactly
`box width / widest word width` — one measurement per word, no guessing
(`widestWordWidth` in `ae_apply_workbook.jsx`). Widening is applied first, so
that division is against the *widened* box.

Where a single word is still wider than the frame itself, that is a **copy
question, not a layout question**: the pipeline reports the word, the box and
the overflow, and the client shortens the term.

## R5 — Russian: dashes stay attached

> "For Russian, avoid bad dash handling."

The em dash in Russian running text is set off by spaces, which lets a line break
leave it stranded at the start of a line. The space **before** an em/en dash is
replaced with NBSP so the dash stays with the text it follows, and we never break
inside a hyphenated word.

## R6 — Shrink to fit, as little as possible *(revised 16 Aug 2026)*

> "If the words are too long, we move them to the next line break. If the
> translation is too long for the textbox, we will decrease font size. This is
> the last resource and will be determined after we receive the first exports."

**The client has now seen the first exports and made that determination.**
Thomas, 16 Aug, relaying Wolf Oil:

> "We have decided that the text can be shrunk in this case in order to make it
> fit. But it's important that the template shrinks it minimal. We don't want
> super small text. The text should be largest as possible."

What prompted it: 552 of 870 comp-languages rendered wider than their English
master — R6's original form working exactly as written, and producing an
overflow list too large to answer line by line.

**The scale factor now searches.** `MIN_FIT_FACTOR = 0.40`, and
`ae_apply_workbook.jsx` descends from 1.00 in steps of `STEP = 0.04`, taking the
**first factor that fits** — so it returns the largest size that works, and a
layer that already fits is never touched. That "largest that works" behaviour is
not new; it is what the search always did. Only the floor changed.

**0.40 is the depth, not the target.** Every layer's real floor is
`max(MIN_FIT_FACTOR, abs_floor)`, where `abs_floor` is whatever keeps that
layer's *smallest run* at `MIN_RUN_PX = 45` rendered pixels — the smallest type
the client's own designers use anywhere in these masters. So the floor differs
per layer: measured on `CH_Product_OEM_Specific` NL it came out as 0.40, 0.45,
0.57, 0.64 and 0.74 across 44 layers, deepest where the type started largest.
This is what stops "as small as it needs to be" becoming "as small as it can
be". Without it, 0.40 once put 319 of 1210 layers under 30 rendered pixels.

Order of preference when a translation does not fit is unchanged; shrinking is
still the last step, after:

1. **Reflow inside the designer's box** — box text does this for free.
2. **Move the line break** — we honour the break positions the client set in
   their own translation cells (see R7); we do not invent our own.
3. **Shrink, minimally.** Step down in 0.04 and stop at the first size that
   fits, never below the layer's own `abs_floor`.
4. **Report what still does not fit.** A layer that reaches its floor and
   overflows anyway is listed in the run report with the comp, the layer, the
   text and the measured overflow — and if it crosses the frame edge it is
   `FRAMEWARN`, blocking under R9.3.

Nothing is truncated to hide a problem, and the overflow list is still produced:
a layer that cannot fit even at its floor is reported, not quietly clipped.

**Shrinking does not rescue everything, and the report still matters.** The
16 Aug apply raised `FRAMEWARN` on five comp-languages — `EN_CH_OEM SPECIFIC
0W-30_0` in DE/ES/IT/NL and `UHPD_0` in NL — where the fitter had already
reached its floor and the copy *still* ran past the frame edge. The Dutch line
"Low carbon footprint without compromising…" measured 2358 px against 1853
allowed. Those are R9.3 blocking and are held from render; only shorter copy
fixes them. So the revision changes the size of the copy conversation, it does
not end it.

**One exception, added 10 Aug: R4 wins.** A layer whose widest word will not fit
even after widening may shrink, as far as `NOBREAK_MIN_FIT` (0.40) and no
further than it has to, because the alternative is a broken word. The lock still
holds everywhere else, so an overflow that is merely *tall* is still reported
rather than scaled. The two are easy to tell apart in the run report: a layer
that used the exception is marked `[R4 word … > box …]`.

## R6a — a one-line title widens its box before it shrinks

Wrapping is what actually costs type size. A title that spills onto a second
line doubles its block height, and the height rule then buys that back by
shrinking the type — so a title pays twice for being one word too long.

`KEY BENEFITS` fills 1289 of its 1524-unit box. `BELANGRIJKSTE VOORDELEN` is
nearly twice as long, so inside that same box it had to fall to **0.56** to stay
on one line — visibly smaller than every other language. Letting the box grow
sideways instead puts it at **0.92**.

So: a layer whose **English sits on one line** may widen its text box until
either the copy fits or the rendered right edge reaches the frame. The frame is
the real limit, and the importer measures it and pulls back — the `MAX_WIDEN`
cap rarely binds. Titles then have a shallow floor of their own
(`AE_TITLE_MIN_FIT`, 0.80) for the case where all available width is still not
enough; body copy keeps the hard 1.00 lock of R6.

A paragraph — one whose English already wraps — is **never** widened. Its column
is the approved design, and that is the case R6's "never widen the box" was
written for.

**Generalised 2026-08-09, from the first exports.** The test is not "one line",
it is **"the designer's own breaks are the layout"** — one rendered line per
segment the client wrote (R7). Those layers cannot reflow, so a longer
translation has nowhere to go but sideways.

The case that forced it: the e-pulse purpose headline is three designer-written
lines, the middle one set at 224 pt. Dutch turns it into `WAAROM HET /
ASSORTIMENT / E-PULSE?`, and `ASSORTIMENT` at 224 pt is wider than the box — so
After Effects broke the word itself and rendered `ASSORTIME / NT`. That is R4's
prohibition, hit in Dutch rather than German, and the fix is width, not size:
widening the box puts the word back on one line at full 224 pt. Held at the
original width, the only remaining options are a broken word or a smaller type
size, and R6 forbids the second.

A layer whose segments wrap on their own is still a paragraph and still held.

**Widened again 2026-08-10, and the lesson is about the threshold, not the
rule.** "One rendered line per segment" is measured as
`block height ≤ max run size × 1.5 × segments`. It was **1.4**, which sits
exactly on the boundary: one rendered line is about 1.4 of the type size and two
are about 2.6, so 1.4 classifies correctly only until something adds a few units.
The Champion key-benefits title added them — its English is one line set in two
sizes (224 and 175) and the larger run's descenders push the block to 316.8
against a limit of 313.6, **3 units in 316**. Widening was refused, `BELANGRIJKSTE
VOORDELEN` had nowhere to go, and the client saw a broken word. At 1.5 the same
title widens 1021 → 2247 and renders at **1.00**, one row, height 319 against the
English 317.

Pick a threshold in the middle of the gap it is meant to straddle, not at the
edge of one side. And do not let a heuristic be the last line of defence: R4a's
word measurement now catches this case whatever the classifier decides.

## R7 — The client's line breaks are the intended design

The translation cells in the client's decks contain real line breaks, so the
client has already decided where each line ends. We reproduce those breaks
exactly rather than re-deriving them. This replaces the `⏎` convention from our
own workbook format, which the client did not use.

## R8 — Every EN cell must match the master

The importer compares each deck row's English against the text actually in the
`.aep`. A mismatch means the deck and the project have drifted apart, and we do
not guess which one is right — the row is reported and left untranslated until
the client confirms. This is what catches copy that was revised in one place only.

---

## Rules we already enforced, unchanged

- Same footprint as the EN master: the designer's box is never widened.
- Fill colour, tracking, leading and caps are restored **per run** after a text
  swap — setting text resets every character to the first run's appearance.
- QC compares against an EN reference rendered from the **current** comp, and the
  English round-trip must come back pixel-identical.
- Verify motion sequences, not spot frames, before shipping a visual change.

Full engineering detail: `CLAUDE.md`.

---

# Appendix: where the numbers come from

Added 2026-08-10 after a typographic review of the fit engine. Every constant we
choose is here with its source, so the next person changes them with an argument
rather than a preference. Three of them turned out to be wrong.

## Type size floors

**`MIN_RUN_PX = 45`** — no localized run is ever set smaller than the smallest
size the English masters use. Two independent justifications agree on it:

* The client's own designers never go below **45 px** in any of the seven
  projects (p05 across the whole corpus is also 45).
* ANSI/HFES 100-2007 §7.2.6.1: *"The minimum character height shall be 16 arc
  minutes and should be 22 to 30 arc minutes at the design viewing distance."*
  On a 2160-wide portrait totem read at ~2 m, 16 arc minutes is ≈43 px.
  <https://www.xybix.com/hubfs/ANSI_HFES_100-200727E2.pdf>

The deliverables are **signage, not broadcast**: 646 comps are 1920×1707 and 245
are 2160×3840; only 33 are 1920×1080. Any rule imported from 16:9 television
practice has to be re-derived, not copied.

**That a floor must exist at all is not our opinion.** The CSS Working Group
debated `text-overflow: shrink` in 2009 and never shipped it; W3C's Bert Bos
replied that *"to avoid extremely large or extremely small text, there would be
new 'min-font-size' and 'max-font-size' properties as well."*
<https://lists.w3.org/Archives/Public/www-style/2009Oct/0036.html> · Seventeen
years later CSS still has no such property, and the objections on record are
exactly ours: unreadability and typographic inelegance.

## Text expansion, and why titles are the worst case

The character-length expansion table everyone quotes is **IBM's**, not
Microsoft's: up to 10 characters expands **100 to 200%**, 11 to 20 expands 80 to
100%, over 70 expands 30%.
<https://www.ibm.com/docs/api/v1/content/ssw_ibm_i_74/nls/rbagstextdatatransdesign.htm>

The shorter the string, the worse the expansion, which is why **titles** are
where this hurts. `KEY BENEFITS` (12 characters) to `BELANGRIJKSTE VOORDELEN`
(23) is 192%, dead centre of the predicted band. That is the whole argument for
R4a spending width before size.

⚠️ W3C republishes the table with a transcription error in the 51 to 70 row
(151 to 170% where IBM says 131 to 140%). Cite IBM.

## Safe area — our margin is wrong, and the familiar numbers are deprecated

**We currently pull a widened title back to `frame width − 8 px`**, which is
0.42% on a 1920 frame. The standards:

| source | action safe | graphics / title safe |
|---|---|---|
| SMPTE ST 2046-1:2009 | 93% of width and height | 90% |
| EBU R 95 v1.1, Note 5 · ITU-R BT.1848-1 | **3.5% per edge** | **5% per edge** |

<https://pub.smpte.org/pub/st2046-1/st2046-1-2009.pdf> ·
<https://tech.ebu.ch/docs/r/r095.pdf> ·
<https://www.itu.int/dms_pubrec/itu-r/rec/bt/R-REC-BT.1848-1-201510-I!!PDF-E.pdf>

⚠️ **The 90%/80% figures still shipping in Premiere and Final Cut are
deprecated.** SMPTE RP 218 Amendment 1 withdrew them for everything except
CEA-708 caption windows. <https://www.nab.org/xert/scitech/pdfs/tv031510.pdf>

**Recommended: 3.5% of the ROOT comp width**, not 5%, and not 8 px. These are
not broadcast deliverables that will be overscanned, and 5% would move ink the
client's own masters place closer than that. 3.5% is the smallest figure with a
standard behind it and is 8× what we enforce today.

## Tracking, when type is scaled down

Not scaling tracking is correct as far as it goes: After Effects tracking is in
1/1000 em, so it is already size-relative. But the direction of the correction
is the opposite of intuition, and it matters because **77% of our runs are set
in all caps at tracking 0**.

* Letterfit must get **looser as type gets smaller**. Gerard Unger, quoted by
  Typotheque: *"the smaller the type size, the wider both the signs and the
  spaces between them should be, and the reverse goes for the larger sizes."*
  <https://www.typotheque.com/articles/size-specific-spacing-of-fonts>
* All caps needs extra letterspacing at any size, and more of it small.
  Butterick: *"You always add 5–12% extra letterspacing to text in all caps or
  small caps. This is particularly important at small sizes."*
  <https://practicaltypography.com/letterspacing.html> Bringhurst 2.1.6 gives
  the conservative core, 5 to 10%.
* IBM Carbon ships the gradient in production tokens: 12 px type +0.32 px,
  16 px 0, display −0.64 px.

**So: leave tracking alone at 1.00 (it is the client's design), and add up to
+40/1000 em in proportion to how far a run is scaled DOWN.** Nothing to do until
a run actually shrinks, which is why this is not yet implemented.

## Leading, when type is scaled down

Scaling leading linearly is right at shallow factors and wrong at deep ones.
Google Fonts: *"The smaller the type, the more generous we should be with our
line height values… for display type, a line height smaller than the type size
will usually look better."*
<https://fonts.google.com/knowledge/using_type/choosing_a_suitable_line_height>
IBM Carbon again measures the curve: 1.5 at body, 1.13 at maximum display.

Our masters sit at 100%, correct for all-caps display. A run driven to 0.6 is no
longer display type and 100% is then too tight. Proposed `factor ** 0.85` below
0.75 — but it **adds block height**, so it cannot ship before the height rule
stops charging Russian for its typeface (below).

## Cyrillic — three corrections

Measured directly from the installed font files, not asserted:

* **Cyrillic runs 12 to 18% wider than Latin at the same size** (Noto Sans
  +15.6% lowercase, +12.7% uppercase). This compounds with Russian's own word
  expansion; the two are separate effects.
* **Й and Ё rise 17 to 22% of an em above cap height.** Any line box or safe
  area derived from Latin cap height will clip them, and Ё is *more* likely in
  advertising copy than in running text because it gets restored for clarity.
* ⚠️ **"Cyrillic has a larger x-height" is false.** In any competent
  pan-European font the two scripts share one x-height exactly (Noto Sans: both
  536). The ratio is a property of the typeface, not the script.

Consequence for us: `HEIGHT_TOL` of 1.06 compares raw pixel heights across two
different typefaces, and Noto Sans is **5% taller at cap height** than
Geogrotesque — so Russian spends five of its six points of slack before a word
is translated. RU already shows the worst numbers of any language (overflow
30.5%, shrink 33.1%). The fix is to compare **line counts**, which the code
already computes for a different test, and then 1.02 is the right tolerance.

## All caps

Tinker's measured penalty is **12.4 to 13.4% slower reading**, not the 9.5% or
19% that circulate. *Legibility of Print*, 1963, pp. 27 and 60 to 61; the
published spread across four experiments is 10.2 to 14.2%.
<https://gwern.net/doc/design/typography/1963-tinker-legibilityofprint.pdf>

⚠️ Do not attribute the word-shape explanation to Microsoft. Kevin Larson's
*The Science of Word Recognition* argues the opposite mechanism while agreeing
on the direction, and states that *"the paper by Bouma that is most frequently
cited does not support a word shape model of reading."*
<https://learn.microsoft.com/en-us/typography/develop/word-recognition>

This is the client's design decision and R6 protects it. It is recorded because
it is the reason all-caps titles are the least forgiving thing in the set.

## Word breaking

Unicode UAX #14 (revision 55) is the normative definition. LB28: *"Do not break
between alphabetics."* A break inside a word is not a line break, it is a
rendering failure. <https://www.unicode.org/reports/tr14/>

The annex also draws the line we rely on: LD11 puts **hyphenation outside its
scope**, treating it as equivalent to inserting soft hyphens, and requires
language-specific knowledge. After Effects has no hyphenation engine at all, so
R4's "never break a word" is the only behaviour available to us without building
one.

⚠️ **R4 as written is stricter than German orthography requires**, and this is
worth putting to the client rather than deciding for them. The Amtliches
Regelwerk 2024 §85 (renumbered from §108) says compounds *are* divided between
their parts, with the hyphen written: `Heim-weg`, `Schul-hof`.
<https://www.rechtschreibrat.com/DOX/RfdR_Amtliches-Regelwerk_2024.pdf> So
`KÜHLMITTEL-/SORTIMENT` is correct typesetting where `BELANGRI/JKSTE` is a
defect. Allowing hyphen-only breaks in DE and NL would relieve much of the 125
over-wide-word layers at no legibility cost — but it introduces a hyphen the
master does not have, and §84 E2 warns against divisions that mislead
(`Ur-instinkt`, not `Urin-stinkt`), so it needs a dictionary rather than a rule
of thumb. Raise it, do not adopt it unilaterally.

---

## R9 — Wolf Oil feedback, 13 Aug 2026 (Julissa, after reviewing the ES set)

Verdict on the round: "Overall, great quality improvement — it's looking good."
Five rules follow from the remarks. All five are client-stated, not inferred.

**R9.1 — No English anywhere, including outlined lettering.** "we need to make
sure everything (incl purple) is translated. No English anymore in the videos."
Applies to the outlined heading class (letters converted to shapes, no text
layer) as much as to ordinary copy: those headings are rebuilt as real text,
not exempted. Any video whose heading or body is pixel-identical to the EN
master in a text zone is a defect, never a pass.

**R9.2 — Chapter cards use ONE font size.** "To avoid having struggles with the
chapters, where font size varies per word, let's make it easier and always have
the same font size." Reference given: `ES_CH_PRO RACING ESTER 10W-60
FS_10-APPLICATION`. On a section/chapter screen every text part takes the same
size — the smallest factor any part needs — instead of each part being fitted
independently. This overrides per-layer fit optimisation on those comps.

**R9.3 — Shrinking to stay on screen is explicitly authorised.** "On other
languages like RU, some words seem to go off screen and this should never be
the case. I am fine to reduce font size to ensure it always fits the screen."
Removes the earlier reluctance to shrink: a frame overrun is a release blocker,
and the fit floor yields to keeping text inside the frame.

**R9.4 — Publish complete product decks only.** "I would rather have a full
deck of a product ready when launching for review. Now I see a few jumps
between frames which will make the review trickier." A product × language is
published only when every frame of that product is cleared. Partial folders are
held with a report of the outstanding frames.

**R9.5 — Reviewable statuses on delivered videos.** "I would like it if we
could implement statuses to videos (e.g., In Review, Feedback, Approved) ...
when, for example, someone made a correction and needs to know which exactly
they need to review." A re-delivered correction must be distinguishable from an
already-reviewed video, in the client's own review UI.

**R9.6 — Accented capitals must never crowd the line above (13 Aug, client-visible).**
Thomas, seeing the ES `PRO RACING ESTER 10W-60 FS_1-PURPOSE` chapter card:
"the video doesn't look good yet ... make sure this is always fixed in any
language in any video."

The defect: line spacing is uniform measured baseline-to-baseline, but an
accented capital puts ink ABOVE the plain cap height, so the visible gap
collapses only on rows carrying diacritics. In that card `ESTÁ DISEÑADA LA`
punched up into `¿PARA QUÉ`, while the two unaccented rows below it
(`GAMA PRO`, `RACING?`) sat correctly spaced — that asymmetry is the tell.

Why our rules were blind to it: leading is derived from the EN master, and
English has no diacritics. **Any rule inferred from the EN master is by
construction untested against accented type.** Treat that as a general warning,
not a one-off: the master cannot demonstrate a constraint its own language
never exercises.

Scope, measured across the workbooks: **175 of 196 comps carry an accented
capital in at least one language** — lines affected per language NL 30, FR 216,
ES 226, IT 77, DE 206 (umlauts), RU 135 (Й, Ё). Only 21 comps are free of them
in all six languages, and those are mostly single-word section cards. So this
is a corpus-wide rule, not a chapter-card rule.

**A measured table with a hole in it is not a measurement (14 Aug).** `rowInk()`
looks each character up in the row's face and SILENTLY SKIPS the ones it has no
metric for, so an unmeasured glyph reads as no ink at all. `➡` U+27A1 — the
arrow the masters draw every bullet list with — was in NONE of the 33 measured
faces, because only `EmojiOneColor` carries it and only the brand families were
being scanned. It reaches **0.812 em**, above Geogrotesque's 0.688 cap height
and Noto Sans's 0.726, so on a row of unaccented capitals *the arrow is the
tallest ink* — exactly the R9.6 failure mode, one glyph over, and invisible to
the check that exists to catch it. It occurs **476 times in
`workbooks-client`**, 188 times in the applied text, on **180 rendered rows** —
of which **107 gain a taller `above`** (what the row below has to clear) and
**137 a deeper `below`** once it is measured, and **3 measured as no ink at
all**, the arrow being the only thing on them. `make_ink_metrics.py`
now merges EmojiOneColor's symbol glyphs INTO every brand face (never as a face
of its own — that would measure a whole row through a table with no Latin in
it) and says so loudly when the font is absent. The general rule: **every
glyph the copy can contain must have a metric, or the gate is guessing.**

The rule: leading is computed against the ACTUAL ink extent of each row
including diacritics, guaranteeing a minimum visual gap between consecutive
rows' ink. Only rows whose ink exceeds the plain cap height gain space —
never a constant added everywhere, which would loosen correct rows and alter
the EN design where nothing is wrong. Uniform SIZE (R9.2) and row SPACING are
independent and must both hold. Row-ink overlap is mechanically measurable and
therefore belongs in the apply report as a blocking counter, like FRAMECLIP and
WORDBREAK.

**R9.7 — The client-approved EXPORT is the only truth about what a video says;
the .aep layer inventory is not (13 Aug, cost two wrong client questions).**

Toni answered two of our Champion copy questions with, in effect, "look at the
export." She was right both times, and both of our questions were phantoms
generated by reading text out of the project file instead of off the screen:

1. `EN_CH_E-PULSE MULTI E-ATF FLUID_9` — we asked why the deck omitted SMOOTH
   from "SMOOTH FRICTION PERFORMANCE". The export renders only **FRICTION
   PERFORMANCE**, on two lines. The deck was correct and we were wrong.
2. `EN_CH_COOLANT_5-COOLANT` — we asked whether the footnote should read
   "*Phosphoros Silicium" or "OAT + Phosphorus and Silicium". The export renders
   **"* organic acid technology / ** OAT + PHOSPHORUS AND SILICIUM"** (root comp
   5209, layer 4). The deck was correct and we were wrong.

Two distinct mechanisms produce this, and both are live across the corpus:

- **Dormant layers.** `*Phosphoros Silicium` sits at index 1 of the nested
  precomp `CH_Coolant Technology_Infographic_` with `enabled=true`, and that
  precomp IS referenced by the root comp — yet it never reaches the screen,
  superseded by a root-level footnote layer. `enabled=true` plus "referenced by
  a root" is therefore NOT evidence that a string renders. Any count derived
  from the inventory alone (untranslated census, client-ask lists) is inflated
  by layers the viewer never sees.
- **Duplicate comp names hiding per-product differences.** `CH_E-PULSE_9_TITLE`
  exists TWICE — one comp per product — exactly like `CH_E-PULSE_6_TITLE`. Both
  copies contain three outline layers collectively NAMED
  "SMOOTH FRICTION PERFORMANCE Outlines", but LC COOLANT_9 draws all three
  (SMOOTH / FRICTION / PERFORMANCE) and MULTI E-ATF FLUID_9 draws only two.
  Name-keyed lookups merge the two and report one heading for both. Evidence:
  `delivery/_reports/audit_champion/pair_EPULSE_9_headings.png`.
  **This is the second confirmed instance of the duplicate-name class. Assume
  more exist; sweep for duplicate comp names rather than fixing them one at a
  time.** Every lookup keyed on comp name is suspect — key on `item.id`.

The rule: before asking the client about copy, or binding a translation to an
outlined heading, CONFIRM THE STRING AGAINST THE RENDERED EN MASTER — extract
the frame and look at it. A layer's text is a claim; the export is the fact.
The corollary matters more than the two corrections: our heading rebuild makes
hidden text layers visible again, so a stale hidden layer would SHIP words the
English never showed. Rebuilt headings must be sourced from what the outline
masks actually spell (mask names are the literal glyphs) or from the export —
never from an unverified hidden text layer.

**SETTLED 14 Aug — and the mechanism was a third way of hiding a row.** Both
`CH_E-PULSE_9_TITLE` comps (ids 7490 = LC COOLANT_9, 8428 = MULTI E-ATF
FLUID_9) hold IDENTICAL artwork: three outline solids, SMOOTH (8 masks) /
FRICTION (10) / PERFORMANCE (16), every one `enabled`, every Stroke End at 1.
The only difference is that in id 8428 the SMOOTH solid carries a static
**opacity of 0**, and its embedding layer sits 160 px — one row of leading —
higher to close the hole. That is why the export shows two rows there and three
in LC COOLANT_9 while the layer NAME reads "SMOOTH FRICTION PERFORMANCE
Outlines" in both. So the census of "which rows does this heading draw" cannot
stop at `enabled`: `ae_rebuild_outline_headings.jsx` now also skips a solid held
at a static opacity of 0 (`drawsInk()`; an ANIMATED opacity still counts — the
orphan `_5` copy blinks 100/0/100/100). Counting the invisible solid rebuilds
the heading over three rows and re-draws a word the master never shows — R9.1
in reverse. FLUID_9 is now bound to the deck's `FRICTION PERFORMANCE` in
`run-logs/outline_heading_copy.json`; the client ask is closed.

---

**R9.8 — "Inside the frame" is not the same as "on the design" (14 Aug).**
Two defects found by watching the accent test renders rather than by reading a
report. Both are the same shape: a check that was written against English could
not see the thing that only happens in translation.

**(a) The frame margin was 0.4%.** `frameLimit()` allowed text up to 8 px from
the comp edge. RU `EN_CH_OEM SPECIFIC 5W-30 UHPD_1-PURPOSE` renders its last
row 43 px from the right edge — passing — while that card's own English design
stops **776 px** short. A 733 px overrun, constant at every sampled timestamp,
on screen, and clean through every gate.

Why nothing caught it: `FRAMECLIP` is a zero-crossing test, and 43 > 0.
`SHAPEWIDE` exempts box layers, because a box layer is *supposed* to fill its
box — but the box is far wider than the English text ever used, so the box
grants permission the design never gave. That is the hole: **a multi-line layer
may overrun the English span by any amount and pass, provided it stays on
screen.**

The fix is a title-safe margin, `FRAME_MARGIN_PCT = 0.035` (67 px at 1920),
proportional so it survives a comp of another size, with an 8 px floor and an
`AE_FRAME_MARGIN_PCT` override. The pre-existing relaxation stays and is what
keeps this honest: where the ENGLISH itself runs closer than the margin, the
limit relaxes to the English edge. So the rule never condemns a design for
being what it is — it only fires where the master had room and the translation
spent it. That is precisely the defect class, and nothing else.

Do NOT reach for the obvious alternative of comparing against the English span
directly. It flags FR `CARACTÉRISTIQUES TECHNIQUES DU PRODUIT`, which runs
507 px past the English `PRODUCT TECHNICALITIES` for the ordinary reason that
French is longer, sits in an empty card and keeps 319 px of air. Width relative
to English is not the defect. Proximity to the edge is.

**(b) A number and its symbol are one unit.** DE `EN_CH_COOLANT_8` shipped
`BORATE ÜBER 0,3` / `% UND 2-EHA-VERBINDUNGEN` — the row split landing in the
space of `0,3 %`. German, French and Russian set that space; English closes it
up (`0.3%`), so, exactly as R9.6 warns, **the master cannot demonstrate a
constraint its own language never exercises** — the second time that same
sentence has explained a defect, which is why it is a rule and not an anecdote.

`make_apply.py` now binds digit + space + `%`/`°`/`‰` to NBSP in every
language, alongside the existing product-name and RU em-dash protections. The
client's decks are themselves inconsistent here — ES writes both `+ 58,42 %`
and `+58,42<NBSP>%` — so binding at our end normalises the deck instead of
depending on how a given cell happened to be typed. 15 lines across all six
languages match; where the deck already closed the gap the pattern is inert.

**The general lesson, stated once.** Every gate in this pipeline was derived
from an English master. Any property English does not exercise — diacritics
above cap height (R9.6), a space before a unit symbol, a word long enough to
spend the design's whole right margin — is invisible to that derivation *by
construction*. When a new defect appears, ask first whether English could ever
have shown it. If not, expect siblings, and go looking for them.
