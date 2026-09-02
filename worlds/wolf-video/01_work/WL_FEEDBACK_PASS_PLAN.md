# WL feedback pass — plan (2026-08-23)

Thomas's review of the delivered WL CONNECT videos, plus a repo-wide audit of the
same defects across every language. **Nothing has been changed yet** — this is the
plan and the evidence behind it. Frame.io statuses have not been touched.

Sister docs: `WL_ENABLE_RERENDER_BACKLOG.md` (ENABLE open items, still valid),
`WL_CONNECT_PLAN.md` (pipeline), `CLAUDE.md` (hard rules).

QC frames for everything below: `01_work/qc/feedback_2026-08-23/`.

---

## 0. Method — what was actually checked

Every finding here was read off a **rendered frame**, EN reference beside the
localized render, never off a fit report. The delivered MP4s for all 186 CONNECT
and 186 ENABLE videos are still on disk, so the whole audit was done without
After Effects and without the deleted footage.

- `01_work/frameio/comments.py` (new) — walks the Frame.io project and pulls every
  comment per file. This is step 1 of the feedback-pass workflow the ENABLE
  backlog specifies: collect ALL notes before touching AE.
- header sweeps: EN + 6 languages side by side, per tool.
- chip sweeps: the animated segment pill sampled across its keyframes.
- button audit: EN-vs-language comparison of the main-menu pill outline on all
  62 comps × 6 languages.

---

## Summary

| # | finding | scope | source |
|---|---|---|---|
| A | CONNECT top-left header contradicts the totem menu — pillar English in 5 of 6 languages, tool names English in all 6, DE not translated at all | **all 186 CONNECT** | Thomas item 3 + Wolf ×27 |
| B | text far smaller than it needs to be; sibling bullets dragged down together | both pillars, all languages | Thomas item 2 + Wolf ×11 |
| C | headline grew a line and slid under the animated pill | CONNECT | Thomas item 4 |
| D | chip/pill text has no padding, overflows, and is not one size | CONNECT, worst in DE and IT | Thomas item 5 + Wolf ×3 |
| E | text escapes its card — horizontally (DE worst; my earlier "vertical" claim was a crop artefact, corrected) | CONNECT DE/IT confirmed; ENABLE ES/FR/NL known | Thomas items 1+4b + Wolf ×9 |
| F | **main-menu button: audited, nothing wrong** | — | Thomas's question |
| G | text not vertically centred on its checkmark icon | both pillars | **Wolf only — I had missed this** |

B, C and E turn out to be one missing rule, not three (Fix 1).

---

## 1. Findings

### A. CONNECT headers contradict the totem menu — in all six languages  🔴 biggest

The totem menu is the naming authority (Thomas, 2026-08-19). Measured against
`AMF_services_totem_translations.xlsx`, sheet `WOLF - Service Totem Menu`:

**The pillar word is English in every delivered CONNECT video.** It should be:

| | EN | FR | ES | IT | DE | NL | RU |
|---|---|---|---|---|---|---|---|
| pillar | CONNECT | CONNECTER | CONECTAR | CONNETTERE | **VERNETZEN** | CONNECT | ПОДБОР |

NL is correct only by coincidence (its totem pillar really is "CONNECT").

**The service names are wrong too**, in a different way per tool:

| tool | delivered | totem says |
|---|---|---|
| API Feed | translated, but not the totem wording (ES "Integración mediante API", FR "Intégration du flux d'API", NL "API-feed-integratie", IT "Feed API Integrazione", RU "Интеграция через API") — and **DE is still English** | ES "Integración API", FR "Intégration API", NL "API-integratie", IT "Integrazione API", DE "API-Integration", RU "Интеграция API-каналов" |
| Market Analyzer | **English in all 6** | Marktanalyse / Analizador de mercado / Analyseur de marché / Analisi di mercato / Marktanalyse / Анализатор рынка |
| Range Analyzer | **English in all 6** | Sortimentsanalysator / Analizador de gama de productos / Analyseur de gamme / Analisi della gamma / Assortimentsanalyse / Анализатор ассортимента |
| Recommendation Tool | **English in all 6** | Empfehlungstool / Herramienta de recomendación / Outil de recommandation / Strumento di raccomandazione / Aanbevelingstool / Инструмент подбора продуктов |
| TecDoc | English | TecDoc — **correct, leave it** |

**Why it happened:** CLAUDE.md carries a rule — *"Tool-name headers (market
analyzer, Range analyzer, RECOMMENDATION tool, Tecdoc) stay EN as brand names"* —
that predates the totem being named the authority. The totem overrides it. The
rule must be corrected, not worked around.

**DE is a separate, second bug on top of that.** `job_DE_WLCONNECT.json` already
contains the right text (`"Vernetzen\nAPI-Integration"`), yet the delivered DE
video shows "CONNECT / API FEED INTEGRATION". So the DE aep was localized before
that override existed and never re-localized. The DE aep is now gone from disk
(see §3), so DE must be rebuilt regardless.

**Scope: all 186 CONNECT videos.** ENABLE is clean — its headers match the totem
in all six languages, pillar included (BEFÄHIGEN, POTENCIAR, RENFORCER,
POTENZIARE, ENABLE, ЭКСПЕРТИЗА). `check_totem_headers.py` is why.

### B. Text is far smaller than it needs to be  (Thomas item 2)

`API Feed_1`, EN vs DE: the three benefit bullets are roughly 40 % smaller in DE
and leave large empty gaps, while EN fills its card. Thomas's question — *"is this
the max text size that can fit while keeping space between the paragraphs?"* — the
answer is **no, not close**.

**Root cause, and it is one line.** `ae_localize.jsx:258`:

```js
var maxBottom = Math.min(comp.height - (fit.bottomMargin || 56),
                         enM.bottomComp + (fit.allowGrowDown !== undefined ? fit.allowGrowDown : 130));
```

The vertical budget is *the EN block's bottom plus a flat 130 px*, which knows
nothing about what is actually below the block.

**Corrected 2026-08-23 after measuring.** I first wrote that the bullets had
"hundreds of pixels of room below" and were shrinking into thin air. The fit
report says otherwise: those bullets sit in genuinely snug boxes —
`slackBelowEn` is only **38–62 px** — and after the fix `newBottom` lands *at*
`maxBottom` on all three, with width nearly exhausted too. So the vertical budget
was not the main culprit here.

**The real cause was horizontal, and much worse.** `maxRight` for point text was
`comp.width - sideMargin` = 2120 px, with no clamp against EN's own ink — the
clamp existed only in the box-text path. But many of these layers live inside
precomps positioned off to the right: on `Market Analyzer_1`, **EN's own text
measures `rightComp` = 4418** on a 2160-wide comp. The fitter chased an
impossible bound and the final `contain:` pass crushed the layer to the
`hardMinScale` floor. On ES CONNECT that was **23 layers, every one of them at
0.55, and 19 of the 23 already narrower than EN.**

Fixed by clamping both bounds to never be tighter than EN's own ink. Measured on
ES against a saved control:

| | before | after |
|---|---|---|
| layers at the 0.55 floor | 53 | **2** |
| overflowing container | 23 | **2** |
| mean scale | 0.786 | **0.840** |

This affects **every language and both pillars**, ENABLE included.

### C. A headline grew into the pill below it  (Thomas item 4)

`Market Analyzer_3` DE: EN's headline is 2 lines; DE's is 3, and the third line
**"NACH" is covered by the sliding "VISKOSITÄTSKLASSE" pill.**

Same root cause as B, opposite sign: the flat +130 px budget let the headline grow
into a *different layer's* space. A neighbour-aware budget would have given this
block zero headroom and forced a shrink instead.

### D. Chip / pill text: no padding, overflow, inconsistent size  (Thomas item 5)

Sampled across the whole segment sequence of `Market Analyzer_2`:

| | EN | ES | FR | NL | IT | DE | RU |
|---|---|---|---|---|---|---|---|
| "GREASE" | large, even padding | smaller, over-padded | smaller, over-padded | smaller | **touches both caps** | **"SCHMIERFETT" overflows the left cap** | smaller |

**Root cause:** the pill's width is *animated* — its keyframes were authored to EN
word widths ("ENGINE OIL" narrow, "TRANSMISSION FLUID" wide). The localized text
changes but the pill's keyframes do not, so the padding is whatever falls out.
Measured on the frames, the DE pill widths track the EN pill widths exactly.
The fitter also measures the text against its **text box**, which is far wider
than the visible pill, so the overflow check never fires.

Two more things visible in the same sweep, both Thomas's point:
- chip size is **not uniform** within a comp (DE "MOTORÖL" large, DE
  "VISKOSITÄTSKLASSE" small) — his standing "sibling text is one size" rule.
- text is not reliably **centred** in the pill.

The existing `chipFit` code only fires when someone hand-authors a `_chip`
override naming the shape layer, and it grows the rect by a single static delta —
which cannot work for a pill whose width is keyframed.

### E. Stranded words / broken paragraphs  (Thomas item 1, and item 4's second half)

`API Feed_4` DE:

```
Integrieren Sie die Lösung in Ihren
Webshop,                                <- orphan
Ihr Einzelhandel-POS-Tablet oder beides.   <- and this line runs past the card edge
```

`Market Analyzer_3` DE: "wo Sie über- / oder / unterrepräsentiert sind" — "oder"
alone on a line.

This is the **exact defect already fixed for ENABLE** on 2026-08-21 (paragraph
reflow: drop the translator's hard breaks that fall mid-sentence, keep the ones
after sentence punctuation, let AE wrap the block evenly). CONNECT was localized
2026-08-19 and therefore **predates all three fitter fixes** — container edges,
paragraph reflow and `matchEnHeight`.

**CONNECT still has the escapes-its-card defect Thomas first reported on NL
ENABLE — but it is HORIZONTAL, not vertical.**

**Correction (2026-08-23).** An earlier revision of this document claimed the text
spilled out of the *bottom* of the API Feed_4 card in ES, FR, DE and RU. That was
wrong, and it was my own measurement error: the QC crop was 420 px tall starting
at y=1080, so it ended at y=1500 while the card art actually runs to about
y=1584. The crop cut the card off, and the last line fell outside the *crop*, not
outside the *card*. Re-checked at native resolution with the whole card visible:

| | lines | inside the card? |
|---|---|---|
| EN | 2 | yes, clear padding all round |
| NL | 2 | yes |
| ES / FR / RU | 3 | yes, but with very little padding under the last line |
| IT | 2 | last line reaches the card's **right** edge |
| DE | 3 | **no — "…oder beides" runs past the card's RIGHT edge** |

So the containment defect on this comp is horizontal, and DE is the clear
offender — which is exactly what Thomas reported and what Wolf means by "text
must always fit within the limits of the light box". The vertical tightness in
ES/FR/RU is a lesser, real issue.

**Lesson worth keeping: a QC crop that clips the container cannot judge
containment.** Always frame the whole card, and prefer native resolution over a
scaled contact sheet when the question is "does this cross an edge".

### F. Main-menu button — audited, nothing wrong  ✅

Checked all 31 CONNECT and 31 ENABLE comps × 6 languages against the EN reference,
by comparing the button's outline band (the text sits inside the pill, so that band
isolates "is the button graphic there" from "what does it say"). **Maximum
deviation from EN across all 372 comparisons: 4.9/255 — i.e. no language is
missing or gaining a button anywhere.** The `_1` comps all have it, in every
language; the ENABLE outros correctly have none (they are a full-screen "TAP HERE
TO RETURN TO THE MAIN MENU" card in EN too).

One real observation from that sweep, which belongs under B: the button *label*
is shrunk in IT and RU ("Menù principale", "Главное меню") relative to the others,
so even the buttons are not one size across languages.

---

## 2. What to change in the fitter (general rules, not per-layer overrides)

Everything Thomas reported generalises. Per the backlog's own standing rule:
anything the fitter should learn permanently belongs in `ae_localize.jsx`.

### Fix 1 — give the vertical axis the container rule the horizontal axis already has  (fixes B, C and E with one change)

On 2026-08-20 the fitter learned that **the container is the EN text box, never the
comp edge** — `boxTextPos` + `boxTextSize` give the rectangle the designer drew for
that card, and `containerLeft`/`containerRight` are derived from it. That fix was
applied to the **horizontal** axis only. The vertical axis still uses
`ae_localize.jsx:258`:

```js
var maxBottom = Math.min(comp.height - (fit.bottomMargin || 56),
                         enM.bottomComp + (fit.allowGrowDown !== undefined ? fit.allowGrowDown : 130));
```

— the EN block's bottom plus a flat 130 px, which is neither the card nor the
neighbour. **The same box already carries the answer: use its bottom edge.**

- `containerBottom` = bottom of the EN text box (clamped, exactly like the
  horizontal derivation, to never be tighter than the EN ink nor looser than the
  comp margin, so a bad reading degrades to today's behaviour rather than to a
  wrong render);
- `maxBottom = containerBottom`.

This is one rule and it resolves three findings at once:

| | box is… | today | with the fix |
|---|---|---|---|
| B `API Feed_1` bullets | tall, big designed gaps | shrank ~40 % into empty space | keeps its size, uses the room |
| E `API Feed_4` card | card-sized, 2 lines of room | grew a 3rd line **out through the card** | shrinks to 2 lines, stays inside |
| C `Market Analyzer_3` headline | ends above the pill | grew a 3rd line **under the pill** | shrinks, never reaches the pill |

**Secondary bound for point text.** Point-text layers have no box, so for those
keep a neighbour check: nearest element below whose horizontal span overlaps,
`maxBottom = neighbourTop − gapEN` (the gap the designer left in EN — preserving
it *is* "keeping space between the paragraphs"), falling back to today's flat
`allowGrowDown` when there is no neighbour either.

**This supersedes `matchEnHeight` as the primary vertical rule.** `matchEnHeight`
holds a block to EN's *height*, which was the right blunt instrument when nothing
knew where the card ended; it buys equal padding by spending text size everywhere,
including where there was room to spare (DE ENABLE mean scale fell 0.895 → 0.816
for it). With a real container bottom, size is spent only where it must be. Keep
`matchEnHeight` as the fallback for layers whose box cannot be read.

Report `containerBottom`, `enBottom` and `newBottom` per layer, so
`newBottom <= containerBottom` is an auditable invariant — as
`newRight <= maxRight` already is. Then still confirm on a rendered frame.

### Fix 2 — chip fitting against the pill, not the text box

- derive the pill's **inner safe rect** per keyframe: pill rect, minus the rounded
  cap radius, minus a padding taken from what EN itself leaves;
- prefer **widening the pill** to that keyframe's word (the existing `chipFit`
  rect surgery, applied per keyframe rather than once), and only shrink when
  widening would cross the comp/container edge;
- apply **one uniform scale** across all keyframes of a chip layer;
- centre the text in the pill horizontally and vertically.

### Fix 3 — reflow body paragraphs whenever they are a box paragraph

Today reflow only fires when the box *wraps*. That is why RU ENABLE shipped with
ragged paragraphs (backlog §3b) and why nothing protected CONNECT. Drop the
`wrapsNow()` condition; keep every existing guard (short text, all-caps and
under-3-line blocks are left alone, so headlines are safe).

This is the change already recommended for RU and still awaiting Thomas's call —
items 1 and 4b make it a CONNECT requirement too, so it should just be adopted.

### Fix 4 — CONNECT headers from the totem

- extend `check_totem_headers.py` to cover the CONNECT pillar and its 5 services
  (it currently only knows ENABLE) and make it a gate before localizing;
- author the header overrides for 6 languages × 5 tools from the totem sheet;
- TecDoc stays "TecDoc"; the pillar word is translated everywhere except NL.

### Fix 5 — the container-edge and equal-padding work CONNECT never got

CONNECT simply needs re-localizing with the current fitter. No new code.

### Fix 6 — centre bullet text on its icon, not on the EN block

Wolf's most-repeated layout note after the header (see §6). `recenterY` targets the
EN text block's centre; Wolf wants the **checkmark icon's** centre. Detect the icon
sibling (overlapping vertical span, no horizontal overlap, to the block's left) and
centre on it, falling back to today's behaviour when there is none.

### Fix 7 — restore EN font size when the line count matches

Wolf's explicit acceptance criterion: *"Always do this if the translation fits the
same number of lines."* The fitter already has a `regrow` step, but it is gated by
`minFontScale` taste floors and by the flat vertical budget. Once Fix 1 gives a
real container, add the rule directly: **if the translated block occupies the same
number of lines as EN and fits the container at scale 1.0, it must render at
scale 1.0.** Log it, and assert it in `check_containment.py` so a regression is
caught before rendering.

---

## 3. Blockers

1. **CONNECT `(Footage)` — being re-downloaded now (2026-08-23).** It is
   **30.4 GB**, not the 19 GB CLAUDE.md recorded. Notes for next time:
   - the whole package zips to **31 GB**, which will not fit alongside its own
     extraction on this disk — download **per subfolder**, and per FILE for
     `Assets/Video footage` (27.2 GB of the 30.4);
   - `WOC, the company behind the brand_chr2_prob4.mov` is **9.3 GB and appears
     twice** (`Video footage/` and `Video footage/Application/`), and the project
     references both paths. Download once and **hardlink** the second — that alone
     saves 9.3 GB, bringing the footage to ~21 GB on disk;
   - the `_Export`, the EN master aep and the `_WINFIX` master were never deleted
     and do not need re-downloading (the local EN aep is byte-for-byte the size
     Dropbox reports).
2. **The DE, FR and RU CONNECT `.aep` files are gone** (only their `Logs` folders
   remain). Those three must be re-localized from the `_WINFIX` master. ES, IT and
   NL aeps still exist but need re-localizing anyway.
3. **Disk — needs a decision.** After the footage lands there will be roughly
   **26 GB free**. CLAUDE.md's own measurements: ~40 GB free ran 31/31 clean,
   ~12 GB free failed ~40 % of the time. 26 GB is workable but not comfortable,
   and the pagefile swings 39–47 GB on its own. Levers, in order of value:
   - `powercfg -h off` → frees **12.68 GB** of `hiberfil.sys` → ~38 GB free;
   - capping the pagefile → removes the swing, and is the strongest candidate
     cause of the Error 6662 "out of disk space" failures;
   - deleting the delivered CONNECT renders (4.4 GB) — cheap, but they are the
     before/after QC reference, so better kept until the new ones exist.
   The first two are **system settings and Thomas's call**.

## 3b. The translations we localized from have been superseded  🔴 new

The client shipped **`*_rev_layout.xlsx`** on 2026-08-19 (18:36–19:09) — the same
evening the CONNECT videos were rendered. The repo only had the older `*_rev.xlsx`
(2026-08-13/14), so **all six languages were localized from superseded copy.**

Comparing them by content (a plain cell diff is useless — a row was inserted, so
everything below shifts): **82 units changed across the six languages.** Almost all
are the client **re-breaking lines for layout**, plus a few real copy fixes:

- NL `Total Parc` → "Totaal park" became **"Totaal wagenpark"**
- IT `PREMIER TecDoc DATA SUPPLIER` → "FORNITORE PRINCIPALE" became **"FORNITORE PREMIER"**
- DE/ES/FR/RU: `TIER 2 / 5 - 8 YEARS` was breaking as "STUFE / 2 5–8 JAHRE" and is
  now "STUFE 2 / 5–8 JAHRE" — i.e. the client fixed exactly the kind of stranded
  break Wolf later complained about
- several non-breaking spaces introduced deliberately (FR "Parc total :", ES
  "13 492 362")

**This changes Fix 3.** My proposal was to reflow body paragraphs *whenever* they
are a box paragraph — i.e. drop the translator's mid-sentence breaks. These new
breaks are **deliberate layout decisions the client has just re-authored**, so
dropping them would throw away the fix they made. Revised rule:

> Respect the `_rev_layout` breaks. Where the text still does not fit, grow the box
> or shrink — do **not** re-break. Reflow stays as a *fallback* for blocks that
> wrap despite the authored breaks, which is the case Wolf described as
> "should be a continuous sentence".

`build_translation_master_wl.py` now prefers `_rev_layout.xlsx` and falls back to
`_rev.xlsx`, printing which file it used.

## 3d. The re-broken copy invalidated 56 authored overrides  🔴 new

Rebuilding the translation master from `_rev_layout` (clean: 6/6 files loaded,
`PROBLEMS: none`, `EN-COPY DRIFT: 0`) exposes a second-order problem.

`overrides.json` holds hand-authored text for split headlines and re-worded units.
**56 of those payloads no longer appear anywhere in the client's current copy** —
and because an override WINS over the deck, they would ship the client's *old*
wording on top of their new file. They are genuine copy edits, not just re-breaks:

| | override would ship | client now says |
|---|---|---|
| ES `API Feed_2` L13 | "Accede a**:** Datos de productos y recomendaciones…" | "Accede a datos de productos y recomendaciones…" |
| FR `API Feed_2` L13 | "Détails sur **:** données du produit…" | "Détails sur données du produit…" |
| IT `API Feed_2` L13 | "Dettagli su**:** Dati sui prodotti…" | "Dettagli sui dati dei prodotti…" |
| IT `Market Analyzer_4` L15 | "…quot**a** di mercato…" | "…quot**e** di mercato…" |

Spread: NL 18, DE 12, ES 10, IT 8, FR 4, RU 4. (Punctuation-normalised, so curly
quotes and non-breaking spaces are not inflating the count.)

**Cost, measured not guessed.** Deleting all 56 and rebuilding leaves
**51 PENDING units** (ES 10, FR 2, NL 17, IT 7, DE 10, RU 5) — the auto-aligner
recovers only 5. Classifying them: exactly **1** is a clean whole-block swap that
can be repaired automatically; the other 55 are hand-written slices or rewordings
that need authoring against the new copy. That is the real size of the job, and it
is roughly what "adding a language" costs.

**Do this AFTER the fitter changes, not before** — several of these overrides only
exist to work around fitting problems (a manual line break to stop a wrap), and
some will simply not be needed once the container rules land. Re-authoring first
would mean authoring twice.

Three units also became newly PENDING from the re-break alone (NL
`Market Analyzer_1` L9, RU `API Feed_3` L4/L5). And the client **added** a
`SOURCE: KLINE` unit to `Market Analyzer_1` in all six languages — a line that is
in the videos but was never localized before.

## 3c. Champion has 48 unread comments too

The full-project sweep (2157 files) found **105 comments on 79 files**. 57 are the
WL ones in §6; the other **48 are on Champion product videos** in DE, ES and FR —
`CH_COOLANT`, `CH_E-PULSE LC COOLANT`, `CH_E-PULSE MULTI E-ATF FLUID`,
`CH_OEM SPECIFIC *`. They are a different workstream (built on macOS) and are NOT
covered by this plan, but they are real client feedback sitting unread, and they
are the same *kinds* of note — wrong line breaks, text outside its shape, font
size inconsistent between paragraphs, plus genuine copy corrections
("replace ÜBERKOCHEN with SIEDEN"). Collected in
`01_work/frameio_comments_champion.txt`.

---

## 4. Open decisions for Thomas

1. **Header wording (§A) — confirm.** Adopting the totem means "Market Analyzer",
   "Range Analyzer" and "Recommendation Tool" become German/Spanish/French/Italian/
   Dutch/Russian in the video headers. That reverses a documented rule that treated
   them as brand names. The totem is the naming authority and Thomas pointed at it,
   so the plan assumes yes — but it is a visible brand change and worth one line of
   confirmation before 186 videos are rebuilt.
2. **Size vs equal padding (§B, Fix 1).** `matchEnHeight` — added for ENABLE on
   2026-08-21 on Thomas's explicit ranking of equal padding above text size —
   becomes the fallback rather than the main rule. It was the right instrument
   while nothing knew where a card ended; it buys padding by spending text size
   *everywhere*, including where there was room to spare. Reading the container
   bottom off the EN box spends size only where it must be. Net effect: DE and RU
   ENABLE get some size back, and blocks that today grow out through a card stop
   doing so. The brief is unchanged — **text inside its box, vertically centred,
   as large as it can be** — but DE ENABLE will not look identical to what shipped.
   Worth one line of confirmation, since DE is the current reference for the
   fitting standard.
3. **Scope and order.** CONNECT is objectively wrong (the headers contradict the
   client's own menu) and should go first. ENABLE's known defects are recorded and
   Wolf is still reviewing — worth waiting for the rest of their comments so ENABLE
   is rebuilt once, not twice.
4. **Approval statuses.** Frame.io's v4 API exposes no review/approval state — only
   transcode status. So "leave the approved ones alone" cannot be read
   programmatically. In practice it may not matter: 16 of Wolf's comments read
   *"Approved but top left … needs to be in ES"*, i.e. approved **conditional on**
   a change, and the header change touches all 186 CONNECT videos anyway. If a
   genuinely untouchable set exists, Thomas needs to name it — or I read the
   statuses from the Frame.io UI in the browser.
5. **Wolf has only reviewed ES.** No comments exist on FR, NL, IT, DE or RU. Every
   ES note is a general rule and the same defects are visibly present in the other
   five languages, so the plan fixes all six — but Wolf may still add
   *language-specific copy* notes later. Worth deciding whether to wait for their
   FR/NL/IT/DE/RU pass before re-rendering those five, or to ship the rule fixes
   now and treat later copy notes as a small second pass.

---

## 4c. STATUS 2026-08-24 — all six languages rendered and verified

**All 186 CONNECT videos rendered with today's fixes. `verify_renders.sh` run
independently per language — every one exits 0, 0 missing, 0 stale, no black
tails.**

| lang | mean scale | full size | at 0.55 floor | container overflow (marginal, <5%) |
|---|---|---|---|---|
| ES | 0.819 | 43/182 | 2 | 2 |
| FR | 0.863 | 51/182 | 1 | 5 |
| NL | 0.866 | 59/181 | 1 | 1 |
| IT | 0.866 | 62/182 | 3 | 2 |
| DE | 0.846 | 37/182 | 1 | 2 |
| RU | 0.750 | 25/182 | 21 | 3 |

RU's lower mean scale and higher floor count is the documented Cyrillic pattern
(longer strings, taller Open Sans metrics), not a fitter regression — its floor
layers sit well inside their bounds with hundreds of px of vertical slack; they
are pulled down by the uniform-size group pass, the same behaviour Thomas asked
for. Matches the ENABLE-era RU profile (0.753 there vs 0.750 here).

**Two real render failures hit during the overnight batch, both disk-caused, not
fitting bugs** (see CLAUDE.md "Error 6662" / fork-cascade rules) — recovered by
deleting and re-queueing once free disk was verified healthy again:
- IT: 2 black tails + 1 missing file when free disk sat at ~12 GB (the zone
  CLAUDE.md's own numbers put at ~40% failure) — all fixed on retry.
- The whole batch died mid-DE with `bash: fork: Resource temporarily
  unavailable` at zero free disk. The watchdog died with it silently; restarted,
  and the batch resumed cleanly from DE.

**Root cause was actually diagnosed, not re-queued blind**: `ES Market
Analyzer_2` failed identically three times before the real cause was found — a
footage file (`495383_Mechanic Garage Engine Oil Broken Car...mp4`) present in
the restored package but at the wrong path. Fixed with a hardlink; see CLAUDE.md
"READ AERENDER'S LOG" for the full story and `verify_footage.py`'s new
referenced-files check.

## 4b. STATUS 2026-08-23 evening — ES rebuilt and rendered

**ES CONNECT: 31/31 rendered.** Assets restored (30.4 GB, verified by magic bytes),
copy rebuilt from `_rev_layout`, headers from the totem, five fitter changes.

| | delivered (19 Aug) | now |
|---|---|---|
| layers crushed to the 0.55 floor | 53 | **2** |
| overflowing container | 23 | **2** (by 10 px and 20 px) |
| mean scale | 0.786 | 0.819 |
| stale overrides, all six languages | 56 | **6** |

Verified **on rendered frames**, not on the fit report: the pill holds its text with
padding, the bullets are visibly larger than what shipped and sit centred on their
checkmarks, and the top-left header reads in Spanish.

`verify_renders.sh ES` → **failed 1**: `Market Analyzer_2` came back with a black
tail (the intermittent Error 6662 signature). Deleted and re-queued, which is what
converges. Everything else `ok`, 0 missing, 0 stale.

Mean scale peaked at 0.840 before the pill containment and settled at 0.819 — the
pill fix costs a little size back on 11 layers. That is the right trade: Wolf
complained about both, and text outside its shape is the worse defect.

### What is NOT fixed

- **The cyan pill still shrinks the text instead of growing.** Wolf asked for the
  shape to expand ("Cyan shape must expand to ensure it fits the full sentence").
  The pill's width is KEYFRAMED per word to the English strings, so growing it
  needs shape-layer work. Today's fix stops the overflow; the consequence is that
  Spanish chips are smaller than English ones. Decide whether driving those
  keyframes is in scope.
- **6 stale overrides remain** (NL 2, IT 1, DE 3) where the client's new copy has
  no clean counterpart for a hand-written slice — judgement, not mapping.
- **FR / NL / IT / DE / RU are not yet localized** with any of today's changes.
  ES went first because it is the only language Wolf has reviewed, so it is the
  only one with a real acceptance test.

---

## 5. Proposed sequence

**Phase 0 — no AE, no renders (today)**
- finish the Frame.io comment sweep and fold Wolf's notes in (§6)
- get the approval list (decision 4)
- start the CONNECT footage re-download (blocker 1) — it is the long pole
- confirm decisions 1–3

**Phase 1 — code, validated on a handful of comps (~half a day)**
- Fixes 1–7 in `ae_localize.jsx` / `build_jobs.py` / `check_totem_headers.py`
- the two ES copy bugs (`TecDoc_3`, `TecDoc_4`) in `overrides.json`
- localize **ES** first — it is the only language Wolf has reviewed, so it is the
  only one with a real acceptance test — and render just the comps that carry a
  comment plus the four Thomas named (`API Feed_1`, `API Feed_4`,
  `Market Analyzer_2`, `Market Analyzer_3`)
- verify on rendered frames against EN, comment by comment, before committing to a
  full pass. Wolf's notes are the test: header in ES, text inside the box, size
  matching EN where the line count matches, text centred on its icon, pill grown
  to its word.

**Phase 2 — CONNECT, all six languages**
- localize all six in ONE AE session (getting AE up is the fragile step)
- render with the purge watchdog running; finish by the verifier's exit code
- ~1 h localize + ~3 h render per language

**Phase 3 — ENABLE, once Wolf's feedback is complete**
- same fixes, plus the backlog items (ES/FR/NL containment, IT padding, RU reflow)

**Phase 4 — delivery**
- `upload_*.py` dry run first, **always `--resume`**, then prove it with the
  verifier, never the uploader's own count
- leave Frame.io statuses untouched

---

## 6. Wolf's Frame.io comments — collected and classified

```bash
python 01_work/frameio/comments.py "WOLF service" --json ../frameio_comments_wolf.json
```

Full text: `01_work/frameio_comments_wolf.txt` / `.json`.
**57 comments across 40 files — every single one on ES.** Wolf has evidently
reviewed Spanish as the pilot language and not yet started on FR/NL/IT/DE/RU.
CONNECT 47 comments, ENABLE 10.

| theme | n | Wolf's words |
|---|---|---|
| **top-left header must be translated** | 27 | *"Approved but top left CONNECT needs to be in ES"* / *"top left text — **both lines** — needs to be in ES"* |
| **font size must match the EN original** | 11 | *"Font size needs to increase as original version. **Always do this if the translation fits the same number of lines.**"* |
| **text must stay inside the light/white box** | 9 | *"'tecnicos' is coming off the light box. Text must always fit within the limits of the light box."* |
| **text must be centred on its icon** | 7 | *"text must always be aligned to the middle of the checkmark icon"* / *"Not all text is aligned to the middle of the icons. Only the first one."* |
| **the cyan pill must expand to the text** | 3 | *"Cyan shape must expand to ensure it fits the full sentence of ACEITE PARA ENGRANAJES"* |
| headline / copy | 3 | *"Headline layout is completely incorrect. it should be a continuous sentence. Please follow same design as EN version"* |
| overlaps another element | 2 | *"Text below 'Parque automovilistico total:' is overlapping the numbers"* |

### It maps almost one-to-one onto the findings above

Wolf's five recurring rules are the same defects Thomas reported on DE, in
Spanish. That is the strongest possible signal that these are **general fitter
rules, not per-clip touch-ups**:

- header → **§A**, and Wolf confirms it is **both lines**, pillar included
- inside the box → **§E** (and Thomas's original NL note)
- font size vs EN → **§B**, with an explicit acceptance criterion from the client:
  *same number of lines ⇒ same font size as EN*
- cyan pill expands → **§D**, and Wolf's preferred remedy is **grow the pill**,
  not shrink the text — which is what Fix 2 proposes
- continuous sentence → **§E** paragraph reflow

### One theme Wolf raised that was NOT in my audit  🔴 new

**Text must be vertically centred on its checkmark icon.** Seven comments, e.g.
*"Not all text is aligned to the middle of the icons. Only the first one."*

The fitter's `recenterY` centres a block against **the EN text block's centre**,
not against the **icon beside it**. When a translation takes an extra line the
block grows downward while the icon stays put, so the two drift apart — and
because it only drifts when the text got longer, it hits *some* bullets in a list
and not others, which is exactly what Wolf describes.

**Fix 6 — centre bullet text on its icon.** Where an edited text layer has an icon
sibling to its left (overlapping vertical span, no horizontal overlap), re-centre
the text block on the **icon's** vertical centre instead of the EN block's. Falls
back to today's `recenterY` when no icon is found. This also removes the
`maxUpShift` guesswork, since the icon gives an exact target.

### Two are copy bugs, not layout — fix in `overrides.json`

- `TecDoc_3` ES: *"The last sentence is not supposed to be here. Please remove.
  Sentence ends in 'diferentes.'"* — an extra sentence is being rendered.
- `TecDoc_4` ES: Wolf dictates the line break — *"Split first text in the white box
  in 2 lines: 1. Necesitas hacer una busqueda / 2. en tiempo real?"*

### Watch out: "Approved but…" does not mean leave it alone

**16 comments begin "Approved but…"** and then ask for the header change. So those
clips are approved *conditional on* a fix, and re-rendering them is required, not
optional. Frame.io's v4 API exposes no approval field at all (only transcode
status), so the only signal available programmatically is the comment text itself
— which is why this matters. Statuses have not been touched.
