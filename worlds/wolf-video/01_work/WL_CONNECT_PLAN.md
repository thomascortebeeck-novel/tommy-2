# Wolf Oil (WL brand) — Service Token: CONNECT localization plan

Created: 2026-08-17. Follows the Champion (CH) pipeline in CLAUDE.md / STATE.md,
adapted for (1) the WL CONNECT template, (2) this machine being **Windows**
(pipeline was built on macOS).

## Scope

Localize the 5 CONNECT tool videos EN → ES/FR/NL/IT/DE/RU, render MP4s matching
the delivered EN references, same spec as Champion work.

| Tool (family)                     | Segments | With text |
|-----------------------------------|----------|-----------|
| CONNECT_CAT+DATA_API Feed         | 6        | 1–5 (_6 = outro, no xlsx rows) |
| CONNECT_CAT+DATA_Market Analyzer  | 6        | 1–5 (_6 outro) |
| CONNECT_CAT+DATA_Range Analyzer   | 7        | 1–6 (_7 outro) |
| CONNECT_CAT+DATA_Reco Tool        | 5        | 1–4 (_5 outro) |
| CONNECT_CAT+DATA_TecDoc           | 7        | 1–6 (_7 outro) |

31 comps × 6 languages = 186 MP4s. The 5 outros ARE part of the 31 (they are the
last segment of each tool: API Feed_6, Market Analyzer_6, Range Analyzer_7, Reco
Tool_5, TecDoc_7) and they ARE delivered — EN _Export includes them, unlike
Champion's _22. NB: a full `render_wl.sh` batch is **31 renders, not 36** —
36 was a miscount that briefly appeared in the docs.

## Sources (00_source/, gitignored)

- `00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar Package/`
  - `WL_AMF_2026_360 Tree_Connect pillar.aep` — single EN master for all 5 tools
  - `(Footage)/` — Assets / Imported comps / PreComps
  - `WL_AMF_2026_360 Tree_Connect pillarReport.txt` — collect report (fonts list!)
- `00_source/en_reference/EN_WL_CONNECT/CONNECT_CAT+DATA_{tool}/` — EN MP4s
  (from package `_Export/`), names `WL_AMF26_360Tree_HOME-CONNECT-CAT+DATA_{tool}_{n}.mp4`
- `00_source/translations_wolf_connect/{LANG}_Service totems - Wolf Connect_rev.xlsx`
  - Layout: col A = section marker (video folder name or segment mp4 name),
    col B = EN, col C = translation. One sheet. Simpler than Champion xlsx.

## Fonts

- **Titillium** for all languages **except RU** (per Thomas). Exact
  faces/weights: read from the AEP collect report + inventory. Titillium Web is
  SIL-OFL (Google Fonts) → download, commit to `fonts/titillium/`, install.
- **RU**: whatever the EN project maps to / Noto Sans fallback as in Champion
  (RU font map in ae_localize.jsx: swap per weight). Confirm exact target from
  inventory; Titillium has no Cyrillic.
- Windows install: copy to `C:\Windows\Fonts` (admin) or per-user
  `%LOCALAPPDATA%\Microsoft\Windows\Fonts` + registry entry — then verify with
  an AE font probe that aerender resolves them (aerender silently substitutes!).

## Windows ports needed (pipeline was macOS)

1. `run_localize.py`: replace `osascript … DoScript` with
   `"C:\Program Files\Adobe\Adobe After Effects 2026\Support Files\AfterFX.exe" -r <jsx>`
   (targets running AE instance; same JSON-file exchange, donePath polling).
2. Render: `aerender.exe` full path; same `-RStemplate "Best Settings"
   -OMtemplate "H.264 - Match Render Settings - 15 Mbps"`. 3–5 parallel.
3. `qc_frames.sh`: runs under Git Bash; ffmpeg 8.1 installed ✓.
4. Path handling in py scripts is already path-relative ✓ (verify no POSIX-isms).

## Steps

1. **[in progress]** Download + extract package (translations ✓ done).
2. Fonts: identify from report → fetch Titillium → install → AE font check.
3. **Inventory**: point `ae_inventory3_job.json` at the WL aep, run
   `ae_inventory3.jsx` through AE → `01_work/ae_inv3_WLCONNECT.json`.
   Learn: comp names/IDs for the 31 deliverables, text layers, styles
   (expect Titillium runs), comp size/fps (Champion was 1920×1707@25 — WL may
   differ; check EN mp4 with ffprobe).
4. **Translation master**: extend `build_translation_master.py` (new parser
   branch) → add WL families to `translations_master.json` keyed
   `[WL_{tool}][segment]`.
5. **build_jobs.py**: add WL families (comp-name pattern differs from CH).
   KEEP-list for WL: product/brand marks, "TecDoc", "TecAlliance", "JSON",
   "API", G-codes n/a; numbers/dates; language names if a selector exists.
6. **Pilot: ES × API Feed** end-to-end: build_jobs → author PENDING overrides
   (`overrides.json`, ES pattern) → run_localize (Windows port) → render 6
   segments → QC pairs vs EN refs (`qc_frames.sh`) → iterate `_fit` rules.
7. Scale out: remaining 4 tools for ES, then FR/NL/IT/DE/RU (author per-lang
   overrides from PENDING reports).
8. Deliver: Frame.io (needs credentials.json/token.json copied to
   `01_work/frameio/` — NOT in git; ask Thomas) under "Wolf Oil - Video
   Localization 2026" → probably `{LANG}/WL …/CONNECT_{tool}` — confirm
   folder structure with Thomas.

## Status (2026-08-17 evening)

- Sources restored: package (11.1 GB extracted; the two 10 GB "WOC" brand movs
  were fetched separately — one download + NTFS hardlink into `Application/`).
- **`_WINFIX` master created** (`WL_AMF_2026_360 Tree_Connect pillar_WINFIX.aep`,
  EN master untouched): relinked 4 footage items that can't resolve on Windows —
  EP.3 mov (filename contains `"` → NTFS-illegal → sanitized name), 495383
  Artlist mp4 (path >260 chars → short-path hardlink), 2× WOC mov. Deliverable
  comps now have ZERO missing footage. (Still missing: language-button .ai +
  Navigation EP.3 copy — used only by Navigation comps, not deliverables.)
- Junction `C:\wv` → repo root exists for path-length headroom (recreate with
  `cmd /c mklink /J C:\wv <repo>` if machine is rebuilt).
- Fonts installed per-user (16): Titillium uprights (OFL, `fonts/titillium/`),
  AndaleMo.TTF (macOS system font used by the JSON code panel; extracted from
  MS corefonts `andale32.exe`, `fonts/andale/`), NotoSans statics. AE fit
  report: 0 missing fonts.
- Pipeline WL-ready: merged `WL_CONNECT` master key; `WLCONNECT` family in
  build_jobs (31 sections + 5 outros); new rules: global cross-section dedup of
  shared precomps, keep-if-no-letters (pure numbers), block-equality +
  family-wide block-equality; WL rename rule `{LANG}_` prefix; RU fontMap
  Titillium→NotoSans. `run_localize.py` ported to Windows (AfterFX.exe -r).
- **ES authored: 106 overrides** (96 units + 10 outro UI), build_jobs → 176
  edits / 25 kept / 0 pending; localize → 176/176 applied, 57 auto-scaled,
  22 width-overflows at min-scale (QC round targets).
- Rendering all 36 ES segments (render_wl.sh, 2× aerender + cache watchdog).
  Round 2 progress: API Feed 1-6, Market Analyzer 1-6, Range Analyzer 1 healthy
  (sizes 9.6–74 MB, MA_2 = 45 s / 1125 frames verified). Remaining: Range
  Analyzer 2-7, Reco Tool 1-5, TecDoc 1-7. render_wl.sh is resumable (skips
  existing) — re-run it to pick up anything that failed.
- QC per tool as segments land (`qc_frames_wl.sh ES`, then subagent review of
  the EN|ES pairs). `qc_frames_wl_extra.sh LANG TOOL N [fracs]` adds pairs at
  arbitrary times — use it on comps with STILL-OVERFLOWS layers, since the
  default late/mid/first sweep can miss the moment the offending text is up.
- Fit report (`01_work/jobs/report_ES_WLCONNECT.json`, `fit[]`): 209 auto
  scale-downs, 4 paragraph scales, 2 word-widens, and **22 layers that hit the
  0.72 min-scale floor and STILL-OVERFLOW** — API Feed_3 (L28/L29), Market
  Analyzer_1 (L9/L12), _2 (L20/L22), _4 (×3), Range Analyzer_2, Reco Tool_2
  (×4), TecDoc_3, _4 (×4), _5 (×3). These are the QC priority list; only the
  ones that actually read as broken on screen need `_fit` work.
- **Do not re-localize while a render batch is running** — aerender holds the
  same aep. Batch all overrides/_fit fixes into one pass after the batch ends.

## Windows render gotchas (learned the hard way)

- **AE disk cache floods the disk during aerender** at 2160×3840: ~100 MB/s per
  instance into `%LOCALAPPDATA%\Temp\Adobe\After Effects\`. Round 1 filled the
  disk to 0 bytes → aerender emitted **black MP4s that "finish" normally**
  (error 6662 "out of disk space" only visible in the aerender log; tiny file
  size ~2 MB is the tell). Writing `"Enable Disk Cache"/"Disk Cache Enabled" =
  00` prefs did NOT disable it. Working fix: watchdog loop purging the cache
  folder every 10 s when >3 GB, renders capped at 2 parallel. Always sanity-
  check a frame + file size of the first render of any batch.
- **UNRESOLVED BLOCKER (2026-08-18) — read this before touching renders.**
  Renders die partway with `Error Code: 6662` + "render can't continue - out of
  disk space", leaving a normal-sized MP4 with a BLACK TAIL or a 24-byte stub.
  The message is a red herring: 12 GB disk and 17 GB RAM were free throughout.
  The **failure frame is random** (159 / 275 / 433 / 470 across runs), so this is
  instability, not a deterministic fault in any comp.
  Timeline: the first full ES batch rendered **31/31 clean**. Every batch after
  the second localize fails ~40 %, and it is NOT caused by the localize — the
  untouched `_WINFIX` EN master fails on the same comp, while an unmodified comp
  from the ES project (API Feed_1, 277 frames) renders fine.
  **Ruled out by experiment — do not repeat these:**
  free disk space; free RAM; the AE Disk-Cache prefs in either state; the
  `-mem_usage 50 15` flag; hardware H.264 encode (turning it OFF is strictly
  WORSE — 24-byte stub — it is now back ON); serial vs 2-parallel; the purge
  watchdog at every interval tried; and the project file itself.
  `Disk Cache: Read Only` in the aerender log is NORMAL, not the fault.
  **Recommended next step: reboot the machine**, then re-run
  `rerender_wl.sh ES 2` against the retry list. The Intel Arc 140V iGPU had been
  emitting `GPU3 failed sanity test` warnings earlier in the session, and a
  reboot is the cheapest way to clear GPU/driver + AE state. If it still fails
  after a reboot, fall back to rendering a lossless intermediate and encoding
  H.264 with ffmpeg (deviates from the client recipe — confirm with Thomas).
- Historical note (superseded): a fast unconditional purge of
  `%LOCALAPPDATA%\Temp\Adobe` every ~5 s DID let one long comp through when a
  slower threshold-based loop did not, which is why the notes below recommend it.
  Treat that as a partial mitigation, not a fix — it does not hold up across a
  batch.
- **Long comps render BLACK without a FAST cache purge watchdog.** AE spills to
  `%LOCALAPPDATA%\Temp\Adobe` per frame at 2160x3840; free space drops ~7.6 GB
  within seconds of the export starting. When it runs out the render dies partway
  with `Error Code: 6662` and the *misleading* "render can't continue - out of
  disk space", even with 12-14 GB free. The result is a normal-looking MP4 with a
  BLACK TAIL (API Feed_5 went black from frame ~275 of 375; TecDoc_7 died at
  470/500), or a 24-byte stub.
  **The purge loop must be unconditional every ~5 s.** The earlier version that
  measured the folder size first (`if > 3GB`) is too slow on a folder with
  thousands of files and never keeps up — with it, renders still failed. With the
  fast loop plus `-mem_usage 50 15`, the same comp renders clean end to end.
  It scales with comp LENGTH, which is why this only appeared now: API Feed_1
  (277 frames) renders fine unpurged, API Feed_5 (375) and TecDoc_7 (500) do not.
  Ruled out by experiment, do NOT re-chase: the disable-cache prefs (both states
  fail), hardware H.264 encoding, the project file (the untouched EN master
  failed identically, and an unmodified comp from the ES project renders fine),
  and free disk space itself (12+ GB free throughout). "Disk Cache: Read Only" in
  the aerender log is NORMAL and not the fault.
  Hardware H.264 encode is currently OFF in `Adobe After Effects 26.3 MC Prefs`
  (`EnablehHWAcceleratedEncode`/`Enableh264Acceleration` = false, `.bak`
  alongside) — turned off while diagnosing, kept off since the GPU had been
  emitting sanity-test warnings.
- **OPEN (2026-08-18): benefits comps still render with a black tail.** In the
  serial fix-round batch, API Feed_5 (dark from 0.75), Range Analyzer_6 (0.75)
  and Reco Tool_4 (0.92) all came back BLACK, while Market Analyzer_5 rendered
  clean at 28 MB. Verified real, not a false positive: EN reference stays ~202
  brightness at the same timestamps where ES reads 0.
  These four are the same kind of comp (the `*_Benefits_EN` precomp + group
  sizing), so suspicion is split between (a) marginal free disk — only ~12 GB,
  and AE grabs ~7.6 GB per export — and (b) something the group-sizing pass
  leaves behind. Note API Feed_5 rendered CLEAN in the first batch (its round-1
  QC pair shows a normal ES half), so this is a regression, not a pre-existing
  fault.
  Next diagnostic if retries keep failing: re-localize with the `bene_*` groups
  removed and render API Feed_5 — that isolates (b) from (a). Do this before
  spending more time on disk theories.
- **A black tail does not change the file size**, so size alone is not a valid
  render check. `rerender_wl.sh` now samples brightness at 15/45/75/92 % of each
  clip and prints `BLACK <comp>` instead of `DONE`. Always confirm a batch by
  its DONE/BLACK lines, not by file listing.
- **Killing a render batch**: TaskStop on the parent bash is not enough — the
  `xargs` loop survives and keeps spawning aerender pairs. Kill order:
  `taskkill /F /IM xargs.exe`, then `aerender.exe`, then `AfterFX.com`.
- aerender needs ABSOLUTE -project/-output paths (relative resolves against
  its own Support Files dir).
- **AE 2026 on Windows IGNORES per-user fonts** (both
  `%LOCALAPPDATA%\Microsoft\Windows\Fonts`+HKCU registry AND
  `%APPDATA%\Adobe\Fonts`) — verified via `app.fonts.getFontsByPostScriptName`
  probe (ae_probe_fonts.jsx). Titillium only resolves because it was already
  machine-wide in `C:\Windows\Fonts`. Consequences:
  - AndaleMono (JSON code panel, API Feed_2) substituted at render → temporary
    **Consolas fallback override** (key `…API Feed_2|…|L10`, marked `_note`).
  - **RU is BLOCKED until NotoSans is installed machine-wide.**
  - Fix: run `01_work/scripts/install_fonts_admin.ps1` AS ADMIN, then remove
    the Consolas override, re-localize, re-render API Feed_2 (all langs).
- QC round 1 (API Feed + MA_1): 6 defects → fixes staged in overrides.json
  (MA_1 'countries/representing' split, AF_3 L28/L29 + AF_4 L8 +
  API Feed_Benefits L14 `_fit`). Re-localize + re-render pending after the
  full-set QC sweep.

## WHERE TO PICK UP (2026-08-18, ~03:00)

1. **Reboot the machine** — see the UNRESOLVED render blocker below.
2. `bash 01_work/scripts/rerender_wl.sh ES 2` — the ES aep is already localized
   with every fix (177/177 edits, 0 errors, groups + chips + reflows + enables
   all verified in the report). `01_work/rerender_ES.txt` holds the 14 comps
   that still need a render; the other 17 on disk are correct.
   Re-run the list until every line prints DONE (failures are random).
3. `bash 01_work/scripts/qc_frames_wl.sh ES` then QC the fixed comps: the five
   benefits screens (uniform sizing — Thomas's own flag), the Market Analyzer
   2/3 chips, the three split-headline collisions (RA_1, RT_1, TecDoc_4/5), the
   TecDoc seam fixes, and the outro buttons.
4. Then FR/NL/IT/DE — worksheets are already generated in `01_work/jobs/`
   (~95–100 units each). RU still blocked on `install_fonts_admin.ps1` (admin).
   Run `check_dup_seams.py {LANG} WLCONNECT` before rendering each language.
   All structural fixes (`_fit`, `_reflow`, `_enable`) are keyed by comp, not by
   language, so every one of them carries over automatically.

## QC round 2 (ES: API Feed + Market Analyzer) — fixes staged

All staged in `overrides.json` + `ae_localize.jsx`, to be applied in ONE
re-localize after the render batch ends.

1. **Benefits lists shrank unevenly / last row spilled its pill** (Thomas
   flagged on Market Analyzer_5). Cause: each layer was fitted independently,
   so one long paragraph ended up visibly smaller than its neighbours, and the
   default `allowGrowDown: 130` let the last row grow 107 px past its EN bottom
   — straight out of the white highlight pill. The pill highlight *travels down
   the list* (verified on the EN reference), and each pill is sized to the EN
   line count, so every row must stay within its EN envelope.
   Fix: new **`_fit` `"group"` knob** — after per-layer fitting, every member of
   a group is re-applied at the group's SMALLEST scale, so a bullet list ends up
   one uniform size. All 5 Benefits precomps (`bene_api`, `bene_market`,
   `bene_range`, `bene_reco`, `bene_tecdoc`) grouped with `allowGrowDown: 0`,
   `boxWidthFactor: 1.03` and `minFontScale: 0.68`. Report now carries a
   `groups[]` section.
   Pill geometry, measured off the render (differencing two frames with the
   highlight on different rows isolates the pill art): row-5 pill spans
   x 340–1703, text starts x 523; EN text is 917 px wide / 3 lines, ES 1102 px /
   4 lines. So the overflow is **vertical only** — ES already sits just 81 px
   from the pill's right edge, i.e. barely 3 % horizontal slack. Do NOT widen
   these boxes much (an earlier 1.18 would have pushed text out the side); the
   arithmetic says ~0.78 scale turns row 5 into 3 lines, comfortably above the
   floor. Pills are per-row art of DIFFERENT widths (row 1 is 1085 px, row 5
   1363 px), so never reuse one row's measurements for another.
2. **Filter chips clipped by their pill** (Market Analyzer_2 L5/L8, _3 L16 —
   "GRADO DE VISCOSIDAD" losing its G and D). The pill is fixed-size art that
   does NOT grow; point text was allowed `enW * 1.18`, which overshoots it.
   Measured: EN text fills ~83 % of the 1107 px pill, so the ceiling is ~1.08.
   `maxWidthFactor` is now honoured for point text (was hardcoded 1.18) and set
   to 1.08 on those three layers.
3. **Main-menu button missing from every outro.** `Button_Main menu_EN` (L8) is
   **disabled in the source project** in all 5 outros (API Feed_6, Market
   Analyzer_6, Range Analyzer_7, Reco Tool_5, TecDoc_7) — but the client's
   delivered EN reference videos DO show it. Both button precomps (3685 plain,
   6994 dark) are already localized. Fix: new **`_enable` override section**
   (`"<comp>|L<idx>": true`) → `job.enables[]` → the jsx flips `layer.enabled`.
   Verify position visually after re-render; see the flag below.
4. Market Analyzer_1, _3 (late/first), _4 clean at every sample time.
5. **Text collisions in Range Analyzer** — three HIGH defects, all the same
   root cause: a layer grew and the layer positioned below it did not move.
   - RA_1 hero headline is **two layers** — bright L6 ("See where / your range
     fits / the car parc") plus dim tail L5 ("and where / it doesn't"). ES L6
     takes a 4th line and renders straight on top of L5 (illegible).
     → `_reflow` anchor 6, dependent 5.
   - RA_2 stat cells are label-above / counter-below at a fixed Y. "Total Parc:"
     is 1 EN line but 2 ES lines, so "13,492,362" lands on "automovilístico".
     → `_reflow` anchor 11 → [12,13] and 18 → [19]; the other three label/counter
     pairs (5→6, 7→8, 9→10) are listed too — they are skipped when delta<=8, so
     they cost nothing now and cover DE/FR/RU later.
   - RA_4 body copy takes a 4th line and jams the card's bottom edge and the
     caption below. It fits 3 lines at ~0.76 → `_fit allowGrowDown: 0`,
     `minFontScale: 0.7` (no reflow needed).
   RA_3 and RA_5 clean. RA_6/RA_7 are the benefits + outro screens, already
   being re-rendered by fixes 1 and 3, so they get QC'd after the fix round.

   Lesson for the remaining tools and languages: check every "label above /
   value below" and "headline split across two layers" construction — the
   fitter fits each layer alone and has no idea a neighbour sits below it.
6. **Reco Tool** — same two classes again:
   - RT_1 headline is the split construction (white L6 + blue kicker L5); ES L6
     wraps to 3 lines and lands on "SIEMPRE:". → `_reflow` anchor 6 → [5].
   - RT_2 pill labels: EN uses **bare noun labels** ("license plate", "VIN
     number", "manual selection", "dropdown menu") but the xlsx gives
     prepositional phrases for the last two ("mediante selección manual", "a
     través del menú desplegable" — alignment even dropped its leading "a").
     At 2.2× the EN length they cannot fit fixed-size pill art at any sane
     scale, so L34/L35 are overridden to the bare nouns "selección manual" /
     "menú desplegable" (flagged below). L31 title pinned with
     `allowGrowDown: 0` so it stops crowding the pills.
   - RT_3 clean.

## Flags for Thomas (review at ES pilot)

- **Reco Tool_2 pill labels shortened**: "mediante selección manual" →
  "selección manual" and "a través del menú desplegable" → "menú desplegable",
  to match the EN bare-noun label style and physically fit the fixed pill art.
  Meaning is unchanged; confirm the client is happy with the wording.
- **Outro main-menu button**: `Button_Main menu_EN` (L8) is switched OFF in the
  aep we received for all 5 outros, but only **2 of the 5 delivered EN reference
  videos actually show it** — Market Analyzer_6 and Range Analyzer_7 do; API
  Feed_6, Reco Tool_5 and TecDoc_7 do not. So I enable it for those two only,
  matching each reference individually. (First attempt blanket-enabled all five
  and put a button on three outros that should not have one — caught by
  comparing the EN/ES button strip per outro.) Worth confirming with the client
  that the inconsistency across the five outros is intentional.

- Outros (_6/_7/_5) ARE delivered in EN _Export but have no xlsx rows → I
  localized their "tap here / to return to the main menu" UI copy myself
  (ES: "toca aquí / para volver al menú principal"). Confirm with client.
- TecDoc_3: on-screen sentence "Consistent standards are more than ever
  important." is NOT in the xlsx → own translation supplied ("La coherencia de
  los estándares es más importante que nunca.").
- Reco Tool_4 benefit: EN layer says "…confidence and autonomy" but the xlsx EN
  row is truncated ("Builds counter confidence and") and ES translation omits
  autonomy → used translator text as-is.
- Tool-name headers (Connect market analyzer / Range analyzer / RECOMMENDATION
  tool / Tecdoc) kept in EN as brand names; only the API Feed header has a
  client translation ("Integración mediante API") and was localized. Confirm.
- Inline bold emphasis (Semibold-vs-Regular inside sentences) has no marking in
  the xlsx → I mirrored EN emphasis onto the corresponding Spanish words
  (editorial choice, ~60 layers). Reviewable in the QC pairs.

## Open questions for Thomas

- RU font choice confirmation (Noto Sans like Champion?).
- Frame.io folder structure for WL brand + credentials on this machine.

## FR / NL / IT / DE / RU authored (2026-08-18 evening)

All five remaining languages are at **pending: 0** — every text unit now resolves
to a KEEP, an auto-alignment, or an authored `overrides.json` payload:

| lang | edits | kept | pending | auto same-size groups | seam check |
|------|-------|------|---------|----------------------|------------|
| ES   | 177   | 24   | 0       | 45 / 124 layers      | clean |
| FR   | 175   | 26   | 0       | 45 / 122 layers      | clean |
| NL   | 176   | 25   | 0       | 45 / 124 layers      | clean |
| IT   | 176   | 25   | 0       | 45 / 123 layers      | clean |
| DE   | 176   | 25   | 0       | 45 / 123 layers      | clean |
| RU   | 177   | 24   | 0       | 45 / 124 layers      | clean |

Method: every pending ukey already had an **ES payload authored and verified on
rendered frames**, so the ES `seg` split was reused as the structural template
and only the copy was swapped. That keeps the per-layer emphasis, the line-break
placement and the layer-to-block mapping identical across languages. All `_fit`,
`_enable` and `_reflow` rules are keyed by comp, not language, so the card
fitting, uniform group sizing and bullet spacing carry over untouched.

Nothing has been localized in AE or rendered yet for these five — that starts
once the ES batch finishes (2 aerender max, never a third).

### Split-headline layers that needed a manual fix per language

The auto-aligner maps xlsx **lines** onto layers. Where a translator broke lines
differently from EN, a layer silently lost or gained a word. Found by diffing the
paired layers of every split headline — `check_dup_seams.py` does NOT catch these
(it only looks for repeated phrases):

- `Market Analyzer_1|L9/L12` — FR and RU keep the preposition ("DE", "МИРОВОГО")
  at the end of the 95 % line, so L9 had to be overridden to carry it. NL/IT/DE
  aligned correctly on their own.
- `TecDoc_4|L19` (IT) — auto-aligned to "CONSULTAZIONE A TE LA SCELTA.", i.e. it
  swallowed a word that L18 already shows → "A te la scelta."
- `TecDoc_5|L12` (IT) — lost the leading "NON" → "non appena viene caricato…".
- `Reco Tool_2|L31–L35` (RU) — the shared prefix layer cannot carry one
  preposition for all four variants (по / вручную / из…), so the prefix stays
  "Подбор продукта" and each variant carries its own; L35 had also collapsed to
  just "СПИСКА" → "из раскрывающегося списка".
- `Reco Tool_2|L34/L35` (IT) — shortened to "selezione manuale" / "menù a
  tendina" for the fixed-width pills, matching the ES decision above.

## Additional flags for Thomas (FR/NL/IT/DE/RU copy)

- **IT Reco Tool_4**, last benefit: the xlsx renders "workshops" as "corsi di
  formazione" (training courses) although the rest of the IT deck uses
  "officina" for workshop. Kept **verbatim** — this is a client copy decision,
  not a fitting one, but it will read wrong on screen. Recommend a correction.
- **IT Market Analyzer_2**, block "DEMAND SPLIT BY APPLICATION": translated as
  "DIMENSIONE TOTALE DEL MERCATO POTENZIALE PER IMPIEGO", reusing the TAM
  wording of the three neighbouring headers. Kept verbatim; likely a slip.
- **Dangling conjunctions dropped** (the same truncation as the ES pilot, where
  the xlsx row ends mid-sentence on "and"): FR "…du comptoir et", IT "…dei
  clienti e" (and its follow-on item re-capitalised, since the IT xlsx runs the
  two list items together as one sentence), NL "…aan de balie en", DE "…der
  Kunden und". RU has no truncation and needed no fix.
- **FR Range Analyzer_1**: the FR xlsx drops EN's "and where it doesn't"
  entirely. Mirrored the ES treatment — first half + ellipsis on L6 and a
  self-translated contrast on L5 ("et là où ce n'est pas le cas"). NL/IT/DE/RU
  all include the contrast, so only FR is self-translated here.
- **TecDoc_3 closing sentence** ("Consistent standards are more than ever
  important.") is missing from every xlsx, as it was for ES → self-translated in
  all five languages, matching the ES precedent.
- **Outro UI copy** ("tap here / to return to the main menu") again has no xlsx
  rows → self-translated in all five, following the ES pattern.
- **IT TecDoc_1** and **FR/IT sentence ends**: a few client rows lack a final
  period where EN has one; added for consistency.

## ALL SIX LANGUAGES RENDERED AND VERIFIED (2026-08-19, 19:08)

186/186 MP4s. Every language passed the strict sweep with
`checked 31 of 31 expected, failed 0 (0 missing)`.

| lang | renders | verified | Frame.io |
|------|---------|----------|----------|
| ES   | 31/31   | clean    | uploaded 31/31 |
| FR   | 31/31   | clean    | uploaded 31/31 |
| NL   | 31/31   | clean    | uploaded 31/31 |
| IT   | 31/31   | clean    | pending |
| DE   | 31/31   | clean    | pending |
| RU   | 31/31   | clean    | pending |

Not one FAIL/BLACK/SUSPECT across the whole multi-language run. The single
change that made the difference was keeping the Adobe-temp purge watchdog
running (see the Windows rules in CLAUDE.md) — free disk never dropped below
~30 GB, versus the 109 MB exhaustion that produced stubs and black tails.

### Three tooling bugs found the hard way — all "no complaint" read as "verified"

1. **`verify_renders.sh` globbed the files that existed** instead of checking the
   expected set. An interrupted IT batch (17 of 31 rendered) therefore reported
   `checked 17, failed 0` and the chain declared IT complete, silently
   abandoning 14 comps. Now it iterates the expected 31 and counts a MISSING
   file as a failure. **A verifier must assert what SHOULD be there, not grade
   what happens to be there.**
2. **`run_language.sh` ran `verify | tee | tail`.** A pipeline returns the LAST
   command's status, so the verifier's exit 1 was replaced by `tail`'s 0 and a
   failing sweep printed `ALL CLEAN` on the very next line. Now redirected to
   the log with the real exit code branched on. Demonstrable:
   `verify | tail` → exit 0 while `verify` alone → exit 1.
3. **Never patch a shell script while it is running.** Bash reads a script
   incrementally by byte offset; editing `run_language.sh` mid-run shifted the
   offsets and the executing RU instance resumed mid-token:
   `syntax error near unexpected token 'round'`. RU's renders were already
   complete, but its verify step was lost and had to be re-run by hand. Copy to
   a new filename and patch the copy.

### Frame.io upload notes

- Real path is `{LANG}/WOLF service/CONNECT/{tool}` — **"WOLF service"**, NOT
  "Wolf Oil Service". Every language folder and its CONNECT/API Feed/Market
  Analyzer subfolders already existed; Range Analyzer, Reco Tool and TecDoc were
  created. `upload_wl.py` defaults to a DRY RUN that prints reuse-vs-create per
  folder — that dry run is what caught the wrong service-folder name before 93
  files went into a duplicate tree.
- `upload_wl.py --resume` skips only files whose Frame.io status is
  `transcoded`. **`file_size` proves nothing** — it is the size we DECLARE at
  creation, so a half-uploaded file still reports the full size. A file left at
  status `created` by an interrupted run is re-uploaded.
- Tokens live in `01_work/frameio/token.json` (gitignored, mode 600); the
  refresh token means no browser step for subsequent uploads.

## RESUME HERE — 2026-08-27 feedback-pass render + version-stack delivery

**Render done.** The 08-26 Frame.io feedback pass (drawn-comment triage, edits
made per the surgical-edit rule above) needed a re-render of every comp its aep
edits touched, across IT/DE/NL/RU (NL/ES/FR/IT had already gone in an earlier
round). `01_work/scripts/finish_connect.py` finished at 18:53:56:
`ALL LANGUAGES CLEAN`, 186/186 comps current across all 6 languages.

**Delivered as Frame.io VERSION STACKS, not replacements.** Thomas asked for
uploads that keep comments per version. The stable v4 API turned out to support
this despite the docs reading otherwise — `POST
/accounts/{acct}/folders/{id}/version_stacks` with `{"data":{"file_ids":[old,
new]}}` (verified live against the account 2026-08-27; confirm before assuming
docs are current if this ever needs revisiting). New script:
`01_work/frameio/upload_versions.py {LANG...} --go`. **Never use `upload_wl.py
--replace`** for a delivered language — it trashes the old file and its comment
thread with it; that is the one thing version-stacking exists to avoid. Verifier:
`01_work/frameio/verify_versions.py` asserts, per expected comp, that the Frame.io
child is a `version_stack` (not a bare file), `head_version` is the NEW render and
`transcoded`, and the delivered original is still a member with its comments
intact — see `01_work/verify_versions.log` for the last run's result.

**Nothing has been fixed since the render.** Two documents to read together
before opening AE again:
- `01_work/POST_RENDER_FIX_QUEUE.md` — the standing queue (mid-word/wrap fits,
  two HOLD group-size items needing Thomas's call, DE/IT measurement items, RU's
  four layout re-checks) **plus section E, a new defect found this session and
  not yet reported to Thomas**: IT and RU `API Feed_2`'s cyan headline wraps to
  2 lines and the second line prints through the subhead below it (ES/FR/DE/NL
  stay on one line). Evidence frames in `01_work/qc/IT_chk/`.
- `01_work/RESIDUAL_TRIAGE_0827.md` — which of the reviewers' quoted-text
  comments are already satisfied by the 08-26 deck refresh (most of them — do
  NOT re-apply those, it would be a regression) vs. genuinely still open.

Per the hard-won rule above: any of this is a **surgical edit to the delivered
aep**, never a `build_jobs.py`/`run_localize.py` re-run.
