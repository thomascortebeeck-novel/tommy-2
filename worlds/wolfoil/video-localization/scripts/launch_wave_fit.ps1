$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Start-Process powershell `
  -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',"$base\scripts\wave_fit.ps1" `
  -WindowStyle Minimized `
  -RedirectStandardOutput "$base\run-logs\wave_fit.out" `
  -RedirectStandardError  "$base\run-logs\wave_fit.err"
Start-Sleep -Seconds 25
Get-Content "$base\run-logs\wave_fit.out" -Tail 8
