# Re-apply and re-render Champion under the NEW fit rule, then judge everything.
#
# WHAT CHANGED (16 Aug, Wolf via Thomas).  R6 used to forbid shrinking: a
# translation that did not fit was a copy question, not something to scale away.
# They have seen the output -- 552 of 870 comp-languages render wider than their
# English master -- and the decision is now: shrink to fit, as LITTLE as
# possible, never to "super small" type.
#
# The search already worked that way.  ae_apply_workbook.jsx descends from 1.00
# in steps of 0.04 and takes the FIRST factor that fits, so it lands on the
# largest size that works and does nothing at all to a layer that already fits.
# MIN_FIT_FACTOR = 1.00 only stopped it taking a step.  It is now 0.40, and the
# per-layer floor is clamped by abs_floor (MIN_RUN_PX = 45) so no run is ever
# set smaller than the smallest type the client's own master uses.  Measured on
# CH_Product_OEM_Specific NL, the floors went from a flat 1.00/0.80 to 0.40,
# 0.45, 0.57, 0.64, 0.74 -- one per layer, according to how small its type
# already is.
#
# The decks are already ingested (16 Aug drop), so this starts at the apply.
# ORDER: apply -> rebuild headings -> open the paint gate on the rebuild's own
# evidence -> render -> masters -> zones -> QC.  Nothing re-applies after the
# rebuild; apply_all would regenerate the .aep and discard it.
$ErrorActionPreference = 'Continue'
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Set-Location $base
$AE = 'C:\Program Files\Adobe\Adobe After Effects 2026\Support Files\AfterFX.exe'
$env:PYTHONIOENCODING    = 'utf-8'
$env:AE_CACHE_GB_PER_MPX = '3.50'
$langs = @('NL','FR','ES','IT','DE','RU')
# NOT $L.  PowerShell variable names are case-INSENSITIVE, so $L and the $l of
# `foreach ($l in $langs)` are one variable.  The rebuild loop ran to the end of
# the list and left it holding "RU", so the render step called make_jobs with
# --langs RU and queued 37 comps x 1 language.  Nothing errored; the log even
# said "37 comps x 1 languages" and three projects rendered Russian only.
$LANGCSV = $langs -join ','
$projects = @('CH_e_pulse','CH_Product_Pro_Racing','CH_Product_Coolant_Gear',
              'CH_Product_Engine_oil_HD','CH_Product_OEM_Specific')

$dir = "$base\run-logs\wavefit_" + (Get-Date -Format 'yyyyMMdd_HHmmss')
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
function Gap {
  $g = & python scripts\ch_gap.py 2>&1
  $l = ($g | Select-String -Pattern '^TOTAL').Line
  if ($l) { $l } else { 'ch_gap produced no TOTAL' }
}

Say "=== wave_fit starting (MIN_FIT_FACTOR 1.00 -> 0.40, clamped by MIN_RUN_PX 45) ==="
Say (Gap)
WaitForAe 'any leftover AE'

# ---- 1: apply under the new rule ----------------------------------------
$oldapply = "$dir\apply_before"
Copy-Item "$base\ae-work\apply" $oldapply -Recurse -Force
python -u scripts\apply_all.py --projects ($projects -join ',') --langs $LANGCSV --force *> "$dir\apply.log"
Say "apply exit=$LASTEXITCODE"
# UTF-8: PowerShell's *> writes UTF-16, and a later reader that assumes UTF-8
# sees no matching lines and silently reports nothing changed.  Read it back
# through the same sniffing helper the scope builder uses.
python scripts\report_apply_totals.py "$dir\apply.log" *> "$dir\totals.txt"
foreach ($line in (Get-Content "$dir\totals.txt")) { Say ("    " + $line) }
WaitForAe 'the apply'

# ---- 2: what changed, so the render scope is exact ----------------------
python scripts\diff_apply_inputs.py $oldapply --regex *> "$dir\changed.txt"

# ---- 3: rebuild the outlined headings -----------------------------------
$backup = "$base\ae-work\_pre_rebuild_fit_" + (Get-Date -Format 'yyyyMMdd_HHmmss')
New-Item -ItemType Directory -Force -Path $backup | Out-Null
foreach ($proj in $projects) {
  foreach ($lg in $langs) {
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
}
python scripts\clear_rebuilt_paintfails.py $dir --apply *> "$dir\gateclear.log"
foreach ($line in (Get-Content "$dir\gateclear.log" | Select-String -Pattern 'total:')) {
  Say ("    " + $line.Line.Trim())
}

# ---- 4: render ----------------------------------------------------------
foreach ($proj in $projects) {
  $inc = & python scripts\build_render_scope.py $dir $proj 2>"$dir\scope_$proj.txt"
  foreach ($line in (Get-Content "$dir\scope_$proj.txt" -ErrorAction SilentlyContinue)) {
    Say ("    " + $line)
  }
  if ($LASTEXITCODE -ne 0 -or -not $inc) { Say "$proj : nothing to render"; continue }
  WaitForAe "$proj render"
  $jobs = "$dir\jobs_$proj.json"
  python scripts\make_jobs.py --projects $proj --langs $LANGCSV --include $inc `
    --renderable --out $jobs *> "$dir\${proj}_jobs.log"
  python scripts\drop_paintfail_jobs.py $jobs *>> "$dir\${proj}_jobs.log"
  $n = 0
  if (Test-Path $jobs) { $n = @((Get-Content $jobs -Raw | ConvertFrom-Json).jobs).Count }
  Say "$proj : $n job(s) queued"
  # A jobs file that covers fewer languages than asked for is the failure this
  # wave already shipped once: three projects rendered Russian only and every
  # log line looked healthy.  Counting languages is the check that would have
  # caught it in the first minute instead of the fifth hour.
  if (Test-Path $jobs) {
    $seen = @((Get-Content $jobs -Raw | ConvertFrom-Json).jobs |
              ForEach-Object { $_.lang } | Sort-Object -Unique)
    if ($seen.Count -lt $langs.Count) {
      Say ("$proj : LANGUAGE GAP -- jobs cover " + ($seen -join ',') +
           " but $LANGCSV was requested.  NOT rendering a partial set.")
      continue
    }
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

# ---- 5: masters, zones, verdicts ---------------------------------------
python scripts\swap_en_masters.py --apply *> "$dir\masters.log"
foreach ($line in (Get-Content "$dir\masters.log" | Select-String -Pattern '^replaced')) {
  Say ("    " + $line.Line.Trim())
}
python scripts\make_zone_configs.py *> "$dir\zonecfg.log"
foreach ($c in (Get-ChildItem "$base\run-logs\_zone_cfgs\*.txt" | Sort-Object Name)) {
  $lg = $c.BaseName.Substring($c.BaseName.Length - 2)
  if ($langs -notcontains $lg) { continue }
  $out = "$base\run-logs\_zones_by_lang\$lg"
  New-Item -ItemType Directory -Force -Path $out | Out-Null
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
foreach ($line in (Get-Content "$dir\verdicts.txt")) { Say ("    " + $line) }
Say "=== wave_fit done ==="
Say (Gap)
