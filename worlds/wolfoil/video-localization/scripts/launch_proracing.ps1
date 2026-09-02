$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Start-Process powershell `
  -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',"$base\scripts\finish_proracing.ps1" `
  -WindowStyle Minimized `
  -RedirectStandardOutput "$base\run-logs\finish_proracing.out" `
  -RedirectStandardError  "$base\run-logs\finish_proracing.err"
Start-Sleep -Seconds 15
Get-Content "$base\run-logs\finish_proracing.out" -Tail 6
