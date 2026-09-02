# Re-apply and re-render Champion after the 17 Aug COPY fix, then judge.
#
# WHAT CHANGED.  import_client_copy.place() paired the client's English and
# translated cells by physical LINE INDEX, and when the counts disagreed it
# joined the cell into prose and re-cut it proportionally by character length.
# The Champion English column separates items with '-' bullets and the
# translated columns separate them with blank lines, so the counts almost never
# agreed and the proportional cut ran constantly.  Its error does not stay put:
# the leftover becomes the head of the NEXT item and pushes that item's tail
# into the one after it, down the whole frame.  Thomas confirmed it on the
# rendered FR video of HYDRO HD_0.
#
# cell_items()/align_items() now pair the cells by the CLIENT's own items, so a
# word cannot cross an item boundary.  Measured by scripts/audit_deck_split.py
# on the rows it can judge unambiguously: 138 wrong of 336 -> 25 of 336.
#
# So this wave starts at the APPLY -- the .aep files on disk still carry the
# scrambled copy and every rendered mp4 is suspect until it is remade.
#
# ORDER: apply -> diff -> rebuild headings -> render -> masters -> zones -> QC.
# Nothing re-applies after the rebuild; apply_all regenerates the .aep from the
# master and would discard it.
#
#   powershell -File scripts\wave_copyfix.ps1
param(
  [string]$Langs = 'NL,FR,ES,IT,DE,RU',
  # Where "before" is measured from.  Empty = snapshot ae-work/apply as it
  # stands now, which is right for a first run and WRONG for a re-run.
  #
  # build_render_scope decides what to render by diffing the current apply
  # inputs against this snapshot.  A killed-and-restarted wave has already
  # rewritten ae-work/apply with the corrected copy, so snapshotting it again
  # compares the fix against itself: "CH_Product_Engine_oil_HD: 0 changed",
  # 14 comps queued off a stale fit list, and every other comp left carrying
  # the scrambled video it already had on disk.  Point this at a snapshot
  # taken BEFORE the copy was fixed -- the one whose apply inputs match the
  # mp4 files currently in output/batch.
  [string]$Baseline = ''
)
$ErrorActionPreference = 'Continue'
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Set-Location $base
$AE = 'C:\Program Files\Adobe\Adobe After Effects 2026\Support Files\AfterFX.exe'
$env:PYTHONIOENCODING    = 'utf-8'
$env:AE_CACHE_GB_PER_MPX = '3.50'
# $Langs and $langs are ONE VARIABLE -- PowerShell names are case-INSENSITIVE.
# Writing `$langs = $Langs.Split(',')` therefore overwrites the parameter with
# an array, and the next `--langs $Langs` interpolates it space-separated:
# make_apply then looked for a workbook called "NL FR ES IT DE RU" and every
# project-language FAILED.  The same collision once left a render step holding
# "RU" and three projects rendered Russian only for five hours.  So the CSV is
# captured first, and the array gets a name that differs by more than case.
$LANGCSV  = $Langs
$langList = $LANGCSV.Split(',')
# SMALLEST FIRST.  Wolf want finished product folders as early as possible, and
# a folder is only sendable when all six languages of it are done.  Same total
# time, much earlier first delivery.
$projects = @('CH_Product_Engine_oil_HD','CH_Product_OEM_Specific',
              'CH_Product_Pro_Racing','CH_Product_Coolant_Gear','CH_e_pulse')

$dir = "$base\run-logs\wavecopy_" + (Get-Date -Format 'yyyyMMdd_HHmmss')
New-Item -ItemType Directory -Force -Path $dir | Out-Null
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'MM-dd HH:mm:ss'), $m
  $line
  # Retry: a reader holding the file (a tail -f) makes Add-Content throw, and
  # an earlier wave lost its entire summary that way while the work ran on.
  for ($i = 0; $i -lt 5; $i++) {
    try { Add-Content -Path "$dir\SUMMARY.txt" -Value $line -Encoding utf8 -ErrorAction Stop; break }
    catch { Start-Sleep -Milliseconds 200 }
  }
}
function WaitForAe($what) {
  $n = 0
  while (@(Get-Process AfterFX -ErrorAction SilentlyContinue).Count -gt 0) {
    Start-Sleep -Seconds 30; $n++
    if ($n % 40 -eq 0) { Say "still waiting on $what ($([int]($n/2)) min)" }
  }
}
function Gap {
  $g = & python scripts\ch_gap.py 2>&1
  $hit = ($g | Select-String -Pattern '^TOTAL').Line
  if ($hit) { $hit } else { 'ch_gap produced no TOTAL' }
}

Say "=== wave_copyfix starting: $Langs (deck re-import, item-aligned) ==="
Say (Gap)
WaitForAe 'any leftover AE'

# The snapshot of what the apply inputs looked like BEFORE this wave.  Taken
# once, up front, because build_render_scope diffs each project against it to
# decide what actually needs rendering.
$oldapply = "$dir\apply_before"
if ($Baseline) {
  $src = if ([System.IO.Path]::IsPathRooted($Baseline)) { $Baseline } else { Join-Path $base $Baseline }
  Copy-Item $src $oldapply -Recurse -Force
  $probe = Get-ChildItem "$oldapply\*.txt" -ErrorAction SilentlyContinue
  Say ("baseline: $Baseline  ({0} apply input(s), newest {1})" -f $probe.Count,
       ($probe | Measure-Object LastWriteTime -Maximum).Maximum)
} else {
  Copy-Item "$base\ae-work\apply" $oldapply -Recurse -Force
  Say "baseline: ae-work/apply as it stands now (first-run behaviour)"
}
$backup = "$base\ae-work\_pre_rebuild_copy_" + (Get-Date -Format 'yyyyMMdd_HHmmss')
New-Item -ItemType Directory -Force -Path $backup | Out-Null

# ONE PROJECT AT A TIME, all the way through.  Thomas, 17 Aug: "very time
# sensitive."  Applying all 30 project-languages, then rebuilding all 30, then
# rendering, puts two global barriers in front of the first frame -- roughly
# three hours during which nothing is deliverable.  Doing apply -> rebuild ->
# render per project instead means Engine oil HD, the smallest folder, starts
# rendering after six applies and six rebuilds rather than thirty and thirty.
# The total is the same; the first complete folder arrives hours earlier, and
# a folder is the unit Wolf can actually be sent.
foreach ($proj in $projects) {

  # ---- apply this project's corrected copy ------------------------------
  $started = Get-Date
  python -u scripts\apply_all.py --projects $proj --langs $LANGCSV --force *> "$dir\apply_$proj.log"
  $applyExit = $LASTEXITCODE
  # PowerShell's *> writes UTF-16LE; a reader assuming UTF-8 finds no matching
  # lines and reports nothing changed.  Read it back through the sniffing helper.
  python scripts\report_apply_totals.py "$dir\apply_$proj.log" *> "$dir\totals_$proj.txt"
  foreach ($line in (Get-Content "$dir\totals_$proj.txt" -ErrorAction SilentlyContinue)) { Say ("    " + $line) }
  WaitForAe "the $proj apply"

  # STOP this project if its apply did not actually happen.  The first run of
  # this wave had every project-language FAIL and went straight on to rebuild
  # ("NO APPLY PROJECT" x5) and then to render, reporting "render pass 1
  # exit=0" three times in fourteen seconds.  Nothing downstream reads
  # apply_all's exit code, so an unchecked failure presents as a fast, clean,
  # entirely empty wave.
  #
  # The test is the FILE COUNT, not the exit code.  apply_all exits 1 whenever
  # it has anything for a human to review -- rows that do not occupy the EN
  # design, a layer past the frame edge -- and those are warnings about the
  # OUTPUT, not a failure to produce it.  Reading the exit code as failure
  # skipped Engine oil HD after a perfectly good apply: "6 project-languages
  # ready, 263 applied, 0 missed", every .aep rewritten, and the wave threw it
  # away.  A fresh .aep for every language is the evidence that the apply ran;
  # the warnings are carried on into the render gates, which is where the one
  # frame-clip already gets held per language.
  $fresh = 0
  foreach ($lg in $langList) {
    $aep = "$base\ae-work\${proj}_${lg}.aep"
    if ((Test-Path $aep) -and (Get-Item $aep).LastWriteTime -ge $started) { $fresh++ }
  }
  Say "$proj : apply exit=$applyExit (non-zero = review warnings), $fresh of $($langList.Count) .aep file(s) fresh"
  if ($fresh -lt $langList.Count) {
    Say "$proj : APPLY FAILED -- no fresh .aep, skipping this project entirely."
    Say "$proj : Rendering on stale .aep files would reproduce exactly the copy"
    Say "$proj : defect this wave exists to remove.  See $dir\apply_$proj.log"
    continue
  }

  # ---- rebuild this project's outlined headings -------------------------
  foreach ($lg in $langList) {
    WaitForAe "AE before $proj $lg"
    $aep = "$base\ae-work\${proj}_${lg}.aep"
    $out = "$base\ae-work\${proj}_${lg}__rebuild.aep"
    if (-not (Test-Path $aep)) { Say "$proj $lg : NO APPLY PROJECT"; continue }
    Remove-Item $out -ErrorAction SilentlyContinue
    $env:AE_REBUILD_PROJECT = $aep
    $env:AE_REBUILD_REPORT  = "$dir\rebuild_${proj}_${lg}.txt"
    $env:AE_REBUILD_LANG    = $lg
    $p = Start-Process -FilePath $AE -ArgumentList '-r', "$base\scripts\ae_rebuild_outline_headings.jsx" -PassThru
    if (-not $p.WaitForExit(1800000)) {
      Say "$proj $lg : rebuild TIMED OUT -- killing AE"
      Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
      Start-Sleep -Seconds 20
    }
    WaitForAe "$proj $lg rebuild"
    if ((Test-Path $out) -and (Get-Item $out).Length -gt 100000) {
      Copy-Item $aep "$backup\${proj}_${lg}.aep" -Force
      Move-Item $out $aep -Force
    }
    $sum = Select-String -Path "$dir\rebuild_${proj}_${lg}.txt" -Pattern '^SUMMARY' -ErrorAction SilentlyContinue
    Say ("$proj $lg : " + $(if ($sum) { $sum[0].Line.Trim() } else { 'no report' }))
  }
  # Opens the paint gate on the rebuild's own evidence, so a heading this
  # project just rebuilt is no longer held as PAINTFAIL.
  python scripts\clear_rebuilt_paintfails.py $dir --apply *>> "$dir\gateclear.log"

  # ---- what this project's apply actually changed -----------------------
  # Must run AFTER this project's apply and BEFORE its scope.
  # build_render_scope reads <wave-dir>/changed.txt, and with the per-project
  # pipeline there is no single moment when every project has been applied --
  # so the diff runs once per project, against the pre-fix baseline, and the
  # file accumulates the projects done so far.
  #
  # Losing this step when the loop was restructured is what made the wave
  # report "CH_Product_Engine_oil_HD: 0 changed" and queue 14 comps off a
  # stale fit list.  Measured against the real baseline the same project has
  # 10 changed comps, 9 or 10 in every language.  A scope of zero is not a
  # small error here: it silently leaves the scrambled video on disk.
  python scripts\diff_apply_inputs.py $oldapply --regex *> "$dir\changed.txt"
  $chg = (Get-Content "$dir\changed.txt" -ErrorAction SilentlyContinue |
          Select-String -Pattern "^$proj`t").Line
  Say ("$proj : changed.txt " + $(if ($chg) { "has this project" } else { "HAS NO LINE FOR THIS PROJECT" }))

  # ---- render this project ----------------------------------------------
  $inc = & python scripts\build_render_scope.py $dir $proj 2>"$dir\scope_$proj.txt"
  foreach ($line in (Get-Content "$dir\scope_$proj.txt" -ErrorAction SilentlyContinue)) {
    Say ("    " + $line)
  }
  if (-not $inc) { Say "$proj : nothing to render"; continue }
  WaitForAe "$proj render"
  $jobs = "$dir\jobs_$proj.json"
  python scripts\make_jobs.py --projects $proj --langs $LANGCSV --include $inc `
    --renderable --out $jobs *> "$dir\${proj}_jobs.log"
  # --no-refit: the previous wave's "already fitted, skip" scope answers a
  # different question (did the FIT RULE change this comp).  The copy changed
  # here, so that skip would drop real work.  PAINTFAIL/FRAMECLIP still gate.
  python scripts\drop_paintfail_jobs.py $jobs --no-refit *>> "$dir\${proj}_jobs.log"
  $n = 0
  if (Test-Path $jobs) { $n = @((Get-Content $jobs -Raw | ConvertFrom-Json).jobs).Count }
  $seen = @()
  if (Test-Path $jobs) {
    $seen = @((Get-Content $jobs -Raw | ConvertFrom-Json).jobs |
              ForEach-Object { $_.lang } | Sort-Object -Unique)
  }
  Say ("$proj : $n job(s) queued across " + ($seen -join ','))
  # A jobs file covering fewer languages than asked for is a failure this
  # pipeline has already shipped once, with every log line looking healthy.
  if ($n -gt 0 -and $seen.Count -lt $langList.Count) {
    Say "$proj : LANGUAGE GAP -- wanted $LANGCSV, got $($seen -join ','). Skipping."
    continue
  }
  if ($n -gt 0) {
    for ($try = 1; $try -le 3; $try++) {
      python -u scripts\run_batch.py --jobs $jobs --skip-apply --resume *>> "$dir\${proj}_render.log"
      Say "$proj render pass $try exit=$LASTEXITCODE"
      if ($LASTEXITCODE -eq 0) { break }
      Start-Sleep -Seconds 30
    }
  }
  WaitForAe "$proj render"
  Say (Gap)
}

# ---- 5: masters, zones, verdicts ----------------------------------------
python scripts\swap_en_masters.py --apply *> "$dir\masters.log"
python scripts\make_zone_configs.py *> "$dir\zonecfg.log"
foreach ($c in (Get-ChildItem "$base\run-logs\_zone_cfgs\*.txt" -ErrorAction SilentlyContinue | Sort-Object Name)) {
  $lg = $c.BaseName.Substring($c.BaseName.Length - 2)
  # EN belongs in this loop: the gate diffs each render against the ENGLISH
  # master, so pixels differ both where the translation now sits AND where the
  # English used to sit.  Measuring only the six translated positions leaves
  # the English headline outside every zone and flagged forever.
  if ($langList -notcontains $lg -and $lg -ne 'EN') { continue }
  $out = "$base\run-logs\_zones_by_lang\$lg"
  New-Item -ItemType Directory -Force -Path $out | Out-Null
  # Zones are measured from the .aep, and this wave REWRITES every .aep, so the
  # staleness skip that saved a night last time must not fire here.
  WaitForAe "AE before $($c.BaseName)"
  $env:AE_QC_CONFIG = $c.FullName
  $env:AE_QC_OUTDIR = $out
  $p = Start-Process -FilePath $AE -ArgumentList '-m','-noui','-r',"$base\scripts\ae_qc_zones.jsx" -PassThru
  if (-not $p.WaitForExit(1800000)) {
    Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue; Start-Sleep -Seconds 20
  }
  WaitForAe $c.BaseName
}
python scripts\union_zones.py --apply *> "$dir\union.log"
Say "zones unioned"

python -u scripts\qc_batch.py --recheck *> "$dir\qc.log"
Say "qc exit=$LASTEXITCODE"
python scripts\qc_summary.py *> "$dir\verdicts.txt"
foreach ($line in (Get-Content "$dir\verdicts.txt" -ErrorAction SilentlyContinue)) { Say ("    " + $line) }
python scripts\audit_deck_split.py *> "$dir\deck_audit.txt"
foreach ($line in (Get-Content "$dir\deck_audit.txt" -ErrorAction SilentlyContinue)) { Say ("    " + $line) }
Say "=== wave_copyfix done ==="
Say (Gap)
