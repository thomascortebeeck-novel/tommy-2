# Keep rendering until every queued Champion job is done, whatever kills it.
#
# Three different things have stopped this pipeline in two days, and none of
# them announced itself:
#   14 Aug 17:48  Modern Standby for 57 min; the whole process tree was gone
#                 when the machine came back, mid-job 16.
#   15 Aug 09:41  I killed the queue driver to stop an ungated render; the
#                 orphaned run_batch died with it and HYDRO HD stopped at 30/48.
#   any time      a render exiting non-zero and nobody watching.
#
# So this does not try to prevent the death.  It notices the silence and
# restarts, which covers all three.  --resume re-reads the state file and skips
# everything already recorded, so a restart costs at most one part-rendered job.
#
# It does NOT start anything while a render or an apply is live -- After
# Effects is single occupancy and two instances corrupt each other's projects.
$ErrorActionPreference = 'Continue'
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Set-Location $base
$env:AE_CACHE_GB_PER_MPX = '3.50'
$env:PYTHONIOENCODING    = 'utf-8'
$log = "$base\run-logs\watchdog.log"

# In render order.  Add a line here to extend the watch to a new deck.
$queues = @(
  @{ tag='oemspec'; jobs="$base\run-logs\chqueue2_20260815_104400\jobs_oemspec.json" }
  @{ tag='hydrohd'; jobs="$base\run-logs\chqueue_20260814_185936\jobs_hydrohd.json"  }
)

function Note($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'MM-dd HH:mm:ss'), $m
  $line; Add-Content -Path $log -Value $line -Encoding utf8
}
function Busy {
  $p = @(Get-CimInstance Win32_Process | Where-Object {
          $_.CommandLine -like '*run_batch*'   -or
          $_.CommandLine -like '*apply_all*'   -or
          $_.CommandLine -like '*run_ch_queue*' })
  return $p.Count -gt 0
}

Note "watchdog up, watching $($queues.Count) queue(s)"
$idle = 0
while ($true) {
  if (Busy) { $idle = 0; Start-Sleep -Seconds 300; continue }

  # Two consecutive idle checks before acting, so the gap between a queue's
  # own retry passes is not mistaken for a death.
  $idle++
  if ($idle -lt 2) { Start-Sleep -Seconds 300; continue }

  $worked = $false
  foreach ($q in $queues) {
    if (-not (Test-Path $q.jobs)) { continue }
    $out = & python -u scripts\run_batch.py --jobs $q.jobs --skip-apply --resume 2>&1
    $out | Out-File -FilePath "$base\run-logs\watchdog_$($q.tag).log" -Encoding utf8 -Append
    $ran = @($out | Select-String 'done in').Count
    if ($ran -gt 0) { Note "$($q.tag): restarted, $ran job(s) rendered"; $worked = $true }
  }
  if (-not $worked) { Note "all queues report nothing left -- watchdog exiting"; break }
  $idle = 0
}
