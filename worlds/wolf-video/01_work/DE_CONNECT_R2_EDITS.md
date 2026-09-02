# DE CONNECT — round-2 edit record (2026-08-29)

28 un-approved comps, 48 comments (Julissa Silverio 44, Toni Van Dessel 4).
**Only what the comments say.** DE's approved files are `TecDoc_2/5/6` and are
untouched.

Baselines: aep snapshot `DE_..._0829frozen.aep`; the 28 delivered V2 mp4s copied
to `00_source/delivered_reference/CONNECT_v2/DE/` before any render.

---

## Cluster A — top-left header: 25 comments, 24 comps, 8 precomp edits ✅

**The defect, found by probing rather than by reading the comments:** every DE
header was a SINGLE run of `Titillium-Light 70` with the service name unsplit
(`Vernetzen / API-Integration`), while ES — and every other language — carries
TWO runs, `Light 70` for the pillar word and **`Semibold 90`** for the service
name, split over two lines (`Conectar / Integración / API`). DE never received
the header payload the others got. That one defect is what all 25 comments
describe: "needs to be in bold", "text needs to be bigger", "split in 2 lines".

The target wording was **not invented** — it is the `seg` payload already in
`overrides.json`, which `check_totem_headers.py --connect DE` already reported as
matching the totem menu. Applying it is what makes the render agree with the
naming authority.

| precomp | new text | covers |
|---|---|---|
| `HEADER_API Feed_{Light,Dark}_EN` | `Vernetzen / API- / Integration` | API Feed 1–6 |
| `HEADER_Market analyzer_{Light,Dark}_EN` | `Vernetzen / Markt- / analyse` | Market Analyzer 1–6 |
| `HEADER_Range analyzer_{Light,Dark}_EN` | `Vernetzen / Sortiments- / analysator` | Range Analyzer 1–7 |
| `HEADER_Reco Tool_{Light,Dark}_EN` | `Vernetzen / Empfehlungs- / tool` | Reco Tool 1–5 |

Plus: block re-centred on the icon (`cy` → 303.0, the icon circle's centre),
which is the "aligned to the middle of the icon" half of three of the four asks.

**Approved-file check done BEFORE applying:** TecDoc uses its own
`HEADER_TecDoc_*` precomps, which these four tools do not share — so the cluster
reaches **zero approved files**. Verified in the precomp usage map.

### It failed silently the first time

Pass 1 applied the split and the centring but the render came back with the
service name still Light 70 — the exact thing being complained about. Cause:

```js
var full = tdp.value;                       // a COPY of the TextDocument
full.characterRange(0, cut).fontSize = 70;  // styles the copy
// ...and the copy was never written back
```

`tdp.value` hands back a snapshot; styling a `characterRange` on it never reaches
the layer. Mutating the copy and then calling `tdp.setValue(doc)` does work — the
run dump now reads `0-10:70.0/Titillium-Light, 10-26:90.0/Titillium-Semibold` on
all eight. **Nothing in the project state showed the failure**; the fit geometry
was plausible and no error was raised. Only the rendered frame showed it.

**VERIFIED on rendered frames** (`Range Analyzer_7` Light, `API Feed_2` Dark):
split, bold, bigger, centred on the icon.

## Cluster B — outro "menu return" line: 5 comps ✅

`API Feed_6`, `Market Analyzer_6`, `Range Analyzer_7`, `Reco Tool_5`, `TecDoc_7`
— "TIPPEN SIE HIER, UM ZUM HAUPTMENÜ ZURÜCKZUKEHREN shouldn't have any line
spacing between them".

The sentence is **two layers**, not one wrapping layer: `'tap here'` holds
"tippen Sie hier," (static position) and a second layer holds "um zum Hauptmenü /
zurückzukehren" (2 lines, position keyed). So it is a gap between layers, not a
leading value — opposite fixes, and the comment could not tell them apart.

### The first measurement was wrong

Reading the pitch from AE reported "already even" on four of five. It was
comparing the ink top of the one-line layer against the **box** top of the
two-line layer, which on multi-line box text sits ~23 px above the first line's
ink. Ink-to-box is not a pitch — the playbook's "compare like with like" rule in
its box-text form.

Measured on the delivered frames instead, ink on both sides, all five comps
agreed: gap after line 1 = **52–53 px**, after line 2 = **40–41 px**. That
agreement across five independently-fitted comps is what made 12 px a
measurement rather than a guess.

**VERIFIED:** `Range Analyzer_7` now renders gaps of **40 and 40**.

## Open, deliberately not decided here

1. **DE outro line 1 renders at cap 97 against 83 for lines 2–3**, where EN has
   all three equal. That size difference is the likelier reason the block reads
   as split — but the comment says *spacing*, so only spacing was changed.
   Thomas's call.
2. **DE's TecDoc header carries the same single-run defect** just fixed on the
   other four tools. No comment asks for it and `TecDoc_2/5/6` are approved, so
   it was left — it will now look inconsistent beside the four that were fixed.
   Thomas's call.

## Cluster C — 18 per-comp items (in progress)

| comp | @f | ask |
|---|---|---|
| API Feed_1 | 160 | keep `Fahrzeugkompatibilitätsdaten` whole on its line |
| API Feed_3 | 310 | keep `Produktspezifikationen` whole (= `POST_RENDER_FIX_QUEUE` item A) |
| API Feed_4 | 369 | bolden "überall die gleiche präzise Antwort" |
| Market Analyzer_3 | 32 | re-break headline to `ENTWICKLUNG DES` / `SCHMIERSTOFFMARKTES NACH`, keep bold |
| Market Analyzer_3 | 65 | centre `SEGMENT` in its cyan pill |
| Market Analyzer_4 | 123 | `MARKTPOTENTIAL` overlaps the white box — reduce headline size |
| Range Analyzer_4 | 232 | `WENIGER BESTANDSEINHEITEN,` to caps, move higher |
| Range Analyzer_4 | 232 | `GRÖSSERE ABDECKUNG` is cut off — expand the text box |
| Range Analyzer_6 | 328 | bullet 5 and bullet 3 re-breaks |
| Reco Tool_1 | 250 | headline duplicated — drop the repeat, make the survivor cyan |
| Reco Tool_2 | 608 | `FAHRZEUG-IDENTIFIKATIONSNUMMER` on one line, widen the cyan shape |
| Reco Tool_3 | 73 | remove the line breaks in the 3-line headline |
| Reco Tool_4 | 348 | bullets centred on their icons, all left-aligned |
| Reco Tool_4 | 348 | split bullet 2 into `Stärkt das Vertrauen` / `der Kunden und` |
| TecDoc_1 | 41 | `PRODUKTKATALOGISIERUNG` on one line, reduce headline size |
| TecDoc_3 | 86 | headline to 3 given lines |
| TecDoc_4 | 352 | paragraph font size increased again |

Confirmed on the delivered frames so far:
- **Reco Tool_1** genuinely is duplicated — white "IMMER DAS RICHTIGE / PRODUKT
  FÜR DAS / RICHTIGE FAHRZEUG" then cyan "DAS RICHTIGE / FAHRZEUG". EN's shape is
  two white lines plus one cyan (`RIGHT PRODUCT, / RIGHT VEHICLE, / EVERY TIME.`),
  so the fix restores the designed structure rather than inventing one.
- **Market Analyzer_3** strands `NACH` on a third line over the cyan SEGMENT
  pill, as reported.

### Cluster C is applied — 48 of 48 DE comments

`fix_de_percomp_r2a/b/c/d/e.jsx`, in that order. Line counts read back with
`verify_de_r2c.jsx`. Rendering as `01_work/de_render_r2.log`; **nothing below is
confirmed until the frames are looked at.**

| comp | what was done | measured after |
|---|---|---|
| Market Analyzer_3 @65 | SEGMENT moved down 39.7 | text cy 1008.7 vs pill cy 1008.4 |
| Market Analyzer_4 @123 | both headline layers ×0.851 (128.4→109.2), block lifted 20 | 3 lines, clears the card by 38.0 |
| Reco Tool_3 @73 | line 1 moved down 72.8 | pitch even at 146.5 across all 3 lines |
| TecDoc_1 @41 | headline ×0.922 (110.3→101.8) | 6 rendered lines → the 4 authored |
| TecDoc_3 @86 | boxes widened 1285.9→1325.9 and 1221.4→1421.4, re-centred, pitch evened | 1 + 2 = her 3 lines, pitch 129.7 |
| API Feed_3 @310 | box 360.7→420.7 | `Produktspezifikationen` 1 line, 192 px clear of the next column |
| Range Analyzer_6 @328 | bullet 5 re-broken; bullet 3 box 831.1→856.1 | 3 lines / 2 lines as asked |
| Reco Tool_4 @348 | bullet 2 → 2 lines + the deck's missing "und"; all 4 left-aligned to USP 3; all 4 centred on their icons | residual dy 0.0 on all four, left 646.8 on all four |
| Reco Tool_2 @180 | VIN label to 1 line at ×0.769 (117.2→90.1); pill Size keys 2–3 → 1765×201 | text 306..1854 in a pill 197..1963, padX 109 |

Four things worth knowing about how these were measured, because each one
already produced a wrong answer once:

- **Rect WIDTH cannot tell you whether box text wrapped.** A wrapped layer
  reports the BOX width, so "one line: w=1665.9" was a two-line layer sitting
  against its box. Line count has to come from HEIGHT.
- **Line count from height needs no font metrics if you calibrate.** Bump
  `leading` by +100 source units, measure the rect growth, divide by
  100 × (comp px per source unit, read off `sourcePointToComp`): that is
  exactly `lines - 1`. The unknown ascender/descender padding cancels.
  It silently fails on layers carrying per-character leading — the doc-level
  value is ignored and it reports 1 — so cross-check against the height.
- **`sourceRectAtTime` is STALE on the Reco Tool_2 pill.** It returned an
  identical rect at f150 and f180 while the Size keyframes differ by 44 %.
  The pill was therefore driven from constants measured on the delivered
  frames (width = SizeX × 0.5091, height = SizeY × 0.6653), both cross-checked
  at two timestamps. **That one must be confirmed on a render.**
- **Market Analyzer_4's two headline layers are PARENTED.** Nudging L12 to
  close the gap moved L13 with it and cut the clearance over the card from 18 px
  to 3.5. The gap is not reachable by moving either layer.

### Also open after cluster C

3. **DE's VIN label now renders at 90.1 against 117.2 on the three sibling pill
   labels** — 23 % smaller. Forced: `FAHRZEUG-IDENTIFIKATIONSNUMMER` is ~2010 px
   on one line at the sibling size and the pill cannot exceed the safe zone
   (1778 px). She wrote "reduce font size if needed", so this is what she asked
   for, but it is a visible inconsistency across the four pill states.
4. **Market Analyzer_4's headline gap is 72.3 against 57.8 delivered.** Shrinking
   the type raised L12's baseline; the gap cannot be closed by moving either
   layer (see the parenting note). Closing it needs a different mechanism.
5. **TecDoc_3 L6 is ALPHA-matte-revealed and its box was widened + re-centred.**
   Matte-revealed layers are the ones that lose lines when moved (it cost ES
   TecDoc_4 a headline earlier this round). The vertical move went to L5, which
   has no matte, but L6 still shifted ~100 px horizontally. **Check this frame
   first.**

## POST-RENDER VERIFICATION (2026-08-30) — one comp FAILED

Verified on `01_work/qc/DE_R2_verify/fix_*.png` (left = delivered cut she
commented on, right = the new render), each at the comment's own frame.

### PASS

- **`API Feed_3` @310** — `Produktspezifikatio / nen` is now one line. The box
  widening held and the three sibling bullets kept their size.
- **`API Feed_1` @38 / `Market Analyzer_1` @366 and the header family** — the
  top-left now splits as asked (`API-` / `INTEGRATION`, `MARKT-` / `ANALYSE`),
  bold, centred on the icon. My first read of this was that the wrap was a
  regression; the comment asks for it explicitly ("redistribute the copy in 2
  lines with API- on the first"). Read the comment before calling a difference
  a defect.
- **`Market Analyzer_4` @123** — the headline clears the card top; the last line
  no longer sits on the card edge.

### FAIL — `Range Analyzer_4` @232, 2 of 3 asks not satisfied

Three comments land on this comp and only the first was actually delivered:

| ask | state in the new render |
|---|---|
| capitalize `WENIGER ARTIKELNUMMERN,` | **done** |
| "move higher so it doesn't overlap next line" | **still overlapping** |
| "GROSSERE ABDEKUNG is being cutout, expand textbox if needed" | **still clipped** |

The cyan `ARTIKELNUMMERN,` prints straight through the navy `GRÖSSERE
ABDECKUNG`, and that line still renders as `GRÖSSERE ABDECKUN` with the final G
gone and the initial G shaved. Sampled at f260/300/340/400 — **identical at
every one, so it is not an animation transient**, which was the first thing
worth excluding on a comp full of timed reveals.

The earlier overflow pass (`fix_de_percomp_r2b.jsx`) reported "edge-safety
verified across all touched comps" for this very comp. It was wrong, and nothing
downstream caught it: the fit report, the line-count check and the brightness
sweep all pass on a headline that is both overlapping and clipped. **Only the
frame showed it** — which is the standing rule here, and this is the third time
it has paid for itself.

Fix required (needs AE + a re-render of this one comp):
1. lift the cyan layer until its bottom clears the navy line's top, measured,
   not nudged;
2. widen the navy layer's box until `GRÖSSERE ABDECKUNG` is whole — she
   explicitly authorises "expand textbox if needed", so the box is the knob, not
   the size.

Her wording names `WENIGER BESTANDSEINHEITEN,` and `GROSSERE ABDEKUNG`; the
render says `WENIGER ARTIKELNUMMERN,` and `GRÖSSERE ABDECKUNG`. Both are her
approximations of the on-screen copy, not requests to change wording — the
layers are identified unambiguously by position regardless.

### Verification tally so far (21 of 28 comps rendered)

**PASS** — confirmed on the frame, each at its comment's own timestamp:

| comp | ask | result |
|---|---|---|
| `API Feed_3` @310 | keep `Produktspezifikationen` whole | one line |
| `API Feed_4` @369 | bolden `überall die gleiche präzise Antwort` | bolded |
| `Market Analyzer_3` @32 | headline overlaps cyan shape, re-split | 3 lines -> 2, pill clear |
| `Market Analyzer_3` @65 | centre `SEGMENT` in the cyan shape | centred |
| `Market Analyzer_4` @123 | `MARKTPOTENTIAL` overlaps the white box | clears it |
| `Range Analyzer_6` @328 | move `Bestandsdaten` next to `auf` | 3 lines -> 2 |
| `Range Analyzer_6` @328 | move `bevor die` next to `vorbereitet` | exactly as asked |
| `Reco Tool_1` @250 | `DAS RICHTIGE FAHRZEUG` duplicated | duplicate removed |
| `Reco Tool_2` @608 | VIN on one line, extend the cyan shape | **one line, pill widened** |
| header family (25 comments) | split + bold + centre on the icon | correct |

`Reco Tool_2` is the one that mattered most: its pill had to be driven
analytically from constants measured on a delivered frame, because
`sourceRectAtTime` reports a STALE rect on that shape layer. The frame confirms
the geometry was right.

**FAIL — 2 comps, 3 asks. Both go in the post-render fix queue.**

1. `Range Analyzer_4` @232 — capitalisation landed; the "move higher so it
   doesn't overlap" and "expand textbox, GRÖSSERE ABDECKUNG is cut out" asks did
   not. Detail above.
2. `API Feed_1` @160 — "the word `Fahrzeugkompatibilitätsdaten` needs to be kept
   together on the same line". It still renders `Fahrzeugkompatibilitätsdate /
   n werden`, byte-identical to the delivered cut. Checked at f220 as well, so
   it is not a reveal artefact.

Both are the SAME defect class that was fixed successfully elsewhere in this
same pass — the mid-word break was cured on `API Feed_3`, and box widening
worked on `Range Analyzer_6`. So the method is sound and these two layers were
simply missed. That is worth stating plainly: the pass reported 48/48 applied,
and 48/48 was wrong. **"The script ran" and "the change happened" are different
claims**, and only the frame separates them.

### PARTIAL — the five outros, "shouldn't have any line spacing between them"

Measured, not eyeballed (white-ink row scan at the outro block, cap-top to
cap-top; the 23-24 px bands are the umlaut dots on `HAUPTMENÜ` / `ZURÜCKZUKEHREN`
and are not lines):

| comp | cut | line1 -> line2 | line2 -> line3 |
|---|---|---|---|
| `API Feed_6` | delivered | 149 | 124 |
| `API Feed_6` | new | **137** | 124 |
| `Market Analyzer_6` | delivered | 151 | 125 |
| `Market Analyzer_6` | new | **139** | 125 |

So the edit moved line 1 down ~12 px and closed roughly half the excess. It is a
real improvement and it is not what she asked for: line 1 still sits ~13 px
further from line 2 than line 2 does from line 3, on a ~125 px pitch, so the
block still reads as "a line, then a paragraph". "No line spacing between them"
means the pitch is even.

The remedy is arithmetic rather than judgement — move line 1 down until
`gap1 == gap2` per comp — and it applies identically to all five outros
(`API Feed_6`, `Market Analyzer_6`, `Range Analyzer_7`, `Reco Tool_5`,
`TecDoc_7`), which is why it is worth doing once, properly, rather than
approximately five times.

Note this was recorded earlier in the pass as frame-verified. It was not: the
earlier check confirmed the gap had CHANGED, not that it had reached the target.
"Different from before" is not "correct" — the only test that settles it is the
one the comment states, and here that is a measurable equality.

### DE fix queue (needs one AE session + a re-render of 7 comps)

1. `API Feed_1` — keep `Fahrzeugkompatibilitätsdaten` whole (widen the box; the
   identical fix worked on `API Feed_3`)
2. `Range Analyzer_4` — lift the cyan headline clear of the navy line, and widen
   the navy box so `GRÖSSERE ABDECKUNG` is not clipped
3. `API Feed_6`, `Market Analyzer_6`, `Range Analyzer_7`, `Reco Tool_5`,
   `TecDoc_7` — even the outro pitch so gap1 == gap2

### The two flagged-as-risky items both came back CORRECT

- **`TecDoc_3` @86** — headline is now exactly the three lines she specified
  (`VORTEILE DES AUFBAUS` / `AUF EINER EINHEITLICHEN` / `DATENGRUNDLAGE`), down
  from five with the first block printing through the second. And the thing this
  file warned about — L6 is **ALPHA-matte-revealed** and its box was widened and
  re-centred — is fine: the whole body paragraph renders, no line lost to the
  matte. Moving a matte-revealed layer is the standing prohibition here; widening
  and re-centring its BOX turned out to be safe, but that is now an observation
  backed by a frame, not an assumption.
- **`Reco Tool_2` @608** — the analytic pill geometry holds (see above).
- **`TecDoc_1` @41** — `PRODUKTKATALOGISIERU / NG` is whole again, 6 lines -> 4.

So the two items this document flagged as least certain are both good, and the
failures were in items nobody had flagged — `API Feed_1`, `Range Analyzer_4`,
and the outro pitch. Worth noticing: attention went where the RISK felt highest,
and the misses were where it felt routine. The frames are what found them, and
they found them regardless of where the suspicion was pointed. That is the
argument for verifying ALL of them rather than triaging by gut.

### The 3 STALE comps are benign — asserted, not assumed

`verify_renders.sh DE` returns **28 ok / 3 stale** (exit 1). The three are
`TecDoc_2`, `TecDoc_5`, `TecDoc_6` — the only DE comps carrying NO round-2
comment, so they were deliberately not re-rendered and their MP4s now predate
the re-saved aep. The verifier's STALE rule assumes every comp is re-rendered
after an aep change; in feedback mode that assumption is wrong, because
re-rendering an uncommented comp is a change the client has to re-review.

But "deliberately skipped" is only safe if nothing edited elsewhere lives in a
precomp those three also use. On ENABLE exactly that happened: a fix inside a
shared Co-Visits header put a new version on 7 already-approved files. So the
probe now audits it, and the chain is:

- `TecDoc_2/5/6` all use **`HEADER_TecDoc_Dark_EN`**, shared with `TecDoc_3`
  and `TecDoc_4`;
- `TecDoc_3` WAS edited and re-rendered, and its rendered header is identical to
  the delivered cut (`VERNETZEN / TECDOC`, both sides of the pair);
- no TecDoc comp received a header comment in round 2 — all 24 header comments
  are on API Feed / Market Analyzer / Range Analyzer / Reco Tool, every one of
  which was re-rendered.

So the shared header precomp was never touched, and `TecDoc_2/5/6` are
unaffected. **They do not need re-rendering, and the 3 STALE lines are expected
rather than a failure.** Treat the exit code as "needs interpretation in
feedback mode", not as a clean pass — the distinction matters, because the same
exit code would also be produced by a genuinely missed comp.

### All 8 DE fixes applied (2026-08-30 ~03:30), rendering

| comp | fix | result in the project |
|---|---|---|
| `Reco Tool_3` | line 1 down 17px | y 751.9 -> 768.9 |
| `API Feed_6` / `Market Analyzer_6` / `Range Analyzer_7` / `Reco Tool_5` | line 1 down 13px | y 1914.2 -> 1927.2 |
| `TecDoc_7` | line 1 down 25px | y 1914.2 -> 1939.2 |
| `API Feed_1` | box 985.9 -> 1046.5 units | word needs 987px, box now ~1066px |
| `Range Analyzer_4` | matte scaleX 1.15 + line down 70px | matte 337.9..1805.7 -> 226.6..1914.5; text now CONTAINED in x and y, and clears the line above by 14.2px |

Two things the apply pass got right by refusing rather than proceeding:

- the **matte-revealed guard** blocked the `Range Analyzer_4` move until an
  override was supplied with a reason. That guard exists because moving such a
  layer makes lines vanish; the override was granted only after the matte's own
  geometry showed the moved text still lands inside its reveal window
  (y 727.2..1234.9 against ink at 747.7..885.1).
- `widenForWord` reported the honest number: the word measures 987px against a
  995px box, i.e. it "already fits" by 8px. That is too thin a margin to explain
  the break seen in the render, so the box was given real headroom instead of
  trusting the arithmetic.
