$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Start-Process powershell `
  -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',"$base\scripts\render_epulse_rebuilt.ps1" `
  -WindowStyle Minimized `
  -RedirectStandardOutput "$base\run-logs\epulse_rebuilt.out" `
  -RedirectStandardError  "$base\run-logs\epulse_rebuilt.err"
Start-Sleep -Seconds 30
Get-Content "$base\run-logs\epulse_rebuilt.out" -Tail 6
