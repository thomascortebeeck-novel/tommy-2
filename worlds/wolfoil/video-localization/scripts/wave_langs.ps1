# Render the languages wave_fit missed, then judge everything.
#
# wave_fit re-applied and rebuilt all 30 project-languages correctly, then
# rendered ONE of them: $L and the $l of `foreach ($l in $langs)` are the same
# variable in PowerShell, so the rebuild loop left the language list holding
# "RU" and make_jobs queued 37 comps x 1 language.  The apply and the rebuild
# are good; only the render is short.
#
# So this starts at the render.  It must NOT re-apply: apply_all regenerates
# ae-work/<project>_<LANG>.aep from the master and discards every outline
# rebuild, which is why run_batch is called with --skip-apply.
#
#   powershell -File scripts\wave_langs.ps1 -Langs NL,FR,ES,IT,DE -Scope run-logs\wavefit_20260816_151705
#
# -Scope points at the wave whose apply_before snapshot defines the refit set,
# so the comps rendered here are exactly the comps rendered for RU.
param(
  [string]$Langs = 'NL,FR,ES,IT,DE',
  [string]$Scope = 'run-logs\wavefit_20260816_151705'
)
$ErrorActionPreference = 'Continue'
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Set-Location $base
$AE = 'C:\Program Files\Adobe\Adobe After Effects 2026\Support Files\AfterFX.exe'
$env:PYTHONIOENCODING    = 'utf-8'
$env:AE_CACHE_GB_PER_MPX = '3.50'
$langList = $Langs.Split(',')
$allLangs = @('NL','FR','ES','IT','DE','RU')
# SMALLEST FIRST (17 Aug).  Wolf wants finished product folders today, and a
# folder is only sendable when all five languages of it are done.  Rendering
# e_pulse first (165 jobs) means nothing is deliverable for seven hours;
# starting with Engine_oil_HD (64) puts a complete folder in their hands in
# under three.  Same total time, much earlier first delivery.
$projects = @('CH_Product_Engine_oil_HD','CH_Product_OEM_Specific',
              'CH_Product_Pro_Racing','CH_Product_Coolant_Gear','CH_e_pulse')
$scopeDir = if ([System.IO.Path]::IsPathRooted($Scope)) { $Scope } else { Join-Path $base $Scope }

$dir = "$base\run-logs\wavelangs_" + (Get-Date -Format 'yyyyMMdd_HHmmss')
New-Item -ItemType Directory -Force -Path $dir | Out-Null
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'MM-dd HH:mm:ss'), $m
  $line
  # Retry: a reader holding the file (a tail -f) makes Add-Content throw, and
  # the last run lost its whole summary that way while the work ran on.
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
function WaitForDriver($scriptName) {
  # AE is single-occupancy, but run_batch spawns a FRESH AfterFX per job, so
  # AfterFX is legitimately absent for a few seconds between jobs.  Waiting on
  # AfterFX would let this wave start inside one of those gaps and put two
  # drivers on one After Effects.  Wait on the driver process instead.
  $n = 0
  while ($true) {
    # -ne $PID: a process whose command line merely MENTIONS the script matches
    # too, and this one would match itself forever if it ever did.
    $busy = @(Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" |
              Where-Object { $_.CommandLine -like "*$scriptName*" -and
                             $_.ProcessId -ne $PID })
    if ($busy.Count -eq 0) { break }
    Start-Sleep -Seconds 60; $n++
    if ($n % 15 -eq 0) { Say "waiting for $scriptName to finish ($n min)" }
  }
  WaitForAe 'the previous wave to release AE'
}

Say "=== wave_langs starting: $Langs  (scope from $Scope) ==="
Say (Gap)
WaitForDriver 'wave_fit.ps1'
Say "previous wave clear -- starting render"

# ---- render --------------------------------------------------------------
foreach ($proj in $projects) {
  $inc = & python scripts\build_render_scope.py $scopeDir $proj 2>"$dir\scope_$proj.txt"
  foreach ($line in (Get-Content "$dir\scope_$proj.txt" -ErrorAction SilentlyContinue)) {
    Say ("    " + $line)
  }
  if (-not $inc) { Say "$proj : nothing to render"; continue }
  WaitForAe "$proj render"
  $jobs = "$dir\jobs_$proj.json"
  python scripts\make_jobs.py --projects $proj --langs $Langs --include $inc `
    --renderable --out $jobs *> "$dir\${proj}_jobs.log"
  python scripts\drop_paintfail_jobs.py $jobs *>> "$dir\${proj}_jobs.log"
  $n = 0
  if (Test-Path $jobs) { $n = @((Get-Content $jobs -Raw | ConvertFrom-Json).jobs).Count }
  $seen = @()
  if (Test-Path $jobs) {
    $seen = @((Get-Content $jobs -Raw | ConvertFrom-Json).jobs |
              ForEach-Object { $_.lang } | Sort-Object -Unique)
  }
  Say ("$proj : $n job(s) queued across " + ($seen -join ','))
  if ($seen.Count -lt $langList.Count) {
    Say "$proj : LANGUAGE GAP -- wanted $Langs, got $($seen -join ',').  Skipping."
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

# ---- masters, zones, verdicts -------------------------------------------
python scripts\swap_en_masters.py --apply *> "$dir\masters.log"
python scripts\make_zone_configs.py *> "$dir\zonecfg.log"
foreach ($c in (Get-ChildItem "$base\run-logs\_zone_cfgs\*.txt" | Sort-Object Name)) {
  $lg = $c.BaseName.Substring($c.BaseName.Length - 2)
  # EN belongs in this loop.  The gate diffs each render against the ENGLISH
  # master, so pixels differ both where the translation now sits AND where the
  # English used to sit.  Measuring only the six translated positions leaves
  # the English headline outside every zone and flagged forever -- which is
  # what "differs outside the text zones" was reporting on videos that are
  # correct.  It was excluded because $allLangs is the RENDER language list.
  if ($allLangs -notcontains $lg -and $lg -ne 'EN') { continue }
  $out = "$base\run-logs\_zones_by_lang\$lg"
  New-Item -ItemType Directory -Force -Path $out | Out-Null

  # Zones are measured from the .aep, NOT from the render, and no .aep changes
  # after the rebuild -- this wave deliberately skips the apply.  So if the
  # previous wave already measured this project-language AFTER its .aep was
  # last written, measuring it again produces identical files for another
  # 15-20 minutes of After Effects.  Across 30 configs that is most of a night
  # spent reproducing what is already on disk.
  $proj = $c.BaseName.Substring(0, $c.BaseName.Length - 3)
  $aep  = "$base\ae-work\${proj}_${lg}.aep"
  if (Test-Path $aep) {
    $aepTime = (Get-Item $aep).LastWriteTime
    $zoneNew = (Get-ChildItem "$out\*.json" -ErrorAction SilentlyContinue |
                Measure-Object LastWriteTime -Maximum).Maximum
    if ($zoneNew -and $zoneNew -gt $aepTime) {
      Say "zones $proj $lg : current (measured $($zoneNew.ToString('HH:mm')) after apply $($aepTime.ToString('HH:mm'))) -- skipping"
      continue
    }
  }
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
python scripts\copy_rewrite_list.py *> "$dir\rewrite.txt"
foreach ($line in (Get-Content "$dir\rewrite.txt")) { Say ("    " + $line) }
Say "=== wave_langs done ==="
Say (Gap)
