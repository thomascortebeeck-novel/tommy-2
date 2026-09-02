# Wolf Oil / Champion COOLANT localization — working state

Updated: 2026-08-17 (session 1)

## Mission
Localize Champion COOLANT product-display videos EN → ES/FR/NL/IT/DE/RU.
Deliver per language: MP4 renders identical spec to EN refs + adjusted AEPs. Then Frame.io.
Scope phase 1: families CH_COOLANT (comps EN_CH_COOLANT_0..21; _22 outro NOT delivered/translated → skip)
and CH_E-PULSE LC COOLANT (EN_CH_E-PULSE LC COOLANT_0..20). 43 videos × 6 languages.

## Paths
- EN reference MP4s: `00_source/en_reference/EN_CH_{COOLANT,E-PULSE LC COOLANT}/`
- AEPs (16 GB, extracted): `00_source/aep_sources/EN_CH_AMF_2026_Product Display_Motion graphics_{Coolant_Gear oil_IDLE,e pulse} folder/*.aep`
- Translations master: `01_work/translations_master.json` (script: `01_work/scripts/build_translation_master.py`)
  - keyed [family][section].blocks[] = {en, ES, FR, NL, IT, DE, RU}; DE COOLANT_0 patched from Archive (confirm w/ client)
- AE inventories v3 (authoritative): `01_work/ae_inv3_{COOLANT,EPULSE}.json` (script `scripts/ae_inventory3.jsx`, job file pattern `ae_inventory3_job.json`, run via `osascript ... DoScript $.evalFile(...)`)
- Mapping draft + report: `01_work/mapping_draft.json`, `mapping_report.txt` (script `scripts/build_mapping.py`)

## Tech facts (verified)
- AE 2026 (26.3x87) + aerender; scripting via `osascript DoScript "$.evalFile(...)"`; AE can write files (pref enabled). DoScript returns nothing → exchange via JSON files. AE launched with `open -ga`.
- AE text: `\r` = paragraph break, `\x03` = soft line break. Normalize both to \n when comparing.
- Client render recipe (from their render queue): OM template **"H.264 - Match Render Settings - 15 Mbps"**, .mp4, audio AAC included. EN refs: 1920×1706, 25 fps, H.264 yuv420p + AAC 48k stereo. (Comps are 1920×1707 — AE rounds to even on export.)
- Fonts: Geogrotesque family (Emtype, licensed, from Thomas's Dropbox) + Noto Sans statics installed in ~/Library/Fonts. Project resolves with NO substitutes. RU font mapping Geogrotesque→NotoSans per weight (Rg→Regular, Lt→Light, Md→Medium, SmBd→SemiBold, +It→Italic variants). EN project already uses NotoSans-Medium for 'русский' in language selector.
- e-pulse project has DUPLICATE comp names → always use comp IDs (`app.project.itemByID`), never names.
- Layer names are often stale/wrong (copied layers) → match by TEXT CONTENT only.
- Some layers have Source Text KEYFRAMES: COOLANT_7 L6 = G-code cycler G11..G12 EVO (KEEP untranslated); COOLANT_16 L3 & LC COOLANT_15 L2 = alternating "ready to use"/"plug and play" ×9 keys (translate per-keyframe).
- Mixed style runs inside single layers (bold SmBd + Rg body, sizes differ; one layer embeds "➡" in font EmojiOneColor). Replacement strategy: python precomputes newText + exact char-range runs; JSX sets text then reapplies runs via characterRange (AE 24.3+ API), then RU font swap via run font names.
- Layers matching these normalized texts stay untranslated (KEEP): product kickers "coolant evo ll -36°c", "e-pulse lc coolant", brand "e-pulse", G-codes (g11,g12,g12+,g12++,g13,g12 evo), "oat*", "psi-oat**", "oat", language names in CH_MAIN_LANGUAGE, comp CH_MAIN_IDLE.
- xlsx EN typo: "CRITITAL" (COOLANT_5 infographic para). Trailing-space diffs common → fuzzy/manual for 3 layers: COOLANT_21 L7 (title+➡body composite), COOLANT_19 L6, COOLANT_5 L4 (footnotes).
- Checkbox bullets are design icons; strip leading "-"/"•" markers from translated lines (affects _0 sections + LC_4 ES).
- Translators pre-broke lines (\n) in targets — respect their breaks where sensible, but re-fit if overflow.

## Pipeline architecture (task 5, in progress)
1. `build_jobs.py` (to write): per language+family emits job JSON: {sourceProject, saveAs, lang, edits:[{compId, layerIndex, keyIndex?, newText, runs:[{s,e,font,size}], fit:{...}}], renames:[EN_→LANG_ deliverable comps]}. Decision tree: KEEP-list → skip; overrides.json → explicit; single-layer section → whole block; para/line alignment else PENDING (reported, then hand-written into overrides.json).
2. `ae_localize.jsx` (to write): python copies EN aep → LANG aep in SAME folder (relative footage paths stay valid); jsx opens copy, applies edits (text→runs→RU fontmap), auto-fit (grow box height to avoid clipping, widen ≤ maxWidth, then step font size down to min 80% until bottom ≤ maxBottom; use layer.sourcePointToComp for comp-space checks), renames deliverable comps EN_→LANG_, saves; writes fit report JSON for QC.
3. Render: `aerender -project LANG.aep -comp <name> -RStemplate "Best Settings" -OMtemplate "H.264 - Match Render Settings - 15 Mbps" -output 02_renders/{LANG}/{family}/{LANG}_....mp4`.
4. QC: ffmpeg frame extraction at text-settled times; I visually inspect every render; iterate overrides.
5. Package + Frame.io (needs creds from Thomas).

## Pilot status: ES × CH_COOLANT ✅ COMPLETE (2026-08-17 ~14:30)
All 22 segments rendered (02_renders/ES/CH_COOLANT/) and QC-approved via EN|ES pairs (01_work/qc/ES/).
Six fix rounds were needed; every rule now lives in overrides.json `_fit`/`_anim`/`_reflow` + jsx logic, so other languages inherit them.
NEXT: (1) ES LC COOLANT with v2 pipeline + the 5 outline-title rebuilds (LC_5..9); (2) author FR/NL/IT/DE/RU override payloads (~55 units each — same keys as ES, per-language seg text); (3) batch localize+render all; (4) package + Frame.io.
Per-language authoring workflow: build_jobs {LANG} {FAM} → PENDING file lists exact units → add "{LANG}": payloads into overrides.json entries (letters = distinct EN styles by first appearance, check audit) → localize → render → QC pairs.

## Pipeline status (session 1, ~13:20)
- build_jobs.py: decision tree DONE (KEEP → overrides[ukey|tkey T-form] → block/window/para/body/kbtitle/colon rules → token-keep). seg-form overrides = [[styleLetter, chunk]...] letters map to distinct EN styles by first appearance. Audit prints multi-style auto edits.
- overrides.json: full ES set authored (both families, ~55 entries incl emphasis choices). Other languages: TODO after pilot approval (reuse same keys, add per-lang payloads).
- ae_localize.jsx + run_localize.py: WORKING. ES COOLANT: 70/70 edits, 15 auto-scaled (78–94%), 0 overflow. ES LCCOOLANT: 42/42, 11 scaled, 0 overflow. Projects saved next to EN aep as ES_CH_AMF_2026_...aep. Deliverable comps renamed ES_CH_*.
- OUTSTANDING: LC_5..9 section titles are AI outline footage (mask-traced neon write-on; Stroke+Glow+Fill over 11 masks) — CANNOT retext. Plan: rebuild as 2 stacked stroke-only text layers + glow + per-character reveal; flag design deviation to Thomas at pilot review. Probe data in 01_work/title_probe.json (comp 7403; also 7425/7447/7469/7490; use LC-variant IDs, NOT the 82xx duplicates = E-ATF family).
- QC: qc_frames.sh builds EN|LANG side-by-side pairs into 01_work/qc/{LANG}/.
- Renders: aerender -RStemplate "Best Settings" -OMtemplate "H.264 - Match Render Settings - 15 Mbps" → 02_renders/{LANG}/CH_COOLANT/. ~3 groups in parallel work fine.
- WATCH: TECHNICALITIES/APPLICATION big titles auto-scaled to 78–88% (ES long words) — verify visually, maybe better manual line-breaking instead of scaling.

## v2 pipeline facts (learned in pilot QC round 1)
- Style identity = **(font, size, leading, fillColor)** — AE stores leading per character range (e.g. PURPOSE headline: @224 run carries leading 191 vs 125). Reapplying only font+size collapses leading → line overlaps. inv3 runsOf() captures all four; seg letters map to these tuples.
- The gray/white text mix on _5-COOLANT headline is NOT per-char color: an **opacity-40% text animator dims chars 0→87%** (percent-based range). Longer target text shifts the boundary → `_anim` override {tailChars: N} recomputes percent; jsx patches selector percent keys in (5,99.9).
- Uncaught ExtendScript exceptions raise a MODAL ALERT that silently blocks all later DoScript calls (no error, no timeout msg). Every jsx must try/catch-everything + always write its output file. Recovery: pkill AE + relaunch (System Events keystrokes not permitted).
- aerender runs fine in parallel (3-5 instances) alongside GUI AE. ~2 min/segment wall time when parallel.
- Point text does NOT wrap: fitter re-breaks by replacing spaces with \r (offsets preserved!), targeting EN line count, keep-if-improved, then scales (legend pills etc.).
- CENTER-justified boxes = graphic-bounded (drums, pills): never widen, scale to fit longest word (exact width via temp single-word measurement). LEFT boxes: widen up to maxWidthFactor/margins then scale.
- `_fit` per-layer overrides: {boxWidthFactor} proactive widen (PURPOSE headlines 1.5 → big word on one line), {allowGrowDown: 8} for banner-bound layers (_21 L8).
- `_reflow` config shifts dependent layers (e.g. _0 bullet-list precomp) down by the anchor headline's measured growth; Position keyframes shifted too.
- QC pairs live in 01_work/qc/ES/; rebuilt via qc_frames.sh after each render round.

## Thomas feedback round (2026-08-17 ~15:00) — mechanics added
- **Slide-in guard** (jsx, generic): text animators with Position x < -300 get their offset deepened (static AND keyframed values) so wider translations never show a tail at t≈0 (Thomas saw fragments in _3/_4). CRITICAL SUBTLETY: selectors with negative Percent Offset (e.g. -11) leave the LAST visual line only partially selected at t=0 → it receives only a FRACTION of the slide offset (coverage = 1 + offset/100 × composedLineCount). The guard divides by that factor: need = -((rightComp+150)/coverage). Diagnosed by layer-bisection with comp.saveFrameToPng().
- **Chip auto-fit** (`_chip` override {chipLayer: N}): _4 ingredient chips are parametric rects (Rectangle 1 group + Line group with rule path) in sibling shape layers; jsx resizes Rect Size.x by the first-line width delta (baselineLocs!), pins left edge, moves the rule's leftmost vertex along. EN's leading space in ' water' etc. = chip left padding — seg chunks must keep " AGUA\n" style leading space.
- **Reveal mattes**: _4 text rows (and _18 L6, others) use alpha track mattes ('REVEAL TEXT BLOCK' disabled shapes) whose sweep is tuned to EN geometry — rows moved down get revealed LATE (Thomas saw 'grey' words = mid-reveal). RULE: avoid reflow on matte-revealed layers; compress text into the EN envelope instead (_4: captions maxWidthPx 700, ≥85%, no reflow).
- **recenterY** (fit flag): banner text scaled below 100% keeps top edge fixed → looks high; flag shifts layer down by half the height delta. On all 4 red-banner layers.
- **_19 banner**: red parallelogram narrows toward bottom → authored 3-line staircase break (longest top) + boxWidthFactor 1.5.
- **_21 L7**: growDown 12 so the ➡ block clears the banner (Thomas confirmed case-specific fixes are fine — the override system is the tool for this).

## Open items for Thomas
- Confirm recovered DE COOLANT_0 line w/ client.
- Frame.io client ID + secret when ready to publish. Confirm Frame.io folder structure.
- FYI: EN_CH_COOLANT_22 outro ("Discover more on our website") exists in AEP but wasn't delivered/translated → excluded.

## GitHub repo (2026-08-17)
- Published to **https://github.com/thomascortebeeck-novel/wolf-video** — must stay **PRIVATE** (client copy + licensed Geogrotesque in `fonts/`).
- Tracked: `01_work/scripts/`, overrides.json, translations_master.json, ae_inv2/inv3 inventories, ae_inventory3_job.json (template — edit project paths when regenerating), `frameio/*.py`, `fonts/`, README/CLAUDE/STATE docs.
- NOT tracked (see `.gitignore`): `00_source/` (37 GB client assets — restore via Dropbox packages or copy), `02_renders/`, per-run `jobs/ qc/ ref_frames/` + probe JSONs, **frameio credentials.json/token.json/*.pem (copy manually, never commit)**.
- All scripts made PATH-RELATIVE (py: derive root from `__file__`; jsx: `File($.fileName).parent.parent`; qc_frames.sh: from `$0`; ffmpeg via `command -v`) → clone anywhere, any username. Verified: build_jobs output byte-identical; full run_localize ES COOLANT through AE = 70/70 edits, 0 errors, 0 missing fonts.
- Second-machine setup + render-only quickstart: **README.md** (render-only needs no AE scripting perms — just fonts + 00_source + the localized aep copied next to the EN master).
