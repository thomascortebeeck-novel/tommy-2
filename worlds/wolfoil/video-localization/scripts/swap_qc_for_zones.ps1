# Stop the in-flight QC pass and queue the zone rebuild in its place.
#
# The running pass is judging against the OLD English-only zones, so every
# verdict it produces will be re-judged by the --recheck at the end of
# rebuild_zones.ps1 anyway.  Leaving it running would also serialise the work:
# rebuild_zones waits for every driver started this morning, so a long QC pass
# would delay the fix that makes QC meaningful.  qc_batch writes its CSV at the
# end, so stopping it now leaves the existing ledger intact.
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Get-Process powershell -ErrorAction SilentlyContinue |
  Where-Object { $_.Id -ne $PID -and $_.StartTime -gt (Get-Date '2026-08-16 08:51') -and
                 $_.StartTime -lt (Get-Date '2026-08-16 08:55') } |
  ForEach-Object { "stopping QC driver $($_.Id)"; Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue }
Get-Process python -ErrorAction SilentlyContinue |
  Where-Object { $_.StartTime -gt (Get-Date '2026-08-16 08:51') -and
                 $_.StartTime -lt (Get-Date '2026-08-16 08:55') } |
  ForEach-Object { "stopping qc_batch $($_.Id)"; Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue }
Start-Sleep -Seconds 3

Start-Process powershell `
  -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',"$base\scripts\rebuild_zones.ps1" `
  -WindowStyle Minimized `
  -RedirectStandardOutput "$base\run-logs\rebuild_zones.out" `
  -RedirectStandardError  "$base\run-logs\rebuild_zones.err"
Start-Sleep -Seconds 20
Get-Content "$base\run-logs\rebuild_zones.out" -Tail 8
