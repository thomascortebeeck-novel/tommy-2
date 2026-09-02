$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Start-Process powershell `
  -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',"$base\scripts\refetch_en_masters.ps1" `
  -WindowStyle Minimized `
  -RedirectStandardOutput "$base\run-logs\refetch.out" `
  -RedirectStandardError  "$base\run-logs\refetch.err"
Start-Sleep -Seconds 25
Get-Content "$base\run-logs\en_masters_refetch.log" -Tail 6
