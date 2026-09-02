# Video Localization Programme — Wolf Oil / Champion

Localize marketing videos by replacing on-screen text only — design, animation
and audio stay identical to the masters. Client: Wolf Oil Corporation (brands:
Wolf Lubricants, Champion). Per video we deliver MP4 **and** the editable .aep,
published to iFrame + Dropbox.

**How it works:** render each language from the client's own After Effects
project with the text swapped by script. The background is never reconstructed,
so it cannot degrade. Full system doc: `ARCHITECTURE.md`.

## Programme direction (2026-08-10, Thomas relaying the client)

**SUPERSEDED 2026-08-11 pm: Wolf services are un-parked.** Wolf Oil is
reviewing the Champion copy-drift list (answer promised 12 Aug), so Thomas
switched focus to the WL totems. The full programme, enumerated from the EN
Dropbox share: **16 services, 98 EN videos, 588 localized deliverables** —
CONNECT 31 (API Feed 6, Market Analyzer 6, Range Analyzer 7, Reco Tool 5,
TecDoc 7), ENABLE 31 (Co-Visits 7, Lubriscan 6, Technical Services 6, P&O
Training 6, PTA 6), GROW 36 (six services, 6 each). The mp4 names carry the
comp names verbatim (`WL_AMF26_360Tree_HOME-<PILLAR>-<CAT>_<Service>_<n>`),
so EN-master ↔ comp mapping is exact string match.
- **CONNECT is complete from the client**: inventory comps = EN videos 31/31
  service for service, and our local decks are byte-identical to the latest
  Dropbox revisions (7–8 Aug). Coverage NL: 17 comps full, 14 partial, 0
  empty; the hole is **Range Analyzer, 35 unmatched fragment lines** ("A
  QUANTIFIED VIEW COVERING") — our matcher class, not client drift.
- **ENABLE + GROW have no sources and no decks** — EN videos only; 402 of the
  588 deliverables blocked on the client. The dedicated source-files Dropbox
  link is **dead** ("item was deleted"); the Connect packages survive in the
  04_TRANSLATIONS share. Ask list sent to Thomas 11 Aug.
- `jobs_wl_connect.json`: 246 jobs / 41 comps (31 WL + the 10 CH service
  totems in the same project), **59.9 h est. machine time** — the machine is
  now the constraint, not the pipeline (CH chain ~15 h first). NL-first
  (~10 h) is the option if review needs something visible sooner. The old
  `jobs_360tree.json` (15 comps, 6 done / 6 failed) is superseded; the AE
  **6662 failure on API Feed_5 (task #32) is still undiagnosed** and must be
  settled before the WL batch runs.
- Dropbox folder shares: subfolder URLs cannot be constructed (each subfolder
  has its own hash); harvest `a[href*="/scl/fo/"]` from the parent page.

**Champion, counted three ways.** Decks say **159** source videos across 10
products; the project files hold **154**; **18** were rendered before tonight.
The gap is the orphan deck rows (mostly the new WANT MORE / QR end card) —
question 2 in the email draft, not a bug.

**Scan the projects the RENDERER opens, not the ones the client sent.**
`ae_ch_only_config.txt` points at the .aep files as delivered, and four of the
five sit in `Downloads` with no `Assets/` beside them. Footage resolves relative
to the project file (rule 4), so that scan calls every relative reference
missing whether or not we hold the file. `run_batch.py` renders
`ae-work/<project>_<LANG>.aep`, and `ae-work/Assets/` **is** their sibling.
Re-running `ae_missing_by_comp.jsx` over `scripts/ae_ch_aework_config.txt`
resolved **26 more files and 22 more comps** — an 80% increase in what can be
built, from a config file. `inventory/_missing_by_comp.json` now holds the
render-time answer; the old one is kept as `_missing_by_comp_SOURCE.json` for
comparison. **Only the render-time scan may drive a client ask.**

What actually blocks the 154 (`inventory/_ch_split_aework.json`):

| needs | comps | x6 |
|---|---|---|
| nothing, renders today | **47** | **282** |
| clips we can fetch ourselves from share 2 | 38 | 228 |
| **artwork only Wolf Oil has** | **69** | **414** |

47 is 40 from the render-time scan plus 7 recovered by relinking
`shutterstock_1024287376.jpg` through `proxies.txt` — the client's own file,
already here, which is why `proxies.txt` now has a second section for real
relinks as opposed to stand-ins. Self-service reaches **85 of 154 comps (510
deliverables, 55%)**; the rest genuinely stops.

**The ask is 21 files, not 59** — the old figure covered five projects and
double-counted things already on the machine. Both scans return the *same* 21,
which is what makes it safe to send. Three of them
(`Champion toled left/right.png`, `champion toled controllers.png`) block **48
comps each = 288 deliverables**; the rest are 11 Champion `.ai` icons, 5 car
brand logos, `Champion_Background Colour_04.tif` and `check-box-svgrepo-com.svg`.
Draft: **`EMAIL-3-CHAMPION-ARTWORK.md`** (per-file → per-product impact table).
Always classify against the disk before asking the client — the same lesson as
the 51 frames.

**Disk stopped being the constraint on 2026-08-11: 38.8 GB free → 158.8 of
476.** Three moves, largest first: **87.9 GB** of `AppData\Local\Temp` untouched
for 60+ days (6,717 items, mostly abandoned `flutter_tools` build caches from
Feb–Mar — excluded the live AE cache, the session scratch and active Outlook
logs); **18.5 GB** of Ollama models (one `qwen2.5:32b`, deleted on Thomas's
say-so, `ollama pull` restores it); **3.4 GB** staged to `_TO_DELETE` and
emptied. Two traps: OneDrive reports ~2,688 GB because Files On-Demand shows the
cloud size of files that are not downloaded, and **moving a file out of a synced
folder deletes it from every device**, so those folders are never touched. Even
the 750-frame 360 Tree jobs (need ~50 GB) now fit. The PNG lever below is
therefore no longer urgent, only still true.

**The intermediate format is the remaining lever if disk ever tightens again.**
Measured on a real 2160x3840 frame: `TIFF Sequence with Alpha` (what
`ae_render_comp.jsx` uses) is **29.6 MB**, the same frame as lossless PNG is
**5.4 MB**, and the alpha is discarded by the H.264 encode anyway. Switching the
sequence format cuts scratch **5.5x** and makes all 90 360 Tree jobs fit with no
cleanup at all. Validate pixel parity against an existing render before trusting
it. Cloud storage does **not** help here: the durable files are ~16 GB and most
must stay local for AE to read, while the squeeze is 33-46 GB of scratch that
exists only during a render.

**A guard that stops the batch is worse than the failure it prevents.** The
per-job disk check first `break`-ed, so hitting the 750-frame job at position 13
stranded the 77 behind it. Skip the job, record `too_big`, carry on.

## Current state (13 Aug evening — consolidated; supersedes all earlier delta logs)

**Pipeline state (14 Aug — supersedes the 13 Aug "wave is held" block):**
Both client dependencies landed. **The Champion PRODUCT wave is running**:
`scripts/overnight_champion.sh` → 876 jobs (924 minus the paint-fail
exclusion), ~2 min/video, ~28/h. Renders land in `output/batch/<LANG>/`;
NOTHING reaches `delivery/` until `make_delivery.py` runs, and it accepts only
QC **PASS**, so a big render count and an empty delivery tree is the normal
mid-wave picture, not a fault.
**Always fetch from the client's `_Export` folder, not the mother folder**
(Thomas, 13 Aug): the mother folder carries superseded files and reading them
is how we end up confidently describing videos that no longer exist.

**Order a partial wave product-by-product, NOT `make_jobs --spread`.** Spread
round-robins so a part-finished run touches every product — which sounds fair
and is wrong here, because R9.4 publishes only COMPLETE product decks: 200
videos spread leave every product incomplete and NOTHING publishable, while
the same 200 in order finish two or three products outright.

**Never render a comp whose apply report says the heading cannot paint.**
`scripts/drop_paintfail_jobs.py` filters the joblist on `PAINTFAIL|` lines,
per **(comp, LANGUAGE)** — the outline rebuild is run per project-language, so
the same comp is clean in one language and broken in another, and a per-comp
blacklist throws away good work. Rendering them anyway costs the machine time
twice AND drops a file carrying the client-reported defect into the tree
`make_delivery` reads: **delivery is not a QC step, and nothing downstream
re-reads PAINTWARN.** Verified working: the 14 Aug wave produced **0
HEADING-EN** against 35 in the older renders.

**SIX measurement traps cost real time on 14 Aug. All of them report SUCCESS
while doing nothing:**
- **A `du` of 0 is not proof a download failed.** The 11.42 GB source fetch
  was reported to Thomas as "still running" on the strength of
  `du -sh` returning 0, when its own log already said
  `ok 11.42 GB, fetched=1 failed=0`. **The tool's log is the authority on
  whether the tool succeeded**, not a size probe of where you think it wrote.
- **The Bash shell's cwd silently resets to `C:\Users\...\wolfoil`.** A run
  from `video-localization/` succeeded, and the follow-up `ls ae-work/apply/`
  answered "No such file or directory" — reading exactly like the apply had
  wiped the directory. `cd` explicitly in EVERY command; never infer a
  catastrophe from a relative path that came back empty.
- **Counting what is RENDERED is not counting what EXISTS.** COOLANT was
  reported to Thomas as "11 comps x 6 = 66 videos" from
  `ls output/batch | grep -c`; the deck actually holds **23** comps, so the
  folder was a third done, not nearly finished. Count from the job list or
  the inventory, never from the output directory.
- **Python block-buffers stdout into a redirect**, so `run-logs/*.log` sits
  EMPTY for ~50 min while work flows. A stall monitor watching the log fired a
  false alarm while 27 videos were being written. **Count the artefacts on
  disk (`*.mp4`, the manifest), never log lines** — same rule as "watch the
  manifest, not the log".
- **Windows Python cannot read git-bash `/tmp`.** A baseline copied to `/tmp`
  made every comparison read throw, the `except: continue` swallowed it, and
  the diff reported "0 changed" — a silent empty answer. Use the session
  scratchpad or a repo-relative path.
- **Timestamps compared as STRINGS sort `00:36` before `23:56`**, so `| sort |
  tail` hides exactly the newest files. Sort on epoch (`%T@`).

**`make_jobs --projects X` renders the WHOLE project, not the delivery comps.**
Asked for "COOLANT in all 6 languages", `--projects CH_Product_Coolant_Gear`
produced **288 jobs / 16.1 h** and opened on `CH_MAIN_LANGUAGE` comps that
returned QC NO CHANGE DETECTED — five minutes of render each for comps whose
text never changes, with the comps the client asked for nowhere near the
front. Use `--include EN_CH_COOLANT`: 138 jobs, ~7 h. **Always `--estimate`
and read the job COUNT before letting a render start.**

**A render job is ~5 min, not ~2.5.** The overnight figure of ~24-28/h was a
whole-wave average flattered by short comps. Quote render time from the job
list's own `--estimate`, and re-quote it once a batch has established a rate.

**KILLING A DRIVER KILLS ITS RENDER, JUST NOT YET.** On 15 Aug I stopped a
queue driver to prevent an ungated render, checked three seconds later, saw
`run_batch still up: 1`, and reported that the in-flight deck would finish. The
orphan died minutes later and HYDRO HD stopped at 30/48. **A liveness check
taken seconds after killing a parent proves nothing.** Either wait for the child
to exit on its own, or accept the loss and re-run with `--resume`.

**Run long work DETACHED, and watch it rather than trusting it.**
`Start-Process -WindowStyle Hidden` survives what takes the agent session down.
On top of that `scripts/render_watchdog.ps1` restarts anything that goes quiet:
it does not try to prevent the death (Modern Standby, an orphan, a non-zero
exit — three different causes in two days), it notices the silence, which covers
all of them. Two rules inside it: never start while an `AfterFX` is alive
(single occupancy), and require **two** consecutive idle checks, because the gap
between a queue's own retry passes is not a death.

**PowerShell, four traps that cost real time:**
- Bash mangles `$_` and `$($_.X)` inside `powershell -Command`. **Write a `.ps1`
  and run it with `-File`.** Every inline attempt this session failed.
- `Tee-Object` and `*>` write **UTF-16** into a UTF-8 log, so every later
  `grep` reads NUL between characters. Use `Start-Process
  -RedirectStandardOutput`, or `tr -d '\0'` when reading.
  **This trap was already written down here and still landed again on 16 Aug**,
  in a brand-new script: `build_render_scope.py` read a `*>`-written
  `changed.txt` as UTF-8, matched no line, and reported **zero changed comps
  for every project**. No error — the wave would have rendered a fifth of the
  intended scope and looked finished. Any Python that reads a PowerShell log
  must sniff the BOM (`read_text()` in `build_render_scope.py`), not assume.
  Knowing a trap is not the same as guarding against it in code.
- `-SkipHttpErrorCheck` does not exist in PS 5.1 (this machine). A 401 throws,
  gets swallowed by `catch {}`, and the poller waits forever on a service that
  is already up.
- `"$p: text"` is a parse error — `$p:` reads as a drive. Use `"${p}: text"`.

**SHRINKING CANNOT PUT A ROW BACK.** The fit rescue loop only ever reduces
the factor, so "too few rows" (rowsUnder) is a **STOP** condition. Listing it
beside hidden/frame/word as a reason to KEEP shrinking sent every
unsatisfiable layer to the floor — ES PRO RACING _2[3] went from x0.68 at 3
rows to **x0.36 at 2 rows**, type at a third of the design, and three more
layers with it. The row floor is enforced by a **one-step look-ahead**:
measure what the next step costs, and if it re-wraps the head below the
floor, stop. This was caught ONLY because the re-apply was held for a real
AE run — a code reading had passed it as obviously correct.

**Check the artefact you are judging is the CURRENT one.** A truncated Russian
headline was diagnosed at length from `output/batch/RU/EN_CH_COOLANT_0_RU.mp4`
— dated **11 Aug**, three days before the bold ingest, and not in the wave's
manifest at all. `output/batch/` accumulates across waves and a stale file is
indistinguishable from a fresh one by eye. Check the mtime and the manifest
BEFORE drawing a conclusion, especially before calling something "verified in
pixels".

**The pipeline is on GitHub (14 Aug) so a second machine can run flows:**
`thomascortebeeck-novel/video-localization`, private, branch `pipeline-init`
(Thomas promotes it to main in the GitHub UI — direct pushes to main are
admin-only). 511 files, 15.7 MB, packs to 1.8 MiB. **Code, rules, copy decks,
inventories, job queues and state only** — `.gitignore` keeps out the 46 GB of
client masters, AE builds, renders, and the FONTS (Geogrotesque is the client's
commercial licence; redistributing it through a repo is not ours to do). No
secrets are in the tree: frame.io tokens live in `~/.frameio_tokens.json`.
Setup for the second machine: `README-SETUP.md` — the load-bearing line is that
**AE is single-occupancy, so split work by PROJECT, not by language**; two
machines must never touch the same `ae-work/<project>_<LANG>.aep`.
**gitignore trap that nearly cost 46 GB: `#` only starts a comment at the START
of a line.** A trailing comment (`packages/  # 25 GB`) becomes part of the
pattern and matches nothing, silently. Verify with `git check-ignore -q <dir>`
per heavy directory before the first commit, and check `git count-objects -vH`
before pushing — an interrupted `git add` also leaves unreachable blobs that
inflate the pack (608 MiB → 1.8 MiB after `git gc --prune=now`).

**Deliverable truth = the EN master FILE names** under
packages/EN-masters/CH_product_display (147 Champion frames × 6 = 882).
Reconcile every queue against them before rendering.
Wave queue: `jobs_wave_all.json` — 888 Champion + Wolf jobs, ordered so
the products nearest complete finish first (Wolf's no-partial-decks rule).
**Measured throughput: 3.3 min/video mean (2.0 median), ~25/hour.**
Champion ≈48 h; Wolf ≈52 h realistic (70 of its comps carry no translated
text → render once + fanout, 97 h → 16 h). No parallelism lever exists.

**Champion audit, 13 Aug — the scrape is COMPLETE and the client owes nothing.**
All 147 masters present, each maps 1:1 to a comp, all queued in six languages,
download reconciles to the byte. 811 of 882 are fully translated today; every
one of the 71 gaps is ours. Reports: `delivery/_reports/audit_champion/`.
- **Status files rot silently, and being wrong here invents client dependencies.**
  `CH_VIDEO_TRACKER` was showing **126 deliverables as "need client aep"; all 21
  comps exist.** Cause: a hand-built `run-logs/ch_masters_reconciliation.json`
  (12 Aug, never regenerated) plus two traps — **AE comp names may contain `/`
  where the filename has `_`** (`C2_C3` on disk = `C2/C3` in the project), and
  the designer's `OEM SPECIFIC 80W90` → `PRO MTF 80W90` rename. That file is now
  DERIVED: `python scripts/make_reconciliation.py && python scripts/make_tracker.py`.
  The rename has now cost us three separate times — suspect it first.
- **And it rotted again on 14 Aug, three ways, all one shape: the tracker
  merged SEVENTEEN overlapping manifests with no notion of RECENCY, so the
  OLDEST claim about a comp-language could win.** (1) The manifest glob
  searched only the repo ROOT, but `run_batch` derives its manifest from the
  JOBS-FILE path — a joblist in `run-logs/` puts its manifest there, so the
  live one was invisible while 16 stale ones were read. (2) `failed` outranked
  `rendered` and was never retired by a later success, so 69 freshly rendered
  videos read "render blocked: missing artwork" — and that label is a
  misdiagnosis besides (the real failure was an AE **TimeoutExpired**; naming
  the wrong cause sends the reader to the client for a file already on disk).
  (3) Worst: 92 videos re-rendered with the translator's bold still read **"ON
  FRAME.IO (cleared)"**, because a PASS from an earlier wave outranked a newer
  render — the sheet claiming finished work while the copy in front of Wolf is
  the superseded one. Manifests now merge OLDEST-FIRST by mtime, done/failed
  retire each other both ways, and the delivered file's mtime is compared
  against the render's (`RE-RENDERED — delivered copy superseded`). Effect:
  "ON FRAME.IO (cleared)" **193 → 99**. If a joblist is ever written somewhere
  new, keep that glob in step.
- **`make_tracker` writes `CH_VIDEO_TRACKER.new.xlsx` when Excel holds the
  file open** rather than failing — close Excel and rerun to refresh in place.
- **E-PULSE (96 deliverables) was blocked because the aep stores the designer's
  macOS paths** (`/Users/anna/…`); ten real client files were on disk unreachable.
  Fixed with verified `scripts/proxies.txt` lines. **`ICON_temp.ai` exists twice
  with DIFFERENT content** — `ae_relink_package.jsx` matches on basename and
  drops ambiguous names SILENTLY, so it would have fixed nine of ten and
  reported success.
- Queue hygiene: `jobs_wave_all.json` carried `num_jobs: 1374` against 1620 real
  jobs — the 246 delta was exactly the E-PULSE line, i.e. the header reproduced
  the earlier incident. Fixed. **18 comps are still queued from two projects
  each = 108 duplicate jobs (~6 h);** dedupe before the wave.

**Client rules from Wolf's 13 Aug review: R9.1–R9.8 in LOCALIZATION-RULES.md.**
R9.1 no English anywhere incl. outlined titles · R9.2 chapter cards one
uniform font size · R9.3 shrinking to stay in frame is authorised · R9.4
publish only complete product decks · R9.5 review statuses on frame.io ·
R9.6 accented capitals must never crowd the row above · R9.7 the client's
EXPORT is the only truth · R9.8 "inside the frame" ≠ "on the design".

**R9.8 (14 Aug) — two defects found by WATCHING the accent test renders, not
by reading a report. Both verified fixed in pixels.**
- **The frame margin was 0.4%.** `frameLimit()` allowed text to 8 px from the
  edge. RU `OEM SPECIFIC 5W-30 UHPD_1-PURPOSE` rendered its last row **43 px**
  out while its own English design stopped **776 px** short — a 733 px overrun,
  constant at every timestamp, clean through every gate. **The hole: `FRAMECLIP`
  is a zero-crossing test (43 > 0 passes) and `SHAPEWIDE` EXEMPTS box layers,
  because a box layer is supposed to fill its box — but the box is far wider
  than the English ever used. So a multi-line layer may overrun the English span
  by ANY amount and pass, provided it stays on screen.** Now
  `FRAME_MARGIN_PCT = 0.035` (67 px at 1920), proportional, 8 px floor,
  `AE_FRAME_MARGIN_PCT` override. The pre-existing relaxation stays and is what
  keeps it honest: where the ENGLISH itself runs closer, the limit relaxes to
  the English edge, so the rule only fires where the master had room and the
  translation spent it. Result: 43 px → **436 px**, and the fitter REWRAPPED
  rather than shrank (same type size, 6 rows, 596 px bottom clearance).
  **Do NOT "fix" this by comparing against the EN span** — that flags FR
  `CARACTÉRISTIQUES TECHNIQUES DU PRODUIT`, 507 px past its English for the
  ordinary reason that French is longer, in an empty card with 319 px of air.
  Width relative to English is not the defect; proximity to the edge is.
  A/B'd against the old margin: **row-mismatch=8 BOTH ways** (pre-existing, not
  caused by R9.8); the change moves shrunk 9→11, row-forced 4→3, nothing else.
- **A number and its symbol are one unit — and the break was the CLIENT's.**
  DE `COOLANT_8` shipped `BORATE ÜBER 0,3` / `% UND 2-EHA-VERBINDUNGEN`. NBSP
  binding did NOT fix it and the re-render was byte-identical, because the
  break is an explicit `⏎` mark **in the deck**: the English reads
  `borates above 0.3%⏎ and 2-EHA…`, where the closed-up `%` ENDS the row, and
  mirroring that position into a language writing `0,3 %` drops it INSIDE the
  pair. Toni got it right in French, so it is a slip, not a house style — **the
  deck should still be fixed at source.** `make_apply.py` now binds digit+space+
  `%`/`°`/`‰` to NBSP in every language AND moves a break mark that would orphan
  a lone symbol to the left of the number (row count preserved, `HEALED_BREAKS`
  reports it — overriding a translator's break is never silent). Client decks
  are themselves inconsistent (ES writes both `+ 58,42 %` and `+58,42<NBSP>%`),
  so binding at our end normalises the deck rather than depending on how a cell
  was typed. **The general lesson, now twice paid for: every gate here is
  derived from an English master, so anything English never exercises is
  invisible to it BY CONSTRUCTION. When a defect appears, ask first whether
  English could ever have shown it; if not, expect siblings.**

**OUTLINE HEADINGS — solved, and not what it looked like.** The designers
ran *Create Masks from Text*: the visible purple title is a white solid
carrying one mask per glyph, with Stroke (End 0→100 over 2 s = the draw-on)
+ Glow + Fill; the editable text layer beneath is switched OFF or DELETED.
Revealing it fixes the language and BREAKS the look (solid white, no
animation) — PAINTSWAP is therefore GATED against outline art and reports
`PAINTFAIL|…|OUTLINEART`. The real fix is `scripts/ae_rebuild_outline_headings.jsx`,
which regenerates the lettering from the translation and copies the effect
stack with its keyframes (verified: identical glyph-contour and vertex
counts vs master, width ≤0.8 px). **It needs AE in UI mode — the outline
command CRASHES under -noui.** Copy for headings with no editable source
comes from the sidecar `run-logs/outline_heading_copy.json`. Title precomps
are keyed by `item.id`, NOT name: `CH_E-PULSE_6_TITLE` exists twice and the
name key painted one product's heading onto the other.

**R9.7 — the client's EXPORT is the only truth about what a video says; the
.aep layer inventory is not (13 Aug, cost two wrong client questions).** Two
mechanisms, both live corpus-wide:
- **Dormant layers.** `EN_CH_COOLANT_5-COOLANT` has a nested layer reading
  "*Phosphoros Silicium", `enabled=true`, inside a precomp the root really
  uses — yet a root-level footnote layer covers it and the export shows
  "** OAT + PHOSPHORUS AND SILICIUM". So `enabled=true` + "referenced by a
  root" is NOT evidence a string renders. Every inventory-derived count
  (untranslated census, client asks, the 1,267 accent figure) is inflated by
  these.
- **Duplicate comp names hiding real per-product differences.** `_5`…`_9`
  E-PULSE title precomps ALL exist twice. `_9` bit us: `LC COOLANT_9` renders
  `SMOOTH FRICTION PERFORMANCE` (3 rows), `MULTI E-ATF FLUID_9` renders only
  `FRICTION PERFORMANCE` (2 rows) — and BOTH copies name their outline layers
  "SMOOTH FRICTION PERFORMANCE Outlines", so the layer NAME is not a copy
  source either. We asked the client to explain a word their video never
  showed. Evidence: `delivery/_reports/audit_champion/pair_EPULSE_9_headings.png`.

**Shared-comp rule (from `CH_E-PULSE_5_TITLE`, 13 Aug).** When one comp is
embedded in two products: if the ENGLISH is identical and only ONE language
disagrees, that is translator variance — **harmonise the copy, do NOT un-share
the comp** (five languages agreed, only NL differed KENMERKEN vs EIGENSCHAPPEN;
un-sharing would carve a structural difference the design does not have). If
the ENGLISH itself differs (`_6`: GREAT vs SUPERIOR CORROSION PROTECTION, all
six languages differ), keep them separate and key by `item.id`.

**Before asking the client about ANY copy, extract the master frame and LOOK.**
A layer's text is a claim; the export is the fact.

**Accent leading (R9.6) — BUILT, GATED and verified by render in all five
accented languages.** Uniform baseline leading + accented capitals = ink above
cap height, so the visual gap collapses only on rows with diacritics (ES
`ESTÁ DISEÑADA` punching into `¿PARA QUÉ`). The fix does NOT enumerate
diacritics: it takes the max ink over each row's actual characters from a
33-face table (`scripts/ink_metrics.json`, built by `make_ink_metrics.py`),
and targets **the gap that layer's own EN rows achieve** — so a row gains
leading if and only if its ink exceeds the English row's. An earlier version
used a fixed floor and was loosening ~130 NL/IT lowercase body layers the
designer had set correctly at 0.07 em; **that lower clamp was removed and must
not come back.** `ROWGAP` is a blocking counter in `apply_all.py` and
`gate_filter.py`, recomputed from the PAINTED layer (never from the plan).
Before→after: ES 24→0, FR 22→0, DE 15→0, IT 13→0, RU 32→0; worst single row
RU `UHPD_1-PURPOSE` at −0.084 em (negative = ink overlapped). Kill switch
`AE_NO_ACCENTLEAD=1`. Evidence: `delivery/_reports/accent_leading/`.
Exposure 175/196 comps; predicted defects 1,267 layer-languages (an UPPER
bound — derived from apply files, so it includes dormant layers, see R9.7).
Known hole: **U+27A1, the masters' bullet arrow (476 occurrences), is in NO
face table**, and `rowInk` silently skips unknown glyphs — measure it rather
than assume it is never a row's tallest ink. General lesson: **any rule
inferred from the EN master is untested against accented type, because
English has no diacritics.**

**Importer (13 Aug).** The re-issued CH deck is addressed by `Section` =
composition name verbatim — all 147 resolve, no frame-number guessing.
Passes C2 (split at the translator's own separators), D (typo-tolerant),
E (guarded INFERRED binding for stale hidden headings, audit trail in
run-logs/inferred_bindings.csv). **Bold now derives from the EN master**
(translations carry none): uniform / whole-row / lead-clause structural
first, proportional word-snapped as fallback, `emphasis-lost=0`. When
Toni's bold arrives, translator markup is preferred ONLY IF it passes
validation (no split words, word-boundary spans, run-count sanity), else
EN-derived — never blindly. Re-ingest: `bash scripts/reingest_client_decks.sh <manifest> <suffix>`.
**13 Aug decks: CH genuinely improved; WL byte-identical, unchanged.**

**TONI'S BOLD CAME AS EXCEL CHARACTER FORMATTING, NOT `**` MARKERS (14 Aug).**
1467 bold runs over 743 cells, and `data_only=True` hands those cells over as
plain strings — so the importer saw TWO marked cells per deck (the client's
`Psi-OAT**` footnotes) and every layer fell through to the EN-derived rule.
**Nothing errors and every video still renders**, just carrying the master's
emphasis instead of the translator's: a day and a half of render to reproduce
the bold we already had. `_rich_to_markup()` now converts runs to `**` at
load, so the whole validated path below it (validate_markup / decide_emphasis
/ the review CSV) works unchanged and the counters still honestly read
`deck-markup-*`. Two details are load-bearing: Excel bolds
`DILUTE BEFORE USE\nREADY TO USE` as ONE run ACROSS the break while
`cell_lines` parses lines independently (an uncut span leaves a stray pair
that reads as a literal footnote and lands in the ENGLISH matching text), and
a marker flanking a space cannot open or close a span. The conversion is
SELF-CHECKING — each line is parsed straight back and must reproduce text,
spans and no problems, else the cell is handed on plain. Verified over all 12
decks: **0 cells had a character altered**; 712 converted, 848 layers now
carrying the translator's emphasis (555 agreeing with the master, 293
disagreeing and winning). Re-running with the flatten disabled gives identical
unit-key sets, so it changes emphasis only, never which layer is targeted.
**RU Wolf Connect is the one deck Toni never touched** — byte-identical, zero
bold, while the other eleven all gained it.

**`en_cell_lines()` strips markers from the ENGLISH column, but ONLY where they
pair cleanly.** The ES coolant deck writes its footnote `**TECNOLOGIA OAT…`
with no space, which flanking rules read as an unclosed opener; stripping
unconditionally would DELETE those two characters out of the text
`match_block` compares character for character. `EN_DRIFT_FIXES` pins deck
English that has drifted from the design it points at — the NL deck alone says
`Meets the latest API SQ standard` where `page 0 list_5W30` draws
`Meets the latest API SQ `, which silently dropped that bullet from the Dutch
OEM Specific frames and shipped it in English. **The English column is only
ever a lookup key and never reaches a video**, so correcting it restores a
binding without touching client copy.

**A GUARD WRITTEN AGAINST ONE SHAPE OF INPUT GOES SILENT WHEN THE DATA CHANGES
SHAPE — the bold pass proved it twice.** `BULLET_HEAD` drops a translator's
list bullet where the EN row has none (the masters draw bullets as ARTWORK),
and its lookahead demands a LETTER after the dash so `-36°C` stays a
temperature. Toni writes the emphasis marker between the two —
`— **ИСКЛЮЧИТЕЛЬНО …**` — and `*` is not a letter, so the rule stopped
matching and a dash printed UNDER the checkbox the master already draws
(Thomas: "double bullet points"). The marker is now allowed INSIDE the
lookahead and never consumed: the bullet goes, `**` survives, because eating
the opener would unpair the emphasis for the rest of the row. Second instance:
`match_master_rows` gave up entirely when the translation's row count did not
match the master's segments — the ORDINARY case for these list layers (four EN
segments against a one-line translation) — so the bullet rule never even ran.
One question needs no correspondence: **if NO English segment carries a head
anywhere in the layer, no translated row may start with one.** Where the
English does draw a head somewhere, which row wears it still needs the
correspondence, and that still bails. After both: **0 applied layers start
with a bullet the English lacks, in all six languages.**

**QC — per-zone heading judging is now a STANDING BLOCKING GATE.**
`scripts/audit_headings.py` exposes `heading_check()`, and `qc_batch.judge()`
calls it, so the offline sweep and the gate run the same code path. New
verdicts: **`HEADING-EN`** (heading dead while another zone changed) and
**`HEADING-UNCHECKED`** (the check could not run — a hole in the net blocks
exactly like a defect). `make_delivery.py` already refuses anything not PASS,
so both block with no change there. All 75 known victims are unshippable.
**`GATE_VERSION` is now part of the incremental-state cache key** — this was
the actual mechanism that kept two false PASSes alive: a video cached as PASS
under a weaker gate was never re-judged. **Any time a gate is tightened, bump
it, or the tightening silently skips exactly the videos that need it.**
`qc_batch` also flushes every 10 judgements (a background kill previously
destroyed two complete ~60-min sweeps) and groups by comp (~+12% cost, not the
bottleneck — `qc_generic` at ~13 s/video is).
Reviewer verdicts must name the heading explicitly (four videos shipped
English titles cleared as "body complete").

**Delivery.** `scripts/frameio_status.py` sets Frame.io's own review status
(Needs Review / In Progress / Approved — metadata field, NOT the file object;
V4 has no native asset status). Uploads stamp Needs Review; corrections
return there. `scripts/product_completeness.py` + a default-ON gate in
frameio_upload.py publish only whole product decks.

**Client asks — the list COLLAPSED from 60 to essentially 2 (13 Aug). Read
this before re-raising any of them.** `run-logs/client_asks_latest.csv` proves
only that a string is absent from the decks; it does NOT prove the client owes
us anything. Breakdown:
- **52 of 60 were the 2024 Services totem** (`WL_AMF_Service totem_Cataloguing
  Services_*`, `…_LubriScan_*`) — NOT 2026 deliverables. They have no EN master
  in `C:/wolfpkg/WL_360Tree/_Export` (which holds only the five
  `CONNECT_CAT+DATA_*` services), appear in zero job queues and zero tracker
  rows, and exist only inside `Imported comps/WL_AMF_Services totem_2024`.
  **Two naming families look alike and are not: `WL_AMF26_360Tree_HOME-CONNECT-
  CAT+DATA_*` is this year; `WL_AMF_Service totem_*` is last year.**
- **Both Champion asks were phantoms, withdrawn** — see R9.7.
- **The 4 CONNECT service headers are product names, not missing copy.** They
  live in EN-only lockups (`HEADER_<service>_{Dark,Light}_EN`, ten comps, no
  language variants ever built), and every deck keeps "TecDoc" in English
  inside translated sentences. Treat as brand; do not ask for translations.
- **Genuinely outstanding: `Source: Kline`** (client confirmed, they are adding
  it) **and the standalone RU form of "country"** — the other five languages are
  recoverable from the client's own Market Analyzer_2 headline (par pays, por
  país, nach Land, per paese, per land); RU's headline reads ПО СТРАНАМ, which
  is not usable as a standalone label.
ROUND-5 fixes (12 Aug, both VERIFIED by render + review): box-clip
(unclippedBoxHeight detector + below-floor rescue; AE's
sourceRectAtTime lies about clipped box text) and icon geometry
(icon_art_bounds.txt re-anchor for canvas-sized client re-sends;
headless AE crashes on app.newProject — build calibration comps inside
an existing project). Details in QC-SYSTEM.md. Six chains killed
mid-run so far as rule fixes invalidated their output — the cheap
move every time.

**Row parity (round 4 — the mechanism):** every layer gets an EN line
count measured by AE itself (the head-measure functions treat "no
separator" as "whole text is the head", so single-segment layers are no
longer blind). Longer text → the existing shrink search (rejects more
rows than EN). SHORTER text cannot wrap by any factor, so `forceRows()`
swaps (n−1) plain spaces for hard returns at EN's proportional row
boundaries — SAME string length, so run offsets stay valid; product names
are NBSP-protected upstream and never split. A repair is accepted only if
the repainted block lands within 68–125% of EN's height, else reverted +
ROWWARN (chain-blocking). Line counts differing by 1 while the height
matches EN within 8% is unit rounding, not a defect. SUMMARY now carries
`row-mismatch=` and `row-forced=`; `emphasis-lost=` comes from make_apply
via apply_all stdout parsing.

**`make_jobs --renderable` silently dropped a whole product line (13 Aug).**
Building the wave queue with `--renderable` produced 642 Champion videos where
Wolf's export set has 882: the ENTIRE E-PULSE line (41 comps = 246 videos) was
absent, including `LC COOLANT_6`, the very video the client reviewed. Cause: the
flag drops comps whose footage is listed missing in `inventory/_missing_by_comp.json`,
and those records are stale render-time leftovers naming the "Champion toled"
displays (transparent stand-ins BY CLIENT RULE, not defects) and icon .ai files
since resolved via `scripts/proxies.txt`. Empirically those comps render fine —
346 of them rendered overnight on 12/13 Aug. **Never build a delivery wave with
`--renderable` against a stale scan; reconcile the queue against the EN master
file names (they are the deliverable truth) and check the count before rendering.**
A queue that is short by a product line looks exactly like a queue that is
complete.

**AE is a SINGLE-OCCUPANCY resource (13 Aug, cost two failed runs).**
Concurrent AfterFX instances break each other: an apply returned "AE
produced no __fit.aep" and a render died at "incomplete render: 335 of
500" — both times because a second AE was live (a leftover instance in the
first case, a subagent's probes in the second). Neither is a code defect,
and both look like one. So: before any apply/render, `tasklist | grep -i
afterfx` must be empty, and subagents that probe AE must be told to do the
same and to keep runs short. Serialize AE work between the main loop and
agents — never dispatch an AE-using agent and start a render in the same
breath.

**Process hygiene (12 Aug, learned the hard way):** TaskStop on a chain
kills only the bash wrapper — the python run_batch child AND its AfterFX
survive, keep rendering stale rules, and recreate `jobs_ch_manifest.json`
(which would make the next chain SKIP those jobs). After stopping any
chain: list the tree with the procs.ps1 pattern (Get-CimInstance
Win32_Process, match run_batch/apply_all/AfterFX), kill survivors by PID,
and delete the manifest if a fresh full render is intended. Launch chain
scripts by ABSOLUTE path (background bash starts in the repo root).
Two more (12 Aug evening): NEVER edit a bash script while it runs (bash
reads incrementally — offsets corrupt); and `apply_all` exits NON-ZERO on
any gate problem while still SAVING every applied aep — so never `&&`-chain
apply_all invocations when the aeps are what you need (a residual warn in
an unrelated comp silently skips the rest of the chain; it cost the DE/RU
check-3 applies a cycle).
And a JSX one (12 Aug ~16:00): `proj.importFile()` REORDERS the project
panel, so an index-based `for (i=1..numItems) proj.item(i)` loop that
imports mid-loop silently SKIPS items whose index moved behind the cursor —
that's how FP-wires never got proxied while FP-cog (same .ai, same code
path) did, blocking every COOLANT_13 render with zero error lines. Fixed in
ae_render_comp.jsx by two-phase: collect item REFERENCES first, then
mutate. Any AE loop that imports/adds items must do the same.

**12 Aug 12:49 gate halt — the µ lesson**: the v3.2 gate stopped the chain
with `font-substituted=44` (all CH_e_pulse, RU immune). Root cause: the
true-uppercase pass used Python `str.upper()`, which maps MICRO SIGN µ
(U+00B5, in "µS/cm") to GREEK CAPITAL MU (U+039C) — no Geogrotesque face has
Greek, AE silently swaps the run's font, the verifier catches it. Fix:
`safe_upper()` in `import_client_copy.py` — a char whose uppercase would
leave Latin/Cyrillic coverage stays as typed (the masters do the same and
let caps styling handle display). Changed exactly the two µS/cm rows × 5
languages; CH_e_pulse re-applied clean (0 substituted). The gate design
earned its keep: zero frames rendered with the wrong font.

**The design system (rule set v3, Thomas + Wolf Oil 12 Aug)** — binding text in
`LOCALIZATION-RULES.md` ("Rule set v3", supersedes old R6/R7): the EN video is
the reference design; same rows, same word distribution, same emphasis, same
case; text must fit its box; shrink consistently per size-class per screen
(titles their own class); hierarchy survives; EN's punctuation and case win.
NO blanket typographic rules — each layer's styling is read from that layer's
own EN runs; bracket/literal matching is PLACEMENT only. Implementation map:
- `import_client_copy.py` — `reflow_to_master` (translation re-split across
  the EN master's rows; shared literals pinned to the same row via
  `split_proportional(anchors)`), `match_master_case` (TRUE uppercase whenever
  the master styles caps — see caps lesson below), `match_master_tail` (layer
  tail mirrors EN punctuation both directions; translator's ?/! survives a
  bare EN ending), `bold_markup` two-pass (per-line proportional word-snapped
  spans; pure-literal runs add no proportional span; layer-wide literal pass
  bolds surviving literals exactly — 0.3%≈0,3%, "2-EHA" bolds inside
  "2-EHA-verbindingen"), `place()` recovery (line-count-mismatched frames
  join to prose + re-split, `break_refit`; 72/80 frames recovered).
- `make_apply.py` — `special_anchors` (a master run styled unlike the dominant
  lands by MEANING: product name, nth bracket pair, surviving literal, or
  whole headlinebody segment; NO positional fallback — unanchored special
  runs take the dominant style), smaller anchored runs carry the dominant
  run's leading (a soft-wrapped aside row spaces like a body row instead of
  gluing to the row above), point-text width rule (FIT field 7 rect_w,
  WIDTH_TOL 1.04, box text exempt).
- `ae_apply_workbook.jsx` — cohort harmonization after the job loop (per comp,
  per master-dominant-size cohort, repaint at the cohort MIN factor), caps
  re-assert (below), fit loop with enH height + enW width + headOne rules.

**Hard-won lessons from the 11–12 Aug review rounds (do not relearn):**
- **fontCapsOption does not survive paint()'s combined styleDoc pass**: a
  master in FONT_ALL_CAPS arrived applied as FONT_SMALL_CAPS, so lowercase
  text rendered a two-height mix — the root cause of EVERY "mixed sizes"
  complaint across three review rounds. Probes: `scripts/ae_probe_caps*.jsx`.
  Fix is double: paint() re-asserts caps per run on a fresh get→set cycle,
  AND translations go in as true uppercase when the master styles caps
  (uppercase renders identically under ALL/SMALL/NORMAL).
- QC verdict "reference" = first render becomes the baseline; it does NOT
  compare against the EN master. Never claim master-parity from it — pull the
  client's EN mp4 (share 1) and compare frames.
- The .aep binaries store each footage item's designer-side path as alias
  JSON (`"fullpath":"/Users/anna/Wolf Oil Corporation Dropbox/..."`) —
  extract with a binary regex when a client swears a file was shared
  (`delivery/_reports/missing-files-designer-folders.txt`).
- WL Titillium serif fallback: masters ask original PS names; aliased
  TitilliumWeb builds installed system-wide (`fonts/Titillium-*.ttf`).
  `AndaleMono` (4 counter runs) still missing — minor.
- Render economics: measured 1.8–2.5 s/frame on totems (estimates said 1.14);
  MFR is 16–55% SLOWER here, dual instance ~1.16× — both dead. The 10
  `CH_AMF_Service totem_RAS` comps have no translated text → render once,
  `fanout_render_once.py` copies to the other 5 languages (246→196 WL jobs).
  Open lever (Thomas's call): second machine / farm — WL is farm-compatible.

**Assets: ZERO files missing for the deliverable scope** (12 Aug evening;
supersedes the 9-file and 7-file lists). The trail: most of the "57
missing" sat in share 2's `Video footage/` subfolders — fetched 10.6 GB
(`manifests/dropbox_share2_videofootage.tsv`; URL-encode spaces or curl
exits 3). Julissa's 12 Aug **Pro Racing fixed exports** (11.4 GB,
`packages/Motion/Assets/_refetch-proracing-12aug/`) carry the designer's
UPDATED .aeps: the new Pro Racing project **dropped the MONZA + Spa clip
dependencies** (replacements included in the drop). And the 7
`CH_icon-*.ai`: **Thomas's screenshot challenge exposed a scope error** —
those files are referenced ONLY by standalone icon-animation comps in the
designer's projects, by NO product video (verified via the missing-scan
reachability); the deliverable scope = the client's EN export set, which
has no icon loops. Ask withdrawn (`EMAIL-7-REPLY-JULISSA.md` rewritten as
"nothing missing"). **Scope lesson: a top-level comp in the designer's
project files is NOT automatically a deliverable — the client's export set
is the scope truth.** Task #37 unblock wave: adopt the new Pro Racing aep
(re-inventory→re-apply), `ae_relink_package.jsx` + missing-scan refresh
(roots += `C:\wolfpkg`, `_from-client-2026-08-11`, the proracing drop; drop
interim BR-* stand-in lines). Julissa's extra link (WL-CH_AMF 2026, 12 Aug)
is members-only — needs Thomas's aiwebatelier login or a public re-share.
**Toled rule (permanent, Thomas):** the 3 Champion toled display graphics
render as transparent stand-ins (`scripts/proxies.txt`) — the event agency
composites the hardware; never re-ask the client.

**Client thread:** Toni's reworked translation files due (row number = video
number) → re-import + targeted re-render of changed rows on top of v3.2.
NOTE: the earlier "punctuation is placed verbatim" answer to Toni is
superseded — layer-final punctuation now mirrors EN. C2/C3 mystery solved
(that block alone lacks a "Translation" header). Julissa has the 9-file ask +
the toled showcase example (`output/batch/NL/EN_CH_COOLANT_8_NL.mp4`,
COOLANT_8 is the reference example of the v3.2 system working).

- **Wolf Oil set the localization rules on the call of 7 Aug.** They are written
  down in **`LOCALIZATION-RULES.md`** and, more usefully, *enforced* by
  `scripts/verify_rules.py`, which passes on every language. Read that file
  before changing anything about naming, fonts, breaking or type size. In
  short: keep the EN file name and swap only the language token (R1); never
  break a product name (R2); Cyrillic is Noto Sans (R3); no German word breaks
  (R4); Russian dashes stay attached (R5); every EN cell must match the master
  or the row is reported, not guessed (R8). **R6 (no shrinking) and R7 (the
  translator's line breaks are the design) are SUPERSEDED by "Rule set v3"**
  at the top of that file — shrink-to-fit is authorized (`AE_MIN_FIT=0.62`)
  and the EN master's row structure wins.
- **All twelve translation decks are in** (`client/*/translations/`, 6 languages
  × 2 packages). They are **not** in our workbook format — Wolf Oil translate in
  their own copy decks — so `scripts/import_client_copy.py` is the adapter, and
  it is where the hard part lives: the deck divides copy into sentences while
  the compositions divide it across layers and segments, and neither is wrong.
  It matches on joined text in three passes (identical structure → a layer
  equals a window of deck lines → several layers share one deck line, split at a
  word boundary and **flagged**), then falls back to a project-wide search for
  shared furniture. Anything unmatched keeps its English — never a guess.
- **Pass C assumed layer INDEX order was reading order. It is not, and that
  shipped English videos.** (2026-08-11, Thomas caught it on frame.io.) In
  `EN_CH_COOLANT_2` the body copy is layer **9** and the red banner beneath it
  is layer **4**, so joining by index built the client's sentence backwards and
  the line was rejected. A second defect hid behind it: the deck writes a frame
  as prose (`…from corrosion. Our range is engineered to do both, longer.`)
  while the layers hold those same words with **no full stops**, and `norm()`
  kept punctuation, so the join could never be equal. Fixes: `tile()` takes the
  order **from the text**, consuming the deck line left to right and refusing
  when two layers could take the same position (R8 preserved); `mnorm()` drops
  punctuation **for matching only**, never for what gets written. Effect on
  `CH_e_pulse` NL: **28 applied layers → 50**. Across six languages 273 units →
  **316**; NL unmatched 115 → 99.
  `split_proportional` also cut one word late — `EN_CH_COOLANT_2` stranded `Ons`
  on the body layer and left the banner reading `assortiment doet het allebei`.
  It now snaps to the nearest **sentence** end (`. ! ? :`) when one lies inside
  the legal range, and only falls back to the proportional word boundary.
- **The lesson that cost the most on 11 Aug was epistemic, not technical.** I
  found ONE genuinely drifted line (`SMOOTH FRICTION PERFORMANCE`, where the
  deck really does omit `SMOOTH`), verified it properly, and then generalised it
  to all 115 unmatched lines and told Thomas the whole thing was client copy
  drift needing a decision. Most of them were our matcher. **Verifying one
  member of a set is not verifying the set** — when a conclusion would move work
  onto the client, sample across the set before saying so. The QC gate had also
  been shouting it: `NO CHANGE DETECTED` appeared **74 times** in the batch log,
  and that verdict means precisely "the text never changed".
- **The deck is data, not a contract** (2026-08-11, second wave — Thomas asked
  "how many translations are actually missing?" and the honest audit found four
  more importer defects masquerading as client gaps). Together they took the
  manifest **316 → 441 units** and collapsed "empty translation cells" from
  ~250 to **1**:
  1. **Column layout varies per sheet.** ES/RU Coolants carry a `Screenshot`
     column, so `New Copy 2026` sits at +4 not +3; hardcoded offsets read an
     empty column as English and English as Spanish → 42 `break_mismatch` and
     50 fake "empty" cells. Resolve columns from the **header row labels**.
  2. **Frame numbers are addressing, not evidence.** The deck was written
     against a different video cut (its COOLANT frame 15 is our comp `_13`;
     its frames 23/24 don't exist here). When the named frame can't place every
     line, every sibling frame of the product competes and the best content
     match wins (`refiled` in the report). Safe under R8 because a line only
     ever lands on a layer whose English equals it.
  3. **A frame's text includes its precomps.** Layers were grouped by direct
     comp, so list bullets living in `page 0 list _ 0W-40` were invisible when
     matching `EN_CH_PRO RACING…_0` and shipped in English. `load_inventory`
     now also files every layer under each usage root.
  4. Punctuation-blind (`mnorm`) fallback now applies in passes A/B too, and
     blank deck lines are no longer counted as misses.
  The client-facing drift list must come from `_unmatched_<LANG>.csv` (full
  lines), never from the log — the log truncates at 40 chars and joins 3 lines
  per row. `report_champion_coverage.py` writes the one table that answers
  coverage questions: per Champion frame × language verdict + renders-now
  (`delivery/_reports/champion_coverage.csv`); `renderable.csv` is stale
  (predates the ae-work footage fix) — the render truth is `jobs_ch.json` /
  its manifest. Genuine deck defects that remain: `OEM 5W30 C2/C3` has Dutch
  in its English column, E-PULSE MULTI columns look swapped with LC COOLANT,
  `Coolant Technology_Infographic_01-03` have no deck rows at all.
- **frameio_upload `--replace`**: a re-render uploads the new file FIRST, then
  deletes the superseded remote by id — a failed upload deletes nothing. Blind
  spot: a re-render landing on the identical byte size reads as current.
- **A "root comp with text" is NOT a video.** Of 96 renderable comps only
  **21 are deliverables**; the other 75 are building blocks the masters leave
  unparented — section templates (`_KEY BENEFITS`), floating product names
  (`ANTIFREEZE G12+ LL`), nav buttons (`Button_Language_DE`) and per-frame
  sub-comps like `..._4_title` beside the real `..._4`. Each renders a
  20-second clip of one word. The client's own naming is the test: a delivered
  video ends in its frame number (`make_jobs.py --frames`), and what that drops
  goes to `delivery/_reports/not_delivered.csv` because it is ask 3, not our
  decision. 576 jobs → 126; 45 h → 8.
- **frame.io delivery works end to end** (2026-08-10): project *Wolf Oil -
  Video Localization 2026* (`9998b530-…`), one folder per language, uploaded by
  `frameio_upload.py`, client review link `https://f.io/cXm4KDkO` — a share over
  the six FOLDERS, so everything rendered later appears at the same URL. Rules
  and traps: see **Delivery — frame.io** below.
- **Client gave the GO.** Handover of EN masters + approved translations due
  **Fri 7 Aug**; delivery deadline **21 Aug** (14-day window).
- **The factory is built and verified.** Every stage is generic — no per-comp
  code anywhere. All four approved pilots regenerate through it and pass QC on
  the current code (Champion NL/ES/RU vs an EN reference, outside-zone mean
  ≤0.26 / p99.9 ≤6; Wolf NL vs the approved pilot, ≤0.97 / ≤9), and the
  **English round-trip is pixel-identical** (0.00 on every frame), which is the
  only test that catches a defect present in all languages equally.
  Extraction verified 88/88 exact against an independent API path.
  Measured: 280 text-bearing root comps, 1,201 text layers, **847 unique
  phrases, 777 needing a translator**. The fitter reaches the hand-tuned pilot
  sizes from measurement alone (125/215 pt titles vs 120/208; 55.2/57.6 pt
  bodies vs 54/58) and absorbs +30% text with nothing at the size floor.
- **The 10 Aug packages moved the blocker** (2026-08-10). Wolf Oil shared
  Collect Files packages for both 360 Tree Connect pillar projects. Renderable
  deliverables went **21 → 77**. Two things made that cheap and one made it
  nearly invisible:
  * The share is **50 GB and 46 GB of it is `Assets/Video footage`** — source
    clips localisation never touches. `scripts/fetch_dropbox.py` +
    `manifests/dropbox_2026-08-10_*.tsv` take the other 7.14 GB by naming the
    subfolders wanted, because Dropbox cannot exclude a subtree. Sizes come
    from the zip's `Content-Length` (`--dry-run`), so scope is known before a
    byte moves. 22 further frames do need those clips; fetch per file.
  * Packages live at **`C:\wolfpkg\<slug>`**, not in the workspace — see rule 4,
    Windows path length.
  * **The packages outrank the hand-relinked working copies** in
    `import_client_copy.py`'s `PROJECT_PREF`. Of the 27 deliverable frames the
    WL package and `WL_Connect_pillar` share, **25 render from the package and
    are blocked in the working copy**, so ranking the working copy first left
    them owning copy they could not render. Reordering also removed a real
    duplication: NL went from 419 localized layers to 265 because the same 154
    were being applied twice, once per project copy.
  * **The Champion 360 Tree has no copy in any of the six decks**: 43
    deliverable frames render across the two packages, 17 have copy, and the 26
    that do not are Champion without exception (Service totem RAS 1 to 10, plus
    Market/Range Analyzer, TecDoc and API Feed). 156 deliverables wait on that
    one ask. Verified against the client's own dated build, not our auto-save.
- **The scope picture, in ONE unit** (2026-08-10). Count **source videos** (one
  English video) and **deliverables** (one language version). 1 source video = 6
  deliverables, and the contracted **3,216 deliverables = 536 source videos**.
  Mixing the two is what made an earlier status report unreadable.
  The 7 project files we hold contain **223 source videos = 1,338 deliverables,
  42% of the contract**; the other 313 source videos are in files that have
  never reached this machine. Of our 223, split by the two things each needs:

  | | art ✓ | art ✗ | |
  |---|---|---|---|
  | **copy ✓** | **36 = 216 deliverables** (building) | 63 = 378 | 99 |
  | **copy ✗** | 39 = 234 | 85 = 510 | 124 |
  | | 75 | 148 | **223 = 1338** |

  So artwork alone unlocks 594, Champion copy alone 450, both 1,338. The 85 in
  the bottom-right need both, which is why neither ask is sufficient by itself.
  **Even fully unblocked we finish at 42% of the contract** — that is a scope
  conversation, not an artwork one, and it is not in any email draft.
- **Render time: median 1.8 min, mean 2.6, max 13.0.** Champion product-display
  comps run ~1.7 min; 360 Tree comps run ~7.5 min, so a 90-job 360 Tree batch is
  ~11 h and a Champion batch of the same size is ~2.5 h. Estimate from the
  comp family, not from a blended mean.
- **The "60x Russian anomaly" was the laptop sleeping. There was no anomaly.**
  `..._API Feed_1` RU logged **515.9 min** against 5.7–8.7 min for its five
  sibling languages, and I recorded it here as a Noto Sans problem. It was not.
  Windows event log: Kernel-Power **42 at 23:56:03 on 9 Aug**, resume **08:26:57
  on 10 Aug** = **510.9 min inside that job**. 515.9 − 510.9 = **5.0 min of real
  render**, exactly in family. The clincher was available without the event log:
  `run_ae` has `timeout=3600`, so AE *cannot* spend 8.6 h in one job — the time
  had to be outside AE. **`rec["seconds"]` is wall clock, so it measures the
  machine's absence as if it were work.** Lesson, the same one as the R4a bug:
  **a number that can only be produced by the thing you are measuring is
  evidence; wall clock is not that number.**
- **And the wake-lock fix did not work. It slept again the very next night.**
  `SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED |
  ES_AWAYMODE_REQUIRED)` went in on 10 Aug, returned success, and was written up
  here as fixed. On 10 Aug at **01:13:01** the machine entered Modern Standby
  anyway and stayed down until **07:31** — Kernel-Power 42, then 507 "exiting
  Modern Standby" twice. One Champion job recorded **380.7 min**; its real
  render was about 5. **On a Modern Standby (S0 low-power-idle) machine
  `SetThreadExecutionState` does not prevent the transition and
  `ES_AWAYMODE_REQUIRED` is not supported at all — the call succeeds and does
  nothing.** The replacement is `PowerCreateRequest` +
  `PowerSetRequest(PowerRequestExecutionRequired)`, which is the request type
  Windows documents for exactly this; `run_batch.py` takes EXECUTION and SYSTEM
  both, still per-process, still no change to the user's power settings.
  `powercfg /requests` would confirm it but needs elevation, so **the
  verification is `unbiased_seconds()`**: `QueryUnbiasedInterruptTime` is the
  one Windows clock that stops while the system is suspended, so
  `wall − unbiased` **is** the sleep. Every job now records `awake_seconds`
  beside `seconds` and prints a warning when the gap exceeds a minute.
  The meta-lesson is the expensive one: **I asserted a fix instead of
  instrumenting it, and lost a second night to the same cause.** An API that
  returns success is not evidence that it did anything.
- **A constant calibrated on one comp family must never be charged to
  another.** `AE_CACHE_GB = 21` was measured on 2160x3840 360 Tree jobs and was
  correct there. Applied flat, it demanded **29 GB** for a 1920x1707 Champion
  job whose own log lines — sixty of them, in the same run — show the cache
  purging at **2.5 to 5.2 GB**. At 25 GB free it skipped **61 of 174 jobs**,
  and a skipped job reaches the client as a missing deliverable. Now
  `cache_gb(job)` scales at **2.53 GB per megapixel**, which reproduces the
  validated 360 Tree reserve exactly (8.29 Mpx → 21) and gives Champion 8.3
  against a measured 5.2. Champion `need_gb` fell 29 → **15.8 GB**. The loop
  also compares each purge against the reserve it used and warns when the model
  is under, because **a guard that cannot observe its own failure reports
  success forever** — and this is the third time that sentence has been the
  answer.
- Tuning levers are still all measured and all negative: MFR, memory,
  concurrency, H.264 direct, aerender. The remaining real levers are the wake
  lock above, AE cold start (one `AfterFX.exe` launch per job, ~216 launches for
  the 216), and more machines.
- **360 Tree comps are 2160x3840 and dominate the disk.** Four times the
  Champion pixel count: ~25 MB per TIFF, so 375 frames is ~9 GB and 750 frames
  is ~25 GB, on top of the **13-22 GB of conform cache AE writes per job**.
  `need_gb(job)` in `run_batch.py` sizes this from the job's own width/height/
  frames; the six 750-frame jobs need ~47 GB and will be refused until the disk
  has it. A healthy 375-frame job troughs at **17 GB free** and recovers on the
  next purge, so a low-disk alarm above ~12 GB is noise, not an incident.
  Two orderings matter and both were wrong: **purge the AE cache BEFORE
  measuring free space** (the check was reading space that was about to come
  back and halting on it), and size the check **per job** rather than a flat
  MIN_FREE_GB (a flat 25 GB waved three 2160x3840 jobs through at 39 GB free
  and each died part-written after 7 to 24 minutes).
- **Every exit from the job loop must print.** `apply failed`, `incomplete
  render` and `encode failed` used to `continue` in silence, so a failing job
  looked exactly like a running one — the only tell was a missing `done in`
  line. Six 360 Tree jobs failed that way on 10 Aug while the log monitor,
  which watches the log, reported nothing wrong. If a batch monitor must catch
  failures, **watch the manifest, not the log**: the manifest is the state, the
  log is a story about it.
- **The QC gate is not noise. It caught a real defect.** 3 in 4 renders come
  back `NEEDS REVIEW` and it is tempting to write that off as the
  English-derived zones being too tight. On 10 Aug that reasoning was one step
  from shipping French text running off the right edge of the frame (task #31).
  Verdicts, from `qc_generic.py`: `reference` = first language rendered for
  that comp, no comparison possible; `PASS` = artwork outside the text zones
  matches AND text inside them changed; `NEEDS REVIEW` = something differs
  OUTSIDE the text zones; `NO CHANGE DETECTED` = zones clean but the text never
  changed. Zones come from `<project>_LINKED.aep`, the ENGLISH layout, padded
  14 px — so they genuinely are tight for long translations, and that is
  exactly why an overflow shows up there. Investigate before dismissing.
- **THE BLOCKER is artwork, not engineering.** **83 of 387 comps are
  renderable**; 304 depend on 430 files that are not on this machine — ordinary
  brand furniture (backgrounds, logos, nav icons), so the top 20 files lift
  83 → 157. AE fails these renders in 0.0 s with no message (rule 4), which is
  why it hid behind pilots whose assets were fetched by hand. Ask + priority
  list: `MISSING-ASSETS-PRIORITY.md`, item 4 of
  `EMAIL-FREEZE-AND-TRANSLATIONS.md`. Until it lands, pipeline speed is moot.
- **Performance: there is no software lever** (all measured, don't retry).
  MFR **16% slower** (162 s vs 140 s), MFR+80/80 memory **55% slower**, two
  concurrent render processes only **1.16×**, H.264 direct from AE no faster
  and loses resumability, no ProRes template installed, and `aerender` cannot
  open the Champion projects at all. One render saturates this laptop.
  The schedule is a machines-or-scope decision, not a tuning task.
- **Throughput, from real comp durations** (not two samples): median video
  **3.8 min**, mean 9.7 min — a long tail dominates (8 comps ≈ ⅓ of all work).
  **≈256 render-hours ≈ 10.7 days continuous** for these projects × 6
  languages vs a 14-day window — and these are only ~half the contracted
  3,216 deliverables. Confirming which root comps are real videos (vs
  `-REVIEWCOMP` / 320 s `header-*` design comps) removes ~30% at zero cost;
  that is ask 3 in the email. Disk is tight: ≈38 GB free, one sequence 8–15 GB.
- **Known limitations**: 3 layers of 106 still shrink slightly (worst 0.76) on
  *identical* English text — bounded, cause unfound; the 223 layers carrying
  text animators are unverified against longer copy (needs artwork to render).
- **Two projects were missing from the inventory, not from the client.** The
  config listed a generic `Motion graphics auto-save 30.aep` but never
  `Engine oil HD.aep` or `OEM Specific.aep`, which is why 44 deck rows reported
  "no composition". Adding both recovered every one. Only **11 frames** are
  genuinely absent from the masters — almost all the new "WANT MORE? / Scan the
  QR code" end card, so the masters gained a closing frame after our copy was
  taken. Exact deck/sheet/row list: `scripts/report_missing_frames.py`,
  `delivery/_reports/missing_frames_<LANG>.csv`, ask drafted in
  `EMAIL-MISSING-FRAMES.md`. Before asking the client for anything, run that
  script — the first count was 51 and 44 of them were ours.
- **Open asks**: artwork (Collect Files per project) · version freeze — the
  files we hold are `auto-save 4` / `auto-save 30` · which comps are
  deliverables · Cyrillic typeface for **both** brands · translations in the
  workbook format. Drafts: `EMAIL-FREEZE-AND-TRANSLATIONS.md`,
  `EMAIL-REPLY-TOOLS-AND-ASKS.md`. **Never send email; drafts only.**

## Commercial frame

3,216 videos = 1,764 product + 1,452 service displays × 6 languages
(NL FR ES IT DE RU). €27,500 all-in, 1 revision round
(`PROPOSAL-v2-complete-27500.md`). Client receives the **outcome** (videos +
editable .aep); the engine stays ours as a managed service. Wolf Oil provides
translations (approvals due 17 Aug).

## Production pipeline

Two flows meet at the importer. **Text**: .aep → `ae_inventory.jsx` →
`inventory/*.json` → `make_workbook.py` → `workbooks/<LANG>.csv` → (client
fills one column) → `make_apply.py` → `ae-work/apply/*.txt` →
`ae_apply_workbook.jsx` → `<project>_<LANG>__fit.aep` → swap in.
**Video**: that .aep → `ae_render_comp.jsx` (AfterFX in-session, **never
aerender**) → TIFF sequence → ffmpeg + master audio → `qc_generic.py` against
zones from `ae_qc_zones.jsx` → `delivery/` in client naming
(`make_delivery.sh`). `run_batch.py` drives the whole loop from a
`make_jobs.py` job list, resumably.

Design split worth keeping: **all judgment lives in Python** (markup parsing,
break→separator mapping, font choice per language), **only measurement lives
in ExtendScript** (fit by rendering and measuring). The apply file between them
is pure ASCII with `\uXXXX` escapes, so no encoding question can arise.

Workbook conventions: one row per unique phrase per brand, `**bold**` marks
emphasis, `⏎` marks a line break the translator may move or drop — measured:
425 of 452 broken layers break mid-sentence, so these are typographic, not
content, boundaries. Point-text rows say "keep all of them" instead (133 rows);
box text reflows (159 rows).

`scripts/`: `ae_inventory.jsx` · `ae_verify_inventory.jsx` ·
`ae_missing_by_comp.jsx` · `make_workbook.py` · `make_apply.py` ·
`ae_apply_workbook.jsx` · `ae_qc_zones.jsx` · `qc_generic.py` ·
`ae_render_comp.jsx` · `make_jobs.py` · `run_batch.py` ·
`import_client_copy.py` (client decks → workbook) ·
`report_missing_frames.py` (deck rows with no comp, by sheet/row) ·
`verify_rules.py` (asserts LOCALIZATION-RULES.md, plus the LEADING and WORDCUT
run-mapping invariants) · `lang_name.py` (R1 naming, with its own tests) ·
`apply_all.py` (build every `<project>_<LANG>.aep` BEFORE rendering, so a font
or a project that will not open costs 40 s, not a batch) ·
`make_delivery.py` (manifest → `delivery/<LANG>/<product>/` in R1 names;
supersedes the hardcoded `make_delivery.sh`, which starts with `rm -rf
delivery` and is now guarded) · `frameio_auth.py` + `frameio_upload.py`
(Adobe IMS OAuth; resumable chunked upload, `--verify` to repair assets that
transferred but never transcoded, `--share` for the client review link,
`--allow-partial` to bypass the product-completeness gate) ·
`frameio_status.py` (read/set the frame.io review Status on delivered videos) ·
`product_completeness.py` (EN-master deck vs delivery tree, per product ×
language; writes `delivery/_reports/product_completeness.csv`) ·
`fetch_dropbox.py` (take named subfolders out of a client share instead of the
whole thing; `--dry-run` sizes every entry first) ·
`overnight_champion.sh` (unattended wave: waits out `apply_all` because **AE is
single-occupancy**, releasing on 36 built projects or only after AfterFX has
been ABSENT for three consecutive checks — AE restarts between projects, so one
absent sample is normal traffic, not an exit — then drops any project without
all six languages built, filters, and renders `--skip-apply --resume`) ·
`drop_paintfail_jobs.py` (joblist minus every (comp, LANGUAGE) whose apply
report says the heading cannot paint; prints each one, because a job that
vanishes silently is indistinguishable from one never queued) ·
`qc_triage.py` (splits NEEDS-REVIEW into text that SPILLED past its own zone
vs deviation REMOTE from any zone, by dilating the zones. **Threshold is NOT
yet calibrated** — its first run classed all 12 samples REMOTE, so calibrate
against known-good PASS videos before trusting it to clear anything) ·
`ae_missing_paths.jsx` (the path AE wants for each unresolved item) ·
`ae_relink_package.jsx` (repoint a package's footage at our copy) ·
`make_overflow_report.py` · `install_fonts.ps1`
(system-wide, admin) · `ae_font_probe.jsx` (what AE really calls a font) ·
`run_regression.sh` (4-pilot regression) · `check_roundtrip.sh` (EN fidelity) ·
`make_stress_translations.py` + `analyze_fit.py` (expansion stress test) ·
`seed_pilot_translations.py` · `make_delivery.sh` · `compare_render.py`.
Retired by the above: `qc_champion_nl.py`, `qc_wolf_nl.py`, and the scratchpad
`ae_make_lang_templates.jsx` / `ae_fit_bodies.jsx` / `ae_ch_render.jsx`.

## R6 IS NOW A SEARCH, NOT A LOCK (16 Aug — client decision)

**`MIN_FIT_FACTOR` is 0.40, not 1.00.** Wolf saw the first exports and ruled:
shrink to fit, but *"the text should be largest as possible"*, not super small.
What forced it — 552 of 870 comp-languages rendered wider than their English
master, an overflow list too long to answer line by line.

**The search always returned the largest size that works.** `ae_apply_workbook`
descends from 1.00 in `STEP = 0.04` and takes the FIRST factor that fits, so a
layer that already fits is never touched. The lock at 1.00 only stopped it
taking a step. Do not "add" a search here; it exists.

**0.40 is the depth, not the target — the floor is per layer.** The general
floor is `max(MIN_FIT_FACTOR, abs_floor)`, where `abs_floor` holds that layer's
SMALLEST run at `MIN_RUN_PX = 45` — the smallest type the client's own masters
use. Measured across 44 layers of OEM_Specific NL: 0.40 / 0.45 / 0.57 / 0.64 /
0.74, deepest where the type started largest. The clamp already existed but only
on the word-break rescue, where it was dead code because the general floor was
unreachable. **Without it, 0.40 once put 319 of 1210 layers under 30 px.**

**Shrinking does not end the copy conversation.** Five comp-languages
(`OEM SPECIFIC 0W-30_0` DE/ES/IT/NL, `UHPD_0` NL) reach the floor and STILL run
past the frame edge — NL "Low carbon footprint without compromising…" measures
2358 px against 1853 allowed. `FRAMEWARN`, blocking under R9.3, held from
render. Only shorter copy fixes those.

## A gate and a rule can each be right and jointly impossible (16 Aug)

For most of a day the goal was "every video PASS". It was unreachable, and
nothing was broken: `qc_generic` requires the render to match the master
OUTSIDE the text zones, while R6 guaranteed longer translations would render at
full size and land outside them. Two correct rules pointing opposite ways.

The tell was the ratio: **38 PASS against 364 NEEDS-REVIEW** is not a bug
distribution, it is a policy. When almost everything fails one check, suspect
the check's premise before hunting defects — and say so rather than grinding.

## Measure against the master, never against an absolute (16 Aug)

**"Ink reaches x=1919 of 1920" means nothing here.** These comps sit on a dark
red radial gradient that touches every edge on every frame, so a brightness
threshold reports "TOUCHES RIGHT" for every video ever rendered, including the
client's own English master. Raising the threshold to near-white still catches
the glow around the bottle.

The only number that means anything is the DIFFERENCE from that comp's own
master: `EN_CH_PRO MTF 80W90_0` stops at 1437 in English (482 px clear) and at
1481 in German. `scripts/frame_edge_check.py <comp> EN` measures the control.

Swept properly across 870 deliverable comp-languages: **552 run wider than their
master, ZERO reach the frame edge.** Wider-than-English is a fitting question;
off-frame is R9.3 and blocking. Do not report the first as the second.

## Check the tracker before chasing a defect (16 Aug)

An hour went into a confirmed R9.3 breach — `EN_CH_OEM SPECIFIC 80W90_0` DE and
RU at 0 px clear on every frame — before the tracker said that comp **is not
one of the 882**. The client renamed the product to `PRO MTF 80W90`; the only
master carrying the old name lives in an `Archive/` folder; the file in
`output/batch` is an orphan render from an earlier wave. The comp that actually
ships is clean.

`output/batch` holds renders that are not deliverables, and they generate QC
rows that read as Champion failures. `qc_summary.py` now splits the ledger by
tracker membership — that alone moved all 59 `NO-MASTER` rows out of the
Champion column, where they had looked like a real class of work.

## Counting what is there (15 Aug — three more ways to be confidently wrong)

**Inventory text lives in the top-level `layers` array, NOT inside `comps`.**
A comp record holds geometry only (`id key name width height duration fps
is_root num_layers`). An extractor that walks `comps` looking for text finds
nothing and prints **0 changed** — indistinguishable from a clean diff. It said
0 for two decks whose `.aep` had grown 54 KB. Any diff tool must print what it
READ before what it FOUND: `read 103 layers old, 104 new`.

**A layer's `comp` is the precomp it SITS IN; the deliverable is in
`usages[].root` — and `usages` is a LIST of dicts, not a string.** Key a lookup
on `comp` alone and most product copy vanishes: `EN_CH_COOLANT_3-COMPOSITION`
comes back with a 5-layer pool holding none of the drum labels, because those
live in the `CH_drumL` / `CH_drumR` precomps. Handle only the `str` form of
`usages` and you get the same empty result — every deck line then reports as
"genuinely different from the artwork", which is a clean, confident, wrong
answer. That mistake alone turned 18 recoverable lines into 30 client questions
until the pool was printed and checked.

**`_title` / `_TITLE` comps are not deliverables.** Pro Racing's inventory lists
40 `EN_CH_PRO RACING` comps; 5 are title elements used inside other comps.
`make_jobs` correctly emits 35 x 6 = 210. Compute targets from `make_jobs`, not
from raw inventory names — the Champion total is ~888, not the ~918 I quoted
from the inventory for two days.

**Two numbers one apart are worse than no number.** I reported 437 (videos
rendered since the wave began) and 438 (videos in complete decks, publishable)
in consecutive messages. Thomas reasonably read the static 438 as a stall.
`progress.ps1` now prints ONE line — total on disk plus the last hour — because
a live render with a flat hourly count is a real problem and everything else is
noise.

**QC `NO CHANGE DETECTED` is not automatically a defect.** `EN_CH_OEM SPECIFIC
0W-30_9` has exactly one text layer: `STELLANTISFPW9.55535/DH1`, a
manufacturer and an OEM approval code. R2 protects both. It renders identically
in all six languages *because it should*. The gate compares each language
against the first-rendered one, so any comp whose text is entirely
non-translatable will always report this. Check the layer count before chasing.

## Is it the DECK or the CODE? (14 Aug — settled twice, both ways)

**When some languages are clean under identical code, it is the COPY.** The
torn E-PULSE bullets ("COMPATIBILIDAD" with its continuation under the NEXT
arrow) were blamed on `reflow_to_master`, which joins a translation to prose
and re-splits it by CHARACTER proportion. Wrong: fed the real deck rows, the
function reproduced neither the NL nor the RU output. The deck supplies THREE
rows against the master's three, so counts agree, reflow never fires, and the
text is copied through as delivered. **FR and IT were correct — same code,
same master — which is what made it certain.** Reproduce the defect through
the suspect function BEFORE changing it.

- `ITEM_RESPLIT` (import_client_copy) moves a boundary between words that are
  ALREADY THERE — no word added, removed or translated — which is the only
  reason it may be applied without a copy decision. `HYDRO HD_6` was NOT
  fixed this way: its rows strand articles ("...HYDROGÈNE LE", "OXIDACIÓN
  LA") and NL reorders the items, so it needs Toni.
- `CLIENT_COPY_UPDATES` carries client copy changes made after the decks were
  written (DAIMLER TRUCK -> DTFR). **Apply them to the ENGLISH column too** —
  English is the key the importer matches a translation to a layer by, so a
  stale English column does not preserve anything, it unmatches the unit.

**The client's change note can understate the change.** Julissa described
UHPD_0 as "product name corrected on top left". Comparing the new master
against ours frame-to-frame showed the old one carried **another product
entirely** — "5W-30 HYDRO HD" on a UHPD EXTRA video. Product names are
protected by R2 and taken from the master, so every UHPD language render was
carrying the wrong product. **Diff the new master against the held one; do
not scope the work from the note.**

Confirmed again on 15 Aug when the corrected masters were finally re-read.
Julissa's three listed items were all present — `UHPD_0` no longer says HYDRO
HD, `UHPD_6` says `DTFR` not `DTFR (MB)`, the approval list gained `... and
more`. **And one she did not list:** `UHPD_7` had been showing
`5W-30 C2/C3 EXTRA`, a *third* product. Two wrong-product frames in one deck,
one of them absent from the client's own list. Tell them what the diff found —
the check that caught the others was not exhaustive.

**Swapping a master is two steps, and the second is the one that gets
forgotten.** Copying the corrected `.aep` into
`packages/Motion/Assets/_refetch-proracing-12aug/` is not enough: the apply
places text from `inventory/<project>.json`, so AE must re-read the file
(`ae_inventory.jsx` with `AE_INVENTORY_CONFIG` pointed at a cut-down config).
Skip it and the apply runs corrected artwork against a stale layer list. The
re-inventory of both decks took **30 seconds** — it was queued behind a day of
rendering for no good reason.

**A font name in the apply report is the font AE RESOLVED, not one we set.**
The `➡` renders as a hollow outline where the EN master draws a solid filled
disc. The master splits the layer into per-glyph runs — `[4..6]
EmojiOneColor` for the arrow — and our apply collapses that to ONE
`Geogrotesque-Lt` run spanning everything, so AE reaches the colour font by
FALLBACK and paints the monochrome outline. The report prints
`Geogrotesque-Lt+EmojiOneColor+...`, which reads exactly like the master's
font being honoured. **Verify glyph appearance by cropping the same region
from master and render, never from the font list.**

## Hard-won rules — After Effects

1. **AE headless never overwrites an existing .aep.** `proj.save(File)` *and*
   `proj.save()` silently no-op with dialogs suppressed. Save to a NEW path and
   swap it in from the shell (`*__fit.aep` → `mv -f`), and **verify by file
   mtime** — in-session values read back fine either way, so a failed save is
   invisible without checking disk.
2. **AE is single-instance**: a hung AfterFX silently swallows later `-noui`
   scripts — always pass `-m` for a fresh instance.
3. **Fonts must be SYSTEM-wide** (`C:\Windows\Fonts` + HKLM, one UAC prompt).
   AE ignores per-user fonts *and* GDI `AddFontResource`. Installed: 14
   Geogrotesque OTF + 8 Titillium Web TTF. PS-name trap: projects reference the
   original `Titillium-*`, we have `TitilliumWeb-*` → swapped layers are
   remapped. **Neither Geogrotesque nor Titillium Web has Cyrillic** (verified
   against the installed files' cmap tables) → RU uses **Noto Sans**, which the
   client chose on 2026-08-07 (supersedes the interim Bahnschrift), and only
   for runs that actually contain Cyrillic — Latin product names keep the brand
   face. 8 static faces in `fonts/NotoSans/`, PS names `NotoSans-Regular` …
   `NotoSans-BoldItalic`, all 64/64 Cyrillic; install with
   `scripts/install_fonts.ps1` (admin).
   **Assigning a font AE does not have does NOT throw, and reading it back does
   not reveal it either.** Ask for `NotoSans-Regular` uninstalled and AE reports
   `NotoSans-Regular` while rendering `C:\Windows\Fonts\times.ttf`. Two
   plausible detectors are useless (`scripts/ae_font_probe.jsx` measures both):
   `app.fonts.allFonts[i].postScriptName` matches **none** of our installed
   faces, so filtering on it rejects everything; and `range.font` echoes
   whatever you set. The honest signal is **`fontLocation`** — the file AE
   resolved to. `setFontSafe` compares its basename against the requested
   family and marks a mismatch with `!`, and the run reports
   `font-substituted=N` plus `FONTWARN`. An empty `fontLocation` is normal for
   some installed faces (Geogrotesque-Rg reports none) and must not count as a
   substitution. Measured: NL **0**, RU **136 of 214 runs** → Times New Roman.
   Never ship a run with a non-zero count — for runs that contain **letters**.
   (2026-08-11) The guard blocked the whole CH batch over 206 substituted runs
   that were all **single arrow glyphs**: the masters style `➡` (U+27A1) in
   `EmojiOneColor` and the translators typed `→` (U+2192), and NO Geogrotesque
   weight has either glyph, so a fallback was the only possible rendering on
   any machine. Symbols-only runs (no letters/digits, checked by `hasLetter`)
   are now exempt and marked `~font` instead of `!font`. Thomas then wanted
   exact master fidelity, so **EmojiOneColor is installed system-wide** — the
   eosrei SVGinOT build with its PostScript name patched from
   `EmojiOneColorSVGinOT` to `EmojiOneColor` (fontTools, in `fonts/`), because
   AE resolves by PS name and the stock build would still substitute. All 14
   Geogrotesque weights went system-wide in the same elevated pass.
   Two more pieces were needed before the count reached zero (206 → 14 → 0,
   verified across all 30 project-languages):
   - **Translators write arrows inside sentences** (`→ BESTAND TEGEN …`), so a
     master run mapped proportionally onto the translation can span letters
     AND an arrow, and one range cannot both be verified as Geogrotesque and
     render a glyph Geogrotesque lacks. `styleDoc` now splits every run at
     symbol boundaries (`decoSpans`, charCode ≥ 0x2190): letter spans verify
     strictly, symbol spans style as their own range and ask `EmojiOneColor`
     first — the font the masters draw arrows from.
   - `emit()` normalizes the translator's plain `→` (U+2192) to the master's
     `➡` (U+27A1) when the master layer itself uses it — same spirit as the
     dash/quote normalization; the master is the evidence.
   Elevation trap while installing: **UAC elevates as the Deviceadmin
   account**, so `$env:LOCALAPPDATA` in an elevated script points at the
   wrong profile — hardcode absolute paths and write a result file (elevated
   stdout is invisible).
   Installed and verified 2026-08-09: `font-substituted=0` on RU, and a rendered
   RU frame shows `КЛЮЧЕВЫЕ ПРЕИМУЩЕСТВА` in Noto Sans italic rather than the
   serif it was falling back to.
   PowerShell trap in the installer itself: **`Get-ChildItem -Path <dir>
   -Include *.ttf` matches nothing and raises no error** unless the path ends in
   a wildcard or `-Recurse` is passed. It reported "installed 0, already present
   0" next to 8 font files and read as success. `install_fonts.ps1` now uses
   `Join-Path $path '*'`, treats finding nothing as an error, and verifies each
   face landed in `C:\Windows\Fonts` before claiming to have worked.
   Also unresolved: 56 runs reference Mac-only fonts (`EmojiOneColor`,
   `AppleSymbols`, `AndaleMono`) that are not installed here.
4. **Footage resolves RELATIVE to the project file** (the Collect Files
   mechanism) — mirror `Assets/` as a sibling of the working .aep. Scripted
   `item.replace()` does NOT persist for AI-layer items. ExtendScript
   `File.name` is URL-encoded (`%20`) — match on `displayName`.
   **A comp that needs missing footage fails SILENTLY**: render status goes
   `QUEUED → ERR_STOPPED` in 0.0 s with no message. Check what a comp actually
   depends on before blaming the pipeline — `scripts/ae_missing_by_comp.jsx`.
   Project-wide "missing items" counts mean nothing; only what a rendered comp
   reaches matters (Wolf renders fine with 276 missing items). **83 of 387
   comps are renderable today** — see `MISSING-ASSETS-PRIORITY.md`.
   And because the icon proxies exist only in-session, `aerender` cannot open
   the Champion projects at all — rendering must go through AfterFX.
   **A Collect Files package can exceed Windows' 260-character path limit, and
   the symptom is indistinguishable from artwork the client never sent.**
   Collect nests an imported project's own package inside the parent's, so the
   deepest asset sits **224 characters below the package root**:
   `(Footage)/Imported comps/<a>.aep/Imported comps/<b>.aep/_PreComps/Icons/
   Animated NAV icons/<c> Layers/<c>.ai`. Unpacked under
   `video-localization/packages/EN_CH_..._Package/` (107 chars) that is 337, and
   AE reported **63 items missing while they sat on disk** — we were one step
   from asking Wolf Oil to re-send files they had already sent. Moving the
   package to `C:\wolfpkg\CH_360Tree` (22 chars) resolved 61; the rest were the
   video footage we chose not to download. **Keep a package root under 35
   characters** — which is the only reason these live outside the workspace.
   Diagnose with `scripts/ae_missing_paths.jsx`: it reports
   `item.mainSource.file.fsName`, the path AE actually wants, and that is the
   only thing that separates "never sent" from "here but unreachable". The
   stored paths are the designer's own (`C:\Users\user243\…\Dropbox-WolfOil…`,
   191 chars before `(Footage)`), so AE is always re-finding these relative to
   the project; it simply cannot reach past 260.
   `scripts/ae_relink_package.jsx` repoints anything still loose, matching on
   the path tail below `(Footage)` and never on the basename —
   `WL_ICON_NAV_TecDoc.ai` exists under three different `Layers` folders and
   they are not interchangeable.
5. **Styled text swaps**: `TextDocument.characterRange(s,e)` (AE 24.3+) works
   headless — set text, then re-apply run fonts/sizes. Champion body uses
   `\x03` as headline/body separator; most layers are BOX text (per-language
   reflow for free); titles store lowercase + an All-Caps flag.
   **Source Text can be keyframed** (4 layers): `setValue()` throws on an
   animated property — use `setValueAtKey`, and replace only the keys whose
   value equals the English source, since other keys hold different copy.
   **Setting the text resets every character to the FIRST run's appearance.**
   Restore fill colour, tracking, leading AND caps per run, not just font and
   size — this is how a white product name came back purple, at the correct
   size, position and font, and passed every check except the eye. Split the
   output runs at the MASTER's run boundaries as well as at the emphasis
   boundaries (113 layers vary size within one weight; a run straddling two
   master sizes has to pick one and renders taller than the master).
   **Every attribute of a run must come from the SAME master run.** Size was
   taken from the run at the mapped position while leading came from the
   *dominant* run, so a 224 pt phrase inherited the 125 pt line height of the
   text around it, climbed into the line above and printed through it —
   `WAAROM HET` over `ASSORTIMENT`. Both languages were wrong identically,
   which is why only the cross-language QC saw it (`outside mean` 4.05 with
   `p99.9` 255) and no report did.
   **A master run boundary is a character offset into the ENGLISH**, so
   scaling it into a translation of another length lands mid-word: the 224 pt
   emphasis began at `T ASSORTIM`. Cuts derived from the master snap to a word
   edge (`\x03` counts as a break, or the edge lands one character off and the
   separator changes the next line's leading); cuts from the translator's own
   `**bold**` markup are exact and are not snapped. Where the emphasised
   stretch is a product name that survives translation, that occurrence is used
   instead of a guess. Adjacent runs that end up styled identically are merged.
   Prove it with `scripts/check_roundtrip.sh`: push English back through
   workbook → importer → render and require the result to be pixel-identical.
   Per-video QC cannot catch a defect that appears in every language.
   It passed 0.00 on every frame after the run-mapping change above.
6. **Fit rule — same footprint as the EN master**: block height ≤ EN height
   × 1.06 AND the first segment takes no more **lines** than it did in
   English. Fit by TYPE SIZE, scaling every run by ONE factor so relative
   sizing survives. **Never widen a PARAGRAPH's box** — the CH body layer is
   scaled 132%, so its 906-unit box is already the approved ~1196 px column.
   **A one-line TITLE is the exception** (R6a): wrapping is what actually costs
   type size, because a second line doubles the block height and the height
   rule then buys that back by shrinking. `KEY BENEFITS` fills 1289 of its 1524
   box, so `BELANGRIJKSTE VOORDELEN` fell to **0.56** to stay on one line;
   letting the box grow sideways puts it at **0.92**. So a layer whose English
   is one line (`rect_h ≤ max run size × 1.4`) may widen until the rendered
   right edge reaches the frame — the importer measures that edge and pulls
   back, so the frame, not `MAX_WIDEN`, is the real limit. Titles then have
   their own shallow floor (`AE_TITLE_MIN_FIT`, 0.80).
   **The real test is "the designer's breaks ARE the layout", not "one line"**
   — `× 1.4 × len(segments)`, so a three-line headline the client wrote as
   three lines qualifies and a paragraph that wraps by itself does not (18 of
   28 e-pulse layers widen; `TEXT BLOCK` body copy and an already-wrapping
   title hold). Without it, Dutch `ASSORTIMENT` at 224 pt was wider than its
   box and **AE broke the word**, rendering `ASSORTIME / NT` — R4's
   prohibition, reached in Dutch. Width is the fix; R6 forbids the other one.
   **The threshold was wrong, and a heuristic was the only thing standing
   between the client and a broken word** (2026-08-10). `× 1.4` sits exactly on
   the boundary it is meant to straddle — one rendered line is ≈1.4 of the type
   size, two are ≈2.6 — so the Champion key-benefits title, whose English is one
   line set in **two** sizes (224 and 175), measured 316.8 against a limit of
   313.6 and was classified a paragraph. **3 units in 316.** Widening and
   shrinking were both then denied, AE broke the word, and Wolf Oil saw
   `BELANGRI / JKSTE / VOORDELEN` in a delivered NL video. At `× 1.5` the same
   title widens 1021 → 2247 and renders at **1.00 on one row**, h=319 vs EN 317.
   Two lessons, and the second matters more: pick a threshold in the MIDDLE of
   the gap, and never let a classifier be the last line of defence.
   So R4a now backs it with a measurement instead of a category:
   `widestWordWidth()` measures the widest word once, and because width scales
   linearly with size, `box / widestWord` **is** the largest type that keeps it
   whole — no search. Emitted as two extra FIT fields (`nbMinF` 0.40,
   `nbWiden`), enforced for every box layer in every language by
   `verify_rules.py`'s R4a check, and marked `[R4 word … > box …]` in the run
   report. Across all 42 project-languages it fires on exactly **1** layer,
   which is what a safety net should look like: the widening does the work, the
   guarantee just makes the failure impossible.
   Re-render scope came from diffing the apply files on the fields that
   actually reach the renderer (FIT 1..4, not the two new ones, or every layer
   in the project reads as changed): **160 of 792 comp-languages differ, 22 of
   the 67 already-rendered videos were stale.** Diff before re-rendering; the
   naive answer was 643.
   **And the first version of that guarantee guaranteed nothing.**
   `widestWordWidth` painted each probe word into the layer's OWN box — but AE
   breaks a word that does not fit, so the rect it returns is the width of the
   *broken* word, which can never exceed the box. `wordW > box` was then
   satisfiable only by a side bearing overhanging by a unit or two: it fired on
   **1 of 2541** layer-applications, at 2.7% over, while the font metrics said
   ~132 layers really do hold a word too wide for their box. Measure the probe
   in an 8× box, as the `natW` measurement 25 lines below already did, and it
   fires **125** times. The lesson is not about boxes: **a check whose failure
   case it cannot physically observe will report success forever.** Ask what
   reading the instrument would give if the defect were present.
   **And the frame guard beside it had the same shape — it SAW the overflow and
   shipped it** (2026-08-11, task #31). The pull-back loop
   `for (g = 0; g < 6 && boxUsed > job.box; g++)` has **three exits and only one
   is success**: the text fits, or `g` runs out, or `boxUsed` bottoms out at the
   master box. On the last two it kept the widened box and said nothing, so
   Wolf Oil got `HUILE DE COMPÉTITION DURABLE QU` with `QUI` hanging off the
   right edge of a French Pro Racing title. `ae_probe_frame_edge.jsx` settled it
   in one run and killed both plausible theories: `sameFrame=true` (not a
   precomp), and the guard's own sample read **edge 2055 against a limit of
   1912** — it measured the defect and widened anyway. Fix: re-measure AFTER the
   loop and, if still outside, `setW(job.box)` and log `[FRAMEWARN]`. **Widening
   is an optimisation, not a requirement** — the master's box is the approved
   layout and fits by definition; a wrapped title is a design compromise, a
   title off the frame is a defect. Helpers `frameEdge()` / `frameLimit()` now
   hold the measurement so it cannot drift between call sites.
   Scope, from `scan_frame_edge.py --manifest jobs_ch_manifest.json`: **21 of
   193 renders, 11 comps, and every language** (FR 7, ES 5, NL 4, RU 3, IT 2) —
   not the FR/ES-only problem it was filed as. Always run the scan before
   calling a set approved.
   **The fix converts a silent defect into a visible question**, which is the
   point. `HUILE DE COMPÉTITION DURABLE QUI…` no longer runs off the frame; it
   wraps and reports `OVERFLOW` at h=431 against EN 272, because R6 forbids
   shrinking on the first generation. So these titles now land in the
   overflow report and become **ask #23** (the client's font-size decision)
   instead of reaching the viewer broken. Expect the overflow count to rise
   after this change; that is the guard working, not a regression.
   Sourced constants and the three that are still wrong (8 px frame margin vs a
   3.5% standard; linear leading under deep scaling; raw pixel heights compared
   across two typefaces, which charges RU 5 of its 6 points of slack because
   Noto Sans is 5% taller at cap height than Geogrotesque) are written up with
   citations in `LOCALIZATION-RULES.md`, appendix "where the numbers come from".
   **Shrinking is otherwise DISABLED** —
   `MIN_FIT_FACTOR = 1.00` in `make_apply.py`, because the client wants the
   first exports at full size and will decide on size reductions after seeing
   them (rule R6). The fitter measures once and emits `OVERFLOW|` lines instead
   of scaling; `make_overflow_report.py` turns those into the client's list.
   The search itself is unchanged (1.00 → 0.40, flag under 0.60) and comes back
   by moving that one constant — a short title can double in length:
   KEY BENEFITS → BELANGRIJKSTE VOORDELEN is **2.22×** and the approved NL
   pilot sat at 0.54.
   **Count lines, don't compare heights, and never use a fixed sample string**
   — measure each side's per-line unit from its own text shrunk to 0.2 scale.
   "Headline on one line" breaks on a paragraph that merely ends in a line
   break (its "first line" is 200 chars → shrinks to the floor); comparing raw
   heights punishes Cyrillic (Bahnschrift's line box is taller, and `ШИРОКИЙ`
   has a breve above cap height); and a sample like "Xg" loses its descender
   under an All-Caps layer. All three were observed.
7. **QC against an EN reference rendered from the CURRENT comp**
   (`renders/CH_EN_ref.mp4`, `QC_REF` env) — published masters are stale in
   places (designers keep revising) and that must not count as our defect.
   Zones come from the layers themselves (`ae_qc_zones.jsx`): corners of
   `sourceRectAtTime` through `sourcePointToComp` — which takes a point only
   and reads the time from `comp.time`, so set that per sample — chained
   outward through precomps and unioned over the layer's life.
8. Render **TIFF sequences**, not a single movie — a part-finished sequence
   survives a crash and only the missing span needs re-rendering, whereas
   single-file AVI died mid-render twice. Clear
   `%LOCALAPPDATA%\Temp\Adobe\After Effects` between renders (grows 10 GB+);
   encode then delete the sequence — `run_batch.py` does both and halts below
   25 GB free. **Crop to even dimensions when encoding**
   (`crop=trunc(iw/2)*2:trunc(ih/2)*2`): several comps are 1920×**1707** and
   H.264 rejects odd heights.
9. Encode `-crf 14 -preset slow -x264-params aq-mode=3:aq-strength=1.0`,
   bt709 / yuv420p, audio stream-copied from the master.
10. **Verify motion sequences, not spot frames**, before shipping any visual
    change — spot frames once passed an approach that failed on full review.
11. **Confirm canonical copy/version** before localizing; .aep revisions differ
    from published MP4s.

## A rendered video is not a delivered video (15 Aug — cost a whole day)

**Four gates sit between `run_batch` finishing and Wolf seeing anything, and
each one reports success while moving nothing.**

```
render  ->  QC judge  ->  make_delivery.py  ->  frameio_upload.py
            UNJUDGED      stages into          reads delivery/,
            blocks        delivery/            NOT output/batch/
            staging                            + completeness gate
```

On 15 Aug 612 videos were rendered and **zero** reached the client. The chain:
343 renders were never QC-judged, so `make_delivery` held them (`HELD NL
UNJUDGED EN_CH_COOLANT_21`); that left every deck partial, so the uploader's
completeness gate held even the 269 that did stage. `frameio_upload.py --replace`
ran twice, exited 0 both times, and printed

```
18 file(s) considered, 511 recorded as uploaded
```

which reads exactly like a successful no-op run. **`delivery/NL` held 3 files
while `output/batch/NL` held 145** — that ratio is the check. Before blaming a
flag, confirm the uploader's ROOT actually contains the files: `--root` defaults
to `delivery/`, and nothing lands there until `make_delivery.py` is run, once
per render manifest.

I diagnosed this as a `--replace` problem and asked Thomas to authorise deleting
client-visible assets to fix it. `--replace` was irrelevant. Trace the input
directory before naming a cause.

## Test the theory before spending hours on it (16 Aug)

The zone files describe where the ENGLISH text sits, so longer translations land
outside them — a clean explanation for 364 NEEDS-REVIEW, supported by one
sample: `EN_CH_E-PULSE LC COOLANT_0` DE flips to PASS when zones grow 120 px.

Two hours of AE work were queued on that. Before spending them,
`scripts/predict_zone_fix.py` re-judged **8** videos spread across decks:
**2 flipped.** The theory was worth ~25%, not the answer. A second theory — text
overhanging its box by a few pixels — had already been killed the same way:
growing zones by 24 px changed nothing at all (outside mean 1.83 → 1.93).

One sample is an anecdote. The probes are cheap, the AE passes are not.

## The client's files go stale in both directions (16 Aug)

Two independent staleness problems, found the same day, both invisible until
diffed:

- **Masters.** All 170 were fetched 12 Aug, before Julissa's corrections.
  `EN_CH_OEM SPECIFIC 5W-30 UHPD_0.mp4` still read "5W-30 HYDRO HD / MIXED HD
  FLEETS / DAIMLER TRUCK" while our render correctly read "5W-30 UHPD /
  GEMISCHTE FLEETS / DTFR". QC judges render against master, so 264 videos were
  being failed for being *right*. Re-fetch diff: **38 changed, 1 new, 0 lost,
  132 identical** — and the 38 were exactly the two corrected decks.
- **Decks.** The 16 Aug drop differs from the ingested one in every language:
  **100 cells — NL 65, RU 15, DE/ES/FR/IT 5 each**, touching all six product
  sheets.

`scripts/swap_en_masters.py` and `scripts/diff_client_decks.py` do these diffs.
Run both before believing any verdict. And re-fetch on a fresh link even when
told nothing changed — Thomas said DE was still missing; a complete DE deck was
in the folder.

## A blank cell inside a filled block means the column has slipped (16 Aug)

`EN_CH_COOLANT_3-COMPOSITION` drum labels. FR and DE line up. **NL and RU leave
DILUTE BEFORE USE and COOLANT (DILUTED) blank and put "VERDUNNEN VÓÓR GEBRUIK" /
"РАЗБАВИТЬ ПЕРЕД ПРИМЕНЕНИЕМ" — *dilute before use* — on the READY TO USE row.**
Bound naively, the Dutch and Russian drums tell the customer to dilute the
ready-to-use coolant and pour the concentrate straight in. Not a typo: an
instruction that is wrong about the product.

Per-layer all-or-nothing does NOT catch this — each label is a single piece and
every piece "resolves". The rule that does: **a blank cell in an otherwise
filled block holds the whole comp for that language.**

Related, same file: the artwork keeps "ready to use coolant (diluted)" on ONE
line where the deck gives two. Do not concatenate deck rows to fill it — German
happens to work ("GEBRAUCHSFERTIGES KÜHLMITTEL (VERDÜNNT)"), French does not,
because adjective-before-noun is not French. Ask for the combined string.

## One variable, two spellings — PowerShell is case-INSENSITIVE (17 Aug)

`$L` held the joined language list. The rebuild loop was `foreach ($l in
$langs)`. **Those are the same variable.** The loop ran to the end of the list
and left `$L` holding `"RU"`, so the render step called `make_jobs --langs $L`
and queued **37 comps × 1 language**. Three projects rendered Russian only,
over five hours, and every log line read healthy — `make_jobs` even printed
`37 comps x 1 languages` and nothing compared that to the six requested.

Two rules out of it. Never let a loop variable differ from a real variable by
case alone (`$LANGCSV` and `$lg`, not `$L` and `$l`). And **assert the shape of
generated work before running it**: the render step now counts distinct
languages in the jobs file and refuses a partial set rather than rendering it.
A number that was on screen the whole time is not a check.

## A reader can silence a writer (17 Aug)

A `tail -f` on the wave's `SUMMARY.txt` held the file open. Every `Add-Content`
in the driver then threw `GetContentWriterIOError`, so the summary froze at
line 2 — while the wave ran on for five hours. The log looked like a dead run
and the run looked fine; both readings were wrong.

Monitor by **polling** (open, read, close — `watch_wave.py`), never by holding
the file. And make the writer survive a reader: `Say()` retries its
`Add-Content` a few times before giving up.

## The scope must see a RULE change, not just a copy change (17 Aug)

`diff_apply_inputs` compares `TEXT|` lines — the bound translation. The R6
change moved the fit FLOOR and left every translation identical, so with
CH_e_pulse fully re-applied and its overflow down from 192 layers to 60, the
diff reported **"0 comp(s) changed" for all five projects**. The wave would
have rendered two comps, left all 364 too-wide videos as they were, and
finished clean.

So the scope gained a fourth reason, `refit`: comps that carried a fit warning
in the PREVIOUS run. That set is exactly "did not fit at the old floor", which
is exactly what can move now — a layer that fitted at 1.00 still picks 1.00,
because the search takes the first factor that fits and never looks below it.
**A scope built from a text diff cannot see a rule change; it has to be told.**

The same reasoning narrows the work later: a comp enters the wave because SOME
language warned, but its other languages may have fitted at 1.00 and would
re-render byte-identical files. Filtering to the warned (comp, language) pairs
cut 630 jobs to 530. Never narrowed: a comp whose outline heading was rebuilt
(it changes in every language) and any missing file.

## The tracker names FILES; After Effects names COMPS (17 Aug)

`EN_CH_OEM SPECIFIC 5W30  C2/C3_0` is one comp in the .aep and
`..._C2_C3_0` on disk, because no filesystem takes a slash.
`make_zone_configs` compared the two literally, so all 11 C2/C3 comps matched
nothing, got no zone config, and therefore no zones — **NO-ZONES on 66 videos,
7.5% of the deck, which could never reach PASS no matter how well they
rendered.** Match on a filename-safe key; keep the INVENTORY name in the
config, because the JSX looks the comp up in the .aep by that exact string and
sanitises the slash itself when naming its output. The two spellings must meet
exactly once, deliberately.

Related, same file: it read `doc["aep"]` from the inventory JSON, which has
never had that key, so every project logged `EN NO PROJECT` and the ENGLISH
zones were never measured at all. The master paths live in
`ae_inventory_config.txt`, where `make_jobs` had been reading them all along.

## Check `enabled` before calling a layer untranslated (17 Aug)

"UHPD_10 is 14 text layers of English in all six languages" turned out to be a
correct video: 12 of the 14 are OEM approval codes (VOLVO VDS-4.5, MAN M3677,
API CK-4, MB 228.51) plus the product name, which stay English under R2/R8 —
and the two real sentences sit on layers with `enabled: False`, switched off in
After Effects and never on a frame.

The same check collapsed a wider theory: deck rows are keyed
`<comp>::<index>::<english>`, so a sentence the artwork repeats in five comps
is translated only in the comp the deck names. That looked like 54
comp-languages shipping English we already had translated. **66 of those
layers are switched off**; after filtering them and the non-shipping template
comps, 12 remained, in 2 videos.

## The ledger lags the files (17 Aug)

Three times in one night a verdict said "broken" and the frame said otherwise:
`UHPD_9-SPECS` NL renders GOEDKEURINGEN correctly (NO-CHANGE was a zone
artefact); `FLUID_8` RU renders the purple outline heading in correct Russian
(HEADING-EN was a stale row, the rebuild had fixed it); and a probe that
inferred "defect" from bindings rather than pixels called all 16 NO-CHANGE rows
defects. **Verify a verdict against the frame before reporting it as a defect
or a fix.** `qc_eyeball.py` settles it in seconds.

## NEEDS-REVIEW is not a tolerance problem (17 Aug)

Four theories for the 364, each killed by measurement, not argument:

| theory | test | result |
|---|---|---|
| shrinking fixes it | new RU render vs old NL render | 5.19% vs 5.17% |
| stale zones | before vs after re-derivation | 5.19% vs 5.32% |
| missing EN zones | merge EN zones into the union | 29 zones → 29 |
| wrong place | where the flagged pixels are | 100% inside the zoned band |

And the margin curve is FLAT — 4 of 8 flip at 60px, 4 of 8 at 240px, 3 of 8 at
400px. A flat curve means there is no threshold that makes these correct: the
zones are derived from layout bounds while the frame carries the ink After
Effects actually paints (glow, animators, a wider translated wrap). The gate is
asking a question translation cannot satisfy.

Wolf's own instruction settles the design question: keep the composition
identical and only resize text. Zones are a RULER, not a layout element —
widening them changes what the check accepts and never a pixel of the video.
Say that plainly when showing zone overlays, because a diagnostic drawn on top
of a frame reads as a change to the frame.

## Record the approval; do not move the threshold (17 Aug)

Thomas reviewed a spread of NEEDS-REVIEW videos and approved them. That goes
into `delivery/_reports/qc_reviewed_ok.csv` with reviewer, date and reason —
not into `OUT_MEAN_MAX`. The gate stays strict for every future run, and the
delivery carries a record of who approved what and why. **A threshold quietly
moved from 2.0 to 6.0 says none of that, and the next reader cannot tell a
decision from a bug.** Only the false-positive class is released; HEADING-EN
and NO-CHANGE stay blocking, as do the R9.3 holds.

`NO-ZONES` is neither: with no zones the heading check CANNOT RUN, so those
videos are **unverified, not verified-good**. Report them as their own number
instead of folding them into a total.

## workbooks/ is the ASK; workbooks-client/ is the ANSWER (17 Aug)

`workbooks/*.csv` are the request sheets we sent the translator — 7 columns,
`translation (NL)` in column 4, and 489 of 545 rows empty. `workbooks-client/`
holds what Toni actually delivered — 4 columns (`id, comp, english,
translation`), **98% filled**. Reading the first and reporting "489 of 545
untranslated" is alarming and wrong.

## Deliver in the order the client can use (17 Aug)

When a client wants partial delivery, render the SMALLEST product folder first.
A folder only ships when all its languages are done, so leading with e_pulse
(165 jobs) means nothing is deliverable for seven hours, while leading with
Engine_oil_HD (64) puts a complete folder in their hands in under three. Same
total time, much earlier first delivery. The wave already loops project by
project, so this costs nothing but the order of a list.

## The client's ITEMS are the authority; line index is not (17 Aug — the copy scramble)

Thomas found French copy in the wrong order in a rendered HYDRO HD video. It
was not the renderer. `import_client_copy.place()` paired the English and
translated cells **by physical line index**, and when the counts disagreed it
joined the whole cell to prose and re-cut it proportionally by character
length. The Champion English column separates items with `-` bullets and the
translated columns with blank lines, so the counts almost never agreed and the
proportional cut ran constantly.

Proportion is a guess, and its error does not stay put. The cut lands a word or
two off, the leftover becomes the head of the NEXT item, and that item's tail is
pushed into the one after it, down the whole frame:

    client                                    old import
    LE CHOIX INTELLIGENT POUR LES FLOTTES     LE CHOIX INTELLIGENT POUR LES
      MIXTES DE VEHICULES LOURDS                FLOTTES MIXTES
    Simplifie la gestion des stocks pour      DE VEHICULES LOURDS Simplifie la
      les flottes mixtes                        gestion des stocks pour les
    Prolongation des intervalles de vidange   FLOTTES MIXTES Prolongation des
      jusqu'a 200 000 km                        intervalles de vidange jusqu'a

Five of six languages carried that identical shape on that unit. **That is the
tell.** No human makes the same word-order error in five languages; a defect
that is identical across languages is mechanical, and mechanical means ours.

`cell_items()`/`align_items()` pair by the client's own items instead.
`audit_deck_split.py` is the measurement: 138 wrong of 336 judged -> 25.

## Blank lines are the client's spacing, not their structure (17 Aug)

Having fixed the above, `EN_CH_COOLANT_3-COMPOSITION` still lost `DOEL` and five
whole labels. The English column separates three groups with two blank lines;
the Dutch column separates every label with five. 13 lines against 16, so the
count test called them unpaired and sent a frame whose lines correspond EXACTLY
into the recovery.

Strip the blanks and both cells are 11 lines in the same order. So non-blank
lines are paired first, before the item alignment, before anything. That pairing
neither merges nor splits, so it cannot lose a word -- it only decides which
line goes where. Prefer it to any cleverer rule.

## You cannot promise "no truncation" from one stage (17 Aug)

Thomas: "I don't want any truncates to happen anywhere. I just want to make sure
this never happens in any video."

No splitting strategy can promise that. Copy passes through line matching, item
alignment, proportional splits, reflow to the master's rows and the emphasis
pass, and can be dropped at any of them -- which is why fixing the cascade did
not stop `BELANGRIJKSTE VOORDELEN` arriving as `BELANGRIJKSTE`. Chasing stages
keeps finding the next one.

So it is a POST-CONDITION on the result, where it holds however the frame got
there: `place()` records the client's words in, `emit()` records what it placed,
`check_conserved` compares the two multisets per frame and writes
`run-logs/copy_lost.csv`. `drop_paintfail_jobs` holds those frame-languages, so
a frame that lost copy cannot render and cannot be delivered.

It deliberately does not distinguish a line nobody matched (R8, left in English)
from a line matched then cut short. They differ in the code and are identical on
screen: copy the client wrote that the viewer never sees.

**Shrinking cannot fix this.** Text too long for its box is a fit problem and
shrinking is right. Text that never reached a layer has nothing on screen to
shrink -- the deck's English did not match the .aep's (`CRITITAL` for
`critical`; the deck splitting across four lines what the .aep holds in one
layer), so nothing bound. The fix is binding, not type size.

## An unsupported flag is not an error, it is a wrong answer (17 Aug)

`diff_apply_inputs.py` takes one argument, the old directory; the new side is
the module constant `ae-work/apply`. Asked to compare a scratch build against
the baseline, I invented `--new <dir>`. Nothing rejected it. argparse was not
involved — the script reads `sys.argv[1]` and tests `"--regex" in sys.argv` —
so the extra flag sat in `sys.argv` doing nothing and the diff ran against the
LIVE apply inputs, which for the three not-yet-applied projects were still the
pre-fix files. It compared the baseline with itself and printed **0 changed**
for Pro Racing, Coolant/Gear and e-pulse.

I reported that to Thomas as "byte-identical to before the fix". Pro Racing
had 13 changed layers, Coolant/Gear 15. The ETA I gave was four hours short.

The tell was available and I did not take it: the same run printed
`WL_Connect_pillar  NO PREVIOUS INPUT` — a project that is not in the scratch
directory at all, and could only have been read from `ae-work/apply`. A line
naming input the command should not have been able to see is evidence about
where it actually looked.

- Before trusting a flag, confirm the script parses it. `--help` prints the
  docstring, and the docstring is the argument list.
- Better, do not pass the path at all: read the two directories in-process and
  compare, so there is no flag to be ignored.
- A diff that returns "no difference" deserves the same suspicion as a test
  that passes first try. Prove the two sides are the two things you meant.

What saved this: `drop_paintfail_jobs.copy_changed()` re-derives the answer
from the files rather than trusting the earlier measurement, and fails safe
towards rendering. It correctly found the change and left the narrowing off,
so nothing was skipped. **The guard was right and the human-facing number was
wrong** — which is the only ordering of those two that is survivable.

## Do not measure a fix against a stale baseline (17 Aug — twice in one night)

Both times this produced a confident, wrong number.

**In the importer.** Comparing the fixed output against the COMMITTED
workbooks reported 23 lost rows. Those workbooks were generated days earlier
from a different drop, so 13 of the 23 were never mine. The only valid baseline
is the PRE-CHANGE CODE run over the SAME inputs -- `regress_import.py` exists to
build exactly that. The real cost was 10 lost rows and 58 shortened, against 113
corrected.

**In the wave.** `wave_copyfix` snapshotted `ae-work/apply` at startup as its
"before". But a killed-and-restarted wave has already rewritten those files with
the corrected copy, so the diff compared the fix against itself:
`CH_Product_Engine_oil_HD: 0 changed` -- and it then queued 14 comps off the
previous wave's FIT list, a plausible-looking number that would have left every
other comp carrying its scrambled video. Measured against a real pre-fix
snapshot the same project has 10 changed comps, 9 or 10 in every language.
`-Baseline` now names the snapshot; point it at apply inputs that match the mp4
files currently in `output/batch`.

## A restructure can drop a step and nothing will say so (17 Aug)

Moving the wave to a per-project pipeline (apply -> rebuild -> render, one
folder at a time, so a complete folder ships hours earlier) silently dropped the
`diff_apply_inputs` call. `build_render_scope` reads `<wave-dir>/changed.txt`;
with no file it reads an empty set and falls back to the stale fit list. Same
`0 changed` symptom as above, different cause.

Two habits from this: when a loop is restructured, list the steps that ran
before and after and diff them by hand; and make each step SAY what it found
(`changed.txt has this project` / `HAS NO LINE FOR THIS PROJECT`), so an empty
result is visible rather than inferred from a plausible total.

## Judge a step by its artefacts, not its exit code (17 Aug)

`apply_all` exits 1 whenever it has anything for a human to review -- rows that
do not occupy the EN design, a layer past the frame edge. Those are warnings
about the OUTPUT, not a failure to produce it.

A guard reading that exit code as failure threw away a perfect apply: Engine oil
HD reported `6 project-languages ready, 263 applied, 0 missed`, rewrote all six
.aep files, and the wave skipped the entire project -- eleven minutes of a
time-critical night spent producing work it then discarded. The test is now a
freshly written .aep for every language, which is the evidence the apply RAN.
The original failure it was written for still trips it: when make_apply could
not find its workbook, nothing was written and the count was zero.

## …and a compound command reports the LAST step's exit code (17 Aug)

The same mistake, one level down, made by the shell line rather than the script.
The frame.io push was launched as:

```
python -u scripts/frameio_upload.py … > push.log 2>&1; echo "EXIT=$?"; tail -5 push.log
```

The upload died on `SSLEOFError` after 45 of 202 files. The task reported
**exit code 0** — because the last command in the chain was `tail`, which
succeeded. I read the notification and told Thomas the push was complete.

- Put the command whose success you care about **last**, or capture its status
  into a variable before anything else runs.
- Better, do not infer success from an exit code at all here: the log's own
  last line says `=== COMPLETED on attempt 1 ===` because the retry wrapper
  writes it only on success, and the file count is checkable.
- Any long network job gets a retry wrapper. `for i in $(seq 1 25); do … &&
  break; sleep 30; done` costs one line and the script resumes from its own
  ledger, so a dropped TLS connection stops being an ending.

## An audit that cannot disambiguate must not judge (17 Aug)

`audit_deck_split` matched imported rows to client cells by their English. "key
benefits" is the English of 38 different frames, so keeping the first match made
the script blame the importer for its own guess -- 24 of the 79 rows it
reported. Ambiguous keys are now dropped and counted, never judged.

The cost of that honesty: those rows are then INVISIBLE to the audit, so its
"25 wrong" is a floor and not a total. Say so when quoting it.

## PowerShell case-insensitivity, the third time (17 Aug)

`$Langs` (parameter) and `$langs` (array) are one variable. `$langs =
$Langs.Split(',')` overwrote the parameter with an array and `--langs $Langs`
interpolated it space-separated, so make_apply looked for a workbook called
`NL FR ES IT DE RU` and all 30 project-languages failed.

This is documented above and it still happened, in a script written the same
night, by the person who documented it. **The fix is naming, not care**: capture
the CSV before anything can reassign it and give the array a name that differs
by more than case (`$langList`).

## Scope a push by what you BUILD, not by what you filter (17 Aug)

`frameio_upload` mirrors a delivery tree and takes `--langs`, not `--products`.
When Thomas wanted two finished folders sent, filtering could not express it —
`delivery/` also holds Coolant, e-pulse, Pro Racing and the WL service set, all
pre-fix and mid-re-render.

The answer is `make_delivery --out <a root of its own>`: build a tree holding
exactly what is going, then point the upload at it. Costs a copy — 2.8 GB for
two folders — and buys certainty about what leaves the machine. `.gitignore`
grew `delivery-push-*/` so those roots stay local.

This also makes a reversal cheap. When the push was widened to all 872 and then
narrowed again an hour later, the narrow root was still sitting there and the
resumed run picked up from its own ledger.

## The client's export set is the frame list; our comps are not (17 Aug)

Building the two-folder push from `inventory` `usages[].root` produced 75 comps
for folders that hold 40, so 174 frame-languages reported "no file on disk" —
a shortfall that did not exist, invented by asking the wrong source.

`product_completeness.master_frames()` reads
`packages/EN-masters/CH_product_display/`, which is what Wolf actually
exported. Rebuilt from it: 40 frames, 240 videos, 218 in the push, 22 held,
**0 missing**. Every number reconciled, which is how you know the list is right.

Same rule as the missing-artwork scope error: a top-level comp in the
designer's project is not a deliverable. The client's export set is.

## A review status is stamped per RUN, not per file (17 Aug)

`frameio_upload` stamps Needs Review on what **that invocation** uploaded. The
first attempt died before its status pass, so its 45 files sat on frame.io with
no status at all — not "waiting for Wolf", not anything. The resumed run
stamped its own 157 and reported success. 157 + 45 = 202, and only the total
made the hole visible.

`frameio_status.py --set "in review" --unset --match <regex>` closes it, and
`--unset` makes the re-run idempotent. **After any interrupted push, re-run the
status pass over the whole product, not the resumed part.** Then read it back
with `--list`: 222 Needs Review, 1 In Progress, which is a reviewer's doing and
not ours.

## HELD means a gate stopped it, not "outside this batch" (17 Aug)

Two versions of the same tracker bug in five minutes.

**Scope.** `tracker_mark_uploaded` unioned the push with the global held set,
so a 40-frame push wrote 96 HELD cells across 68 frames — overwriting accurate
statuses on Coolant, e-pulse and Pro Racing rows that run knew nothing about.
Scope comes from the products in the push.

**Vocabulary.** The status note is populated for *every* state, so testing "is
there a note" marked 518 untouched frames as blocked, including ones whose note
read `unchanged by the copy fix` — a reason to relax, printed as a blocker.
Match the gate reasons explicitly.

A tracker that overstates blockage is worse than one that says nothing: it
sends someone to investigate 518 frames that are fine.

## Do not stamp today's date on an older delivery (17 Aug)

Frames already on frame.io from 13–15 Aug were being written as
`ON FRAME.IO (17 Aug, not QC'd)`, which tells Thomas they are part of the set
he is asking Wolf to approve. They are not. Anything outside the current push
now reads `ON FRAME.IO (earlier upload)`.

And "uploaded" is checked as **name AND size** against the ledger. Name alone
calls a superseded pre-fix file "on frame.io" while its replacement is still
queued — the one confusion the whole exercise exists to prevent.

The vocabulary is deliberately not `cleared`: that already means "the QC gate
passed it". These went up with `--no-qc` at Thomas's instruction so Wolf could
start reviewing today, and a later reader needs that distinction more than a
tidy status column.

## What the pipeline needs from a machine (17 Aug)

Measured, not specified. AE renders one job at a time here, so the requirement
is one AE plus the OS.

| | |
|---|---|
| AfterFX working set, Champion comp (1920x1707) | 11–15 GB |
| Windows + services + Defender | ~4 GB |
| python drivers + PowerShell | < 1 GB |
| this machine | 31.7 GB, 8 cores |

So 16 GB is not enough, 24 GB works on a box dedicated to rendering, and 32 GB
is comfortable. On this laptop ~4 GB is Chrome, Claude, Edge WebView and
Outlook — a render box gets that back.

Free RAM swings between ~9 and ~20 GB in use because `run_batch` spawns a fresh
AE per job; a single sample says nothing about the peak. The 360 Tree totems
are 2160x3840, 2.5x the pixels, and have never been measured.

Not to be confused with `AE_CACHE_GB_PER_MPX = 2.53`, which is **disk**: 8.3 GB
of conform cache reserved per Champion job. Disk is the modelled constraint;
RAM has only ever been observed.

## Gates: counting a stop sign is not obeying it (15 Aug)

`apply_all` ends with `N PROBLEM(S) -- do not render until these are answered`.
The first queue script printed that count and rendered anyway. HYDRO HD shipped
with a layer past the frame edge (R9.3, the rule Wolf stated as "should never be
the case"). A gate must **exit**, not log:

```powershell
$block = @(Select-String $log -Pattern 'BLOCKING|FRAMEWARN|paint-failed=[1-9]')
if ($block.Count) { Say "BLOCKED -- NOT rendering"; exit 1 }
```

**Blocking vs soft is the whole distinction.** Blocking = the text is not
readable on screen: `FRAMEWARN` (off frame), `paint-failed` (renders ENGLISH).
Soft = a quality regression to re-render later: row mismatch, overflow, shrink.
Blocking stops the deck; soft goes through with a note. Gate on soft too and
nothing ever ships.

**`paint-failed=N` means N layers render the ENGLISH.** Do not hold the whole
deck for it — `drop_paintfail_jobs.py` drops those comps and renders the rest.
Pro Racing: `paint-failed=12` was 2 comps x 6 languages; 198 of 210 jobs
rendered, 12 held. Deliver 198, do not sit on 210.

## Delivery — frame.io

**Folder structure the client asked for on 10 Aug** (supersedes the flat
`<LANG>/<product>/` tree the first 126 files went into):

```
<LANG>/                     NL FR ES IT DE RU
├── CH product/<product>/
├── CH service/[<pillar>/]<service>/
├── WOLF product/<product>/
└── WOLF service/<pillar>/<service>/      CONNECT | GROW | ENABLE
```

**FOUR categories since 14 Aug** (Wolf are adding Wolf products + Champion
services). The category is `brand × type`, and the two axes MUST be read from
DIFFERENT evidence:
- **type** (product | service) ← the PROJECT, via `PRODUCT_PROJECTS`
- **brand** (CH | WOLF) ← the COMP's own token, **never** the project

Deriving brand from the project is the bug this fixed: the ten Champion
`CH_AMF_Service totem_RAS_*` frames live inside the WOLF 360 Tree project, so
they inherited "WOLF". **Nothing had to migrate — none of the ten were ever
delivered**, so the routing was corrected before a file shipped wrong.
`make_delivery.CATEGORIES` is the single source; `frameio_prune_old.KEEP`
IMPORTS it rather than retyping it, because that set decides what counts as a
CURRENT folder and a missing category would be queued for DELETION on frame.io.
Adding a Wolf product project to `PRODUCT_PROJECTS` is all that is needed —
`WOLF product` then appears by itself.
**The pillar level is not invented for Champion:** `service_parts()` falls back
to CONNECT when a comp names no pillar, on evidence about *Wolf's* 360 Tree. A
Champion service naming a pillar keeps it (`CH service/CONNECT/TecDoc`); one
that does not gets none (`CH service/Service totem RAS`).
`product_completeness.py` already scans the `EN-masters` PARENT, so a new
category folder is picked up on arrival; `make_reconciliation.py` takes
`--masters/--out` and wants **one output file per category** (merging them
would hide which category a blocked master belongs to).

`make_delivery.py` builds the tree and `frameio_upload.py` mirrors it, so the
layout is changed in the former. `--subfolder NAME` nests a run one level deeper
(used for `2026-08-10 R4a re-render`, so a re-render sits beside the earlier set
rather than relying on how V4 treats a same-name upload).

The old flat layout is **gone** (2026-08-11): Thomas saw both trees side by side
and every video twice. `scripts/frameio_prune_old.py` removed **177 files** in
the pre-10-Aug folders, but only after confirming each file name exists under
`CH product` / `WOLF service`; a folder with even one unconfirmed name is listed
and left alone. Frame.io deletion cannot be undone from here, so **verify then
delete, never the other way round** — an orphan is a far cheaper mistake.
`make_delivery.py --prune` does the local half, and it MOVES the old folders to
`delivery/_old_flat/` rather than deleting them.

TYPE is by content, not brand: the Wolf 360 Tree project also contains the ten
Champion `CH_AMF_Service totem_RAS_*` frames, so a `CH_` prefix does not mean
"Champion product". `PRODUCT_PROJECTS` in `make_delivery.py` is the list, and
service comps route by pillar token with the project as fallback. BRAND is a
separate axis read off the comp — see the four-category block above.
**Still to confirm with Wolf**: the folder NAMES (`CH service` / `WOLF product`
are our consistent extension of the client's own 10 Aug wording, and renaming
later means migrating live review folders).

**Review STATUS is a metadata field, not a file field** (13 Aug, answering
Julissa's ask for "In Review / Feedback / Approved"). The V4 file object has no
review status — its `status` is the transcode state, and `PATCH /files/{id}`
takes only `name`; anyone reaching for `asset.status = "approved"` is
remembering V2. Every account is seeded with a **mutable `select` field
definition called `Status`** whose three options are **Needs Review / In
Progress / Approved** (with UI colours), sitting beside 36 read-only technical
fields. Read it with `GET /files/{id}/metadata`, or in bulk with
`GET /folders/{id}/children?include=metadata` (one call per folder, not per
file); write it with
`PATCH /accounts/{a}/projects/{p}/metadata/values` — select values go as a
**list of option UUIDs**, never the display name. `scripts/frameio_status.py`
owns all of that (`--probe`, `--list`, `--set`, `--unset`, `--dry-run`), and
`frameio_upload.py` stamps **Needs Review** on everything it uploads unless
`--no-status`. A correction re-uploaded with `--replace` is a NEW asset id, so
it returns to Needs Review instead of inheriting the old copy's Approved —
which is the whole point of the request.

**Uploads go per COMPLETE product deck** (13 Aug, Julissa: "I would rather have
a full deck of a product ready when launching for review… now I see a few jumps
between frames"). Gating per video is what produced frames 1, 3, 5 arriving
without 2 and 4. `scripts/product_completeness.py` takes the authoritative
frame set from **Wolf's export set**, `packages/EN-masters/CH_product_display/`
— the master FILE names, not the folder names (the folder says
`EN_CH_PRO RACING 0W-40 MS`, every file inside says `…PRO RACING ESTER…`, and
the file name is what the comp, the render and the delivered mp4 are called).
A product × language is COMPLETE when every master frame has a cleared video in
`delivery/<LANG>/`. The gate is **ON by default** in `frameio_upload.py`;
`--allow-partial` overrides and `--subfolder` runs are exempt. An
already-published product is by definition complete, so pushing one corrected
frame into it still passes — the gate only ever holds a deck that was never
whole. Report: `delivery/_reports/product_completeness.csv` / `.json`, which is
also the per-product "what is left to do" table.

**A 200 on the upload is not a delivery.** Frame.io intermittently leaves an
asset at status `uploaded`: all bytes present, its own `/files/{id}/status`
endpoint reporting `upload_complete: true, upload_failed: false`, and no proxy
ever produced — the reviewer sees *"Asset failed to load"*. It hit **21 of 51**
files, scattered at random: same codec, same size, same second as files that
worked (07:41:52 transcoded, 07:41:53 stuck). Deleting and re-uploading clears
it every time, in under 30 s. So `frameio_upload.py` finishes by polling every
asset to `transcoded` and re-sending anything that is not (`--verify` runs the
sweep alone). Never report an upload as done on the transfer alone; the client
is otherwise the one who finds out.

Four traps cost an hour between them, all now handled in the scripts:

1. **The API is behind a WAF that refuses `Python-urllib`** with a bare nginx
   403 — no JSON, no 401, *identical with and without a token*, which reads
   exactly like a bad credential. Send a browser `User-Agent`. Diagnose this
   class by calling with **no** auth header: a real API answers 401.
2. **`media_type` is a response field, not a request one.** Sending it in
   `local_upload` is a 422. `name` and `file_size` only.
3. **The presigned S3 PUT signs `x-amz-acl` AND `Content-Type`**, and the
   Content-Type must be exactly the media type frame.io inferred from the file
   name (it hands it back on create). `application/octet-stream` gives
   `SignatureDoesNotMatch` — a 403 that looks like auth and is not.
4. **Adobe's console wants `https` in the Default redirect URI**, "even if it
   is only a localhost instance", and flags *both* redirect fields when it is
   not. Its "http://localhost is supported" means that literal string: a port
   breaks it, and escaping the periods for the pattern field (`http://127\.0\.
   0\.1:…`) stops it matching the literal too. `frameio_auth.py` therefore
   serves the callback over TLS with a self-signed cert it generates itself.

Auth is Adobe IMS OAuth (V4 dropped developer tokens). **Same email is not the
same identity**: a Frame-managed account must be linked at Account Settings →
Profile → Authentication, or every call returns *"Your Frame user is not linked
to an Adobe ID"*. Google sign-in must be off first. Client id/secret live in
`~/.frameio_client.json` (0600), tokens in `~/.frameio_tokens.json`.

Share links: `access: public` (no sign-in), commenting on. **Downloading cannot
be turned off** without the paid `disable_share_downloads` feature — sending the
field at all on a plan without it is a 422 — so reviewers can pull the files.
Share the folders, not the files, or every new render needs a new link.

Interim assets: stand-ins live in `assets-proxy/` and are declared in
`scripts/proxies.txt` (`<footage item name>=<file>`), applied in-session at
render time because `replace()` does not persist. `CH_icon-ev.ai` is
reconstructed from the EN master (`build_disc_proxy.py` 1080/759/-5/12).
Delete a line from `proxies.txt` the moment the real asset arrives.

## Brand

Wolf Lubricants + corporate: **Titillium Web**, blue `#001C8D`.
Champion: **Geogrotesque** (client-licensed, installed), red `#DA001B`;
E-PULSE sub-range purple `#74509C`.

## Key docs

**`LOCALIZATION-RULES.md`** (**the client's binding rules — read first**) ·
`PLAN-FIRST-EXPORTS.md` (Monday's set) · `EMAIL-MISSING-FRAMES.md` (draft ask) ·
`MISSING-ASSETS-PRIORITY.md` (**what blocks production, in priority order**) ·
`ARCHITECTURE.md` (system) · `READINESS.md` (go/no-go, with the measured
throughput) · `PLAN-WEEK-1.md` (prep week) · `DROPBOX-ACCESS-MAP.md` (client
shares + folder tokens; whole-folder zips abort — fetch per file) ·
`EMAIL-*.md` (drafts to send) · `PROPOSAL-v2-complete-27500.md` ·
`PIXEL-PIPELINE-NOTES.md` (retired route) · `MISSING-FOOTAGE-MANIFEST.md` ·
`PLAN.md` (history).
