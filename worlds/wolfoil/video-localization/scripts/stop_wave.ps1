# Stop the 16 Aug wave and any AE it owns.
#
# Its apply ran under MIN_FIT_FACTOR = 1.00, so every project it produced is
# built on the superseded rule.  Its rebuild and its 480-job render would both
# be work at the old fit, and the re-apply regenerates the .aep anyway -- so
# stopping now costs the rebuild (~15 min) and saves ~13 h of rendering output
# nobody wants.
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
foreach ($p in @(Get-Process powershell,python -ErrorAction SilentlyContinue |
                 Where-Object { $_.Id -ne $PID -and $_.StartTime -gt (Get-Date '2026-08-16 09:40') })) {
  "stopping $($p.ProcessName) $($p.Id) (started $($p.StartTime.ToString('HH:mm:ss')))"
  Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
}
Start-Sleep -Seconds 3
foreach ($p in @(Get-Process AfterFX -ErrorAction SilentlyContinue)) {
  "stopping AfterFX $($p.Id)"
  Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
}
Start-Sleep -Seconds 8
"--- still running ---"
Get-Process powershell, python, AfterFX -ErrorAction SilentlyContinue |
  Where-Object { $_.StartTime -gt (Get-Date '2026-08-16 08:00') } |
  Select-Object ProcessName, Id | Format-Table -AutoSize
