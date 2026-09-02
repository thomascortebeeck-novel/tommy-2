# The 18 HYDRO HD jobs that did not survive the driver stop.
#
# On 15 Aug I killed run_ch_queue.ps1 to stop OEM SPECIFIC rendering ungated,
# checked three seconds later that the run_batch child was still alive, and
# reported that HYDRO HD would finish.  It did not -- the orphan died shortly
# after and the deck stopped at 30 of 48, cleanly on a comp boundary (5 of 8
# comps complete in all six languages).  A liveness check three seconds after
# a kill proves nothing about a process whose parent has gone.
#
# --resume skips the 30 already recorded, so this renders only the remaining 18.
#
# Waits on the queue2 DRIVER, not just on run_batch: queue2 retries its render
# up to three times, and between passes there is no run_batch process at all.
# Waiting on run_batch alone would start this run inside that gap and put two
# After Effects instances on the same project.
$ErrorActionPreference = 'Continue'
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Set-Location $base
$env:AE_CACHE_GB_PER_MPX = '3.50'
$env:PYTHONIOENCODING    = 'utf-8'
$jobs = "$base\run-logs\chqueue_20260814_185936\jobs_hydrohd.json"
$out  = "$base\run-logs\hydrohd_finish.log"

while ($true) {
  $drv = @(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*run_ch_queue2*' }).Count
  $rb  = @(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*run_batch*' }).Count
  if ($drv -eq 0 -and $rb -eq 0) { break }
  Start-Sleep -Seconds 120
}
"[{0}] OEM SPECIFIC finished -- rendering the last 18 HYDRO HD jobs" -f (Get-Date -Format 'HH:mm:ss') |
  Out-File -FilePath $out -Encoding utf8 -Append

for ($try = 1; $try -le 3; $try++) {
  python -u scripts\run_batch.py --jobs $jobs --skip-apply --resume *>> $out
  if ($LASTEXITCODE -eq 0) { break }
  Start-Sleep -Seconds 30
}
"[{0}] HYDRO HD complete" -f (Get-Date -Format 'HH:mm:ss') |
  Out-File -FilePath $out -Encoding utf8 -Append
