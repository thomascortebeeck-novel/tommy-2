# ES CONNECT — round-2 edit plan (2026-08-29)

4 un-approved comps, 7 comments, all from Julissa Silverio. **Only what the
comment says.** Everything else on these frames stays as delivered (V2).

Measurements are INK, taken at each comment's own frame from the delivered V2
(`00_source/delivered_reference/CONNECT_v2/ES/`), the previous cut V1
(`00_source/delivered_reference/CONNECT/ES/`) and, where the comment does not
name a target size, the EN reference (`_Export/`). Cap height and line pitch are
the comparable quantities; `sourceRect` on box text reports the BOX, not the ink,
so it cannot size anything.

Baselines: aep snapshot `ES_..._0829frozen.aep`; V2 mp4s snapshot in
`00_source/delivered_reference/CONNECT_v2/ES/`.

---

## 1. API Feed_3 @f74 — "headline ... in previous version was better"

Wording and line breaks are IDENTICAL in V1 and V2. The only difference is size.

| | cap h | "FUNCIONALIDADES" w | pitch |
|---|---|---|---|
| V1 | 100–102 | 1172 | 152 |
| V2 | 77–79 | 895 | 116 |

Consistent ratio **V1/V2 = 1.310** across all three measures.

**Edit:** scale the headline's font size and leading by **×1.310**.
**Check:** widest line returns to ~1172 px, centred on 1080 (V1 centre = 1082).
Do not touch the top-left header — V2's `CONECTAR / INTEGRACIÓN API` is the
corrected totem wording.

## 2. Range Analyzer_4 @f101 — "MENOS REFERENCIAS should be capitalized"

Line 1 renders `Menos referencias,` in cyan bold sentence case; line 2
`MÁS COBERTURA` is caps. So this layer does **not** carry AE All-Caps styling and
the stored case is real — the standing "case-only edits are never applied" rule
does not apply here.

**Edit:** line 1 → `MENOS REFERENCIAS,`.
**Check:** current ink w1092; caps grows it roughly 8–12 % (~1200), centred that
is x 480–1680 in a 2160 comp, so it must still hold ONE line. Re-measure on the
frame — if it wraps, that is a regression, not the fix.
Cross-language note: FR/IT/DE/RU carry the same instruction on their own
`Range Analyzer_4`; each is applied in that language's own pass.

## 3. TecDoc_4 @f188 — "remove line spacing ... both lines same font size, use the bigger one"

| | line 1 cap h / w | line 2 cap h / w | pitch |
|---|---|---|---|
| EN | 104 / 1810 | 110 / 1557 | 155 |
| V1 | 73 / 1210 | 79 / 1773 | 154 |
| V2 | 64 / 1027 | 68 / 1506 | **136** |

Line 2 is the bigger one in V2 (68 vs 64).

**Edits:** line 1 font size **×1.0625** (64→68); pitch **136 → ~99**
(EN's 155 at cap 107, scaled to cap 68 = 98.5).
**Check:** line 1 ink grows 1027→~1091; both cap heights equal on the frame.

## 4. TecDoc_4 @f377 — "increase font size of 'Firma un contrato con...'"

3-line paragraph. V1 cap h 49/50, widths 1063/1101, pitch 61. V2 cap h 45/46,
widths 979/1015, pitch 56. Ratio **1.086**.

**Edit:** scale **×1.086**, i.e. back to the V1 size the client accepted in
round 1. She asks only for "increase"; V1 is the defensible target because it is
the size she already approved.
**Check:** widest line ~1101 px, still 3 lines, inside its container.

## 5. TecDoc_5 @f128 headline — "remove line spacing between DE FORMA CONTINUA and MEDIANTE IDP. Make font size bigger."

Not a V1 restore — V1's headline was worse (`DATOS ACTUALIZADOS DE` alone on
line 1, then a 230 px gap). V2 restructured it correctly. **EN is the size
authority here** because the comment gives no target.

| | cyan l1 | cyan l2 | navy | pitches |
|---|---|---|---|---|
| EN | cap 102 / w1109 | cap 102 / w978 | cap 110 / w1199 | 153, 150 — uniform |
| V2 | cap 81 / w1117 | cap 81 / w1087 | cap 85 / w763 | 123, **158** |

EN runs all three lines at one uniform pitch with no extra gap — exactly what is
being asked for.

**Edits:** scale the headline **×1.26** (cap 81 → EN's 102); set the navy line one
uniform pitch (~151) below cyan line 2 instead of 158-at-the-old-size.
**Check:** widest line 1117→~1408 px. Safe — EN TecDoc_4's headline runs to 1810
in the same design. Confirm the navy layer's Position is not keyframed before
moving it; if it is, shift every key by the same delta.

## 6. TecDoc_5 @f128 white box — "was much better in the previous version. Change it back."

| | lines | cap h | widths | pitch |
|---|---|---|---|---|
| V1 | 3 | 65/62/63 | 1412/1441/1402 | 81 |
| V2 | 3 | 50/48/49 | 1301/1210/742 | 62 |

Ratio **1.306**, and the line BREAKS differ (V1 breaks after "permite" /
"de los"; V2 after "actualizar" / "las").

**Edit:** restore V1 size (×1.306) **and** V1's line breaks.
**Check:** widest 1441 px inside a card whose inner box is ~1579 px — ~70 px
padding each side, which is what V1 had.

## 7. TecDoc_5 @f297 white box — "was not meant to be changed. Previous version was great, change it back."

| | lines | cap h | widths | pitch |
|---|---|---|---|---|
| V1 | 5 | 57/64/49/64/64 | 1386/1351/1190/1311/710 | 79 |
| V2 | 5 | 49 × 5 | 1391/1131/1248/**233**/543 | 60 |

V2 strands `disponibles` on a line of its own (w233) — the defect she is naming.

**Edit:** restore V1 size (**×1.31**) and V1's line breaks.
**Check:** 5 lines, none stranded, widest 1386 px inside the box.

---

## Not in scope on these comps

The V2 search-bar text on TecDoc_4 wraps to 2 lines where V1 held 1. Nobody
commented on it and it was a deliberate round-1 fix (text scaled to FIT the bar,
which even the delivered EN overflowed). Leave it.

---

## APPLIED 2026-08-29 19:55 — `fix_es_connect_r2.jsx` + `fix_es_connect_r2b.jsx`

Backup `ES_..._0829frozen.aep`; recorded in `aep_save_manifest.json` as touching
exactly these 4 comps, so the staleness check does not condemn the other 27.

**The probe overturned two of the assumptions above, and both mattered:**

1. **Scale, not fontSize, carries the size difference on TecDoc_4/5.** Both
   headline layers report the SAME fontSize; L4 layers are keyed 100→108 while
   the TecDoc L5 layers are keyed **106.44→114.96**. Identical fontSize, 6.4 %
   bigger render — exactly what Julissa reports on TecDoc_4. Fixed on Scale.
   (The keys are a slow ~8 % zoom across the whole clip, not a slide-in, so
   there is no "settled" time; the offset is constant and real.)
2. **The authored headline size is fontSize 140 / leading 150**, confirmed twice
   over: API Feed_3's V1/V2 ink ratio 1.310 × 107.03 = 140.2, and TecDoc_5's
   EN cap 102 / current 81.4 = 1.253 × 111.92 = 140.2. Restoring it reproduced
   V1's ink to the pixel — `DOS` 246→**246.9**, `FUNCIONALIDADES` 1172→**1172.6**.

| # | comp | edit | result |
|---|---|---|---|
| 1 | API Feed_3 L4+L5 | fontSize 107.03→140, leading 114.68→150 | ink 188.8→246.9 and 896.5→**1172.6** = V1 |
| 2 | Range Analyzer_4 L4 | `fontCapsOption` → ALL_CAPS (was 11012 NORMAL; sibling L5 already 11014) | see correction below |
| 3 | TecDoc_4 L4 | Scale ×1.0644 → matches L5's baseline | cap 62.9→66.9 vs L5's 67.7 |
| 3 | TecDoc_4 L5 | Position −46 comp px (calibrated) | pitch 143.0 → **97.0** |
| 4 | TecDoc_4 L9 | fontSize/leading ×1.08 | ink 1015.8→1097.1, box 1122.4 holds it |
| 5 | TecDoc_5 L4+L5 | fontSize→140/150; L5 +24.3 px | pitch now uniform 153.1 / 153.0 |
| 6 | TecDoc_5 L9 | ×1.345, box→1500 | 3 lines, ink 1481.8 |
| 7 | TecDoc_5 L8 | ×1.315, box→1430 | 5 lines, ink 1393.6 (V1 1386) |

### Correction pass — what pass 1 got wrong

- **Range Analyzer_4 wrapped.** ALL CAPS grew the ink ~25 %, not the ~10 %
  estimated (lowercase x-height → caps is a bigger jump than it looks), so it
  crossed the 1285.9 box and broke to 2 lines: w 1092.8→856.0, h 115.6→**258.7**.
  Julissa asked for capitalisation, not a size change, and the sibling line sits
  at the same size in a 1496.9 box — so the box was widened to match the sibling
  rather than the text shrunk. Now **1 line, ink 1341.1**.
- **Both TecDoc_5 white boxes came out wider than V1** (1481.8 vs 1441, 1455.7 vs
  1386) because a 1470 box was guessed rather than derived. Box width was then
  SEARCHED for V1's ink width while holding the line count: L8 landed at 1393.6
  (target 1386). L9 could not go below 1481.8 without taking a 4th line, so it
  keeps 3 lines at +2.8 % on V1's width — judge it on the render.

Position shifts were self-calibrated (probe +100 units, measure comp-px delta,
apply the remainder); both reported `perUnit=1.0000`, i.e. these layers are in
fact 1:1 with comp space here, but the calibration is what proved it.

### Correction pass 3 — the matte, again

The first render showed TecDoc_4's second headline line **sheared off at the
top**: h 68→51 at unchanged width 1506. Sampling f188/200/230/280/340 pinned the
top at **y=727 on every frame** — a constant clip line is a static matte edge, not
a reveal still in flight. Moving L5 up 46 px had pushed it above the revealed
band. This is the rule CLAUDE.md and the playbook both carry, paid for again:
**a matte-revealed layer must not be moved.**

Repair (`fix_es_connect_r2c.jsx`): restore L5 to y=756 (inside its band) and take
the same 46 px out of the other side by moving L4 **down** to y=659. Pitch stays
97, gap 30.1, and both lines render at full height (67 / 68).

## VERIFIED 2026-08-29 20:45 — all 7 comments, on rendered frames

| # | comment | evidence |
|---|---|---|
| 1 | API Feed_3 headline | h 101/103/103, w 246/1172/1064 — **V1 was 100/103/102, 246/1172/1063** |
| 2 | Range Analyzer_4 caps | one line, ink 1092→1339, reads `MENOS REFERENCIAS,` matching its sibling |
| 3 | TecDoc_4 same size + no gap | 67 / 68 cap, pitch 97; EN's pitch:cap ratio 1.45, ours 1.44 |
| 4 | TecDoc_4 paragraph bigger | h 49/49/39 w 1057/1096/755 — **V1 was 49/50/39, 1063/1101/758** |
| 5 | TecDoc_5 headline | cap 102 = EN, pitch **153 / 153 uniform** (was 123 / 158) |
| 6 | TecDoc_5 box @f128 | 3 lines at V1's break points, inside the card |
| 7 | TecDoc_5 box @f297 | 5 lines, stranded `disponibles` gone, inside the card |

**Regression sweep** (whole-frame diff NEW vs V2 at every comment frame): every
changed band falls on a commented element. The two bands flagged outside the
expected list on `TecDoc_4 @f377` are the f188 headline still on screen at that
timestamp — the intended change, not drift.

**Gates:** `verify_brightness.sh ES` → **4 ok of 4 expected, ALL CLEAN, exit 0**
(3 correctly `CURRENT-EXEMPT` via the save manifest, TecDoc_4 `CURRENT`).
`check_totem_headers.py --connect ES` → exit 0, all headers still match the totem.

**ES is ready for Gate C (version-stack upload) on Thomas's OK.** Not uploaded.

## Verification gate for ES

1. Re-render only these 4 comps, PAR=1, watchdog up.
2. Re-measure every number in the "Check" lines on the NEW frame.
3. Diff the rest of each frame against the V2 snapshot — anything else that moved
   is a regression to repair, not a bonus.
4. `check_totem_headers.py --connect ES` must stay 10/10.
