# Stop today's earlier drivers and start the 16 Aug wave.
#
# The E-PULSE and Pro Racing renders are producing files from copy the client
# has since revised, and the outline rebuilds behind them are about to be
# discarded by the re-apply anyway -- so finishing them would cost an hour and
# then be redone.  finish_all is superseded by wave_16aug, which does everything
# it did plus the import and apply that now have to come first.
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
foreach ($p in @(Get-Process powershell,python -ErrorAction SilentlyContinue |
                 Where-Object { $_.Id -ne $PID -and $_.StartTime -gt (Get-Date '2026-08-16 08:45') })) {
  "stopping $($p.ProcessName) $($p.Id) (started $($p.StartTime.ToString('HH:mm:ss')))"
  Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
}
Start-Sleep -Seconds 3
foreach ($p in @(Get-Process AfterFX -ErrorAction SilentlyContinue)) {
  "stopping AfterFX $($p.Id)"
  Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
}
Start-Sleep -Seconds 10

Start-Process powershell `
  -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',"$base\scripts\wave_16aug.ps1" `
  -WindowStyle Minimized `
  -RedirectStandardOutput "$base\run-logs\wave16.out" `
  -RedirectStandardError  "$base\run-logs\wave16.err"
Start-Sleep -Seconds 30
Get-Content "$base\run-logs\wave16.out" -Tail 12
