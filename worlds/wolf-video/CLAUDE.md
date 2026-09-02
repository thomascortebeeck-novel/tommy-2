# Wolf Oil — Video Localization (Champion + Wolf brands)

Localization factory for Wolf Oil Corporation's product/service videos
(campaign "AMF 2026"). English master AEPs are localized into
**ES, NL, FR, IT, DE, RU** and rendered to MP4s matching the delivered EN references.
Two workstreams, one pipeline:

- **CH (Champion)** product-display videos — the two COOLANT families. Built on
  macOS; live state in **`01_work/STATE.md`**.
- **WL (Wolf)** Service Token: CONNECT videos — 5 tools × 31 segments + 5 outros,
  2160×3840@25. Built on **Windows**; live state, flags for Thomas, and the
  Windows gotchas in **`01_work/WL_CONNECT_PLAN.md`** — read it first when
  resuming WL work. **DELIVERED** (186 MP4s on Frame.io).
  **The 19 GB `(Footage)` folder was DELETED on 2026-08-20** to give the ENABLE
  renders disk headroom (27 → 46 GB free). CONNECT is delivered and verified, so
  this is safe; the `.aep`s, the `_WINFIX` master and `_Export` are still there.
  **RESTORED 2026-08-23** from the client's `04_TRANSLATIONS` Dropbox share — see
  the re-download rules below before ever doing this again.
- **WL ENABLE** (pillar 2) — same shape, 31 comps × 6 languages, family
  `WLENABLE`. All six languages authored (`pending: 0`) and localized; state in
  **`01_work/WL_ENABLE_PLAN.md`**. Carries Thomas's fitting brief: text must fit
  its box, be vertically centred with equal padding, and stay as large as
  possible (shrink only as a last resort) — implemented as the authored-line
  guard below. **ROUND 2 IS LIVE (2026-08-31): the plan, scope and pattern
  analysis are in `01_work/WL_ENABLE_ROUND2_PLAN.md`** — 51 comps Needs Review,
  135 Approved, 78 new comments all from Julissa, and the dominant class is a
  REGRESSION we introduced (round 1 retyped paragraphs to re-break them and lost
  words; see the playbook's "Never RETYPE a paragraph to re-break it").
  **OPEN ITEMS FOR THE NEXT RE-RENDER LIVE IN
  `01_work/WL_ENABLE_RERENDER_BACKLOG.md`** — read it before touching ENABLE
  again — it opens with how to run the Frame.io-feedback pass (collect ALL
  comments first, classify wording / layout / totem-wording). **Its "fix in ONE
  localize per language" line is SUPERSEDED**: ENABLE is delivered, so it is
  feedback mode — surgical edits to the delivered `{LANG}_*.aep`, never a
  re-localize. Follow `01_work/FEEDBACK_PASS_PLAYBOOK.md`, which is the
  authority for any feedback round on any brand. Open questions awaiting
  Thomas: retroactive Open Sans for
  CONNECT RU, two typos in Wolf's OWN EN copy, and whether IT and RU are brought
  in line with DE.
  Nothing in this repo can detect what it lists: `verify_renders_enable.sh`
  sweeps brightness only, so a language reports `failed 0` while carrying every
  layout defect in that file.
  **DELIVERED 2026-08-21: all 186 MP4s uploaded to Frame.io and verified
  `186 of 186 files transcoded` by `01_work/frameio/verify_enable.py` — which
  checks Frame.io's OWN status per file, because the uploader's "uploaded N"
  line only counts what it sent and `file_size` is what we declare at creation.
  Delivery does NOT mean uniform quality: DE meets the current fitting standard
  throughout, RU does apart from ragged paragraphs, and ES/FR/NL/IT carry the
  deviations listed in the backlog — Wolf sees them in order to feed back.**
  Per-language fitting generation, all 31/31 rendered and verified:
  **ES/FR/NL** predate the container-edge fix (text escapes its card);
  **IT** has containment + paragraph reflow but not the vertical re-fit
  (padding lopsided); **DE** has everything and is the reference for the current
  standard; **RU** has everything but its paragraphs break raggedly because the
  reflow only fires on a wrap and RU shrinks too far to wrap. All four
  deviations are Thomas's explicit decisions, recorded in the backlog, and a
  re-localize (NOT just a re-render) is required to clear any of them.

## Brand font rules (violating these ships a wrong-looking video)

- **RU (Cyrillic) on every Wolf product & service = Open Sans.** Titillium has
  no Cyrillic, and the substitute is a BRAND decision, not a technical fallback
  (Thomas, 2026-08-20). `build_jobs.py` maps Titillium→`OpenSans-*` for RU; do
  not swap it back to Noto Sans just because Noto is installed. Open Sans has no
  Thin (→ Light) and no Black (→ ExtraBold).
  **NB the delivered WL CONNECT RU videos were rendered with Noto Sans**, before
  this rule existed — re-render + re-upload if it applies retroactively.
- **AE never fails on a missing font — it silently substitutes**, and you only
  see it on a rendered frame. WL ENABLE lost a render pass because
  `Titillium-Bold` was not installed and Technical Services_3 came back in a
  SERIF face, while the fit report still said `missingFonts: 0`. So run
  **`python 01_work/scripts/check_fonts.py {LANG} {FAM}`** before every localize:
  it resolves the job's fonts through the RU map and asserts each one is
  registered in HKLM. Exit 1 = do not localize yet.
- Only `C:\Windows\Fonts` (machine-wide, admin) counts. `install_fonts_admin.ps1`
  installs Andale Mono, the Noto Sans statics and the **Titillium OTFs**;
  .otf must register as `(OpenType)` or the engine ignores it. Restart AE after.

## Top-left video titles = the Service Totem menu

The header in the top left of every WL video is the pillar word plus the service
name ("ENABLE / CO-VISITS"). Two client documents carry that wording, and the
**totem menu is the naming authority** (Thomas, 2026-08-19) — it is what the
physical totem's navigation shows, so a header that disagrees contradicts the
menu the visitor just tapped:

`00_source/translations_wolf_totem/AMF_services_totem_translations.xlsx`
— sheets `CHAMPION - Service Totem Menu` and `WOLF - Service Totem Menu`, header
row 2, columns Pillar/Category/Service × EN FR ES IT DE NL RU.

`python 01_work/scripts/check_totem_headers.py [LANG ...]` compares every ENABLE
header against it and exits non-zero on a mismatch; add **`--connect`** for the
CONNECT pillar, which resolves the `overrides.json` header payloads (CONNECT ships
its headers as overrides, not through the copy deck). **Run it before localizing a
language**, and branch on its exit code directly — never through a pipe.
ENABLE is clean in all six languages; CONNECT's overrides pass 60/60 and, since
the 2026-08-26 re-localize + 08-27 re-delivery, **they ARE rendered and
delivered** — verified 2026-08-29 on frames from the delivered v2 (ES
`CONECTAR / ANALIZADOR DE MERCADO`, RU `ПОДБОР / АНАЛИЗАТОР РЫНКА`), so the
27-times-flagged header defect is fixed in the client's current cut. Gotchas it already handles: the totem cells are littered with
non-breaking spaces, and the art line-breaks inside hyphenated compounds
("LUBRISCAN-
OLIEANALYSE" = "Lubriscan-olieanalyse") — both produced false
mismatches before being normalised away.

Repo: `https://github.com/thomascortebeeck-novel/wolf-video` (**private** —
client copy + licensed fonts). `00_source/` and `02_renders/` are NOT in git;
scripts are path-relative (clone anywhere). Second-machine setup: `README.md`.

## Layout

- `00_source/` — client assets (do not modify EN masters in place)
  - `en_reference/` — delivered EN MP4s (QC ground truth; filenames = comp names)
  - `aep_sources/` — EN projects + footage; localized AEPs are saved NEXT TO the
    EN master (`{LANG}_CH_AMF_2026_...aep`) so relative footage paths keep working
  - `translations/` — client xlsx (one per language, `*_rev_final.xlsx` only)
- `01_work/` — pipeline (scripts, JSON data, QC frames, STATE.md)
- `02_renders/{LANG}/{FAMILY}/` — deliverable MP4s, named `{LANG}_CH_..._N.mp4`
- `fonts/` — Geogrotesque (licensed — CH brand) + Noto Sans (RU) + Titillium
  (OFL — WL brand) + Andale Mono (WL code panel). macOS: install to
  `~/Library/Fonts`. Windows: MUST be machine-wide (`C:\Windows\Fonts`, admin —
  AE ignores per-user fonts; see Windows rules below)

## Pipeline (per language × family)

```bash
python3 01_work/scripts/build_translation_master.py     # xlsx -> translations_master.json (rarely needed)
python3 01_work/scripts/build_jobs.py ES COOLANT        # job JSON + PENDING report
python3 01_work/scripts/run_localize.py ES COOLANT      # drives AE, saves {LANG}_*.aep + fit report
# render (client's own recipe):
"/Applications/Adobe After Effects 2026/aerender" -project "<LANG aep>" \
  -comp "ES_CH_COOLANT_0" -RStemplate "Best Settings" \
  -OMtemplate "H.264 - Match Render Settings - 15 Mbps" -output "<mp4>"
bash 01_work/scripts/qc_frames.sh ES "EN_CH_COOLANT" "EN_CH_COOLANT" "ES_CH_COOLANT" 0 1-PURPOSE ...  # EN|LANG pairs
```

Families: `COOLANT` (22 comps `EN_CH_COOLANT_0..21`; `_22` outro is out of scope)
and `LCCOOLANT` (21 comps, in the e-pulse project). 3–5 parallel aerender
instances are fine (macOS; on Windows cap at 2 — see below).

## WL CONNECT (Wolf brand) — Windows pipeline

Same scripts, `WLCONNECT` family (all 5 tools + outros in ONE aep).
**STATUS 2026-08-19: all six languages (ES FR NL IT DE RU) are rendered — 31/31
each, 186 MP4s, every one passing `checked 31 of 31 expected, failed 0`.**
`run_language.sh {LANG}` drives one language end to end (build → localize →
render → verify → re-queue failures, 4 rounds) and `run_all_languages.sh` chains
several; both need the purge watchdog, which `run_all_languages.sh` starts
itself. `SKIP_LOCALIZE=1` resumes a language whose aep is already saved.
Per language, by hand:

```bash
python 01_work/scripts/build_translation_master_wl.py   # WL xlsx -> merged WL_CONNECT key
python 01_work/scripts/build_jobs.py ES WLCONNECT       # job + PENDING (0 when overrides complete)
python 01_work/scripts/pending_worksheet.py ES WLCONNECT  # authoring worksheet for PENDING units
python 01_work/scripts/run_localize.py ES WLCONNECT     # Windows: drives AE via AfterFX.exe -r
python 01_work/scripts/check_dup_seams.py ES WLCONNECT   # split-headline duplication triage
bash 01_work/scripts/render_wl.sh ES 2                  # all 31 comps, 2 parallel aerender
bash 01_work/scripts/rerender_wl.sh ES 2                # re-render only 01_work/rerender_{LANG}.txt
bash 01_work/scripts/verify_renders.sh ES               # brightness-sweep EVERY delivered mp4
bash 01_work/scripts/qc_frames_wl.sh ES [TOOL]          # EN|LANG pairs -> 01_work/qc/ES_WL/
```

- Source of truth for localization is the **`_WINFIX` master** (relinked footage
  that can't resolve on Windows) — never the raw EN master, never modify either.
- WL sources: `00_source/aep_sources/EN_WL_AMF_2026_360 Tree_Connect pillar
  Package/` (EN refs in its `_Export/`), translations in
  `00_source/translations_wolf_connect/`.
- WL comps have no `EN_` prefix; localized comps/files get `{LANG}_` prepended.
- **WRONG, and it shipped: "tool-name headers stay EN as brand names".** That rule
  predates the totem menu being named the naming authority, and the totem
  translates Market Analyzer, Range Analyzer and Recommendation Tool. **Only
  TecDoc stays English.** The delivered CONNECT videos also carry the pillar word
  "CONNECT" untranslated in every language (it should be CONECTAR / CONNECTER /
  CONNETTERE / VERNETZEN / ПОДБОР; NL really is "CONNECT"), and DE's service name
  was never applied at all. Wolf flagged it 27 times ("top left text — **both
  lines** — needs to be in ES"). All 186 CONNECT videos are affected.
  The corrected headers are already authored in `overrides.json` as `seg`
  payloads for all 6 languages × 5 tools × Light/Dark — assert them with
  **`python 01_work/scripts/check_totem_headers.py --connect`** (60/60 ok), which
  reads the OVERRIDE, i.e. what will actually render, not the copy deck. The deck
  carries the client's own wording, which is not the totem's — that is the defect.

## Windows-specific hard rules (WL machine)

- **AE ignores per-user fonts** (both Windows per-user and %APPDATA%\Adobe\Fonts).
  Only `C:\Windows\Fonts` (machine-wide, admin) works — probe with
  `ae_probe_fonts.jsx`, which queries the font ENGINE (the filesystem lying to you
  is the failure mode). **DONE 2026-08-18**: `install_fonts_admin.ps1` run as
  admin installed AndaleMono + NotoSans machine-wide, so **RU is unblocked** and
  the code panel is back on AndaleMono (the Consolas fallback is gone).
  The script is idempotent. `Copy-Item ... user-mapped section open` is HARMLESS
  and expected: the font is already there and mapped (Windows itself ships
  NotoSans-Regular/-SemiBold). Registration matters more than the copy — AE
  resolves via HKLM. **Restart AE after installing**; a running instance keeps its
  font cache. Fonts actually used here: Titillium Semibold/Regular/Light +
  AndaleMono — Titillium-Thin is NOT used, so a missing NotoSans-Thin is fine.
- **Free disk swinging wildly during a render is `pagefile.sys`, not a leak.**
  On 2026-08-21 free space oscillated between 14 GB and 40 GB with no file to
  blame; Adobe temp was 0.03 GB and the watchdog's purges were freeing zero
  bytes. The cause is Windows expanding and contracting the system-managed
  pagefile (seen at 39–47 GB) under render memory pressure — 2 aerender on these
  4K comps leaves ~4.5 GB of 31.7 GB RAM free. Peak pagefile USAGE was only
  11.1 GB, so the allocation is far larger than the workload needs.
  **This is a strong candidate for the Error 6662 "out of disk space" mystery
  below** — it produces exactly that signature: intermittent, frame-random, and
  disk-related while `df` and RAM both look fine at the moment you check.
  Not fixable from the pipeline: capping the pagefile, and `powercfg -h off`
  (frees 12.68 GB of `hiberfil.sys`), are SYSTEM settings and Thomas's call.
  Ask; do not change them.
  **RESOLVED 2026-08-25 — Thomas capped the pagefile and it was worth ~24 GB.**
  Windows had ALLOCATED 42.6 GB against a peak usage of 10.0 GB. Capped to
  initial 8 GB / max 16 GB, free space went **30.4 GB -> 54.1 GB** after the
  reboot (allocation 31 GB -> 8 GB), i.e. straight into the >40 GB band where
  renders run ~6 min/comp instead of 9-16. The run it replaced had just died in
  a fork cascade at `checked 31 of 31, failed 24`. If free space starts swinging
  again, re-check `Win32_PageFileUsage.AllocatedBaseSize` before blaming the
  pipeline. Claude must NOT make this change itself (system setting); the
  commands for Thomas, in an ELEVATED PowerShell, are:
  ```powershell
  $cs = Get-CimInstance Win32_ComputerSystem
  $cs.AutomaticManagedPagefile = $false; Set-CimInstance -InputObject $cs
  $pf = Get-CimInstance Win32_PageFileSetting          # exists once auto is off
  Set-CimInstance -InputObject $pf -Property @{InitialSize=[uint32]8192; MaximumSize=[uint32]16384}
  ```
  `wmic` is GONE from this Windows build, and `New-CimInstance` fails with
  "Type mismatch" unless the sizes are cast to `[uint32]`. Reboot to apply.
  **BUT the 16 GB cap created the NEXT failure (2026-08-25, same day): commit
  exhaustion.** The cap fixes the disk swings by fixing the COMMIT LIMIT at
  RAM+16 ≈ 47.5 GB — and `AfterFX.com` bursts to **16.4 GB of commit on the
  TecDoc comps** (vs ~8 GB on Market Analyzer) while ~30 GB of background
  (Chrome ×38, Edge webviews, Outlook, Claude sessions) holds the rest. Result:
  commit_free < 1 GB, `bash: fork: Resource temporarily unavailable` in unrelated
  shells, and TecDoc dying with a black tail at the SAME fraction every run —
  even SERIAL. That repeatable-point signature is an allocation failure, not
  6662, and not "contention" either: parallelism only matters because two AE
  instances double the commit burst. Diagnose with
  `(Get-CimInstance Win32_OperatingSystem).FreeVirtualMemory` (commit free, KB) —
  free RAM and free disk both look fine while it happens. Fixes, in order:
  close Chrome/Outlook/Teams during renders (frees ~4–5 GB, no reboot), and
  Thomas raised `MaximumSize` 16384 → **32768** on 2026-08-25 (initial stays
  8192 so the disk protection holds; takes effect at the NEXT reboot — do not
  reboot mid-render).
  **AND the 32 GB max has its own failure mode at 2-parallel: pagefile expansion
  eats the disk.** Post-reboot (same day) the RU render at PAR=2 expanded the
  pagefile ~20 GB (commit limit 39.7 → 60), free disk fell 54 → 29 GB, then
  slammed to **0 MB twice** (watchdog 14:52/14:54, Adobe temp 0 — it was
  pagefile.sys), both in-flight m4vs froze and nothing finished for 40 min. This
  machine cannot hold 2×16 GB AE commit + the pagefile that backs it + this
  little free disk. **CONNECT 4K renders are PAR=1 on this machine, full stop**
  — serial is what finished FR and RU both. The tell that it is THIS and not a
  hang: watchdog purges freeing ~0 while free space bounces between 0 and ~29 GB.
- **Renders die partway with `Error 6662` + "render can't continue - out of disk
  space"**, leaving an MP4 with a silently BLACK tail (or a 24-byte stub). The
  message is MISLEADING — it happened with 12 GB disk and 17 GB RAM free, and the
  failure FRAME IS RANDOM (159/275/433/470 across runs). It is INTERMITTENT, so
  **the fix is simply to re-run the list until every line reports DONE** — this
  converges (a comp that failed 4× in a row then rendered clean).
  Ruled out by experiment — do NOT re-chase: the AE disable/enable disk-cache
  prefs, `-mem_usage`, hardware H.264 encode (OFF is strictly WORSE — a 24-byte
  stub — leave it ON), serial vs 2-parallel, and the project file (an untouched
  EN master fails identically while an unmodified comp from the same localized
  project renders fine). "Disk Cache: Read Only" in the aerender log is NORMAL.
  What DOES correlate: **free disk headroom** (~40 GB free ran 19/19 and 31/31
  clean; ~12 GB free failed ~40 % of the time) and **not over-subscribing
  aerender** — never start a manual render while a batch is running; a 3rd
  concurrent instance reliably produces failures (self-inflicted, twice).
- **The watchdog must be DETACHED, and it must log every poll.** On 2026-08-21
  the bash watchdog died silently mid-render: it logged one purge and then went
  quiet, Adobe temp grew to **24.6 GB** unnoticed, and free space fell to
  **10.8 GB** — inside the zone where renders fail, and one step from the
  zero-disk fork cascade that killed a whole batch the day before. Two causes,
  both fixed:
  - a bash `nohup ... &` watchdog shares a lifetime with the session that
    started it and can be taken out by an unrelated `pkill`/restart (mine was).
    Use **`scripts/purge_watchdog.ps1`**, launched detached:
    `powershell Start-Process powershell -WindowStyle Hidden -ArgumentList
    '-File','<repo>_work\scripts\purge_watchdog.ps1'`
  - the old log only recorded PURGES, so a dead watchdog and an idle one looked
    identical. The PS version logs an `ok:` heartbeat every ~5 min, so **silence
    now means dead**. Check `01_work/purge_watchdog.ps.log` has a line from the
    last five minutes before trusting that the disk is protected.
  Adobe temp grows ~**0.6 GB/min** with 2 aerender on these 4K comps, so an
  unattended watchdog death eats 30 GB in under an hour.
  **Even detached it does not survive a session teardown** — it died again that
  evening and 18 unwatched minutes took Adobe temp to 24.6 GB and free space to
  10.8 GB. So do not merely WARN on a stale heartbeat: **restart it**. The long
  running monitor for a batch should carry a block like
  `wd=$(tail -1 purge_watchdog.ps.log | grep -oE '[0-9]{2}:[0-9]{2}:[0-9]{2}')`
  → if older than ~7 min, relaunch `purge_watchdog.ps1`. A warning nobody is
  awake to read protects nothing.
- **Every safeguard here failed at the layer above the one it was built for.**
  Worth remembering when adding the next one: the verifier asserted all 31 comps
  EXISTED but not that they were CURRENT; the watchdog purged reliably but its
  own death was invisible; the heartbeat made the death visible but only to a
  warning nobody would act on. Each fix was correct and each left the next layer
  exposed. When you add a check, ask what it assumes is still true.
- **ALWAYS run the Adobe-temp purge watchdog alongside a batch.** It does not
  fix 6662 (that is why it reads as "ruled out"), but it is what KEEPS the disk
  headroom that does matter: `%LOCALAPPDATA%\Temp\Adobe` grows unbounded during a
  31-comp run. Dropping it once took the disk from 44 GB free to **109 MB in ~45
  min** — 0 kB stubs, a black tail and FAILs across Market/Range Analyzer, and
  there the "out of disk space" message was literally true. Use
  **`bash 01_work/scripts/purge_watchdog.sh`**, started ONCE, standalone, for
  the session.
- **At zero free disk Windows cannot fork, and that takes the whole batch down
  with it.** On 2026-08-20 the disk hit 0 mid-render and everything started
  failing with `bash: fork: Resource temporarily unavailable` — which killed the
  render driver *and* the purge watchdog, so the comps in flight came out
  FAILED/BLACK. Disk then bounced back to 27 GB as the dead processes released
  their temp, which makes the post-mortem confusing: **those FAIL/BLACK renders
  were disk casualties, not fitting bugs.** Do not go hunting in the fitter.
  Two rules fall out of it:
  - the watchdog must **never be a child of the render driver** (it was, so
    stopping the driver removed the disk protection at the worst moment);
  - purge on **both** signals — Adobe temp >1.5 GB *or* free space <12 GB — and
    poll every 10 s, not 20. A single 4K comp writes several GB between polls.
  Low disk also silently destroys throughput before it destroys the batch:
  ~16 min/comp at ~5 GB free versus **~6 min/comp at 44 GB**. If comps are
  crawling, check free space before blaming the project.
- **"AE wedges before creating a window" was WRONG — it is a modal dialog.**
  (2026-08-20 evening, and it invalidates most of the bullet below.) AE was not
  wedging: it was sitting on **"Crash Repair Options"** (Start in Safe Mode /
  Reset Preferences / Manage Plugins / **Continue**). That dialog has an EMPTY
  `MainWindowTitle`, so `MainWindowTitle -ne ''` — the health check used by
  `ae_start.sh`, `localize_all_enable.sh` and `wait_for_ae_then_finish.sh` —
  reported "no window", and everything above it concluded "wedged". Hours went
  into ruling out RAM, disk, network, the Adobe service stack, prefs, cache, MC
  Prefs and the launch method. **A screenshot settled it in seconds.** When a
  GUI app "won't start", LOOK AT THE SCREEN before inspecting processes.
  - **It is self-inflicted and it recurs.** AE offers crash repair whenever the
    previous session ended abnormally, and this pipeline force-kills AE
    routinely (`render_all_enable.sh` does it at startup). A force-kill
    therefore all but guarantees the dialog on the next launch — which is
    exactly why the old bullet correlated the "wedge" with force-kills and drew
    the wrong conclusion from it. Quit AE cleanly where you can.
  - **Answer it with `Continue`, never `Reset Preferences`** (that destroys the
    custom output-module template `H.264 - Match Render Settings - 15 Mbps`, on
    which every render recipe here depends) and never `Start in Safe Mode`
    (scripts are not loaded, so `AfterFX.exe -r` would silently do nothing).
  - `ae_start.sh` now separates "no window at all" (starting, or genuinely
    wedged) from "a titleless window exists" (a modal is blocking startup), and
    tries to clear the latter by activating AE and pressing Return, Continue
    being the default button. If the synthetic Return does not take, a human or
    computer-use must click it — that is the end of the investigation, not the
    start of a new one.
- **After a force-kill, AE often wedges BEFORE creating a window** — ~2 s CPU,
  19 threads, zero windows (check with EnumWindows over the pid, not just
  `MainWindowTitle`), and `Responding` still true, forever. A surviving
  `Adobe Crash Processor` is what does it. `bash 01_work/scripts/ae_start.sh`
  kills that plus any AfterFX remnant, relaunches, and waits for a real window,
  retrying up to 3×. **When it will not clear, it REALLY will not clear** — on
  2026-08-20 it wedged ~25 times in a row over three hours. Ruled out by
  experiment, do NOT re-chase: RAM, disk, network/Adobe IMS, the Adobe service
  stack, a stuck elevated `consent.exe`, the Adobe-temp purge watchdog, and AE's
  dialog prefs / cache / workspaces / script state / trace DB. Launch method
  makes no difference either — `Start-Process`, `cmd /c start`, a Task Scheduler
  interactive task and a desktop launch all wedge alike. What broke the streak
  was **deleting `Adobe After Effects <ver> MC Prefs`** (the multiprocessing
  prefs, which initialise before plugins — consistent with the plugin log never
  being written); AE rebuilds it on next launch. Back it up first, and note this
  is one data point, not a proven cure — the honest fallback is to keep
  retrying, since a launch succeeds eventually.
  **Superseded 2026-08-20**: see the crash-dialog bullet above. The "~25 wedges
  in a row" were the modal being re-raised by each force-kill, and MC Prefs
  deletion "breaking the streak" was coincidence — the prefs were gone again
  later while the dialog still appeared.
- **Localize every language in ONE AE session** (`localize_all_enable.sh`), then
  close AE and render them all (`render_all_enable.sh`). Because getting AE up
  is the fragile step, pay it once per batch instead of once per language.
  `aerender` is unaffected by any of this — only the GUI wedges. **Never send `AfterFX.exe -r`
  to a wedged instance** — the script just hangs too. Do NOT reset AE prefs to
  "fix" it: the custom output-module template
  `H.264 - Match Render Settings - 15 Mbps` lives there.
- **A batch can HANG, not just fail** — 2 `AfterFX.com` idle (~0 CPU, m4v mtime
  frozen) with `AdobeCrashReport.exe` up, ~19 min lost. `DONE`/`FAIL` lines never
  appear, so a silent log is NOT progress: check `AfterFX.com` CPU and the `.m4v`
  mtime, and if both are frozen, kill and re-queue.
- **A black tail does not shrink the file**, so size is NEVER a valid check —
  `rerender_wl.sh` samples brightness across each clip and prints `BLACK <comp>`,
  and `verify_renders.sh {LANG}` sweeps every delivered MP4 at 5 points and exits
  non-zero if any fail. Judge a batch by DONE/BLACK lines and by
  `verify_renders.sh`, never by a file listing. 2 parallel max.
- **Resuming an interrupted batch**: don't trust the log — compare each expected
  MP4's mtime against the `{LANG}_*.aep` save time and re-queue anything older or
  missing. Also `find 02_renders -name '*.m4v' -delete` first: a killed aerender
  leaves partial `.m4v` files behind.
- **`verify_renders.sh` never writes `rerender_{LANG}.txt`** — it only REPORTS
  failures. So any loop that calls verify and then `rerender_wl.sh` is feeding it
  whatever that file happened to contain last. On 2026-08-25 that was a list from
  **2026-08-18**: one comp was black and the chain re-rendered TWELVE good comps
  to fix it, three rounds running, turning a ~10 min round into ~50 min.
  `run_connect_all_0825.sh` derives the list from the verify log instead:
  ```bash
  grep -E '^(BLACK|MISSING|STALE)' "$vlog" \
    | sed -E 's/^(BLACK|MISSING|STALE)[[:space:]]+//; s/ \(.*$//' \
    | sed -E 's/_([0-9]+)$/|\1/' | sort -u > rerender_${LANG}.txt
  ```
  Never trust a hand-maintained work list that a checker does not regenerate.
- **A comp that fails REPEATEDLY with a GROWING black tail is losing to
  contention, not hitting 6662.** `ES Market Analyzer_2` went black from 0.35,
  then 0.15, then 0.10 across three 2-parallel rounds — 6662 is frame-RANDOM, so a
  monotonically worsening tail is a different animal. Rendered SOLO it finished
  clean in 13 min 19 s with a completely silent log (`Finished composition`, no
  error, only the normal `Disk Cache: Read Only`). It is simply the heaviest comp
  in CONNECT and loses under 2-parallel. **Remedy: render that one comp alone**,
  do not spend more batch rounds on it. Diagnose by running it without the
  `> /dev/null 2>&1` that `render_wl.sh:37` applies — the chain can never tell you
  why on its own.
- **…and it is not always ONE comp: a whole TOOL can lose to contention.** On
  2026-08-25 FR came back `failed 7` with SIX of seven TecDoc comps dead — a
  cluster that looks systemic (the ES missing-footage signature) rather than like
  6662. It was not systemic. Solo, with the output kept, `TecDoc_1` finished clean
  in **2 min 05 s** and `TecDoc_2` in **4 min 21 s**, both with silent logs, while
  `TecDoc_3` had failed twice at **3935 kB — the same size to within a few KB**.
  Identical output sizes across runs is the tell: 6662 is frame-RANDOM, so a
  repeatable size is contention. Disk was 44–52 GB free throughout, so the usual
  suspect was already excluded by the watchdog log.
  **Remedy: render that LANGUAGE's rejects at `PAR=1`** (`rerender_wl.sh FR 1`),
  not one comp at a time and not more 2-parallel rounds — four more rounds would
  have cost ~40 min and changed nothing. `run_connect_serial_0825.sh` takes the
  parallelism per language for exactly this reason: FR serial, RU at 2.
- **`local a="$1" b="${a}"` is a trap under `set -u`, and it kills the chain on
  line 1.** Bash expands EVERY word of the `local` command before assigning any of
  them, so `${a}` is still unset → `unbound variable` → the script aborts. It cost
  a whole chain launch on 2026-08-25 (`verify_loop` died at its own first line,
  after the "===== FR =====" banner had already printed, which makes it look like
  the render failed rather than the script). Declare, then assign, one per line.
- **`TaskStop` does not always kill a bash render chain.** On 2026-08-25 a stopped
  chain kept running, and it DELETED a freshly-rendered good mp4 to re-render it.
  Kill it by command line, not by killing all bash (that takes out your own shell):
  ```powershell
  Get-CimInstance Win32_Process -Filter "Name='bash.exe'" |
    Where-Object { $_.CommandLine -like '*run_connect_all*' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
  ```
  Then confirm it is really dead: the log must stop growing AND `aerender` must be
  0. Process count alone is not proof.
  **The pattern matches YOUR OWN shell too.** Typing that command puts the string
  `run_connect_all` into the command line of the bash that is running it, so the
  filter selects itself and the call returns 255 having killed the shell mid-way.
  It still worked here, but only by luck. Exclude the current process
  (`Where-Object { $_.ProcessId -ne $PID -and ... }`) or match on the script's full
  path instead of a fragment you also typed.
- **Low `aerender` CPU does NOT mean a hang.** `aerender.exe` is only a launcher;
  `AfterFX.com` does the work. Judge liveness by `AfterFX.com` CPU and by the
  in-flight `.m4v` GROWING (`find 02_renders -name '*.m4v' -printf '%s '`, twice,
  10 s apart) — not by the parent's CPU and not by a quiet log.
- Killing a batch: `taskkill /F /IM xargs.exe` FIRST, then `aerender.exe`, then
  `AfterFX.com` — killing only the parent bash leaves the loop respawning.
- aerender wants ABSOLUTE -project/-output paths.
- Junction `C:\wv` → repo root exists for >260-char path headroom (recreate:
  `cmd /c mklink /J C:\wv <repo>`); long footage paths were also hardlinked to
  shorter locations (see WL_CONNECT_PLAN.md).
- AE scripting = `AfterFX.exe -r <jsx>` (run_jsx() in run_localize.py); same
  JSON-file exchange + done-file polling as macOS. ExtendScript has NO
  JSON.stringify — use the hand-rolled `J()` serializer pattern.

## Which MODE are you in? (decide this before anything else)

Every piece of work here is one of two things, and they have different ground
truths, different sources and different failure modes. The full process, both
modes, is in **`01_work/FEEDBACK_PASS_PLAYBOOK.md`** — read it before starting
any round of client feedback, on any brand.

- **Creation mode** — a family/language never delivered. Ground truth is the
  client's EN reference. `run_localize.py` REGENERATES the language aep from the
  EN master every run, applying the current `overrides.json`; the aep is an
  output, not a starting point. Only the CONFIG accumulates across runs.
- **Feedback mode** — answering Frame.io comments on something already
  delivered. Ground truth is that language's own delivered cut. The delivered
  `{LANG}_*.aep` IS the source; edit it surgically (see the hard-won rule below)
  and never re-run `build_jobs.py`/`run_localize.py` for it.

**Everything on this machine is now feedback mode.** All six languages of WL
CONNECT and WL ENABLE are delivered, so the per-language `{LANG}_*.aep` files in
`00_source/aep_sources/.../` — plus the MP4s they produced, on Frame.io as
version stacks — are the baseline to work forward from. Building from an EN
master again applies only to a genuinely new pillar (e.g. GROW).
NB `00_source/` is NOT in git, so those aeps exist ONLY on this PC.

Verification is **two gates, not one**: the numeric sweep (brightness/black
tail, expected-comp count, mtime-vs-aep) must pass, and then a human still looks
at frames. A passing gate is not a passing render — overlapping paragraphs,
clipped last lines and a headline printing through the layer beneath it have all
shipped behind a clean sweep.

## How localization works

`build_jobs.py` maps every text unit (layer or Source-Text keyframe) to its
translation via a decision tree: KEEP-list (product names, G-codes, brand marks)
→ `overrides.json` → auto-alignment against the xlsx (block/paragraph/line
windows, colon splits, KEY-BENEFITS title anchor) → PENDING report for manual
authoring. Styling is preserved as **runs of (font, size, leading, fillColor)**;
`seg` overrides express per-language bold/size emphasis as lettered segments
(letters = the layer's distinct EN styles in order of appearance — check the
audit print when authoring).

`ae_localize.jsx` applies text + runs (+ RU font map Geogrotesque→Noto Sans),
then auto-fits: box widening/word measurement, point-text re-breaking
(space↔`\r` swaps preserve run offsets), scale-down loops, banner grow
(`_banner`, slant-aware rect surgery), chip auto-fit (`_chip`), dependent-layer
reflow (`_reflow`), slide-in off-screen guard (selector-coverage aware),
animator percent-range fixes (`_anim`), and writes a fit report JSON.

### Fitting knobs (all live in `overrides.json` → `_fit`, keyed `"<comp>|L<idx>"`)

Fitting layers one at a time makes a list look broken (one paragraph smaller than
its neighbours), so:

- **`"group": "<name>"`** — after the per-layer pass every member is re-applied at
  the group's SMALLEST scale, giving one uniform size. **build_jobs now also
  auto-groups**: edited layers sharing an EN font size within a comp get an
  `auto_*` group (≈45 groups / 124 layers on WL). An explicit `group` wins.
  Thomas's standing expectation: sibling text on a frame is ONE size.
- **`allowGrowDown: N`** — how far past the EN bottom the block may grow
  (default 130). This is the single most useful knob: it is what preserves the
  designed GAPS between list items and keeps text inside a card. Set it to the
  container's REAL capacity, not 0 — measure the art. 0 forced 0.65 on a card that
  comfortably holds 2 lines; 70 (≈1 extra line) gave 0.78 and still fit.
- **`recenterY: true`** — matches the EN block's CENTRE, in BOTH directions.
  It used to shift down only, which handled a block shorter than EN but did
  nothing for a taller one — and a taller block is anchored at its top, so it
  grows entirely downward and the padding goes lopsided. Up-shift is capped by
  `maxUpShift` (70) and matte-revealed layers are skipped (moving those breaks
  the reveal and lines vanish). Pair it with `allowGrowDown`.
  **The group pass re-centres too**: uniform sizing runs AFTER the per-layer
  centring, so a member shrunk to the group size would otherwise keep its top and
  dump the slack at the bottom — quietly undoing the fix on every list it touches.
- **`matchEnHeight: true`** (job-wide for WLENABLE since 2026-08-21) — holds the
  block to the EN block's HEIGHT, shrinking to `matchEnHeightMinScale` (0.70) if
  a longer translation would otherwise take an extra line. This is Thomas's
  explicit ranking of equal padding ABOVE text size: with widening capped at the
  card edge, a long translation takes a LINE instead, grows into the gap below
  and ends up closer to the bottom edge than the top (visible on IT Co-Visits_5).
  Matched on height, not line count, because height is what the padding is made
  of and it survives the paragraph reflow. Cost is real — DE mean scale fell
  0.895 → 0.816, layers at full size 44 → 16 of 126.
- **Paragraph reflow.** Once widening is capped, a long translation wraps INSIDE
  the translator's own hard line breaks and strands words ("...un livello / di /
  conoscenza..."), which is the "not one paragraph" defect Thomas reported. Those
  breaks are LAYOUT, chosen for EN line widths — so the fitter drops the ones
  falling mid-sentence and lets AE wrap the block itself; breaks after sentence
  punctuation are KEPT so bullets do not run together. Guarded to body text:
  short text, all-caps and anything under 3 authored lines is left alone, or
  headlines like "POTENZIARE / Visite congiunte" would be merged. On IT this
  reflowed 28 layers, cut wraps 38 → 21, RAISED mean scale 0.919 → 0.938 and made
  the localize 4× faster (19 min vs 89). Disable with `"reflowOnWrap": false`.
- **`maxWidthFactor`** — caps width at N× the EN width. Applies to point text
  (default 1.18) AND, since 2026-08-18, to BOX text (scales down). Use ~1.05–1.1
  for text in fixed-size pills/chips, which do NOT grow. NB many "chips" are box
  text with a box far wider than the visible pill, so the right-edge check never
  fires — that is why the cap must be explicit.
- **Authored line breaks are load-bearing (box text).** AE wraps box text to the
  box width, so a translated line a few pixels too wide silently spills ONE WORD
  onto a line of its own — which pushes the block out of its container and makes
  one paragraph read as two. Rendered width can't reveal it (it equals the box
  width either way), so `ae_localize.jsx` measures the same text in a box too
  wide to wrap and compares heights. On a mismatch it WIDENS first
  (`lineWiden`, capped by `lineWidenFactor`, default 1.35, and by the right
  margin) and only then scales down (`lineScale`); `regrow` refuses any size
  that would re-introduce a wrap. On ES this hit 38 layers and fixed 36 of them
  with no size loss at all. Disable per layer with `"keepAuthoredLines": false`.
  **Corrected 2026-08-20** — see the container-edge rule directly below: that
  "capped by the right margin" was the COMP margin, which is not a container at
  all, and the widening it permitted is what pushed NL text out through the card.
- **The container is the EN BOX, never the comp edge (hard rule).** Thomas,
  2026-08-20: *"Text should never cross the boundaries of the box around it."*
  The fitter's only horizontal bound used to be `comp.width - sideMargin`
  (2120 px on a 2160-wide comp), so `lineWiden`/`widenWord`/`boxWidthFactor`
  happily grew a box straight out through the card art — 42 NL layers were
  widened this way, some to 1549 px, and `NL_..._PTA_1` shipped with "hou je
  kennis op peil," hanging outside its card. The cards are ART: nothing in the
  comp geometry marks their edges, but **for box text the EN box IS the wrap
  boundary the designer drew for that card**, so `ae_localize.jsx` now derives
  `containerRight`/`containerLeft` from the EN box (via `boxTextPos`, clamped to
  never be tighter than the EN ink nor wider than the comp margin — so a bad
  reading degrades to old behaviour rather than to a wrong render) and every
  widening step measures headroom from the BOX edge, not the ink edge. A box
  already at the card boundary therefore has zero headroom and cannot grow.
  New knobs: `maxRightPx`/`maxLeftPx` (explicit container override, wins over
  the derived edges), `boxEdgeTolerance` (default 4), `lineScaleFloor`
  (default 0.90) and `hardMinScale` (default 0.55).
  Two behavioural consequences, both deliberate:
  - **An extra wrapped line now beats a smaller font.** Recovering the authored
    line count is only worth `lineScaleFloor`; past that the fitter puts the
    size back and logs `wrapAccepted`. The block already passed the vertical fit
    at that point, so the extra line is cosmetic while the size is the brief.
  - **`minFontScale` is a taste floor, not a licence to overflow.** A final
    `contain:` pass shrinks past it, down to `hardMinScale`, if the block is
    still outside its container. Containment wins over every size preference.
  Audit it without rendering: each fit record now carries `newRight`, `maxRight`
  and `enRight`. `newRight <= maxRight` on every box layer is the invariant, and
  `maxRight` well above `enRight` means the EN box was read correctly (if the
  two are equal everywhere, `boxTextPos` was misread and the derivation needs
  revisiting). Then still confirm on a rendered frame.
- **`_enable`** (`"<comp>|L<idx>": true/false`) flips `layer.enabled`. **Verify
  per comp against its own EN reference**: `Button_Main menu_EN` is off in all 5
  WL outros but only 2 of the delivered EN videos actually show it — blanket-
  enabling all five put a button on 3 videos that should not have one.
- **`_reflow`** shifts dependent layers DOWN when their anchor grows. It has an
  `allowUp` flag — **do not use it**: closing an oversized gap by moving a layer
  up pushed its first line out of a matte-revealed area and the line vanished
  from the render. Matte-revealed layers must not be moved (see hard-won rules).
- `check_dup_seams.py {LANG} {FAM}` flags a phrase rendered twice across a split
  headline (the translator re-breaks lines differently from EN, so an authored
  override on one layer can repeat the raw slice on its sibling). Triage aid —
  confirm on the render; different on-screen elements sharing a phrase are false
  positives. Run it before rendering each language.

**Adding a language**: run `build_jobs.py {LANG} {FAM}` → author the PENDING
units into `overrides.json` as `"{LANG}": {...}` payloads (ES entries are the
reference pattern) → localize → render → QC pairs → iterate per-layer `_fit`
rules only if QC shows issues.

## Re-downloading client source from Dropbox (learned 2026-08-23)

The CONNECT `(Footage)` restore. All of this is non-obvious and cost real time:

- **It is 30.4 GB, not 19.** The whole package zips to **31 GB**, and a zip plus
  its own extraction does not fit on this disk. Download **per subfolder**, and
  **per file** for `Assets/Video footage` (27.2 GB of the 30.4). Small folders as
  zips are fine — extract, then delete the zip before the next one.
- **`WOC, the company behind the brand_chr2_prob4.mov` is 9.3 GB and is in the
  package TWICE** (`Video footage/` and `Video footage/Application/`), and the
  project references both paths. Download it once and **hardlink** the second
  (`New-Item -ItemType HardLink`). Saves 9.3 GB; AE resolves both.
- **A path that does not resolve exactly is served as an HTML page with HTTP 200**,
  so `curl --fail` succeeds and you get a 237 KB ".mp4" that AE treats as missing
  footage and renders as a hole. It bit on a filename containing a **non-breaking
  space** (`(RT) \u00a0vs`) that looked like two ordinary spaces. Always take the
  href from the Dropbox page itself rather than reconstructing it, and then run
  **`python 01_work/scripts/verify_footage.py`**, which checks MAGIC BYTES, not
  size — size alone cannot tell an HTML stub from a short clip.
- Dropbox folder listings are complete at ~14 entries but **lazy-load** beyond
  that; scroll before trusting a listing, and cross-check the count.
- The `...pillarReport.txt` in the package lists the ORIGINAL macOS source paths,
  **not** the collected package layout — do not map one onto the other.
- `_Export`, the EN master aep and the `_WINFIX` master were never deleted and do
  not need re-downloading. The `_WINFIX` relink map (`01_work/winfix_report.json`)
  points at `C:/wv/...`; check the `C:\wv` junction exists and that every
  `relinked[].path` resolves after a restore. Its `stillMissing` entries (the
  language-button `.ai` files and one nav-comp mp4) are non-deliverable comps.

## Fitting rules learned 2026-08-23 (CONNECT feedback pass)

- **A bound tighter than EN's own ink is not a container, it is a bug.** The
  "never tighter than where EN draws ink" clamp existed only in the BOX-text path;
  point text kept `maxRight = comp.width - sideMargin` (2120). But many layers sit
  in precomps positioned off to the right — on ES `Market Analyzer_1` the EN text
  itself measures `rightComp` **4418** on a 2160-wide comp — so the fitter chased
  an impossible bound and the final `contain:` pass crushed the layer to
  `hardMinScale`. On ES CONNECT: **23 layers, every one at 0.55, and 19 of them
  already NARROWER than EN.** Clamping both axes to EN's ink took layers at the
  floor from **53 to 2** and mean scale 0.786 → 0.840. That is Wolf's most
  repeated note ("font size needs to increase as original version") in one line.
- **Never restore EN font size on a SINGLE-line block that would end up wider
  than EN.** Wolf's rule "same number of lines ⇒ same size as EN" is right for
  paragraphs and wrong for chips: a chip's box is far wider than the pill art
  behind it, so `maxRight` never fires, and restoring EN size pushed
  "GRADO DE VISCOSIDAD" straight out through both ends of its pill on ES
  `Market Analyzer_3`. The pill was drawn for the EN word, so EN's ink width is
  the only bound visible from the text layer. Knob: `chipGrowTolPx` (default 8).
  Wolf's preferred fix is to **expand the cyan shape** instead — still TODO,
  because the pill's width is KEYFRAMED to the EN words and `chipFit` only knows
  how to apply one static delta.
- **A QC crop that clips the container cannot judge containment.** A 420 px-tall
  crop starting at y=1080 ended at y=1500 while the card art ran to ~y=1584, so
  the last line fell outside the CROP and was reported as text escaping the CARD
  in four languages. It was not. Frame the whole container, and use native
  resolution — not a scaled contact sheet — whenever the question is "does this
  cross an edge".
- **Never run `aerender` in a foreground command that can time out.** The tool
  timeout kills it mid-render and leaves a partial `.m4v` behind (delete those
  before re-queueing). Always launch renders detached / in the background.
- **The fit report cannot see a chip clipping its pill.** Twice in one session it
  reported everything within bounds while the rendered frame showed clipped text.
  The rendered-frame rule below is not a formality.
- **READ AERENDER'S LOG. Nothing in this pipeline does, and it holds the answer.**
  `ES Market Analyzer_2` came back BLACK from 15s to the end. It was called
  "intermittent Error 6662" and re-queued -- twice -- because that is the known
  failure here. It was not: three renders died at the same timestamp with file
  sizes within 1 KB of each other, and aerender had printed
  `error: Unable to Render: File Not Found ...495383_Mechanic Garage Engine Oil
  Broken Car...mp4` every time. **6662 is frame-RANDOM; a repeatable failure at a
  fixed point is something else.** Tells that should stop a re-queue: identical
  output sizes, the same failure time, and reproducing on the **untouched EN
  master** (which is the cheapest way to separate "my localize broke it" from
  "the environment is broken" -- run it before theorising).
  The render scripts pipe aerender to `/dev/null`; when a comp fails, re-run that
  one comp WITHOUT the redirect and read what AE says.
- **`verify_footage.py` now asserts every REFERENCED media file exists**, not just
  that the files present are genuine -- the same "assert what should exist" flaw
  that bit the render skip and the render verifier. It parses
  `...pillarReport.txt` and accepts Windows-sanitised names (`"` becomes `_`, as
  in `EP. 3_ "Drive Your Progress"`), which would otherwise be a permanent false
  MISSING.

## Hard-won rules (violate at your peril)

- **MOST FEEDBACK ON THIS PROJECT IS DRAWN, NOT WRITTEN — READ THE DRAWING.**
  (Thomas, 2026-08-26.) Reviewers box, circle and arrow the thing they mean and
  then write text that only makes sense next to it: *"Replace this by that"*,
  *"here as well"*, *"move this down"*. **A pass that reads only `text` is
  guessing which element was meant.** Applies to **Champion product videos as
  much as to Wolf** — the counts, per file tree:

  | tree | comments | carrying a drawing |
  |---|---|---|
  | DE / WOLF service | 158 | **158 (100 %)** |
  | NL / WOLF service | 173 | 149 |
  | DE / CH product | 127 | 67 |
  | RU / CH product | 77 | 59 |
  | IT / WOLF service | 132 | 57 |
  | ES / CH product | 54 | 36 |
  | RU / Champion service | 20 | 19 |
  | IT / CH product | 18 | **18 (100 %)** |
  | ES / WOLF service | 64 | 0 |

  - Frame.io returns the drawing on the comment as a JSON **string** of shapes in
    **normalised** frame coordinates:
    `[{"tool":"rect","color":"#F27637","x":0.204,"y":0.063,"w":0.259,"h":0.054}]`
    so `x*comp.width` / `y*comp.height` lands straight on the layer meant, in the
    same comp px the fitter and layer positions use. `attachments` can carry
    pasted reference images too.
  - `comments.py` used to store `bool(annotation)` and throw the geometry away —
    it now keeps `annotation_raw` and `attachments`. **A sweep taken before
    2026-08-26 has the flag but not the drawing; re-fetch before working a
    language from an old sweep.**
  - **`python 01_work/scripts/show_annotation.py {LANG} "{comp}" [--champion]`**
    redraws each comment's shapes onto the delivered frame at that comment's own
    timestamp, beside the current render. Run it for every commented comp before
    deciding what a layout note means; a drawn comment without its drawing is
    not triaged, it is guessed.
  - ES CONNECT is the one clean tree (0 of 64 drawn), which is why the 2026-08-26
    ES pass survived reading text alone. **Do not generalise from it** — NL and DE
    are the opposite extreme.
- **A FEEDBACK PASS EDITS THE DELIVERED `{LANG}` AEP. It never rebuilds from the
  EN master.** (Thomas, 2026-08-26, after it went wrong twice.) Once a language is
  on Frame.io, the delivered render IS the approved baseline and the `{LANG}_*.aep`
  that produced it is the ONLY legitimate source. **Do not run `build_jobs.py` or
  `run_localize.py` for that language again** — both re-derive every layer from the
  `_WINFIX` EN master through whatever the fitter looks like TODAY, which silently
  re-fits all 31 comps. Open the existing aep and change the specific layers the
  comments name, nothing else.
  - **The fitter is not a constant, so "same inputs" does not mean "same output".**
    `ae_localize.jsx` gained container-edge clamping, EN-ink clamping, paragraph
    reflow, vertical re-fit and chip guards between 2026-08-20 and 2026-08-26.
    Re-localizing ES on 08-23 to satisfy ONE note ("increase the font size")
    re-broke headlines, re-wrapped paragraphs and re-flowed bullet rows across
    comps nobody had commented on. On `API Feed_3` — a HEADER-ONLY comment — it
    re-broke the headline to "DOS FUNCIONALIDADES / API / DISPONIBLES", narrowed
    the body paragraph and left two checkmark rows **printed on top of each
    other**. Wolf caught it in the first four renders.
  - **Improving an uncommented comp is a regression, not a bonus.** The client
    approved what shipped. Anything they did not ask to change is a change they
    have to re-review, and one they can reject.
  - A note that reads like a general rule ("font size needs to increase as
    original version") still applies **only to the comp it was left on**. Rolling
    it out across a language is a new decision — it needs Thomas, not inference.
  - Corollary for the fitter itself: when a fitting bug must be fixed for a
    commented comp, scope the fix to that comp's layers via `_fit` keys. Never
    change global fitter defaults during a feedback pass.
- **Verify a fix on a RENDERED FRAME, never on the config or the fit report.**
  Twice a staged fix looked correct in `overrides.json` and did nothing in the
  render (a chip cap that only applied to point text; a `_note` key that crashed
  `build_jobs`, so a stale job was localized silently). Extract the frame and look.
- **Sample several timestamps per comp.** These are animated reveals: a missing
  headline line showed only in the `mid` frame while `late` looked perfect. Use
  `qc_frames_wl_extra.sh {LANG} {TOOL} {N} <fractions...>` for extra samples, and
  re-sample when a highlight/pill is not visible at the default time.
- **Python file reads need `encoding="utf-8"` on Windows** — the default is cp1252
  and every accented/Cyrillic string blows up (`build_jobs.py`, `run_localize.py`
  were both fixed).
- **…and so does STDOUT, which is nastier because it fails AFTER the work.**
  `python x.py > log.txt` gives stdout a cp1252 encoder, so the first `print()`
  of an accented or Cyrillic string raises `UnicodeEncodeError` — typically in a
  *summary* line, i.e. after the file has already been written, so the run looks
  like a hard failure while the output is actually fine. On 2026-08-23 this hit
  `build_translation_master_wl.py` (died on the RU longest-words panel) and
  `check_totem_headers.py` (died mid-RU report). Start every script that prints
  translated text with
  `try: sys.stdout.reconfigure(encoding="utf-8")` / `except Exception: pass` —
  now done in `build_jobs.py`, `run_localize.py`, `build_translation_master_wl.py`,
  `check_dup_seams.py`, `pending_worksheet.py`, `check_totem_headers.py`,
  `frameio/comments.py`.
- **Check for a newer client xlsx before localizing — silently superseded copy is
  invisible.** CONNECT was localized on 2026-08-19 from `*_rev.xlsx`; the client
  had shipped **`*_rev_layout.xlsx` the same evening**, re-breaking every line for
  layout plus real copy fixes (NL "Totaal park"→"Totaal wagenpark", IT
  "FORNITORE PRINCIPALE"→"FORNITORE PREMIER", colons dropped from "Details zu:").
  82 units differ. Nothing in the pipeline noticed. `build_translation_master_wl.py`
  now prefers `_rev_layout` and PRINTS which file it used per language — read that
  line. **Diff client workbooks by CONTENT keyed on (comp, EN text), never
  cell-by-cell**: a single inserted row shifts everything below and reports ~340
  false differences (the client did insert one — a new `SOURCE: KLINE` unit).
- **A re-broken deck silently invalidates hand-authored overrides.** An override
  WINS over the deck, so after the client re-worded their copy, 56 CONNECT
  override payloads would have shipped the OLD wording on top of the NEW file.
  Audit with: does the override's punctuation-normalised text still occur in the
  segment's current deck text? Normalise `’ ‘ “ ”   – —` or curly quotes
  produce false hits. Re-author overrides AFTER fitter changes, not before —
  several exist only to work around fitting bugs and stop being needed.
- Keys inside `_fit`/`_enable`/`_reflow` that start with `_` are documentation
  (`_note`); every consumer must skip them or it will try to parse them as a
  layer key.
- Every ExtendScript run through `osascript … DoScript` MUST be fully
  try/catch-wrapped and always write its output file — an uncaught exception
  opens a modal alert that silently blocks all further scripting (recovery:
  `pkill` AE, relaunch with `open -ga`).
- **An `@` inside a `//` comment is a SYNTAX ERROR in ExtendScript**, and it
  kills the whole file before a single line runs. ExtendScript treats `@` as a
  preprocessor directive even inside a comment and even with a space after the
  slashes. It cost two dispatches on 2026-08-30, both from writing a Frame.io
  timestamp as `@132` or a name as `@Julissa` in a header comment. Two things
  make it expensive: the script's own try/catch CANNOT trap a parse error, and
  the resulting modal blocks every later `AfterFX.exe -r`, so the NEXT script
  silently does nothing too. Write "frame 132", never `@132`.
  The signature is `AfterFX.exe -r` returning instantly with no output file.
  **Screenshot AE (`shot_ae_main.ps1`) before investigating anything else** —
  the alert names the line number. Clear it with `dismiss_ae_modal.ps1`.
- **A text layer's NAME follows its source text**, unless someone renamed it by
  hand. So a `matchLayerName` taken from the EN master stops matching the moment
  a `setText` lands, and a bad edit renames its own target — RU TecDoc_1's layer
  was called `The Foundation of Product Cataloguing…` before the pass and
  `ДАННЫЕ, НА ОСНОВЕ КОТОРЫХ…` after it. Match on TEXT for anything a previous
  step may have written. In a multi-step combo, pick a needle that occurs in
  BOTH the before and after text, or the DRY run reports a false NO MATCH for a
  string step 1 has not written yet.
- **Count only ENABLED layers.** `alignBullets` refused on RU and FR CONNECT
  Reco Tool_4 with "5 wheels, 4 bullets": both carry a switched-OFF fifth bullet
  row left over from the EN build. Refusing was right, but the fix is to skip
  disabled layers — they are not on screen and must never enter a pairing, a
  count or a sibling group.
- AE text uses `\r` (paragraph) and `\x03` (soft break) — normalize before
  comparing; Python side uses `\n`, JSX converts on apply.
- Reference comps/layers by **ID + index**, never by name (duplicate comp names
  exist; layer names are stale copies).
- Some layers' text lives in Source-Text **keyframes** (`|K{n}` / `|T:{norm}`
  override keys); some "text" is Illustrator **outline footage** (LC_5..9
  titles — must be rebuilt as text layers, still TODO).
- Layers revealed by alpha track mattes must NOT be moved (reveal timing is
  geometry-tuned) — compress text into the EN envelope instead.
- QC is visual and mandatory: EN|LANG pairs at settled times for every comp,
  plus a t≈0.04 first-frame sweep (slide-in tails), before declaring done.
- **A checker must assert what SHOULD exist, not grade what happens to exist.**
  `verify_renders.sh` used to glob the MP4s on disk, so an interrupted batch
  (17 of 31 rendered) reported `checked 17, failed 0` and the run declared the
  language COMPLETE while 14 comps had never been rendered. It now iterates the
  expected 31 comps and treats MISSING as a failure — the summary line reads
  `checked N of 31 expected`.
- **...and it must assert they are CURRENT, not merely present.** The same rule,
  one level deeper, and it bit on 2026-08-21: `render_enable.sh` skipped any comp
  whose mp4 merely EXISTED, and `verify_renders_enable.sh` checked only
  brightness — so 5 DE Co-Visits comps left over from an aborted PRE-RE-FIT run
  were never re-rendered and DE reported `31 of 31, failed 0` while shipping the
  exact defect the re-fit was built to remove. It was caught by accident (a QC
  frame was dated three hours before its own project), not by any check.
  Both are fixed: the render skips only files NEWER than the aep (and logs
  `RESTALE` otherwise), and the verifier treats an mp4 older than its aep as a
  **STALE** failure, reported in the summary line. **Compare mtimes against the
  `{LANG}_*.aep`, always** — brightness cannot see superseded fitting.
- **Finish by the verifier's exit code, not by one render pass.** Error 6662
  black tails are intermittent (a comp failed 4× then rendered clean), and a
  fork cascade can kill the driver mid-batch — so "the script finished" and "the
  work finished" are different claims. `finish_enable_until_clean.sh {LANG}...`
  loops verify → delete what failed → re-render only that → repeat, and stops
  only when the verifier passes. It deletes rejected files first, because a
  black-but-present mp4 is indistinguishable from a good one to a skip check.
- **`pgrep` does not exist in Git Bash.** A `while pgrep -f render_enable.sh;
  do sleep; done` guard therefore succeeds instantly and starts a SECOND render
  beside the first — three AE-family processes, which reliably produces
  failures here. Gate on
  `powershell "@(Get-Process aerender -EA SilentlyContinue).Count"` instead;
  `finish_enable_until_clean.sh` now refuses to start when that is non-zero.
- **Prove a Frame.io upload with `verify_enable.py`, not the uploader's count.**
  `upload_enable.py` reports what it SENT. Only Frame.io's own per-file
  `status == "transcoded"` proves a file arrived, and `file_size` is worthless
  as evidence — it is what we DECLARE at creation, so a half-uploaded file
  reports full size. `python 01_work/frameio/verify_enable.py [LANG...]` walks
  the real tree and exits non-zero on anything missing or stuck at `created`.
  NB the v4 API uses CURSOR pagination; `?page=N` returns HTTP 422.
- **A checker given NOTHING to check reports success.** `verify_brightness.sh`
  loops `for t in "$@"`, so `verify_brightness.sh ES` — no comp list — iterates
  zero times, sets no failure flag and prints **`ALL CLEAN` with exit 0**. It
  looks exactly like a passing sweep of all 31. The tell is the missing detail
  lines: **count the `ok` lines and assert the count**, never trust the summary.
  Same family as the glob-vs-expected bug below, one level further out: that one
  graded the wrong set, this one grades the empty set.
  Feed it the expected comps and check you got 31 back:
  ```bash
  mapfile -t ARR < 01_work/es_expected_comps.txt      # 31 lines
  bash 01_work/scripts/verify_brightness.sh ES "${ARR[@]}" > log 2>&1
  grep -c '^ok' log        # must be 31
  ```
- **Python's `print` emits CRLF on Windows, and bash arrays keep the `\r`.**
  Building a comp list with `python -c "print('\n'.join(...))"` and reading it
  into an array gives every element but the LAST a trailing `\r`, so 30 of 31
  paths do not exist and the verifier reports 30 × `MISSING` while the final one
  passes. That "only the last one works" signature means CRLF, not a broken
  path. Pipe through `tr -d '\r'`, or use `sys.stdout.write` with explicit
  `\n`.
- **Never run a checker through a pipe you then test.** `verify | tee | tail`
  returns *tail's* status, so a failing sweep printed `ALL CLEAN` on the next
  line. Redirect to a log and branch on the real exit code. (`verify | tail` →
  exit 0 while `verify` alone → exit 1.)
- **Never edit a shell script while it is running.** Bash reads a script
  incrementally by byte offset; patching `run_language.sh` mid-run shifted the
  offsets and the executing instance resumed mid-token
  (`syntax error near unexpected token 'round'`), losing its verify step. Copy
  to a new filename and patch the copy.
- Treat a job's own "success" as a claim, not proof: re-run the verifier
  yourself before reporting a language done. Two separate bugs above produced
  confident false PASSes on the same day.

## Delivery

Frame.io project "Wolf Oil - Video Localization 2026"
(`https://next.frame.io/project/9998b530-ee03-40f0-ae9b-780aadc929b1`). OAuth
Web-App credentials from Thomas (Adobe developer console project 4306364);
tooling in `01_work/frameio/`, `credentials.json` + `token.json` gitignored. The
stored refresh token means no browser step; only a full re-auth needs
`callback_server.py` + `exchange_code.py` (**Thomas does the Adobe sign-in**).

**RE-DELIVERY IS A NEW VERSION, NEVER A REPLACE.** Once a file is on Frame.io,
every later cut goes on as a new version of THAT file, so the reviewer's comments
stay attached to the version they were written on. `upload_wl.py --replace`
trashes the delivered file and destroys its whole comment thread — it is only
ever correct for a first delivery into an empty folder.

    python 01_work/frameio/upload_versions.py IT DE NL RU ES FR        # dry run
    python 01_work/frameio/upload_versions.py IT DE NL RU ES FR --go
    python 01_work/frameio/verify_versions.py IT DE NL RU ES FR        # prove it

Version stacking works on the STABLE v4 API — the docs and forum say "coming
soon" and are out of date (verified live 2026-08-27):
`POST /accounts/{acct}/folders/{id}/version_stacks` with
`{"data":{"file_ids":[old, new]}}` (minItems 2); the LAST id becomes
`head_version`. `/version_stacks/{id}/children` lists NEWEST FIRST, so read
`head_version` to confirm which cut is on top, not the child order. **A THIRD version is a MOVE, not a create** (settled 2026-08-30 after a wrong
call cost a whole push). `POST .../version_stacks` builds a stack out of >=2
loose files **that reside in that folder** - so it works for v2 and can NEVER
append: once stacked, a member's `parent_id` becomes the STACK, so re-POSTing
`[members..., new]` fails `"does not reside in the specified parent folder"` and
`[stack_id, new]` fails `"is not a file"`. The documented route is
**`PATCH /accounts/{acct}/files/{file_id}/move`** with
`{"data":{"parent_id": <version_stack_id>}}` - a version stack is a legal move
TARGET, and the moved file lands on top as the new `head_version`. 100 calls/min
per account-user, so throttle. **The verb matters: `POST .../move` is a 404**,
which is exactly why the 2026-08-30 probe concluded (wrongly, and in this file)
that no append route existed. Everything else really is absent - no
`PATCH/PUT/DELETE /version_stacks/{id}`, no `POST /version_stacks/{id}/{children,
versions,files,local_upload}`, no `parent_id` on `PATCH /files/{id}` - so `move`
is the ONLY way in. `probe_stack_append.py` re-tests all of it against a
throwaway `_zz_api_test` folder built from 3 KB dummy mp4s; never probe this on a
delivered file.
Both `upload_versions.py` and `upload_versions_enable.py` carried an append
branch that re-POSTed the membership; **both were fixed to `move` on
2026-08-30**, and neither branch had ever run before that night (the 08-27 first
delivery only ever created stacks over plain files, so only the create path was
exercised). When such a push fails, the upload half still succeeded - the new
file sits TRANSCODED as a name-duplicate beside its stack, which the reviewer
sees as a second copy of the video. `stack_orphans.py` repairs that state by
moving the loose files in, with no re-upload: it is what cleared all 46 on
2026-08-30 (`stacked 46; 0 already stacked`, then `46/46 with 3 members and
tonight's head, 0 loose files left`).
**`verify_versions.py` will still report those files as failures if they were
re-rendered but deliberately not pushed** - it compares the head against the
LOCAL MTIME, and scope here is by NAME (only edited comps), so DE shows
`20 failed` for 20 untouched-but-re-rendered files. Read that line as "local is
newer", not "the push is broken".

Asking a
STACK id for comments is HTTP 400 — comments live on the member files, so any
walker must descend into stacks (`comments.py` does since 2026-08-27; a walker
that knows only `folder`/`file` silently reports **0 comments, exit 0**).
**DELIVERED 2026-08-27: WL CONNECT 186/186 as version stacks, verified
`186 verified, 0 failed, 457 comment(s) still attached to superseded versions`.**
**DELIVERED 2026-08-29: WL ENABLE round-2, 115 files stacked, 186/186 current.**

**Review status is API-readable, and it is what scopes a feedback pass** —
`python 01_work/frameio/status.py --pillar CONNECT --json OUT [LANG...]`. It is
NOT on the file object (that `status` is the TRANSCODE state, which is what made
everyone believe it was unavailable); it is a mutable `select` field named
"Status" in `GET /accounts/{acct}/files/{id}/metadata`. **Scope by STATUS, not by
"has comments"**: a reviewer can withhold approval silently, and an APPROVED file
can still carry an unaddressed note. On a version-stacked tree `status.py` walks
every stack MEMBER, so it returns a row per VERSION — dedupe to the head before
counting, or one file reads as two.

**A failed multipart upload leaves an orphaned stub that makes the retry lie.**
Twice on 2026-08-29 a part PUT failed after the file record was created; the
half-uploaded file stayed at `status: "created"` with the SAME NAME as the
delivered file, so the next run's name lookup found the stub instead of the real
file, compared mtimes and printed `already current`. The push looked complete and
two files had silently not been stacked. Tell: `stacked N` plus a `FAILED` line,
then a re-run that skips those very files. Fix: delete the `created` stub (it has
no comments — nothing is lost), then re-run. **A name lookup over a folder must
prefer the `transcoded` entry**, and a `created` entry older than a few minutes is
garbage, not a file.

**Prove the push did not re-open approved work:**
`python 01_work/frameio/audit_push_vs_status.py` joins each stack's OLDEST member
back to a **pre-push** `status.py` sweep and prints pushed-vs-untouched × prior
status. **Run `status.py` BEFORE any push or there is no baseline.** Expect a
non-zero approved count and explain it rather than suppressing it: **a fix in a
SHARED precomp legitimately changes approved comps** (the 2026-08-29 ENABLE push
put a new version on 9 approved files — 7 because the Co-Visits fix went into
`HEADER_Co-Visits_Light/Dark_EN`, used by every Co-Visits comp; 2 were a
deliberate cross-language forced fix). Stacking destroys nothing, but each one
costs Thomas a re-approval, so report the count explicitly.

- CH: `{LANG}/CH product/{product}` (e.g. `CH_COOLANT`).
- WL: `{LANG}/WOLF service/CONNECT/{tool}` — it is **"WOLF service"**, not "Wolf
  Oil Service", and the tool folders are bare names (`API Feed`, `TecDoc`, …).
  `python 01_work/frameio/upload_wl.py ES FR NL` **DRY-RUNS by default**,
  printing reuse-vs-create per folder; add `--go` to upload. Run the dry run
  every time — it is what caught the wrong service-folder name before 93 files
  landed in a duplicate tree next to the real one.
- WL ENABLE: `{LANG}/WOLF service/ENABLE/{tool}`, same shape.
  `python 01_work/frameio/upload_enable.py ES FR NL IT DE RU` — dry run by
  default, `--go` to upload. **DELIVERED 2026-08-21: 186/186.**
- `--resume` after an interrupted upload skips only files whose Frame.io status
  is `transcoded`. **`file_size` proves nothing** — it is what we DECLARE at
  creation, so a half-uploaded file still reports the full size; anything left
  at status `created` is trashed and re-sent.
- **Always pass `--resume` when a language may already be up there.** The ES
  ENABLE tree existed from an earlier partial upload, and the dry run showed its
  tool folders as `[reuse]` — a plain `--go` would have written 31 DUPLICATE
  files beside the originals. The dry run is what makes that visible; read the
  reuse-vs-create lines before adding `--go`, every time.
- **Then prove it with `python 01_work/frameio/verify_enable.py [LANG...]`.**
  The uploader's `uploaded N file(s)` line counts what it SENT, not what
  Frame.io kept — it is a claim, like every other job's self-report here. The
  verifier walks the real tree and asserts `status == "transcoded"` per file,
  exiting non-zero on anything missing or stuck at `created`. Gotcha: the v4 API
  uses CURSOR pagination (`?cursor=`), and `?page=N` returns HTTP 422.
- **Re-uploading is not a no-op — check before repeating a push.** If no local
  render is newer than the delivered file, there is nothing to send and a blind
  re-run only risks duplicates. Compare mtimes and run the verifier first.
