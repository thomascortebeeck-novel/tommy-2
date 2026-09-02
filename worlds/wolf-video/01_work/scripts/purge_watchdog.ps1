# purge_watchdog.ps1 -- keep %LOCALAPPDATA%\Temp\Adobe from filling the disk.
#
# A PowerShell rewrite of purge_watchdog.sh, launched DETACHED via Start-Process
# so it does not share a lifetime with the bash session that started it. The
# bash version kept dying silently on 2026-08-21: it went quiet after one purge
# and Adobe temp grew to 24.6 GB unnoticed, taking free space to 10.8 GB - deep
# into the zone where renders fail, and not far off the zero-disk fork cascade
# that killed a whole batch the day before.
#
# It logs EVERY poll decision, not just purges, so silence in the log now means
# "the watchdog is dead" rather than "nothing needed doing" - the ambiguity that
# hid the failure.
param(
  [double]$TempLimitGB = 1.0,
  [int]$FreeFloorMB    = 20000,
  [string]$LogPath     = "$PSScriptRoot\..\purge_watchdog.ps.log"
)
$adobe = "$env:LOCALAPPDATA\Temp\Adobe"
function Log($m) { "[{0}] {1}" -f (Get-Date -Format HH:mm:ss), $m | Out-File -Append -FilePath $LogPath -Encoding utf8 }
Log ("watchdog up (temp>{0}GB or free<{1}MB) pid {2}" -f $TempLimitGB, $FreeFloorMB, $PID)
$tick = 0
while ($true) {
  try {
    $free = [math]::Round((Get-PSDrive C).Free / 1MB)
    $gb = 0.0
    if (Test-Path $adobe) {
      $s = (Get-ChildItem $adobe -Recurse -File -EA SilentlyContinue | Measure-Object Length -Sum).Sum
      if ($s) { $gb = [math]::Round($s / 1GB, 2) }
    }
    if ($free -lt $FreeFloorMB -or $gb -gt $TempLimitGB) {
      Log ("purging: adobe temp {0}GB, free {1}MB" -f $gb, $free)
      Get-ChildItem $adobe -Recurse -File -EA SilentlyContinue | Remove-Item -Force -EA SilentlyContinue
      $free2 = [math]::Round((Get-PSDrive C).Free / 1MB)
      Log ("purged: free {0}MB -> {1}MB" -f $free, $free2)
    } elseif ($tick % 30 -eq 0) {
      Log ("ok: adobe temp {0}GB, free {1}MB" -f $gb, $free)   # heartbeat ~5 min
    }
  } catch { Log ("ERROR: " + $_.Exception.Message) }
  $tick++
  Start-Sleep -Seconds 10
}
