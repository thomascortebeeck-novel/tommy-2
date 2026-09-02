# WL ENABLE — re-render backlog (open items for the next pass)

**Read this first when Wolf's feedback arrives and a re-render is on the table.**
Everything here is a KNOWN issue that no automated check in this repo will ever
flag. `verify_renders_enable.sh` only sweeps brightness — it proves a file is not
black and not missing. It cannot see layout, size or wording, so a language can
report `checked 31 of 31 expected, failed 0` while carrying every defect below.

**DELIVERED to Frame.io 2026-08-21** — all 186 files verified `transcoded`
(`python 01_work/frameio/verify_enable.py`). Everything below shipped WITH the
listed defects, deliberately: Wolf needs to see the videos to give the feedback
that the next pass will fold these fixes into.

Created 2026-08-21. Sister docs: `WL_ENABLE_PLAN.md` (how the pipeline works),
`CLAUDE.md` (hard rules).

---

## 0. How to run the feedback pass (read before starting)

Wolf reviews on Frame.io and comments per clip. Fold their comments together
with the known defects below into ONE pass per language — that is the whole
reason ES/FR/NL/IT were shipped with known issues rather than fixed first.

1. **Collect the Frame.io comments first, all of them, before touching AE.**
   Comments hang off each file; walk the delivered tree with
   `01_work/frameio/verify_enable.py` as the file-id source and pull comments per
   asset. Write them into a single list keyed `{LANG}|{tool}_{n}|comment` so one
   localize pass can satisfy every note for that language.
2. **Separate the three kinds of note**, because they are fixed in different
   places and confusing them wastes a whole render:
   - *wording* → `overrides.json` (`"{LANG}": {...}` payload) or the client xlsx
   - *layout/size/padding* → `_fit` knobs in `overrides.json`, or a fitter change
   - *"this is not what the totem says"* → `check_totem_headers.py`, and the
     totem xlsx is the naming authority, not the video
3. Apply the fixes below FOR THAT LANGUAGE at the same time.
4. Then the checklist in section 6.

**Anything the fitter should learn permanently belongs in `ae_localize.jsx`, not
in per-layer overrides.** Every defect Thomas reported this round turned out to
be a general rule (containment, paragraph reflow, equal padding), and each one
fixed dozens of layers at once. Reach for a per-layer `_fit` override only after
you are sure the rule does not generalise.

---

## 0b. Open questions — need an answer from Thomas / Wolf

None of these block anything; all of them change what the next pass does.

1. **WL CONNECT RU was delivered in Noto Sans, not Open Sans.** The brand rule
   ("all Wolf products & services use Open Sans for Cyrillic", Thomas
   2026-08-20) was created AFTER those 31 RU videos shipped. Does it apply
   retroactively? If yes: re-localize + re-render + re-upload CONNECT RU — and
   note the 19 GB `(Footage)` folder was deleted on 2026-08-20 to make disk room,
   so it must be re-downloaded from Thomas's Dropbox link first.
2. **Two typos in Wolf's own EN copy**, which are therefore in the DELIVERED EN
   reference videos as well as the translations:
   - `P&O Training_4`: "transfer knowledge **internall**." (should be "internally")
   - `PTA_5`: "Learn anywhere, **antime**, on any device" (should be "anytime")
   Fix in the EN masters too, or leave EN as-is and correct only the translations?
3. **ES `Technical Services_1`**: "devoluciones,disputas de garantía" — missing
   space after the comma, as the client wrote it. Fix silently, or leave?
4. **RU ragged paragraphs** (section 3b) — fix in this pass? Recommended yes.
5. **IT padding** (section 2) — bring IT in line with DE/RU? Recommended yes,
   otherwise the six languages are not visually consistent.

**Missing assets: NONE for ENABLE** (but do NOT generalise this to CONNECT --
see the warning below).** All 31 comps × 6 languages rendered from the
client's own source package; the only unresolved footage in the project sits on
DISABLED layers inside the totem NAVIGATION comps, which are not deliverables
(proven per-comp by `ae_probe_deliverable_footage.jsx`, not by the project-wide
missing count, which is misleading). Nothing further is needed from Wolf to
re-render ENABLE.

> **Do not carry this conclusion over to CONNECT.** On 2026-08-23 the same
> reasoning was applied to a CONNECT footage item that `winfix_report.json`
> listed as "target file does not exist" -- it was dismissed as nav-comp,
> non-deliverable. It was not: `Market Analyzer_2` uses it, and the comp rendered
> BLACK from 15s to the end in ES, from the untouched EN master too. The file was
> in the restored package but only under
> `Imported comps/...Navigation.aep/Assets/Video footage/`, not at the path the
> comp reads. Fixed with a hardlink. **Check per comp with
> `verify_footage.py`, which now asserts every REFERENCED media file is present,
> and read aerender's own log -- it named the missing file in plain text while
> the brightness sweep only said "BLACK".**

---

## 1. ES / FR / NL — rendered before the container-edge fix (MUST re-localize)

**What is wrong:** text crosses the boundary of the card around it. Thomas's
example was `NL_WL_AMF26_360Tree_HOME-ENABLE-TRAINING_PTA_1` — "hou je kennis op
peil," hanging outside its card. Also visible on `NL ... Lubriscan Oil
Analysis_2`, where the text reaches the chip's inner edge while EN has clear
padding. Cause: the fitter's only horizontal bound was the COMP edge
(`comp.width - 40` = 2120 px), so the wrap repair widened boxes straight through
the card art — 42 NL layers were widened, some to 1549 px.

**Fixed in code on 2026-08-20**, but fitting is baked into the `.aep` at localize
time, so these three languages carry the old behaviour in their renders.

**Action:** full **re-localize**, not merely a re-render. Re-rendering the
existing aeps reproduces the defect exactly. Then re-render, re-verify, QC.

**Decision (Thomas, 2026-08-20):** do NOT do this in isolation — fold it into the
same pass as Wolf's feedback so those languages are re-rendered once, not twice.

---

## 2. IT — rendered before the vertical re-fit (padding is lopsided)

**What is wrong:** IT is contained correctly (no text outside cards) but predates
`matchEnHeight`. Where a translation needed one more line than EN, the block grew
DOWNWARD into the gap below, so bottom padding is visibly tighter than top.
Clearest on `IT ... Co-Visits_5`: 5 lines where EN has 4, last line "adatti."
crowding the box bottom.

Measured on the delivered IT: **55 of 126 layers** sit past where EN's text
ended, **28 of them by more than one line (80 px)**, 12 by more than 110 px.

**Decision (Thomas, 2026-08-21):** keep IT as delivered for now; apply the re-fit
only to what renders from DE onward. So IT is a KNOWN-INCONSISTENT language —
DE and RU have even padding, IT does not.

**Action next pass:** re-localize IT (it now picks up `matchEnHeight`
automatically from `build_jobs.py`) and re-render. ~30 min localize + ~2.5 h
render. Expect IT's mean scale to drop from 0.938 to roughly DE's 0.816.

---

## 3. RU — heavily compressed (Cyrillic/Open Sans itself is CONFIRMED good)

RU came out far more compressed than the others, because Russian strings are
longer than EN and Open Sans has taller metrics than Titillium — squeezed from
both directions:

| | IT | DE | RU |
|---|---|---|---|
| mean scale | 0.938 | 0.816 | **0.753** |
| layers at full size | 74/126 | 16/126 | **5/126** |
| still taller than EN at the 0.70 floor | — | 8 | **28** |

Two open questions for the next pass:

- **Is RU legible at this size?** If not, the lever is
  `matchEnHeightMinScale` (0.70) — raising it trades padding back for size, or
  per-comp `allowGrowDown` overrides give specific cards more room.
- **28 RU layers never reached EN height even at the floor**, so they keep some
  tight bottom padding regardless. Those need per-layer attention, not a global
  knob.
- **Open Sans for Cyrillic: CONFIRMED on a rendered frame 2026-08-21.**
  `RU ... PTA_1` shows correct Cyrillic in Open Sans — no serif substitution,
  bold emphasis intact, header and button translated. This needed checking on a
  frame because `missingFonts: []` proves nothing (AE substitutes silently, and
  that same reassurance already cost a render pass on Titillium-Bold). No longer
  an open item; re-confirm only if the RU font map changes.

---

## 3b. RU paragraphs are RAGGED — reflow never fired (open question for Thomas)

Confirmed on the rendered frame `RU ... PTA_1` (2026-08-21): the Cyrillic is
correct Open Sans, contained inside the card, bold emphasis intact — but the
paragraphs break badly, short stragglers alternating with full lines:

```
Обучайте свои команды
технологиям                   <- short
смазочных материалов,
особенностям                  <- short
различных сегментов транспорта
и новинкам ассортимента онлайн,
```

**Why it escaped the paragraph-reflow fix:** the reflow only triggers when the
box WRAPS (`wrapsNow()`). RU is shrunk hard by `matchEnHeight` (mean scale
0.753), so the text fits inside the translator's authored line breaks and never
wraps — so reflow fired on only **7 RU layers**, against 28 on IT. The authored
breaks were chosen for EN line lengths and are simply wrong for Russian.

**The fix** is one condition: reflow eligible body text whenever it is a box
paragraph, not only when it wraps, so AE fills the lines evenly (this is exactly
what makes the IT frame read well). Guards stay as they are — short text,
all-caps and under-3-line text are still left alone, so headlines are safe.

**Cost:** re-localize RU (~2 h) + re-render (~3 h).

**Status: PUT TO THOMAS 2026-08-21, awaiting his call.** RU shipped as-is for
now. This is the same "not one paragraph" defect he rejected on ES, so it should
be fixed in the feedback pass at the latest. NB the same condition change would
also improve ES/FR/NL/DE when they are re-localized.

## 4. Client-copy issues to raise with Thomas / Wolf

Not ours to silently fix — they are in the client's own source copy:

- `P&O Training_4` EN: **"internall."** (double L)
- `PTA_5` EN: **"antime,"** (should be "anytime,")
- ES: **"devoluciones,disputas"** — missing space after the comma

---

## 5. Things deliberately NOT chased (do not re-investigate)

- **Error 6662 / "out of disk space"** — intermittent, converges on re-queue.
  Ruled out: AE disk-cache prefs, `-mem_usage`, hardware H.264 (OFF is worse),
  serial vs parallel, the project file. See CLAUDE.md.
- **AE "wedging" on launch** — it is the **Crash Repair Options** modal, which
  has an empty window title. `ae_start.sh` now detects and dismisses it. Do not
  re-investigate RAM/prefs/services.
- **Disk swinging 14 GB ↔ 40 GB during renders** — that is `pagefile.sys`
  expanding and contracting (39–47 GB) under render memory pressure, not a leak.
  Not fixable from here: capping the pagefile and `powercfg -h off` (would free
  12.68 GB of `hiberfil.sys`) are SYSTEM settings for Thomas to change.

---

## 6. Checklist for the next pass

1. `git pull` / confirm `ae_localize.jsx` still has: container edges from the EN
   box, paragraph reflow, `matchEnHeight`, symmetric `recenterY`, group re-centre.
2. `python 01_work/scripts/check_fonts.py {LANG} WLENABLE` — exit 1 = stop.
3. `python 01_work/scripts/check_totem_headers.py {LANG}` — header wording.
4. Localize ALL languages in ONE AE session (`localize_all_enable.sh`).
5. `python 01_work/scripts/check_containment.py {LANG} WLENABLE` — must print
   `overflowing container : 0` and must NOT show `container == EN ink` high.
6. Render, then `verify_renders_enable.sh` — and re-run it YOURSELF; do not
   trust the driver's own exit code.
7. **QC frames per language on the RENDERED FRAME**, several timestamps per comp.
   RU first.
