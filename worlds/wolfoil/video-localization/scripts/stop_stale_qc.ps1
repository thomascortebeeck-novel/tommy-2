# The 08:57 QC pass is judging against the old English-only zones, so every
# verdict it produces will be thrown away by the --recheck at the end of
# rebuild_zones.ps1.  Meanwhile it competes with the E-PULSE render for disk
# and CPU.  qc_batch writes its CSV only at the end, so stopping it now leaves
# the existing ledger untouched.
foreach ($p in @(Get-Process powershell,python -ErrorAction SilentlyContinue |
                 Where-Object { $_.Id -ne $PID -and
                                $_.StartTime -gt (Get-Date '2026-08-16 08:56') -and
                                $_.StartTime -lt (Get-Date '2026-08-16 08:59') })) {
  "stopping $($p.ProcessName) $($p.Id) started $($p.StartTime.ToString('HH:mm:ss'))"
  Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
}
Start-Sleep -Seconds 2
"--- still running ---"
Get-Process powershell,python,AfterFX -ErrorAction SilentlyContinue |
  Where-Object { $_.StartTime -gt (Get-Date '2026-08-16 08:00') } |
  Select-Object ProcessName, Id, @{n = 'started'; e = { $_.StartTime.ToString('HH:mm:ss') } } |
  Format-Table -AutoSize
