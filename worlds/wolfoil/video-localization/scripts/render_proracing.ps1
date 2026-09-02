# Render Pro Racing, minus the two comps whose text cannot paint.
#
# The gate stopped this deck at 22:12 on paint-failed=12, and it was right to.
# A paint failure means the translation never reaches the screen, so the comp
# renders the ENGLISH -- the exact defect Wolf has reported twice.
#
# But the failure is contained: 12 = 2 comps x 6 languages, the same two every
# time.
#     EN_CH_PRO RACING ESTER 0W-40 MS_4
#     EN_CH_PRO RACING ESTER 10W-60 FS_4
# The other 38 comps apply clean.  drop_paintfail_jobs.py exists for exactly
# this: drop the comps that would ship English, render the rest.  That is 228
# videos delivered instead of 240 held.
#
# Also clean in this apply, worth noting: frame-clipped=0.  The R9.3 frame-edge
# defect that blocked UHPD this morning is gone from the corrected artwork too.
$ErrorActionPreference = 'Continue'
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Set-Location $base
$env:AE_CACHE_GB_PER_MPX = '3.50'
$env:PYTHONIOENCODING    = 'utf-8'
$dir = "$base\run-logs\proracing_" + (Get-Date -Format 'yyyyMMdd_HHmmss')
New-Item -ItemType Directory -Force -Path $dir | Out-Null
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m
  $line; Add-Content -Path "$dir\SUMMARY.txt" -Value $line -Encoding utf8
}

while (@(Get-Process AfterFX -ErrorAction SilentlyContinue).Count -gt 0) { Start-Sleep -Seconds 60 }

# The apply is already done and on disk -- do NOT re-apply, that would spend
# another 7 min of AE reproducing the same result.
$jobs = "$dir\jobs_proracing.json"
python scripts\make_jobs.py --projects CH_Product_Pro_Racing --langs NL,FR,ES,IT,DE,RU `
  --include 'EN_CH_PRO RACING' --renderable --out $jobs *> "$dir\jobs.log"
$before = 0
if (Test-Path $jobs) { $before = (Get-Content $jobs -Raw | ConvertFrom-Json).Count }
python scripts\drop_paintfail_jobs.py $jobs *>> "$dir\jobs.log"
$after = 0
if (Test-Path $jobs) { $after = (Get-Content $jobs -Raw | ConvertFrom-Json).Count }
Say "jobs $before -> $after after dropping paint-fails ($($before - $after) held)"

for ($try = 1; $try -le 3; $try++) {
  python -u scripts\run_batch.py --jobs $jobs --skip-apply --resume *>> "$dir\render.log"
  Say "render pass $try exit=$LASTEXITCODE"
  if ($LASTEXITCODE -eq 0) { break }
  Start-Sleep -Seconds 30
}
Say "PRO RACING DONE (2 comps x 6 langs held on paint-fail)"
