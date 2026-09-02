# OEM SPECIFIC -- the last unblocked Champion product deck.
#
# WHY THIS EXISTS RATHER THAN A RERUN OF run_ch_queue.ps1: that script counted
# the apply's PROBLEM lines and rendered anyway.  On 15 Aug the HYDRO HD apply
# ended with "7 PROBLEM(S) -- do not render until these are answered", one of
# them a layer past the comp frame edge marked BLOCKING under R9.3, and the
# queue rendered straight through it.  Counting a stop sign is not obeying it.
#
# The gate below is the fix: a BLOCKING / FRAMEWARN / paint-failed line in the
# apply log stops that scope's render entirely.  Soft findings (row mismatch,
# overflow, shrink) are reported and allowed through -- those are quality
# regressions to re-render later, not text that is invisible on screen.
#
# AE_CACHE_GB_PER_MPX 2.90 -> 3.50: COOLANT_18 logged a real cache of 10.6 GB
# against a 9.5 GB reserve, twice.  The reserve is the disk-full guard.
$ErrorActionPreference = 'Continue'
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Set-Location $base
$env:AE_CACHE_GB_PER_MPX = '3.50'
$env:PYTHONIOENCODING    = 'utf-8'
$langs = 'NL,FR,ES,IT,DE,RU'
$stamp = Get-Date -Format 'yyyyMMdd_HHmmss'
$dir   = "$base\run-logs\chqueue2_$stamp"
New-Item -ItemType Directory -Force -Path $dir | Out-Null
$summary = "$dir\SUMMARY.txt"
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  $line; Add-Content -Path $summary -Value $line -Encoding utf8
}

# Single occupancy: HYDRO HD is still rendering as this launches.
while (@(Get-CimInstance Win32_Process |
         Where-Object { $_.CommandLine -like '*run_batch*' }).Count -gt 0) {
  Start-Sleep -Seconds 120
}
Say "AE free -- starting OEM SPECIFIC"

$tag  = 'oemspec'
$proj = 'CH_Product_OEM_Specific'
$inc  = 'EN_CH_OEM SPECIFIC'

Say "=== $tag : apply ==="
python scripts\apply_all.py --projects $proj --langs $langs --force `
  *> "$dir\${tag}_apply.log"
Say "$tag apply exit=$LASTEXITCODE"

# ---- the gate -------------------------------------------------------------
$log   = "$dir\${tag}_apply.log"
$block = @(Select-String -Path $log -Pattern 'BLOCKING|FRAMEWARN|paint-failed=[1-9]' -ErrorAction SilentlyContinue)
$soft  = @(Select-String -Path $log -Pattern 'do not occupy the EN design' -ErrorAction SilentlyContinue)
if ($soft.Count) { Say "$tag SOFT: $($soft.Count) row-mismatch line(s) -- will render, re-render after the fit fix" }
if ($block.Count) {
  Say "$tag BLOCKED: $($block.Count) blocking line(s) -- NOT rendering"
  foreach ($b in $block | Select-Object -First 4) { Say ("   " + $b.Line.Trim()) }
  Say "STOPPED. Fix the blocking layers, then rerun this script."
  exit 1
}
Say "$tag gate clear"

$jobs = "$dir\jobs_$tag.json"
python scripts\make_jobs.py --projects $proj --langs $langs `
  --include $inc --renderable --out $jobs *> "$dir\${tag}_jobs.log"
python scripts\drop_paintfail_jobs.py $jobs *>> "$dir\${tag}_jobs.log"
$n = 0
if (Test-Path $jobs) { $n = (Get-Content $jobs -Raw | ConvertFrom-Json).Count }
Say "=== $tag : render $n jobs ==="

for ($try = 1; $try -le 3; $try++) {
  python -u scripts\run_batch.py --jobs $jobs --skip-apply --resume `
    *>> "$dir\${tag}_render.log"
  Say "$tag render pass $try exit=$LASTEXITCODE"
  if ($LASTEXITCODE -eq 0) { break }
  Start-Sleep -Seconds 30
}
Say "$tag DONE -- UHPD + Pro Racing still need the re-inventory"
