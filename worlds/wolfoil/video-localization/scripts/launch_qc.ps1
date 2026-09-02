$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Start-Process powershell `
  -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',"$base\scripts\run_qc_pass.ps1" `
  -WindowStyle Minimized `
  -RedirectStandardOutput "$base\run-logs\qc_pass.out" `
  -RedirectStandardError  "$base\run-logs\qc_pass.err"
Start-Sleep -Seconds 60
Get-ChildItem "$base\run-logs\qc_pass_*.log" | Sort-Object LastWriteTime -Descending |
  Select-Object -First 1 | ForEach-Object { Get-Content $_.FullName -Tail 12 }
