# WL ENABLE round 2 — gate 3 (visual) findings register

Built from `01_work/qc/r2_visual/{LANG}/` — DELIVERED v2 | NEW pairs at each
on-head comment's own timestamp. Containment calls are measured with
`measure_card_fit.py` on the native frame, never judged by eye: the overhangs
found so far are 13–61 px on a 2160-wide frame, invisible on a contact sheet.

Legend: ✅ note satisfied · ❌ note NOT satisfied · ⏳ deferred to the measured
alignment pass (documented in `gen_iteru_r2.py`) · ⚠ needs Thomas

---

## ES — 4 comments, reviewed

| comp | note | verdict |
|---|---|---|
| `P&O Training_4` f82 | split headline into FORMACIÓN / DE FORMADORES | ✅ done exactly |
| `P&O Training_4` f82 | text centred on the checkmark icon | ⏳ deferred (documented) |
| `P&O Training_2` f242 | back to v1 breaking, −1–2 pt so *técnicos* stays in the box | ❌ breaking restored, but the line **overhangs the card by 13 px** (edge 1914, ink 1927) |
| `P&O Training_4` f193 | back to v1 breaking, −1–2 pt so *técnicos*/*mantenlos* stay in the box | ❌ words correctly restored (v2 had LOST "dentro de tu organización"), but line 1 **overhangs by 61 px** (edge 1910, ink 1971) |

## RU — 3 comments, reviewed

| comp | note | verdict |
|---|---|---|
| `Technical Services_3` f81 | 2 language labels moved down to the icon centres | ⏳ deferred — whole comp waits for the measured pass, not re-rendered |
| `PTA_2` f87 | move *технологии* up to line 2, 4 lines instead of 5 | ❌ **wrong op.** The spec used `fontSize` 63 → 59.85; the size did shrink (~5 %) but the breaks after "модули" and "охватывают" are **authored hard breaks**, so the block is still 5 lines with "охватывают" stranded. Needs a **rebreak**, moving the break so line 1 = "Облачные учебные модули охватывают". Estimated width at 59.85 pt ≈ 1217 px from x 640 → ends ≈ 1857, inside the card edge — it fits. |
| `PTA_2` f87 (drawn) | "text is barely readable, background animation is too bright" | ❌ **not addressed at all** — not in the deferral list either. The lower lines sit over the bright phone screen. Fixing it means raising the card's opacity or darkening the plate, i.e. a design change. ⚠ Thomas's call. |

## DE — 11 comments, reviewed

Julissa's DE notes dictate exact line breaks, so these verify objectively.

| comp | note | verdict |
|---|---|---|
| `P&O Training_3` f74 | 5 dictated lines | ✅ **exact match**, all five |
| `PTA_1` f134 | headline in 3 lines, VERFÜGBAR on line 3 | ✅ exact |
| `PTA_1` f134 | last paragraph, 5 dictated lines | ✅ exact — and it **restored "sich verändert."**, which v2 had dropped |
| `PTA_2` f78 | 4 dictated lines, font +≈4 pt | ✅ exact; measured **+9.6 %** (≈ +3.3 pt) |
| `PTA_2` f174 | 3 dictated lines, font +2 pt | ✅ exact; line 3 now sits over the phone artwork but stays **inside the card**, and the contrast is navy-on-white — cosmetic, ⚠ mention to Thomas |
| `PTA_3` f303 | 4 dictated lines | ✅ exact — and **restored the text v2 had cut** after "und" |
| `Lubriscan Oil Analysis_3` f80 | replace *Zersetzung* → *Ölalterung* | ✅ done |
| `Lubriscan Oil Analysis_3` f80 | expand headline box, font +2–3 pt | ✅ measured **+4 %** (≈ +2.7 pt), inside the asked band |
| `Co-Visits_2` f91 | bolden *direkt* | ✅ done |
| `Co-Visits_2` f91 | move headline lower, font +2–3 pt | 🔶 **PARTIAL** — it did move down, but the size rose only **+2.6 %** (≈ +1.4 pt) against 2–3 pt asked. ~162 px of clearance remains above the photo box, so the rest of the increase fits. |
| `Technical Services_3` f66 | back to the v1 label layout, split NIEDERLÄNDISCH as NIEDER- / LÄNDISCH | ❌ **FAIL** — layout restored and the split is there, but the **line pitch is wrong**: the two lines are 208 px apart where the cap height needs ≈110, so "LÄNDISCH" reads as an orphaned fifth item near the bottom edge of the photo instead of the second line of the word. Same family as the DE CONNECT outro line-pitch defect already in CLAUDE.md. |

## IT — 8 of 10 comments reviewed

| comp | note | verdict |
|---|---|---|
| `Technical Services_3` f183 | headline "RISPOSTE 48 ORE," one line, bold cyan; "QUATTRO LINGUE" back to regular navy | ✅ done exactly |
| `Technical Services_3` f183 | languages aligned to the middle of the checkmarks, move them down | ❌ **FAIL** — vertical alignment is right now, but **"OLANDESE" collides with the TEDESCO checkmark**: the circle is drawn through the final E. INGLESE clears its neighbour; OLANDESE is the longest label and runs into the next column. |
| `Technical Services_4` f204 | "fosse necessario" next to "cui", "consultarli nuovamente." last | ✅ exact |
| `Lubriscan Oil Analysis_2` f134 | re-add the sector list after "Off-Road" | ✅ added. ⚠ she typed *"edlizio"*; we wrote **"edilizio"**, the correct Italian — tell Thomas we corrected it rather than copying the typo |
| `Lubriscan Oil Analysis_2` f134 | headline lower, "SU TUTTI I VEICOLI" navy again | ✅ both done |
| `Co-Visits_6` f139 | "sul campo" next to "pratiche", stay centred on the icon | ✅ two lines now, and the block is centred on the icon |
| `PTA_1` f141 | replace bullet 1 with her dictated sentence | 🔶 text is exact, **but the bold emphasis was lost**: v2 had "senza interferire con le operazioni quotidiane" bold, the new render is all regular after "Forma i tuoi team". The sibling bullet still carries its bold, so the frame is now inconsistent. She dictated words, not styling. |
| `P&O Training_5` f354 | 3 line-break/removal instructions + icon alignment | ✅ all three wording/break instructions done (bullet 1 shortened, "errati," moved up, "team," moved up); alignment half deferred. ❌ **but it introduced a styling bug — see below** |
| `Lubriscan Oil Analysis_5` f354 ×2 | move "con dati reali" up; align 1/2/3 to icon middles | ⏸ **not yet reviewed** — the Read tool is blocked (see below) |

### IT `P&O Training_5` — a new defect class, now gated

The last bullet renders as "non in un raccoglitor" + a **BOLD "e"**. Measured on
the frame: that glyph carries **22.1 ink px/column against ~15.8 for the other
round letters on the same line** — ~40 % more, i.e. a different weight.

Root cause, found in the spec rather than guessed: the rebreak is
**one character longer** than the text it replaces —

```
before: 'Mantieni le conoscenze all’interno del tuo\rteam, non in un raccoglitore'   (71)
after : 'Mantieni le conoscenze all’interno del tuo team,\r non in un raccoglitore'   (72)
```

it added a space before "team," while keeping the space in front of "non". Runs
are (font, size, colour) over **character offsets**, so every run after the break
shifts by one and the final character falls outside the last run entirely — it
then renders in the fallback style, which here is the bold. **The word-multiset
gate cannot see this: not a single word changed.**

Fix: `lines: [..., 'non in un raccoglitore']` — no leading space — which restores
the original length exactly.

**Swept across the whole round: 29 rebreak ops, and this is the only one that
changes character count.** `check_words_r2.py` now asserts length as well as
words, so it returns rc=1 on this and cannot let the class recur.

## FR — 5 of 24 comments reviewed

| comp | note | verdict |
|---|---|---|
| `Co-Visits_3` f161 | "SUR LE TERRAIN" bold + cyan | ✅ done. ⚠ separately, "répo\|ndent" is **half-bold** in this comp — in the delivered cut too, so pre-existing, and it is the same defect class she flagged on `Technical Services_2`. Not ours to fix unasked; Thomas's call. |
| `Co-Visits_4` f114 | move "et améliorer" next to "en gamme" | ✅ exact |
| `Co-Visits_4` f114 | bolden "aident à présenter les produits" + "taux de conversion" | ✅ both, and the bold spans wrap across lines correctly |
| `Co-Visits_2` f350 | v1 breaking, −1–2 pt so "enjeux" stops coming off the box | 🔶 **MARGINAL** — measured card edge **1893**, ink ends **1885**: inside, but with **8 px** of clearance where the line below has 90. It grazes the boundary on a comp she has now complained about twice. |
| `Co-Visits_5` f243 | v1, −1–2 pt, move "et" to the next line, stay centred on the icon | ❌ **FAIL** — "et" moved and the block is 4 lines as asked, but line 2 now ends at **1949 against a card edge at ~1917**: "…de vos client**s**" sits ~30 px outside the card, on the photo. |

### The systemic cause behind the containment failures

The ES and FR misses are not independent. Every one of them comes from the same
instruction shape — *"go back to the previous version and reduce the font 1–2
points"* — and the specs implement the first half as a **restore of the v1 box
width and position**.

That is the geometry that produced the overflow in the first place. On FR
`Co-Visits_5` the restored box is **1484 px wide from x 632, so its right edge is
x 2116 — but the card art ends at ~1917**. AE wraps box text at the BOX, so it
happily sets a line 200 px past the card, and no font reduction inside her stated
1–2 pt closes a 200 px gap (2 pt buys ~8 px here). CLAUDE.md already records this
as the container-edge rule: *the container is the EN box, never the comp edge* —
and a v1 box that overhangs the card is not a container either.

**Correct fix for this class: cap the box at the card edge (`boxW` ≈ card_right −
text_left) so the wrap happens where the art ends, then apply her 1–2 pt.** The
size reduction alone cannot do it, and going far enough on size alone would
overshoot what she asked for.

**Risk population — 20 comps carry a v1 geometry restore**, 12 of them FR:

```
DE  Co-Visits_2 · Lubriscan Oil Analysis_3 · Technical Services_3
ES  P&O Training_2 · P&O Training_4
FR  Co-Visits_2 · Co-Visits_5 · Lubriscan Oil Analysis_2 · P&O Training_3 ·
    P&O Training_4 · PTA_1 · PTA_2 · PTA_3 · PTA_4 ·
    Technical Services_1 · Technical Services_2 · Technical Services_3
IT  Lubriscan Oil Analysis_2 · Technical Services_3
NL  Technical Services_3
```

Every one needs measuring before delivery. Four of the five checked so far are
over or grazing.

### Also worth recording: FR was the only language using a relative op

`enable_r2_spec_FR.json` carries **11 `fontScale` ops, none with an `expect`
guard**; every other language emits absolute `fontSize` with a guard. The
save-forcing second pass therefore applied all 11 twice, and
`enable_r2_fix_FR_fontscale.json` set the intended absolute sizes afterwards. The
correction looks right — Co-Visits_5 L5 went to the intended 83.1 with an
`expect` on the doubled 81.63 — but it means **FR's font sizes reached their
current values by a repair, not by the original spec**, which is worth knowing
while judging FR's remaining comps.

---

## Pattern to carry into the rest of FR / NL

Every "go back to the previous version and reduce the font 1–2 pt" note is the
same shape, and ES got it half-right twice: **the line-breaking was restored but
the size reduction was too small, so the wider line still crosses the card edge**
— the precise thing the note asks to prevent. Measure each one; do not eyeball.

The RU miss is a different shape and worth watching for: a **font-size op used
where a rebreak was needed**. A size change cannot merge two authored lines.

---

## Tooling caveat found while measuring

`measure_card_fit.py` is only valid where the card sits on a **non-blue** photo.
On RU `PTA_2` the deep-blue phone/gradient background matches the navy ink test
across the whole frame and both the card-edge vote and the ink extents are
garbage (it reported a 710 px overhang on a card it had mis-located). For those
frames, stack native crops of delivered vs new and read them directly — which is
how the RU line-count finding above was established.
