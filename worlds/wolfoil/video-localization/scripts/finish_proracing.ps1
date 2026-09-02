# The last 12 Champion videos: PRO RACING MS_4 and FS_4, all six languages.
#
# WHAT WAS BLOCKING THEM.  Both deliverables embed one title precomp (id 9814)
# whose heading "SUSTAINABLE RACING OIL" is outline art -- glyph masks with no
# live text layer anywhere in the project.  The apply bound the translation to
# a layer that cannot reach the screen (PAINTFAIL), and the rebuild refused all
# six languages with "no bound copy" rather than re-lettering the English.
#
# WHAT CHANGED.  seed_proracing_heading.py lifted the client's own translation
# out of the apply input into the rebuild's copy sidecar -- DUURZAME RACE-OLIE,
# HUILE DE COMPETITION DURABLE, ACEITE DE COMPETICION SOSTENIBLE, OLIO DA GARA
# SOSTENIBILE, NACHHALTIGES RENNOEL and the Russian -- identical for both
# products in every language, so the shared precomp has no conflict to refuse.
#
# ORDER.  rebuild (AE WITH UI) -> clear the gate from the rebuild's own
# REBUILT| evidence -> render with --skip-apply.  No apply runs: apply_all
# would regenerate the language .aep from the master and discard the rebuild.
$ErrorActionPreference = 'Continue'
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Set-Location $base
$AE = 'C:\Program Files\Adobe\Adobe After Effects 2026\Support Files\AfterFX.exe'
$env:PYTHONIOENCODING    = 'utf-8'
$env:AE_CACHE_GB_PER_MPX = '3.50'
$langs = @('NL','FR','ES','IT','DE','RU')
$proj  = 'CH_Product_Pro_Racing'

$dir = "$base\run-logs\finishpr_" + (Get-Date -Format 'yyyyMMdd_HHmmss')
New-Item -ItemType Directory -Force -Path $dir | Out-Null
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'MM-dd HH:mm:ss'), $m
  $line; Add-Content -Path "$dir\SUMMARY.txt" -Value $line -Encoding utf8
}
function WaitForAe($what) {
  $n = 0
  while (@(Get-Process AfterFX -ErrorAction SilentlyContinue).Count -gt 0) {
    Start-Sleep -Seconds 30; $n++
    if ($n % 30 -eq 0) { Say "still waiting on $what ($([int]($n/2)) min)" }
  }
}

Say "=== finish_proracing starting ==="
# The E-PULSE re-render owns AE until it is done.  Waiting on its driver, not
# just on AfterFX: run_batch spawns a fresh AE per job, so AfterFX is
# legitimately absent for seconds at a time between jobs.
$ep = Get-Process powershell -ErrorAction SilentlyContinue |
      Where-Object { $_.Id -ne $PID -and $_.StartTime -gt (Get-Date '2026-08-16 08:47') -and
                     $_.StartTime -lt (Get-Date '2026-08-16 08:49') }
foreach ($p in $ep) {
  Say "waiting for the E-PULSE render (pid $($p.Id))"
  while (-not $p.HasExited) { Start-Sleep -Seconds 60; $p.Refresh() }
}
WaitForAe 'the E-PULSE render'
Say "AE is free"

# ---- rebuild -------------------------------------------------------------
$backup = "$base\ae-work\_pre_rebuild_pr_" + (Get-Date -Format 'yyyyMMdd_HHmmss')
New-Item -ItemType Directory -Force -Path $backup | Out-Null
foreach ($l in $langs) {
  WaitForAe "AE before the $l rebuild"
  $aep = "$base\ae-work\${proj}_${l}.aep"
  $out = "$base\ae-work\${proj}_${l}__rebuild.aep"
  if (-not (Test-Path $aep)) { Say "$l : NO APPLY PROJECT -- skipped"; continue }
  Remove-Item $out -ErrorAction SilentlyContinue
  $env:AE_REBUILD_PROJECT = $aep
  $env:AE_REBUILD_REPORT  = "$dir\rebuild_${proj}_${l}.txt"
  $env:AE_REBUILD_LANG    = $l
  Say "$l : rebuild starting (AE with UI)"
  $pr = Start-Process -FilePath $AE -ArgumentList '-r', "$base\scripts\ae_rebuild_outline_headings.jsx" -PassThru
  if (-not $pr.WaitForExit(1800000)) {
    Say "$l : rebuild TIMED OUT at 30 min -- killing AE"
    Stop-Process -Id $pr.Id -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 20
  }
  WaitForAe "the $l rebuild to release AE"
  if (Test-Path $out) {
    $sz = (Get-Item $out).Length
    if ($sz -lt 100000) {
      Say "$l : __rebuild.aep is only $sz bytes -- NOT swapping"
    } else {
      Copy-Item $aep "$backup\${proj}_${l}.aep" -Force
      Move-Item $out $aep -Force
      Say ("$l : swapped in ({0} MB)" -f [math]::Round($sz/1MB,1))
    }
  } else { Say "$l : NO __rebuild.aep produced" }
  $rp = "$dir\rebuild_${proj}_${l}.txt"
  if (Test-Path $rp) {
    foreach ($line in (Select-String -Path $rp -Pattern '^(REBUILT|REBUILD-SKIP|SUMMARY)' |
                       Select-Object -First 10)) { Say ("    " + $line.Line.Trim()) }
  }
}

# ---- open the gate, but only for what the rebuild says it rebuilt --------
Say "=== clearing the paint gate from REBUILT| evidence ==="
python scripts\clear_rebuilt_paintfails.py $dir --apply *> "$dir\gateclear.log"
foreach ($line in (Get-Content "$dir\gateclear.log" | Select-String -Pattern 'cleared=|total:')) {
  Say ("    " + $line.Line.Trim())
}

# ---- render --------------------------------------------------------------
WaitForAe 'the render'
$jobs = "$dir\jobs_pr4.json"
python scripts\make_jobs.py --projects $proj --langs ($langs -join ',') `
  --include '^EN_CH_PRO RACING ESTER (0W-40 MS|10W-60 FS)_4$' `
  --renderable --out $jobs *> "$dir\jobs.log"
python scripts\drop_paintfail_jobs.py $jobs *>> "$dir\jobs.log"
$n = 0
if (Test-Path $jobs) { $n = @((Get-Content $jobs -Raw | ConvertFrom-Json).jobs).Count }
Say "queued $n job(s) after the gate"
if ($n -eq 0) {
  Say "NOTHING QUEUED -- the rebuild did not clear these two comps; see rebuild_*.txt"
} else {
  for ($try = 1; $try -le 3; $try++) {
    python -u scripts\run_batch.py --jobs $jobs --skip-apply --resume *>> "$dir\render.log"
    Say "render pass $try exit=$LASTEXITCODE"
    if ($LASTEXITCODE -eq 0) { break }
    Start-Sleep -Seconds 30
  }
}
WaitForAe 'the render'
Say "=== finish_proracing done ==="
python scripts\ch_gap.py *> "$dir\gap_after.txt"
foreach ($line in (Get-Content "$dir\gap_after.txt" | Select-String -Pattern '^TOTAL')) { Say $line.Line }
