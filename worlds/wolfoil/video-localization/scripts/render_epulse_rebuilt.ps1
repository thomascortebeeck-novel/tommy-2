# Render the 36 E-PULSE comp-languages the outline rebuild fixed overnight.
#
# The rebuild finished at 04:57 -- rebuilt=9, failed=0, in all six languages,
# every heading landing within a third of a pixel of the master's geometry and
# the widest sitting at 1873 of 1912 px, so nothing runs off frame (R9.3).
# What was missing was permission, not work: the apply reports still carried
# the PAINTFAIL lines, so the gate dropped all 36 jobs.  clear_rebuilt_
# paintfails.py cleared exactly the (comp, language) pairs the rebuild's own
# REBUILT| lines name, and the gate now passes 36 of 36.
#
# 30 of these already exist on disk showing the ENGLISH heading -- rendered
# 14 Aug, before the rebuild.  Overwriting them is the point.
$ErrorActionPreference = 'Continue'
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Set-Location $base
$env:PYTHONIOENCODING    = 'utf-8'
$env:AE_CACHE_GB_PER_MPX = '3.50'
$dir = "$base\run-logs\epulserebuilt_" + (Get-Date -Format 'yyyyMMdd_HHmmss')
New-Item -ItemType Directory -Force -Path $dir | Out-Null
function Say($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'MM-dd HH:mm:ss'), $m
  $line; Add-Content -Path "$dir\SUMMARY.txt" -Value $line -Encoding utf8
}

while (@(Get-Process AfterFX -ErrorAction SilentlyContinue).Count -gt 0) { Start-Sleep -Seconds 30 }

$jobs = "$dir\jobs_epulse_rebuilt.json"
python scripts\make_jobs.py --projects CH_e_pulse --langs NL,FR,ES,IT,DE,RU `
  --include '^EN_CH_E-PULSE (LC COOLANT_[6789]|MULTI E-ATF FLUID_[78])$' `
  --renderable --out $jobs *> "$dir\jobs.log"
python scripts\drop_paintfail_jobs.py $jobs *>> "$dir\jobs.log"
$n = 0
if (Test-Path $jobs) { $n = @((Get-Content $jobs -Raw | ConvertFrom-Json).jobs).Count }
Say "queued $n job(s)"
if ($n -eq 0) { Say "NOTHING QUEUED -- gate still shut, stopping"; exit 1 }

# --skip-apply is mandatory, not an optimisation: apply_all would regenerate
# ae-work/CH_e_pulse_<LANG>.aep from the master and throw the rebuild away.
for ($try = 1; $try -le 3; $try++) {
  python -u scripts\run_batch.py --jobs $jobs --skip-apply --resume *>> "$dir\render.log"
  Say "render pass $try exit=$LASTEXITCODE"
  if ($LASTEXITCODE -eq 0) { break }
  Start-Sleep -Seconds 30
}
Say "E-PULSE REBUILT RENDER DONE"
python scripts\ch_gap.py *> "$dir\gap_after.txt"
Get-Content "$dir\gap_after.txt" | Select-String -Pattern '^TOTAL' | ForEach-Object { Say $_.Line }
