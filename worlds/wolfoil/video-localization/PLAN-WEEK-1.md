# Prep week plan — Tue 4 Aug → Fri 7 Aug 2026

> **Status (Tue 4 Aug, evening).** Tue done and verified. Wed's build done —
> importer, derived QC zones, generic QC — and the regression is running.
> Measured so far: 280 text-bearing root comps, 1,201 text layers, 847 unique
> phrases (777 needing a translator) across the 5 client projects; Champion
> renders at ~3 min each, better than the 3–5 min the schedule assumed.
> Found by the regression, not by review: replacing a layer's text resets
> every character to the first run's appearance, so a white product name came
> back purple at the right size, position and font. Fixed by carrying fill,
> tracking and leading per run.

Goal: on Friday, when Wolf Oil's masters and translations land, we **ingest and
start producing the same day** — no engineering left to invent.

Everything here is independent of Wolf Oil. The success test for the week is a
single regression: **re-produce the four approved pilot videos through the
generic pipeline** (no hand-written per-comp config) and get the same QC PASS.
If that holds, the pipeline is real; if it doesn't, we haven't generalized yet.

---

## Tue 4 Aug — Extraction: make every text layer machine-readable

The pipeline currently finds layers by hard-coded names. This replaces that
with an inventory of everything.

**Build**
- `scripts/ae_inventory.jsx` — walk every root comp in every client project;
  for each text layer record: project, comp, layer path (incl. precomp),
  layer name, text, separator characters, font per run, size per run, box
  size, All-Caps flag, in/out points, layer scale.
- `inventory/<project>.json` — one file per project, the single source of truth.
- `scripts/make_workbook.py` — inventory → `workbooks/<lang>.csv`, one row per
  translatable block: `video_id, comp, layer, order, source_en, translation,
  max_lines, notes`. Pre-filled with the English source; `translation` blank.

**Acceptance**
- Every section comp of all five projects appears in the inventory.
- Three comps spot-checked against After Effects by hand — text, fonts and
  sizes match exactly.
- Workbook opens cleanly in Excel with correct UTF-8 (Cyrillic included).

**Risk handled:** if Wolf Oil sends free-form translations on Friday, the
workbook is the target format we normalize *into* — the importer only ever
reads one shape.

---

## Wed 5 Aug — Import, fitting and zero-config QC

**Build**
- `scripts/ae_apply_workbook.jsx` — read a language workbook, apply every
  block to its layer: preserve per-run styling, keep `\x03` separators,
  respect All-Caps flags, then run the fit rules (headline on one line via the
  duplicate-layer test; block height ≤ EN height; condensed-font fallback for
  Cyrillic). Save via the `__fit.aep` + swap pattern (headless AE will not
  overwrite an existing project).
- `scripts/ae_qc_zones.jsx` — compute each text layer's comp-space bounding box
  across its active range (`sourceRectAtTime` + transform + layer scale), union
  with a margin, emit `qc_zones/<comp>.json`.
- `scripts/qc_generic.py` — one QC script for all videos, reading those zones,
  replacing `qc_champion_nl.py` / `qc_wolf_nl.py`.

**Acceptance (the week's key test)**
- The four pilots regenerate through extractor → workbook → importer → render
  → generic QC, with **no per-comp code**, and pass.
- Their output is frame-identical to today's approved deliverables (or the
  differences are explainable and better).

---

## Thu 6 Aug — Throughput, and finding the layout surprises

**Performance** (this is where the schedule is won or lost)
- Diagnose `GPU3 failed sanity test` (Intel Arc 140V) — GPU acceleration is
  probably falling back to CPU.
- Enable Multi-Frame Rendering for aerender.
- Replace the 15 GB TIFF sequence with a ProRes intermediate (~0.5 GB): less
  disk I/O, and disk is the current hard limit (37 GB free).
- Re-measure per-video cost for both formats, then **recompute the programme
  schedule with real numbers** and decide: one machine, several machines, or
  phased delivery. Bring that number to Wolf Oil early.

**Full-product dry run**
- All ~20 section comps of one Champion product, in Dutch, end-to-end.
- Catalogue every layout type that isn't a key-benefits or bullet slide
  (specs tables, QR slides, application lists, totem infographics) and add fit
  rules for each.

**Acceptance**
- A measured per-video cost table (product vs totem, before/after tuning).
- Every section of that product renders and passes QC unattended.
- Edge-case list closed, not just documented.

---

## Fri 7 Aug — Orchestrator, then intake and go

**Build (morning)**
- `scripts/run_batch.py` — job list (project, comp, language) → render →
  encode → QC → deliver with client naming; resumable after failure; deletes
  intermediates as it goes; supports parallel workers; writes a production
  manifest (what rendered, when, QC result, output path).

**Intake (on arrival)**
1. Take delivery of masters, translations, the `_links` folder, the Cyrillic
   font decision and the **frozen** project saves.
2. Normalize translations into the workbooks (budget half a day if free-form).
3. Retire the `CH_icon-ev.ai` reconstruction; switch Russian to the client's
   Cyrillic font.
4. Generate the full job list; start the first batch — one complete product or
   pillar — as the acceptance gate before volume.

**Acceptance**
- First real batch rendering on Friday, with QC results visible per video.

---

## Sequencing logic

Extraction before import (nothing works without the inventory); import before
QC automation (zones come from the same layer data); performance before
volume (a 2× speedup is worth more than any scheduling cleverness); dry run
before Friday (edge cases found on our time, not the client's).

## Standing risks

| Risk | Mitigation |
|---|---|
| Render time exceeds the window | Thu performance pass; then machines or phasing — decided with real numbers, early |
| Translations arrive unstructured | Workbook is the normalization target; email sent this week with the template |
| Designers keep editing the .aep files | Version freeze requested in writing (see `EMAIL-FREEZE-AND-TRANSLATIONS.md`) |
| Unknown layout types break fitting | Full-product dry run Thursday |
| Disk exhaustion mid-batch | ProRes intermediates + per-video cleanup in the orchestrator |
