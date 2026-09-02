# Close out Champion: rebuild the outlined headings, then render everything the
# rebuild makes shippable.  Stops only when scripts/ch_gap.py reports 0 missing.
#
# THE TARGET IS THE TRACKER, NOT A GLOB.  CH_VIDEO_TRACKER.csv names 147
# deliverable EN comps; x 6 languages = 882 videos.  Counting output/batch/*.mp4
# gives 921 and is confidently wrong -- it mixes in Wolf files and _title
# sub-comps nobody delivers.  ch_gap.py is the only counter this script trusts,
# and it re-runs after every phase.
#
# WHAT IS ACTUALLY LEFT.  Two numbers, and the second is the one that matters:
#
#   30 comp-languages have no file at all
#      PRO RACING FS_15, FS_16   already inside the 198-job queue running now
#      PRO RACING MS_4, FS_4     OUTLINEART
#      E-PULSE LC COOLANT_7      OUTLINEART (its 14 Aug "0 of 335 frames"
#                                failure was a missing-artwork era problem;
#                                make_jobs now calls it renderable)
#
#   30 comp-languages HAVE a file that shows the ENGLISH heading
#      E-PULSE LC COOLANT_6/8/9 + MULTI E-ATF FLUID_7/8, rendered 14 Aug,
#      before the rebuild.  A file that renders English is not a generated
#      video, it is the defect Wolf reported.  Counting it as done is how a
#      deck ships broken.
#
# So the real unit of work is the live PAINTFAIL list, not the missing list:
#   CH_e_pulse            6 comps x 6 langs = 36
#   CH_Product_Pro_Racing 2 comps x 6 langs = 12
#
# ORDER IS LOAD-BEARING.  apply_all regenerates ae-work/<project>_<LANG>.aep
# from the master, which throws away any rebuild done before it.  So: rebuild
# AFTER the last apply, and render with --skip-apply.  No apply runs below.
#
# AE IS SINGLE-OCCUPANCY, and the rebuild MUST RUN WITH UI --
# executeCommand("Create Masks from Text") is a no-op under -noui and takes the
# session down with it.  Every phase waits for AfterFX to be gone, and phase 1
# waits for the render DRIVER too: swapping a .aep out from under a running
# render would corrupt the files we are trying to finish.
$ErrorActionPreference = 'Continue'
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Set-Location $base
$AE = 'C:\Program Files\Adobe\Adobe After Effects 2026\Support Files\AfterFX.exe'
$env:PYTHONIOENCODING    = 'utf-8'
$env:AE_CACHE_GB_PER_MPX = '3.50'
$langs = @('NL','FR','ES','IT','DE','RU')
$projects = @(
  @{ name='CH_e_pulse';            include='^EN_CH_E-PULSE (LC COOLANT_[6789]|MULTI E-ATF FLUID_[78])$' }
  @{ name='CH_Product_Pro_Racing'; include='^EN_CH_PRO RACING ESTER (0W-40 MS|10W-60 FS)_4$' }
)

$dir = "$base\run-logs\finishch_" + (Get-Date -Format 'yyyyMMdd_HHmmss')
New-Item -ItemType Directory -Force -Path $dir | Out-Null
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'MM-dd HH:mm:ss'), $m
  $line; Add-Content -Path "$dir\SUMMARY.txt" -Value $line -Encoding utf8
}
function AeAlive { @(Get-Process AfterFX -ErrorAction SilentlyContinue).Count -gt 0 }
function WaitForAe($what) {
  $n = 0
  while (AeAlive) { Start-Sleep -Seconds 60; $n++; if ($n % 15 -eq 0) { Say "still waiting on $what ($n min)" } }
}
function Gap {
  $g = & python scripts\ch_gap.py 2>&1
  $line = ($g | Select-String -Pattern '^TOTAL').Line
  if ($line) { $line } else { 'GAP: ch_gap.py produced no TOTAL line' }
}
function PaintFails($proj) {
  $t = 0
  foreach ($l in $langs) {
    $f = "$base\ae-work\apply\${proj}_${l}_report.txt"
    if (Test-Path $f) { $t += @(Select-String -Path $f -Pattern '^PAINTFAIL\|').Count }
  }
  $t
}

Say "=== finish_champion starting ==="
Say (Gap)
foreach ($p in $projects) { Say ("paint-fails now: {0} = {1}" -f $p.name, (PaintFails $p.name)) }

# ---- phase 0: let the running Pro Racing queue finish --------------------
# Waiting on the DRIVER, not just AfterFX: run_batch spawns a fresh AE per job,
# so between jobs AfterFX is legitimately absent for a few seconds.  Checking
# the wrong process is how HYDRO HD got declared finished at 30 of 48.
$driver = Get-Process -Id 18896 -ErrorAction SilentlyContinue
if ($driver) {
  Say "phase 0: waiting for the running Pro Racing render (pid $($driver.Id))"
  while (-not $driver.HasExited) { Start-Sleep -Seconds 60; $driver.Refresh() }
  Say "phase 0: Pro Racing queue driver exited"
} else {
  Say "phase 0: no Pro Racing driver running"
}
WaitForAe 'the Pro Racing render'
Say "phase 0 done"
Say (Gap)

# ---- phase 1: rebuild the outlined headings -----------------------------
Say "=== phase 1: outline rebuild, 2 projects x 6 languages ==="
$backup = "$base\ae-work\_pre_rebuild_" + (Get-Date -Format 'yyyyMMdd_HHmmss')
New-Item -ItemType Directory -Force -Path $backup | Out-Null
foreach ($p in $projects) {
  $proj = $p.name
  foreach ($l in $langs) {
    WaitForAe "AE before $proj $l"
    $aep = "$base\ae-work\${proj}_${l}.aep"
    $out = "$base\ae-work\${proj}_${l}__rebuild.aep"
    if (-not (Test-Path $aep)) { Say "$proj $l : NO APPLY PROJECT -- skipped"; continue }
    Remove-Item $out -ErrorAction SilentlyContinue

    $before = @(Select-String -Path "$base\ae-work\apply\${proj}_${l}_report.txt" `
                  -Pattern '^PAINTFAIL\|' -ErrorAction SilentlyContinue).Count
    $env:AE_REBUILD_PROJECT = $aep
    $env:AE_REBUILD_REPORT  = "$dir\rebuild_${proj}_${l}.txt"
    $env:AE_REBUILD_LANG    = $l
    Say "$proj $l : rebuild starting (AE with UI), $before paint-fail(s) to clear"
    $pr = Start-Process -FilePath $AE -ArgumentList '-r', "$base\scripts\ae_rebuild_outline_headings.jsx" -PassThru
    # 30 min is many times the E-PULSE rebuild's measured cost.  Past that it is
    # sitting on a dialog, and a hung AE blocks every later phase, so it gets
    # killed rather than waited on.
    if (-not $pr.WaitForExit(1800000)) {
      Say "$proj $l : rebuild TIMED OUT at 30 min -- killing AE"
      Stop-Process -Id $pr.Id -Force -ErrorAction SilentlyContinue
      Start-Sleep -Seconds 20
    }
    WaitForAe "$proj $l rebuild to release AE"

    if (Test-Path $out) {
      $sz = (Get-Item $out).Length
      if ($sz -lt 100000) {
        Say "$proj $l : __rebuild.aep is only $sz bytes -- NOT swapping"
      } else {
        Copy-Item $aep "$backup\${proj}_${l}.aep" -Force
        Move-Item $out $aep -Force
        $after = @(Select-String -Path "$base\ae-work\apply\${proj}_${l}_report.txt" `
                     -Pattern '^PAINTFAIL\|' -ErrorAction SilentlyContinue).Count
        Say ("$proj $l : swapped in ({0} MB), paint-fails {1} -> {2}" -f `
             [math]::Round($sz/1MB,1), $before, $after)
      }
    } else {
      Say "$proj $l : NO __rebuild.aep produced -- see rebuild_${proj}_${l}.txt"
    }
    $rp = "$dir\rebuild_${proj}_${l}.txt"
    if (Test-Path $rp) {
      foreach ($line in (Select-String -Path $rp -Pattern 'outline-art comps|cleared|refus|SKIP|! ' |
                         Select-Object -First 6)) { Say ("    " + $line.Line.Trim()) }
    }
  }
}
foreach ($p in $projects) { Say ("paint-fails after rebuild: {0} = {1}" -f $p.name, (PaintFails $p.name)) }

# ---- phase 2: render everything the rebuild made shippable --------------
# drop_paintfail_jobs runs HERE, after the rebuild, and it is the real gate:
# the rebuild rewrites the apply reports it reads, so whatever it fixed passes
# and whatever it could not fix is still held back rather than shipped English.
foreach ($p in $projects) {
  $proj = $p.name
  Say "=== phase 2: render $proj ==="
  WaitForAe "$proj render"
  $jobs = "$dir\jobs_$proj.json"
  python scripts\make_jobs.py --projects $proj --langs ($langs -join ',') `
    --include $p.include --renderable --out $jobs *> "$dir\${proj}_jobs.log"
  python scripts\drop_paintfail_jobs.py $jobs *>> "$dir\${proj}_jobs.log"
  $n = 0
  # the jobs file is an OBJECT with a .jobs array -- .Count on the object is 3
  if (Test-Path $jobs) { $n = @((Get-Content $jobs -Raw | ConvertFrom-Json).jobs).Count }
  Say "$proj : $n job(s) queued after the paint-fail gate"
  foreach ($line in (Select-String -Path "$dir\${proj}_jobs.log" -Pattern 'paintfail filter|blocked' |
                     Select-Object -First 3)) { Say ("    " + $line.Line.Trim()) }
  if ($n -eq 0) { Say "$proj : NOTHING QUEUED -- the rebuild did not clear the gate"; continue }
  for ($try = 1; $try -le 3; $try++) {
    python -u scripts\run_batch.py --jobs $jobs --skip-apply --resume *>> "$dir\${proj}_render.log"
    Say "$proj render pass $try exit=$LASTEXITCODE"
    if ($LASTEXITCODE -eq 0) { break }
    Start-Sleep -Seconds 30
  }
  WaitForAe "$proj render"
  Say (Gap)
}

Say "=== finish_champion done ==="
Say (Gap)
python scripts\ch_gap.py *> "$dir\final_gap.txt"
