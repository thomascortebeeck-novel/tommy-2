# Kill the round-2 render chain and every AE process it spawned.
# Order matters (CLAUDE.md): xargs first, then aerender, then AfterFX.com --
# killing only the parent leaves the loop respawning.
# The bash filter EXCLUDES this shell's own tree: typing the script name puts
# that string into the command line of the process doing the killing.
$me = $PID
$pat = 'render_rest_lowmem|render_r2_rest|rerender_wl_lowmem|render_pass2'

Get-CimInstance Win32_Process -Filter "Name = 'bash.exe'" |
  Where-Object { $_.ProcessId -ne $me -and $_.CommandLine -match $pat } |
  ForEach-Object { Write-Host ("kill bash " + $_.ProcessId); Stop-Process -Id $_.ProcessId -Force -EA SilentlyContinue }

foreach ($n in @('xargs', 'aerender', 'AfterFX.com', 'AfterFX')) {
  Get-Process -Name $n -EA SilentlyContinue | ForEach-Object {
    Write-Host ("kill " + $n + " " + $_.Id); Stop-Process -Id $_.Id -Force -EA SilentlyContinue
  }
}

Start-Sleep -Seconds 4
foreach ($n in @('bash', 'xargs', 'aerender', 'AfterFX.com', 'AfterFX')) {
  Write-Host ($n + "=" + @(Get-Process -Name $n -EA SilentlyContinue).Count)
}
