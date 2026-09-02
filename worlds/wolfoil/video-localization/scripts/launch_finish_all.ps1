# Replace the narrower rebuild_zones driver with finish_all, which does the
# heading rebuilds and the master swap as well -- in the order that makes each
# step meaningful.  rebuild_zones is only waiting at this point, so nothing is
# lost by stopping it, and leaving both running would put two drivers in a race
# for the single After Effects session.
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
foreach ($p in @(Get-Process powershell -ErrorAction SilentlyContinue |
                 Where-Object { $_.Id -ne $PID -and
                                $_.StartTime -gt (Get-Date '2026-08-16 09:27') -and
                                $_.StartTime -lt (Get-Date '2026-08-16 09:29') })) {
  "stopping rebuild_zones driver $($p.Id)"
  Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
}
Start-Sleep -Seconds 3
Start-Process powershell `
  -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',"$base\scripts\finish_all.ps1" `
  -WindowStyle Minimized `
  -RedirectStandardOutput "$base\run-logs\finish_all.out" `
  -RedirectStandardError  "$base\run-logs\finish_all.err"
Start-Sleep -Seconds 20
Get-Content "$base\run-logs\finish_all.out" -Tail 10
