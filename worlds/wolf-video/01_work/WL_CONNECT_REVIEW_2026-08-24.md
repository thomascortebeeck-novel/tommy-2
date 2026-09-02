# WL CONNECT — reviewer feedback pass (collected 2026-08-24)

Source: fresh Frame.io sweep, **203 comments across 372 CONNECT files**.

```bash
python 01_work/frameio/comments.py CONNECT --json ../frameio_comments_connect_0824.json
```

Raw: `01_work/frameio_comments_connect_0824.json` / `.txt`.

> The sweep was written to a NEW json path on purpose. `comments.py` checkpoints
> per file-id, so reusing the old path would have served yesterday's cached
> comments and reported "nothing new".

---

## 0. WHICH LANGUAGES HAVE BEEN REVIEWED  🔴 read this first

| lang | comments | files | reviewed? |
|---|---|---|---|
| **ES** | 57 (15 new today, 42 from 08-19) | 39 | ✅ reviewed twice |
| **FR** | 86 (all today) | 49 | ✅ reviewed |
| **RU** | 60 (all today) | 25 | ✅ reviewed |
| **NL** | 0 | 0 | ❌ **NOT REVIEWED** |
| **IT** | 0 | 0 | ❌ **NOT REVIEWED** |
| **DE** | 0 | 0 | ❌ **NOT REVIEWED** |

**NL, IT and DE have received no reviewer feedback at all.** Three of the six
languages are therefore unvalidated. They will need their own review round, and
any copy corrections their reviewers ask for cannot be anticipated from the other
three languages — FR's and RU's notes are overwhelmingly *copy rewrites specific
to that language*, not shared layout defects.

Thomas has given DE notes himself (see `WL_FEEDBACK_PASS_PLAN.md` §1), so DE has
partial coverage from him, but no reviewer sign-off.

NB Frame.io's v4 API exposes **no approval/review status and no comment author**
— only transcode status. So "one reviewer per language" cannot be confirmed
programmatically; the language folder is the only attribution available. Statuses
have not been touched.

---

## 1. THE REVIEWS ARE AGAINST THE OLD 2026-08-19 FILES  🔴 changes everything

Every CONNECT file on Frame.io still carries `created_at = 2026-08-19`. The 186
videos re-rendered on 2026-08-23/24 with the container-edge, ink-clamp, totem-header
and `recenterY` fixes **were never uploaded** (delivery was Phase 4 and never ran).

**So a large share of today's comments describe defects that are already fixed
locally and simply have not been shipped.** Concretely:

- **Every "pillar/service name is not translated" comment is already fixed.**
  `check_totem_headers.py --connect` passes 60/60. ES resolves to
  `Conectar / Integración API` — verbatim what the ES reviewer asked for today.
  RU resolves to `Подбор` — verbatim what the RU reviewer asked for
  ("CONNECT - ПОДБОР"). That is ~8 RU comments and ~6 ES comments closed by the
  existing renders.
- **Most "text not inside the box" / "font too small" comments** are the target of
  the container-edge + ink-clamp work already done. **Must be confirmed on a
  rendered frame per comp before being called fixed** — the fit report cannot see
  a chip clipping its pill (hard-won rule).

**Do not re-fix these blind.** The first action is to QC the NEW local renders
against each such comment and close the ones that are already satisfied.

---

## 2. Classification

### FR — 86 comments, but the work is almost entirely COPY

| category | n | note |
|---|---|---|
| **copy rewrite** ("replace X by Y" / "remove Z") | ~50 | the reviewer is rewriting the French translation itself |
| layout | 7 | overlap / not fitting / spacing / text sliding off |
| header dispute | 1 | see §3 — contradicts the totem |
| **"See comments provided for Wolf"** | 24 | **points at a document we do not have — see §3** |
| out of scope | 2 | "background is irrelevant for the service" (creative, not localization); "What's the source and scope of the data we show?" (question for Wolf) |

The FR reviewer independently confirms the tool-name translations already in the
totem overrides — *"Replace everywhere 'Market analyzer' by 'Analyseur de Marché'"*,
*"'Range analzyer' by 'Analyseur de gamme'"*, *"'recommendation tool' by 'Outil de
recommendation'"*. Our renders already produce exactly these (with the correct
French spelling *recommandation*, which the reviewer misspelled).

FR layout notes to verify against the new renders:
- `Market Analyzer_2` @566 text overlapping box
- `Market Analyzer_4` @97 text overlapping on each other
- `Range Analyzer_4` @196 "Meilleur couverture" sliding off both edges as it animates
- `Range Analyzer_5` @75 text not fitting inside the box
- `Reco Tool_1` @351 needs spacing between bullets 2 and 3
- `Reco Tool_2` @138 "Plaque d'immatriculation" overlapping the box behind it
- `TecDoc_4` @116 "Besoin de consulter des données en temps réel" should fit its frame

### RU — 60 comments, three distinct kinds of work

| category | n | note |
|---|---|---|
| pillar/service not translated | ~8 | **already fixed**, not shipped |
| **copy rewrite** (reviewer supplies exact Russian) | ~14 | new work, authorable as overrides |
| **untranslated chart content** | ~6 | 🔴 **new scope — see §3** |
| layout (fit / centre / align / overlap / crop) | ~20 | partly already fixed; partly Fix 6 |
| **centre text on its icon** | 2 | Fix 6 — never implemented, see §3 |

### ES — 15 new comments on top of the 42 from 08-19

- 6 × header → **already fixed** (`Conectar / Integración API`)
- copy: *"Replace Mantiene with Mantén"* (×2), *"Change Wolf with Champion on USP 4"*
  (brand bug), *"DE CONSULTA should also be bold and red, remove the colon"*,
  *"LISTOS PARA USARSE should also be in bold"*, *"TUS PROPIAS VENTAS should be the
  same font size as the rest of the headline"*
- layout: *"text in the red box should always be inside the red box"*,
  *"avoid unnecessary line breaks after 'tienda web'"*, *"reduce font size a little
  so 'asociados' can go after 'articulo'"* (avoid copy overlapping the bottle)

---

## 3. BLOCKED / NEEDS THOMAS  🔴

1. ~~**FR wants the pillar word left in English**~~ — ✅ **RESOLVED by Thomas
   2026-08-24: DECLINED.** *"The top left of service videos should be in the
   language it's about (totem xlsx), as in the re-render we did."*
   So `Connecter / Analyseur de marché` stands and the FR reviewer's
   *"Replace 'Connecter' by 'Connect' everywhere"* (`TecDoc_7` @63) is **not
   applied**. The totem menu remains the naming authority. Worth telling the FR
   reviewer explicitly, since they will otherwise re-raise it.

2. **24 FR comments say only "See comments provided for Wolf."**
   There is a separate FR feedback document that has not been shared with us. Those
   24 files therefore have *unknown* outstanding feedback. **Ask Thomas for that
   document** — without it FR cannot be called complete.

3. **RU: chart labels are BAKED ARTWORK — the pipeline cannot translate them.**
   ✅ *Investigated 2026-08-24 — this is settled, and the answer is bad.*

   The RU reviewer asks for the chart labels in `Range Analyzer_2` / `_3` to be
   translated, and supplies the Russian (all 15 country names, the four pie-chart
   tiers). **The translations already exist in `translations_master.json`** — the
   deck carries `GERMANY\nFRANCE\n…` → `ГЕРМАНИЯ\nФРАНЦИЯ\n…` and
   `TIER 1\n1 - 4 YEARS` → `УРОВЕНЬ 1\n1–4 ГОДА`. They are simply never applied,
   and the PENDING report is **empty**, so nothing ever flagged it.

   Root cause: those labels live inside the `WL_Range Analyzer_Infographic_*`
   precomps, and **every one of those precomps contains zero text layers.** The
   label layers are named `TEXT_Brands` and `TEXT_Values` but their type is
   **`footage`** — imported Illustrator/bitmap artwork with the words baked in.

   This is the known CLAUDE.md issue ("some 'text' is Illustrator outline footage
   … must be rebuilt as text layers, still TODO") surfacing in CONNECT.

   **Consequences:**
   - It cannot be fixed in `ae_localize.jsx`, `overrides.json`, or the deck. It
     needs either localized artwork from the client, or those charts rebuilt with
     live text layers (design work).
   - **It affects all six languages identically.** RU is simply the first reviewer
     to notice. ES, FR and Thomas all missed it.
   - Affected: `Range Analyzer_2` (pie tiers, legend), `Range Analyzer_3` (country
     names, category names), `Range Analyzer_4` (`Ведущие производители` / brand
     names), and the "positioning of the category names"/"legend alignment" notes,
     which are also inside baked art.

   **Thomas's call: commission localized chart artwork, rebuild them as text, or
   accept English charts and tell the reviewers so.**

4. **Fix 6 (centre text on its checkmark icon) was written up but never
   implemented.** There is no icon logic anywhere in `ae_localize.jsx`. Wolf raised
   it 7× on ES; the RU reviewer has now raised it independently twice
   (`Reco Tool_4` @375 *"space between icon and text is bigger for benefits 3-4 than
   for 1-2"*, `TecDoc_6` @311 *"text needs to be centered vs icons for benefits 3-5"*).
   Two independent reviewers on two languages ⇒ this is real and general. It is
   still present in all 186 current renders.

5. **The cyan pill still shrinks the text instead of growing** (unchanged from the
   previous pass). RU restates it: *"white text needs to be fully inside a cyan blue
   box"*, *"text in a cyan blue box to be aligned with a text box size"*.

---

## 3a. COMMENT AUDIT — did any comments disappear?  (asked 2026-08-24)

Compared **by comment ID** against the 2026-08-23 sweep (`frameio_comments_all.json`),
which is the only baseline that exists. Result, across all three trees:

| tree | baseline | now | gone | verdict |
|---|---|---|---|---|
| WOLF / CONNECT | 47 | 203 | **5** | replaced by the same reviewer, not lost |
| WOLF / ENABLE | 10 | 52 | **0** | clean (FR added 42 new today) |
| CH product | 48 | — | **6** | 🔴 **genuinely deleted** |

- **The 5 CONNECT ones are not a loss.** All five were ES, on `API Feed_2..6`,
  reading *"Approved but top left CONNECT needs to be in ES."* Today the SAME five
  files carry a longer version: *"Top left CONNECT needs to be in ES (CONECTAR) and
  title should be Integración API."* The reviewer rewrote their own notes.
- **The 6 CH ones are real.** All FR, on OEM SPECIFIC and PRO MTF; four of those
  files now hold zero comments. Each file was re-queried DIRECTLY and returned its
  other comments normally, so the files are intact and the comments themselves were
  removed. Text preserved in **`01_work/lost_comments_FR_champion.json`** (5 of the
  6 also carried drawn annotations, which the API cannot restore — only text).
- **Not caused by this pipeline.** `comments.py` only issues GETs. The single
  destructive call in `01_work/frameio/` is `upload.py:80`, which trashes
  half-uploaded FILES during `--resume` — and deleting a file would take its
  comments with it, so that is the one mechanism to watch. No uploader was run on
  2026-08-24.
- **FR COOLANT specifically has never had comments** — on 08-23 or now. FR's
  Champion feedback only ever existed on OEM SPECIFIC and PRO MTF.

**Rule going forward: sweep and keep the JSON before doing anything else in a
session.** The only reason this question could be answered at all is that the
08-23 sweep was saved. Frame.io exposes no comment history and no author field, so
a comment that is deleted without a local snapshot is simply gone.

`comments.py` also now survives an `HTTP 404` on a file that the folder walk listed
but that no longer exists — that killed the CH sweep two thirds of the way through.

---

## 3b. IMPLEMENTED 2026-08-24

**64 copy corrections applied** to `overrides.json` (FR 47, RU 16, ES 1) via a new
`01_work/scripts/apply_review_notes.py`, driven by per-language note files
(`review_notes_{FR,RU,ES}.json`) that record every reviewer note, what was applied,
and — in `_excluded` — what was deliberately NOT applied and why.

All six jobs rebuild with `pending: 0`, `check_totem_headers.py --connect` still
passes 60/60, and `check_fonts.py` passes for all six languages.

**Fix 6 (centre bullet text on its icon) is now implemented** in
`ae_localize.jsx` — `findIconCenterY()` finds the nearest `*ICON*` sibling to the
left of a text layer that shares its vertical band, and `recenterY` targets the
icon's centre instead of the EN block's. Applied in BOTH the per-layer pass and
the group pass; the group pass had to be changed too or it would drag the text
straight back off the icon. Disable with `"iconCenter": false`.

### Tool bugs found by the dry run (worth remembering)

`apply_review_notes.py` defaults to a dry run, and that caught four defects that
would each have shipped:

1. **Runs were being stripped**, welding words together (`obtientla même`). The
   space separating two style runs lives at the edge of one of them.
2. **Case was destroyed** — the reviewer writes lowercase, the layer is a caps
   headline, so `ACCÈS À LA BASE` became `accès complet À LA BASE`. Case now
   follows the LINE, not the matched token (keying off the token shouted
   `sur son ORDINATEUR`, because `PC` is an acronym in a sentence-case line).
3. **French punctuation** — `tidy()` closed up the space before `?`, producing
   `vos systèmes?`. Only `,` and `.` close up now.
4. 🔴 **Two notes on the SAME layer clobbered each other.** The second note
   recomputed from the untouched override and discarded the first, which silently
   lost `TecAlliance :` and `fiches de sécurité`. Changes now accumulate.
   Caught only because the applied result was verified against the rebuilt job —
   the tool's own "47 changes" summary looked perfectly healthy.

Two notes needed judgement rather than literal application, both flagged in the
notes files: `des équipes commerciales` would have produced `des des équipes`, and
`FDS` → `de sécurité` would have produced `les de sécurité` (applied as
`fiches de sécurité`, to confirm with the reviewer).

---

## 3c. LAYOUT FEEDBACK — 50 notes (ES 18, FR 7, RU 25)

Separated from the copy notes because almost none of it is authorable: it is
fitter behaviour, and most of it is aimed at defects the 2026-08-23/24 re-render
already targets. **The reviewers have not seen that build.** So each line below is
marked with what it needs, and the ones marked ✅ must still be CONFIRMED ON A
RENDERED FRAME before being reported as fixed — the fit report cannot see a chip
clipping its pill.

| theme | n | status |
|---|---|---|
| **centre text on its checkmark icon** | 7 | ✅ **Fix 6, implemented today** |
| **font size must match EN** | 6 | ✅ ink-clamp + EN-size restore (in the re-render) |
| **text must stay inside its box** | 11 | ✅ container-edge rule (in the re-render) |
| **vertical centring inside a grey box** | 3 | ✅ `recenterY` + `matchEnHeight` |
| line breaks / "should be one line" / paragraph shape | 5 | ✅ paragraph reflow + authored-line guard |
| **cyan pill must EXPAND to the text** | 1 | ❌ **still shrinks the text — not fixed** |
| **chart / legend / category alignment** | 5 | ❌ **baked artwork — impossible here** (§3.3) |
| specific overlaps needing a per-layer fix | 5 | ⚠️ per-comp `_fit` work after QC |
| animation / reveal problems | 4 | ⚠️ new, see below |
| a missing icon on one option | 1 | ⚠️ `_enable` audit |

### The ones that are genuinely NEW work

- **FR `Range Analyzer_4` @196** — *"'Meilleur couverture' is disappearing on each
  side as the video progresses. The 'M' is almost fully disappearing and the 'RE'
  as well."* A slide-in / animator-range problem, not a fit problem: the text is
  wider than EN so the animator's percent range no longer covers it. The fitter
  has `_anim` percent-range handling; this comp needs it checked.
- **RU `Range Analyzer_2` @331** — *"text vs numbers animation alignment"*, and
  **`Range Analyzer_3` @88** — *"text & animation at the bottom of grey text box
  to be fixed to avoid overlaying."* Animated counters colliding with text.
- **RU `TecDoc_4` @255** — *"first text pops up in a text box with an icon, but
  option 2 which follows has no icon."* That is an `_enable` / layer-visibility
  question, and CLAUDE.md warns that these must be judged per comp against the EN
  reference, never blanket-enabled.
- **RU `TecDoc_4` @235** — *"2nd line of header — X at the end cropped."*
- **ES `Range Analyzer_3` @90** — *"Text below 'Parque automovilistico total:' is
  overlapping the numbers. Move text more to the left."* Horizontal collision with
  a live counter; `_reflow` shifts vertically only.
- **RU `Market Analyzer_3` @67** — *"Blue text box needs to be lower so it does not
  overlap the header."*

### Wolf's acceptance rules are now unanimous across three languages

The ES, FR and RU reviewers, plus Thomas on DE, independently produced the same
short list: header in-language, text inside its box, size matching EN, text centred
on its icon, pill grown to its text. Four of the five are implemented. **The fifth
— growing the cyan pill — is still open**, and it is the one Wolf has now asked for
in two languages.

---

## 4. Order of work

1. **QC the new local renders against every comment first** and close the ones
   already fixed. Nothing else is worth doing until we know the real remaining set.
2. Author the copy corrections (FR ~50, RU ~14, ES ~5) into `overrides.json`.
   These are per-layer and mechanical, but each must be located in the right comp.
3. Implement **Fix 6** (icon centring) — confirmed by two independent reviewers.
4. Investigate the RU chart text (§3.3) and scope it.
5. Re-localize + re-render **only the affected comps**, then **upload** — the
   current renders have never been delivered, which is why reviewers are still
   seeing 08-19 defects.
6. NL / IT / DE still need a reviewer.

**Rule for this pass** (from `WL_ENABLE_RERENDER_BACKLOG.md` §0): collect ALL
comments first, classify, then fix in **ONE localize per language** — not per
comment.

## 5. RENDER STATUS — the 2026-08-25 pass

Scope is **ES, FR, RU only** (Thomas, 2026-08-25: "Dont rerender NL, IT and DE
yet"). NL/IT/DE are localized with the same fixes but deliberately unrendered,
because no reviewer has looked at them — rendering them now would burn ~8 h to
produce files nobody has fed back on.

Driver: `01_work/scripts/run_connect_all_0825.sh ES FR RU`, log
`01_work/connect_render_0825.log`, per-language verify logs
`01_work/verify_{LANG}_0825.log`.

| Lang | State | Evidence |
|---|---|---|
| ES | ✅ VERIFIED CLEAN 31/31 | `checked 31 of 31 expected, failed 0 (0 missing, 0 stale)` — round 1, 05:56:47 |
| FR | ✅ VERIFIED CLEAN 31/31 | same summary line — 12:32:00, after the commit-exhaustion fix (pagefile 32 GB + reboot); TecDoc took 6 failed renders across 3 chains before that root cause was found |
| RU | ✅ VERIFIED CLEAN 31/31 | same summary line — 17:58:39, round 2 of the serial chain (`run_ru_serial_0825.sh`). The 2-parallel attempt stalled when pagefile expansion drove free disk to 0 MB; serial finished without a single new failure — see the PAR=1 rule in CLAUDE.md |

**ALL THREE REVIEWED LANGUAGES RENDERED AND VERIFIED 2026-08-25.** 93 MP4s
(ES+FR+RU × 31), every one newer than its language's re-localized aep and passing
the brightness sweep. NOT yet uploaded to Frame.io — reviewers are still looking
at the 08-19 files until that happens.

Fit stats from the localize that produced these renders (all carry Fix 6,
icon-centred headings):

| Lang | Mean scale | Full size | At floor | Icon-centred |
|---|---|---|---|---|
| ES | 0.821 | 43 | 2 | 59 |
| FR | 0.868 | 55 | 1 | 60 |
| NL | 0.866 | 59 | 1 | 59 |
| IT | 0.866 | 62 | 3 | 60 |
| DE | 0.846 | 37 | 1 | 60 |
| RU | 0.751 | 25 | 21 | 60 |

RU's 21 layers at the scale floor is the outlier and is expected — Cyrillic runs
long and Open Sans is wider than Titillium. It is the language most likely to
need per-layer `_fit` work after QC.

**Not done yet, and not to be started without Thomas:**

- **QC the rendered frames against the 50 layout notes in §3c.** The fit report
  cannot see a chip clipping its pill (proven twice), so the notes stay open
  until a frame is looked at.
- **Upload to Frame.io.** `upload_wl.py ES FR RU` — dry run first, read the
  reuse-vs-create lines, always `--resume` (these language trees already exist
  from the 08-19 delivery, so a plain `--go` writes duplicates), then prove it
  with the verifier rather than the uploader's own count.
- The four items in §3 still blocked on Thomas: cyan pill growth, RU chart
  artwork, ES Wolf→Champion on USP 4, FR's external "See comments provided for
  Wolf" document.
- FR's 42 NEW comments on the **ENABLE** pillar — a separate workstream, not
  touched by this pass.

## 6. QC ON RENDERED FRAMES — ES, 2026-08-25

First pass of the step §4.1 asks for, done the way the hard rule requires: frames
pulled from the NEW renders at the reviewer's OWN comment timestamps
(`01_work/scripts/qc_at_comments.py ES` → `01_work/qc/comment_frames/ES/`, 40
frames + `index.md`), and three of them compared against the EN reference frame at
the same frame number (`.../comment_frames/EN/`). Verdicts below are from the
frames, not from the fit report.

**✅ Headers — CLOSED.** `CONECTAR / INTEGRACIÓN API`,
`CONECTAR / ANALIZADOR DE MERCADO`, `CONECTAR / HERRAMIENTA DE RECOMENDACIÓN`,
`CONECTAR / TECDOC`. Both lines in Spanish, matching the totem. **That closes
about 20 of ES's 49 comments** — every "top left text – both lines – needs to be
in ES" note.

**✅ Icon centring (Fix 6) — CLOSED.** On `API Feed_1` @f191 all three bullets sit
on their checkmark: icon centre 943 / text centre 935, icon 1151 / text 1154, icon
1370 / text 1357. The EN reference has the same small offset (icon 940 / text 931),
so ES now matches EN rather than merely being "close enough".

**❌ Font size vs EN — REAL, and it is a RULES CONFLICT, not a bug.** On
`API Feed_1` ES body text measures ~47 px line pitch against EN's ~57 — about
0.82, exactly the reported ES mean scale. Wolf's rule is *"always do this if the
translation fits the same number of lines"*. Bullets 1 and 2 take MORE lines in ES
(5 vs 4, 3 vs 2), so their own rule does not demand EN size there. **Bullet 3 takes
3 lines in both** — by Wolf's rule it should be at EN size, and it is not, because
auto-grouping re-applies the whole group at its SMALLEST member's scale so the
siblings share one size.
So the two standing rules now contradict each other on this frame: Thomas's
*"sibling text on a frame is ONE size"* versus Wolf's *"same line count ⇒ same
size as EN"*. One of them has to give, and that is Thomas's call — it cannot be
resolved inside the fitter.

**Cyan pill — the single note splits into two different answers.**

- ✅ `Reco Tool_2` @f201 — **real.** "NÚMERO DE BASTIDOR" runs 330→800 inside a
  pill of 318→812: roughly 12 px of padding a side, against EN's comfortable
  margin. The text was shrunk to fit a pill whose width is keyframed to the
  shorter EN words. This is the `chipFit` limitation already recorded in
  CLAUDE.md, and Wolf's requested fix (grow the shape) is still unimplemented.
- ❌ `Market Analyzer_3` @f104 — **not a defect.** ES renders
  `...LUBRICANTES POR` / `[CATEGORÍA DE PRODUCTO]`, and EN renders
  `...EVOLUTION BY` / `[PRODUCT CATEGORY]`. The preposition sits OUTSIDE the pill
  in both; the ES text fills its pill just as EN's does. Wolf is asking for the
  pill to be widened to swallow "POR" — a change to the EN design, not a
  localization fix. **Ask before doing it**: it would make ES diverge from every
  other language and from the master.

**❌ `TecDoc_5` @f55 — REAL, and it is authorable copy, not fitting.** Wolf:
*"Headline layout is completely incorrect. it should be a continuous sentence."*
The frames show why. EN breaks as `DATA REFRESHED / CONTINUOUSLY` (cyan) +
`VIA INSTANT DATA / PROCESSING` (dark). ES breaks as `DATOS / ACTUALIZADOS`
(cyan) + `DE FORMA CONTINUA / MEDIANTE IDP` (dark) — so line 1 is the single short
word "DATOS", and the cyan emphasis covers a DIFFERENT span of the sentence than
EN's does ("continuously" is inside the cyan in EN, outside it in ES). Fix is a
`seg` override with the emphasis re-split to match EN plus authored line breaks
that balance the four lines; no fitter change needed.

### Still to QC

FR and RU have not been swept yet — run `qc_at_comments.py FR RU` once their
renders verify. 16 ES comments produced no frame: those are the Champion-branded
CONNECT files (see below), which this repo has never rendered.
**DONE 2026-08-25 evening — see §7.**

## 7. QC ON RENDERED FRAMES — FR + RU, 2026-08-25 evening

Same method as §6: frames from the NEW verified renders at the reviewers' own
timestamps (`01_work/qc/comment_frames/FR/`, `.../RU/`, 54 + 55 frames with
`index.md`). Every layout note below was judged on a frame, not the fit report.

### FR — fixed

- ✅ `Range Analyzer_5` @f75 — text fits its box, vertically centred.
- ✅ `TecDoc_4` @f116 — "Besoin de consulter des données en temps réel ?" fits
  its search bar on one line.
- ✅ `Reco Tool_1` @f351 — bullet 2/3 spacing even, icons centred.
- ✅ Copy corrections visible in the frames ("références stockées", "du capital",
  "Le bon produit pour tout véhicule", tool names per the totem).

### FR — still open, with the defect class named

- ❌ **Cyan pill overflow (the §3 pill item, two more instances).**
  `Market Analyzer_2` @f566: "HUILE POUR ENGRENAGES" escapes the pill on BOTH
  sides. `Reco Tool_2` @f138: "PLAQUE D'IMMATRICULATION" escapes on the right.
  Same root cause as ES `Reco Tool_2`: the pill's width is keyframed to the EN
  words and `chipFit` cannot grow it.
- ❌ **Stacked-headline collision (NEW class, 2 instances).** The cyan headline
  wraps to a second line in FR, but the dark line below it does not move, so
  they overprint: `Market Analyzer_4` @f97 ("VENTES" over "PAR RAPPORT AU
  MARCHE") and `Range Analyzer_4` @f196 ("stockées" over "MEILLEURE
  COUVERTURE" — this is what the reviewer saw as the animated "disappearing"
  text). Fix: `_reflow` the dark line below the grown cyan block, or author
  shorter line breaks. NB `_reflow` shifts DOWN only — that is the safe
  direction here.
- ❌ **`TecDoc_4` dark headline clipped at BOTH comp edges** ("(P)OUR UNE SOURCE
  DE DONNÉE(S)"), confirmed on a settled frame (t=8s) — the fitter widened the
  line past the comp itself. Needs an authored break or per-layer
  `maxWidthFactor`.
- ❌ **`Reco Tool_1` headline now reads "VÉHICULE.,"** — the reviewer's
  replacement text ended with "." and the original line continued with ",",
  and `apply_review_notes.py`'s tidy pass collapses ",." but not ".,".
  One-character override fix; also fix the tidy rule.

### RU — fixed

- ✅ **Headers everywhere**: "ПОДБОР / АНАЛИЗАТОР РЫНКА", "ПОДБОР / TECDOC"
  (TecDoc stays EN per the totem), "ПОДБОР / ИНСТРУМЕНТ ПОДБОРА ПРОДУКТОВ" —
  closes the ~10 "pillar name is not translated" comments.
- ✅ `Market Analyzer_2` @f401 — "МОТОРНЫЕ МАСЛА" fully inside its cyan pill.
- ✅ `Market Analyzer_3` @f67 — pill sits clear below the headline, text fits.
- ✅ `TecDoc_4` @f204 — the "?" is inside the search bar.
- ✅ `TecDoc_5` @f74 — paragraph inside the grey box, even padding.
- ✅ `Reco Tool_4` — all four bullets carry the reviewer's exact Russian, icons
  centred, equal icon-to-text gaps (the @f375 complaint).

### RU — still open

- ⚠️ `TecDoc_4` header — "С ЕДИНЫМ ИСТОЧНИКОМ / ДАННЫХ" takes 3 lines vs EN's 2
  and the last line sits ON the card's top edge (the reviewer's "X in the end
  cropped"). Authorable: re-break to "С ЕДИНЫМ / ИСТОЧНИКОМ ДАННЫХ".
- ❌ The ~6 baked-chart notes (country names, pie segment labels, legend
  alignment) — unchanged, impossible in this pipeline (§3.3, awaiting Thomas).

### The remaining work, consolidated across ES + FR + RU

1. **Cyan pill growth** — now demanded by 3 reviewers on 4 comps. The one
   structural fitter feature still missing.
2. **FR stacked-headline collisions** (2 comps) + **FR `TecDoc_4` edge clip** +
   **RU `TecDoc_4` header re-break** — per-comp `_fit`/override work, one FR and
   one RU re-localize.
3. **ES `TecDoc_5` headline re-split + `Mantén` etc.** (§6).
4. Punctuation fix `VÉHICULE.,` (FR).
5. Baked charts + font-size rules conflict — blocked on Thomas.

### 🔴 Champion CONNECT — 33 comments on a deliverable that is not in this repo

Of the 203 CONNECT comments, **ES 8 and FR 25 sit on `{LANG}_CH_AMF26_360Tree_...`
files** under a `Champion service / CONNECT` tree on Frame.io. `02_renders/` holds
only `WL_CONNECT` and `WL_ENABLE` for all six languages, and nothing named
`*_CH_AMF26*CONNECT*` exists anywhere on this machine. FR's 24 *"See comments
provided for Wolf"* notes — logged in §2 as pointing at a document we do not have
— are exactly these files: the reviewer is saying the Champion pillar inherits the
Wolf feedback.
So either that pillar was produced outside this repo, or it is a deliverable
nobody here is tracking. **Resolve this before declaring CONNECT feedback closed**,
because a third of the review is currently landing on files we cannot even open.

**RESOLVED 2026-08-25 — Thomas: "only focus on Wolf Connect. You dont have to
work on Champion connect."** The 33 Champion-branded comments (ES 8, FR 25,
including all 24 FR "See comments provided for Wolf" notes) are OUT OF SCOPE for
this pipeline. They stay in the sweep JSON for whoever owns that pillar; nothing
here actions them, and the remaining-work counts in this document exclude them.

## 8. FRESH SWEEP 2026-08-25 EVENING — NL, IT and DE reviews HAVE NOW LANDED

`01_work/frameio_comments_sweep_0825pm.json` (1020 comments project-wide, 733 new
since the 08-24 sweeps). **§0 is superseded: every language of Wolf CONNECT now
has a review.** The NEW Wolf-CONNECT comments:

| Lang | New comments | First-pass shape |
|---|---|---|
| NL | **141** | ~80 copy rewrites (reviewer supplies exact Dutch), ~29 font-size, ~14 box/overlap, 3 header notes |
| DE | **81** | ~34 copy rewrites incl. explicit per-bullet redistributions, 9 header notes ("Replace CONNECT by VERNETZEN top left… across all videos" — **already authored in our overrides**), rest layout |
| IT | **51** | 17 copy rewrites + a large number of literal "ok" approvals — the lightest review of the six |

All three reviewed the **08-19 upload**, so their header/size/containment notes
hit defects the current localized (but unrendered) NL/IT/DE projects already fix
— same situation ES/FR/RU were in yesterday. The copy rewrites are new work:
collect → classify → author → ONE localize per language → render (**PAR=1**, see
the CLAUDE.md rule) → verify → QC frames.

Also in the sweep, NOT CONNECT, not actioned: FR **GROW** 41 comments (a pillar
this repo has never touched), IT ENABLE 67, NL ENABLE 21, RU ENABLE 8, RU GROW 7,
IT GROW 13, and hundreds across CH product / WOLF product displays.

**8 FR CONNECT comments from 08-24 are no longer on Frame.io** — among them
"Replace 'Connecter' by 'Connect' everywhere" (the §3 header dispute, now moot
per the totem ruling) and the tool-name requests we already implemented. The
pattern reads as the reviewer retracting addressed/withdrawn notes themselves —
not data loss. All 8 remain preserved verbatim in
`frameio_comments_connect_0824.json`; nothing was re-posted, since restoring a
comment its author deliberately removed would misrepresent them.

### Environment note — the pagefile fix

The renders that produced ES ran at ~6 min/comp instead of 9–16 because Thomas
capped the pagefile on 2026-08-25 (free space 30.4 → 54.1 GB; Windows had
*allocated* 42.6 GB against a peak usage of 10.0 GB). Details and the exact
elevated-PowerShell commands are in `CLAUDE.md`. If comps start crawling again,
check `Win32_PageFileUsage.AllocatedBaseSize` before suspecting the pipeline.

## 9. FINALIZED COMMENTS — sweep 2026-08-25 late evening + full change audit

Thomas: the Wolf CONNECT reviews for all six languages are now FINALIZED on
Frame.io. A fresh full sweep (`frameio_comments_sweep_0825final.json`, 1170
comments project-wide) was diffed by comment ID against every prior snapshot
(0823 all, 0824 connect/enable/wolf, 0825 19:56). Full report:
`01_work/sweep_diff_0825final.txt`.

Final Wolf CONNECT counts: DE 106, NL 134, RU 60, FR 54, IT 52, ES 49 = 455.

### What changed between 19:56 and finalization

- ADDED 30 CONNECT comments: **DE +28** (a whole new redistribution wave on
  TecDoc_1..7 + Reco Tool + the outros, most carrying the reviewer's exact
  replacement line breaks), IT +1 (API Feed_2 "per"->"attraverso"),
  NL +1 (TecDoc_5 rewrite).
- DELETED 11 (DE 3, NL 8): all either superseded by a clearer rewrite the
  reviewer posted in the same minute, or no-ops (NL MA_4 "Replace X by X").
- EDITED 16 (all NL): final wording differs from 19:56 — e.g. Reco Tool_1
  headline is now "VOOR ELK VOERTUIG / HET JUISTE PRODUCT, / ELKE KEER /
  OPNIEUW.", Reco Tool_2 is "PRODUCT ZOEKEN / OP BASIS VAN", MA_5 bullet 5 is
  "regioverantwoordelijken".

**Perfect timing, no waste: NL and DE had not been authored yet**, so every
edit/deletion cost nothing — authoring now starts from the final text. The
worksheets `review_{NL,DE,IT}_connect_0825.md` were REGENERATED from the final
sweep and supersede the 19:56 versions.

### Did reviewer deletions invalidate any change we already made? NO.

12 CONNECT comments are gone relative to the original snapshots: ES 5 ("top
left CONNECT needs to be in ES" — retracted as addressed; our header fix rests
on the totem ruling, not on these comments) and FR 7 (tool-name translation
requests + two questions). Cross-referencing every applied note file
(ES/FR/RU/IT) against deleted+edited IDs found exactly ONE hit: the FR
Reco Tool_4 note driven by the deleted "Outil de recommendation" comment — and
that change is independently mandated by the totem menu (naming authority), so
nothing gets rolled back. **All applied ES/FR/RU/IT changes remain valid.**

### Cross-language patterns in the final feedback (fix once, check everywhere)

1. **Outro "excessive line break"** — DE says it explicitly on all 5 outros,
   NL asks for the TIK HIER 4-line redistribution on all its videos. Same
   layer in every language: author per-language, verify on all 6.
2. **"Fill the box / increase font size" + "centre on block/icon"** — the
   reviews are against the 08-19 renders, which PREDATE matchEnHeight,
   recenterY and the container-edge fix. Much of this class is already fixed
   structurally; verify per comp on rendered frames instead of authoring.
3. **Reviewer-supplied line redistributions** — author as set-mode notes with
   the reviewer's exact breaks (keepAuthoredLines preserves them).
4. **Cyan pill growth** — now 4 languages (ES/FR reviewers + DE Reco Tool_2
   f168 "extend the blue box"). The one structural fitter feature still
   missing (pill width is keyframed). Needs a decision: static-delta chipFit
   or Thomas.
5. **Bullet-to-icon vertical centring** — DE Reco Tool_4 f197, NL API
   Feed_4 f386: same class, one fitter check.

### Delivery rule (Thomas, 2026-08-25)

Re-delivered MP4s must go up as **NEW VERSIONS of the existing Frame.io files**
(version stacks) so the comment history stays attached — NOT as new files.
No uploader here supports that yet; build it into `upload_wl.py` (v4 API
version-stack endpoint) and dry-run before any `--go`. Never delete or post
comments; sweeps are read-only.

### Out of scope but now sizeable (for Thomas's awareness)

WOLF ENABLE carries fresh feedback in 4 languages (IT 67, DE 49, FR 40, NL 31),
FR+RU GROW 62, Champion service/CONNECT 74 (explicitly out of scope per
Thomas), and DE reviewed most CH product families. None of it is actioned in
this CONNECT pass.
