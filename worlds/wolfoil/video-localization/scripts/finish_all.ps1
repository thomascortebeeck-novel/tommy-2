# Everything still standing between 866 rendered videos and 882 delivered ones,
# in the only order that works.
#
# THE FOUR FAULTS, and why each step is here:
#
#   1. OUTLINE HEADINGS still English on 41 comp-languages.  The visible
#      heading is glyph masks, so the apply put the translation on a layer that
#      cannot reach the screen.  E-PULSE and Pro Racing are handled; COOLANT_5,
#      HYDRO HD_0, UHPD_0 and C2_C3_0 are not.  Rebuild, then re-render only
#      what the rebuild says it fixed.
#
#   2. STALE EN MASTERS.  Every master on disk was pulled 12 Aug, before
#      Julissa's corrections: UHPD_0's master still reads "5W-30 HYDRO HD /
#      MIXED HD FLEETS / DAIMLER TRUCK" while our render correctly reads
#      "5W-30 UHPD / GEMISCHTE FLEETS / DTFR".  QC judges render against
#      master, so 264 UHPD and Pro Racing videos cannot pass until the
#      reference is current.  Thomas confirmed the Dropbox export is
#      post-correction; the fetch is running separately.
#
#   3. ZONES MEASURED IN ENGLISH.  qc_generic requires the render to match the
#      master everywhere outside the text zones, and those zones came from the
#      English project.  Longer German and Russian copy wraps to another row
#      and lands outside, so the gate reads our own translation as artwork
#      damage.  Measured, not assumed: +24 px changes nothing, +120 px flips
#      EN_CH_E-PULSE LC COOLANT_0 DE from NEEDS-REVIEW to PASS.
#
#   4. 90 comp-languages have NO ZONES AT ALL -- 85 zone files for 147 comps.
#      Same fix as 3.
#
# ORDER IS LOAD-BEARING.  Headings are rebuilt before zones are measured (a
# rebuilt heading changes what is on the frame), masters are swapped before QC
# runs (otherwise it judges against superseded artwork), and QC runs last with
# --recheck so no verdict from the old zones survives into the new ledger.
# Nothing below re-applies: apply_all would regenerate the language .aep from
# the master and discard every rebuild.
$ErrorActionPreference = 'Continue'
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Set-Location $base
$AE = 'C:\Program Files\Adobe\Adobe After Effects 2026\Support Files\AfterFX.exe'
$env:PYTHONIOENCODING    = 'utf-8'
$env:AE_CACHE_GB_PER_MPX = '3.50'
$langs = @('NL','FR','ES','IT','DE','RU')
$rebuildProjects = @('CH_Product_Coolant_Gear','CH_Product_Engine_oil_HD','CH_Product_OEM_Specific')

$dir = "$base\run-logs\finishall_" + (Get-Date -Format 'yyyyMMdd_HHmmss')
New-Item -ItemType Directory -Force -Path $dir | Out-Null
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'MM-dd HH:mm:ss'), $m
  $line; Add-Content -Path "$dir\SUMMARY.txt" -Value $line -Encoding utf8
}
function WaitForAe($what) {
  $n = 0
  while (@(Get-Process AfterFX -ErrorAction SilentlyContinue).Count -gt 0) {
    Start-Sleep -Seconds 30; $n++
    if ($n % 40 -eq 0) { Say "still waiting on $what ($([int]($n/2)) min)" }
  }
}
function WaitPid($id, $what) {
  $p = Get-Process -Id $id -ErrorAction SilentlyContinue
  if (-not $p) { return }
  Say "waiting for $what (pid $id)"
  while (-not $p.HasExited) { Start-Sleep -Seconds 60; $p.Refresh() }
  Say "$what finished"
}
function Gap {
  $g = & python scripts\ch_gap.py 2>&1
  $l = ($g | Select-String -Pattern '^TOTAL').Line
  if ($l) { $l } else { 'ch_gap produced no TOTAL' }
}

Say "=== finish_all starting ==="
Say (Gap)

# ---- 0: let the two running render drivers finish ------------------------
WaitPid 22820 'the E-PULSE re-render'
WaitPid 16640 'the Pro Racing finish'
WaitForAe 'the renders'
Say (Gap)

# ---- 1: rebuild the remaining outlined headings --------------------------
Say "=== 1: outline rebuild, 3 projects x 6 languages (AE with UI) ==="
$backup = "$base\ae-work\_pre_rebuild_all_" + (Get-Date -Format 'yyyyMMdd_HHmmss')
New-Item -ItemType Directory -Force -Path $backup | Out-Null
foreach ($proj in $rebuildProjects) {
  foreach ($l in $langs) {
    WaitForAe "AE before $proj $l"
    $aep = "$base\ae-work\${proj}_${l}.aep"
    $out = "$base\ae-work\${proj}_${l}__rebuild.aep"
    if (-not (Test-Path $aep)) { Say "$proj $l : NO APPLY PROJECT -- skipped"; continue }
    Remove-Item $out -ErrorAction SilentlyContinue
    $env:AE_REBUILD_PROJECT = $aep
    $env:AE_REBUILD_REPORT  = "$dir\rebuild_${proj}_${l}.txt"
    $env:AE_REBUILD_LANG    = $l
    $p = Start-Process -FilePath $AE -ArgumentList '-r', "$base\scripts\ae_rebuild_outline_headings.jsx" -PassThru
    if (-not $p.WaitForExit(1800000)) {
      Say "$proj $l : rebuild TIMED OUT -- killing AE"
      Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
      Start-Sleep -Seconds 20
    }
    WaitForAe "$proj $l rebuild"
    if (Test-Path $out) {
      $sz = (Get-Item $out).Length
      if ($sz -lt 100000) { Say "$proj $l : __rebuild.aep only $sz bytes -- NOT swapping" }
      else {
        Copy-Item $aep "$backup\${proj}_${l}.aep" -Force
        Move-Item $out $aep -Force
      }
    }
    $sum = Select-String -Path "$dir\rebuild_${proj}_${l}.txt" -Pattern '^SUMMARY' -ErrorAction SilentlyContinue
    Say ("$proj $l : " + $(if ($sum) { $sum[0].Line.Trim() } else { 'no report' }))
  }
}

# ---- 2: open the gate only for what the rebuild says it rebuilt ----------
Say "=== 2: clearing the paint gate ==="
python scripts\clear_rebuilt_paintfails.py $dir --apply *> "$dir\gateclear.log"
foreach ($line in (Get-Content "$dir\gateclear.log" | Select-String -Pattern 'cleared=|total:')) {
  Say ("    " + $line.Line.Trim())
}

# ---- 3: re-render exactly the comps the rebuild fixed -------------------
foreach ($proj in $rebuildProjects) {
  $inc = & python scripts\rebuilt_include.py $dir $proj 2>$null
  if ($LASTEXITCODE -ne 0 -or -not $inc) {
    Say "3: $proj -- rebuild fixed nothing, not rendering"
    continue
  }
  WaitForAe "$proj render"
  $jobs = "$dir\jobs_$proj.json"
  python scripts\make_jobs.py --projects $proj --langs ($langs -join ',') `
    --include $inc --renderable --out $jobs *> "$dir\${proj}_jobs.log"
  python scripts\drop_paintfail_jobs.py $jobs *>> "$dir\${proj}_jobs.log"
  $n = 0
  if (Test-Path $jobs) { $n = @((Get-Content $jobs -Raw | ConvertFrom-Json).jobs).Count }
  Say "3: $proj -- $n job(s) after the gate"
  if ($n -gt 0) {
    for ($try = 1; $try -le 3; $try++) {
      python -u scripts\run_batch.py --jobs $jobs --skip-apply --resume *>> "$dir\${proj}_render.log"
      Say "3: $proj render pass $try exit=$LASTEXITCODE"
      if ($LASTEXITCODE -eq 0) { break }
      Start-Sleep -Seconds 30
    }
  }
  WaitForAe "$proj render"
}
Say (Gap)

# ---- 4: swap in the post-correction EN masters --------------------------
Say "=== 4: EN masters ==="
$n = 0
while ($n -lt 60) {
  if (Test-Path "$base\run-logs\en_masters_refetch.log") {
    if (Select-String -Path "$base\run-logs\en_masters_refetch.log" -Pattern 'fetch exit=' -Quiet) { break }
  }
  Start-Sleep -Seconds 60; $n++
}
$have = @(Get-ChildItem "$base\packages\EN-masters-16aug" -Recurse -Filter '*.mp4' -ErrorAction SilentlyContinue).Count
Say "fetched set holds $have mp4"
if ($have -gt 100) {
  python scripts\swap_en_masters.py --apply *> "$dir\masters.log"
  foreach ($line in (Get-Content "$dir\masters.log" | Select-String -Pattern '^old set|^CHANGED|^NEW |^ONLY IN|^replaced|^identical')) {
    Say ("    " + $line.Line.Trim())
  }
} else {
  Say "SKIPPING the swap -- only $have mp4 fetched, the download did not finish"
}

# ---- 5: re-derive the zones per language, then union --------------------
Say "=== 5: zones ==="
python scripts\make_zone_configs.py *> "$dir\zonecfg.log"
$cfgs = Get-ChildItem "$base\run-logs\_zone_cfgs\*.txt" | Sort-Object Name
Say "$($cfgs.Count) zone config(s)"
foreach ($c in $cfgs) {
  $stem = $c.BaseName
  $l = $stem.Substring($stem.Length - 2)
  if ($langs -notcontains $l) { continue }
  $out = "$base\run-logs\_zones_by_lang\$l"
  New-Item -ItemType Directory -Force -Path $out | Out-Null
  WaitForAe "AE before $stem"
  $env:AE_QC_CONFIG = $c.FullName
  $env:AE_QC_OUTDIR = $out
  $t0 = Get-Date
  $p = Start-Process -FilePath $AE -ArgumentList '-m','-noui','-r',"$base\scripts\ae_qc_zones.jsx" -PassThru
  if (-not $p.WaitForExit(1800000)) {
    Say "$stem TIMED OUT -- killing AE"
    Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 20
  }
  WaitForAe "$stem"
  Say ("{0,-34} {1,4:n0}s  {2} file(s) in {3}" -f $stem, ((Get-Date) - $t0).TotalSeconds,
       @(Get-ChildItem $out -Filter '*.json' -ErrorAction SilentlyContinue).Count, $l)
}
python scripts\union_zones.py --apply *> "$dir\union.log"
foreach ($line in (Get-Content "$dir\union.log" | Select-String -Pattern 'gained zones|newly created')) {
  Say ("    " + $line.Line.Trim())
}

# ---- 6: re-judge everything -------------------------------------------
Say "=== 6: QC --recheck ==="
python -u scripts\qc_batch.py --recheck *> "$dir\qc.log"
Say "qc exit=$LASTEXITCODE"
foreach ($line in (Get-Content "$dir\qc.log" | Select-String -Pattern 'qc_batch:')) {
  Say ("    " + $line.Line.Trim())
}
python scripts\qc_summary.py *> "$dir\verdicts.txt"
foreach ($line in (Get-Content "$dir\verdicts.txt")) { Say ("    " + $line) }

Say "=== finish_all done ==="
Say (Gap)
