# PLAN V2 — one import path, keep-size layout, new sources (17 Aug)

Trigger: Wolf's review of the OEM push surfaced two more issue classes on top
of everything v1 has patched around, and Peter delivered "Final Packages" —
corrected AEP sources for all five Champion product projects.  Thomas: step
back, simplify, start over from rules that match what Wolf actually wants.
First product family: **COOLANT**.

## 1. Review: where the machine actually breaks

The pipeline is ten stages.  Seven of them move or verify bytes and have not
produced a client-visible defect since they stabilised: inventory/extraction,
render orchestration (30–36 videos/h + watchdog), QC zone derivation,
delivery naming, frame.io upload + ledger, tracker sync.  **Keep all seven.**

Every defect Wolf has reported traces to the three stages that *infer*:

| stage | what it guesses | evidence |
|---|---|---|
| deck import | which translated words belong to which layer and row | 0W-30_7: red 175pt title got 79 chars of body copy, same failure in 5 languages; audit 17 Aug: 21 length-outliers + 7 dangling lead-ins **inside the accepted path** (`run-logs/item_pairing_audit.csv`) |
| fit | how to make long text fit (shrink factors, refit passes) | shrunk type Wolf rejected (R6), frame-edge crowding (R9.3), and the DE checklist gap: text rows changed, icon spacing didn't |
| recovery | what to do when deck and master structure disagree | 12 strategies across 2,917 lines of `import_client_copy.py`; each new deck shape added one |

Root pattern: **when the deck's structure and the master's structure disagree,
v1 guesses and ships the guess.**  Guessing is why defects surface at Wolf's
desk instead of ours.

## 2. The v2 rules (Thomas, 17 Aug)

- **R-V2-1 — authorities.** The translation deck is the authority for TEXT;
  the EN master is the authority for STRUCTURE (which layer is a title, how
  many rows an item has).  EN-only conventions (leading "-" bullets) never
  enter the translation.  When the two authorities cannot be reconciled by
  arithmetic, the unit goes on a **review list** — it is never guessed.
- **R-V2-2 — size.** Master font size is kept.  Shrinking is the last rung of
  the ladder and always flagged.
- **R-V2-3 — composition.** Spacing between items (bullets, checklist rows)
  is the master's.  First preference: re-break the translation to the EN
  item's row count so nothing else has to move.  (This alone kills the DE
  double-gap: DE text on the same 3 rows the EN occupies.)
- **R-V2-4 — overflow ladder**, strictly in order:
  1. re-break to the EN row count (composition untouched);
  2. widen the text box toward the comp's safe boundary (e.g. up to the black
     side panel in COOLANT_7);
  3. add a row and shift everything below the item down by one leading,
     within the safe area;
  4. shrink minimally + flag for review.
- **R-V2-5 — boxes.** Text carried by a drawn shape (red banner in
  COOLANT_2, ADDITIVES/WATER/GLYCOL cards in COOLANT_3-COMPOSITION): the
  shape grows with the text.
- **R-V2-6 — protected zones.** Text never enters: the black side panel,
  animated icon regions (COOLANT_11 thermometer), pack shots.  Zones are
  derived per comp from layer geometry in the AEP — icon layer bounds over
  the animation's time span — not eyeballed from pixels.

## 3. What gets deleted or retired

- **Import:** 12 matching/recovery strategies → **one** item-based path plus
  hard gates.  Segment both cells into items (blank-line / "-" boundaries,
  already written: `cell_items`), pair, then validate each pair:
  (a) length-ratio vs the cell's own EN→TR expansion norm,
  (b) no item ending on a lead-in word ("Entwickelt für"),
  (c) a title layer accepts at most ~EN-length × small factor,
  (d) word conservation (exists).
  Any gate failure → `run-logs/import_review_<LANG>.csv`, not a guess.
- **Fit machinery:** fit factors, refit_from/refit_pairs, shrink-first — all
  retired in favour of the ladder.
- **Process:** no cross-product mega-waves until a family is proven.  One
  product family at a time, import → apply → render one language → look →
  six languages → deliver.
- **Sources:** one canonical package (Peter's 17 Aug "Final Packages") for
  all five projects.  The paint-fail rebuild workarounds should die with the
  corrected artwork — verify, don't assume.

## 4. Phase 0 — rebase on the new sources (today)

Package contents (Dropbox, Peter Van den Neucker): five project folders —
Coolant_Gear oil, e pulse, Engine oil HD, OEM Specific, Pro Racing.
Downloading to `packages/_incoming_17aug_newaep/`.

1. ~~Stop the v1 wave~~ **DONE 12:29** (Thomas's OK): watchdog 7784 killed
   first, then driver 34800, then AfterFX.  Last output (ES FS_9) finalized
   cleanly — no partial to delete.  Note: the wave's own log shows PRO RACING
   0W-40 MS_3/4/5 "apply failed" on the old sources, one more sign the old
   Pro Racing artwork was broken.
2. **DONE 12:49.** Downloaded (16 GB), extracted, moved to `C:/wolfpkg/ch17/`
   (deepest footage path was 344 chars at the original location — 84 past the
   Windows limit, the 360Tree invisible-footage trap).  Diff vs current
   sources in `run-logs/new17_diff.json`: Coolant_Gear, Engine oil HD and
   Pro Racing are CONTENT-IDENTICAL (so v1's defects were pipeline, not
   artwork); e pulse has two nudged TEXT BLOCK 2 rects; OEM Specific adds a
   51-comp `0W-30 MS-S-DH1_*` rebuild (placeholder Wolf-brand copy inside —
   ask Julissa/Peter what it is, do not produce) and REMOVES 3 layers from
   `C2/C3_8`, which is exactly why the freeze below is right.
3. **DONE.** Config repointed for the four adopted projects; canonical
   inventories re-walked from `wolfpkg/ch17` (backup:
   `inventory/_pre17aug_124741/`).  Missing-footage scan: 4 items across the
   packages (2 buttons, 1 background ×2), all already covered by
   `ae-work/Assets` — the layer every render to date resolved through.
   COOLANT zones stay valid (source content-identical).  At the short path
   AE also sees comps the deep path hid (e pulse 117→123, Pro Racing
   112→113; text layers unchanged).
4. **Frozen exceptions (Thomas):** `EN_CH_OEM SPECIFIC 5W30 C2/C3` and
   `EN_CH_OEM SPECIFIC 0W-30` stay on current sources — they are in front of
   Wolf for approval right now.  `CH_Product_OEM_Specific` therefore keeps
   the 12-Aug source (UHPD/HYDRO show no difference between the saves, so
   nothing is lost).  Frozen means the *source file*; their text bugs get
   fixed in the v2 pass after Wolf feedback (Phase 1b deferred).

## 5. Phases 1–4

**Phase 1 — import v2.  DONE 17 Aug 13:20, a day early.**  Gates (item
length vs the cell's own EN→TR norm, trailing lead-ins, emit-time layer
ceiling) + deck-glossary anchors ("KEY BENEFITS" ↔ "WICHTIGSTE VORTEILE"
harvested from the deck itself, ~46 anchors/language) + review list.
Best-practice additions from the 17 Aug review, per Thomas's go-ahead: a
REGRESSION HARNESS against the v1 baseline is now the exit gate.  Results:
35 rows changed / 0 added / 0 removed, every change inside the reported
scramble family (0W-30_5/_7, C2/C3_5 — five languages fixed by anchors; RU
went to review on an inflection mismatch, the correct failure mode).
Review list: 63 rows / 52 comp-languages (`run-logs/import_review.csv`),
including a real catch — ES dropped the "*Battery electric vehicle"
footnote on E-PULSE LC COOLANT_18.  **The pilot deck (COOLANT) imports with
zero changed rows and zero review rows.**  Note: the fixed OEM rows sit in
the frozen decks — data corrected now, rendered only after Wolf's feedback.
Still open from the review: item-keyed correction sheets for Toni (kills
the class at the source), OCR text-presence check at render QC (Phase 3).

**Phase 1b — DEFERRED (Thomas, 17 Aug).**  No hotfix of the OEM 0W-30
videos on frame.io; the reported frames (0W-30_7 scrambled title in DE NL RU
ES FR, the DE checklist gap) get fixed in the v2 pass over the frozen decks
after Wolf's approval feedback (Phase 4).  Until then they stay as delivered.

**Phase 2 — layout v2.  ENGINE LIVE 17 Aug 14:20, two days early.**
Measured limits (layer geometry + pixel-scanned black side + design reach)
feed per-layer LIMIT lines; the jsx widens FIRST — every box layer, with a
row-target branch for paragraphs — against wLimit (widening only; the
verdict rules keep v1 semantics, the lesson of 16 phantom shrinks), and
backed artwork grows via growBacking() with the design's own padding.
COOLANT DE proof: frame-clipped 1→0, overflow 15→10, 7 backings grown, 3
row-widens, the reported banner x0.44→x0.96.  Evidence frames in
run-logs/v2_frames/.  Open: (a) bezier-path chips cannot grow yet (WASSER
overruns its chip in _3-COMPOSITION); (b) 7 layers below x0.65 need
Thomas — override room, accept, or shorter copy; (c) outlined bottle
labels are artwork, not text — pre-v2 class, Peter or the rebuild
machinery.  Rung 3 (add row + shift below) not needed for the pilot so far
and stays unbuilt until a case demands it.

**Phase 3 — COOLANT pilot (20–21 Aug).**  DE first — longest words, hardest
fit, and the language Wolf is reviewing.  22 comps → visual QC against the
v2 rules → fix loop → all 6 languages = 132 videos ≈ 4 h render → frame.io
+ tracker.

**Phase 4 — scale by family.**  Engine oil HD → e-pulse → Pro Racing →
Coolant/Gear remainder, each through the same slice.  Last: v2 pass over the
two frozen OEM decks once Wolf's approval feedback is in.

## 6. What this buys

Wolf's issues stop being caught-in-review and become impossible by
construction: the title scramble cannot pass gate (c); the checklist gap
cannot happen under R-V2-3; shrunk type and edge crowding are replaced by
widen-then-reflow inside measured safe areas.  And the pipeline gets smaller:
one import path, no fit factors, no recovery zoo — fewer places to be wrong.
