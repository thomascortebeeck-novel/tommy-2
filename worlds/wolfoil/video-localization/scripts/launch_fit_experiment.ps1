$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Start-Process powershell `
  -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',"$base\scripts\fit_experiment.ps1" `
  -WindowStyle Minimized `
  -RedirectStandardOutput "$base\run-logs\fit_experiment.out" `
  -RedirectStandardError  "$base\run-logs\fit_experiment.err"
Start-Sleep -Seconds 20
Get-Content "$base\run-logs\fit_experiment.out" -Tail 8
