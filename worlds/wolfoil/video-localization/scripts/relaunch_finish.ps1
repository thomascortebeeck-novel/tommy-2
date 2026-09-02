# Stop the waiting finish_champion driver and start the corrected one.
# Safe to do while it sits in phase 0: it has done no work yet, and the Pro
# Racing render it waits on is a separate process it never touched.
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Get-Process powershell -ErrorAction SilentlyContinue |
  Where-Object { $_.Id -ne $PID -and $_.StartTime -gt (Get-Date '2026-08-16 00:12') } |
  ForEach-Object { "stopping $($_.Id)"; Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue }
Start-Sleep -Seconds 3
Start-Process powershell `
  -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',"$base\scripts\finish_champion.ps1" `
  -WindowStyle Minimized `
  -RedirectStandardOutput "$base\run-logs\finish_champion.out" `
  -RedirectStandardError  "$base\run-logs\finish_champion.err"
Start-Sleep -Seconds 25
Get-Content "$base\run-logs\finish_champion.out" -Tail 10
