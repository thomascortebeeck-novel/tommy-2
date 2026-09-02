# Keep the copy-fix wave running unattended overnight.
#
# Thomas, 17 Aug 03:10: "Make sure the job keeps on running tonight."  The set
# is ~500 renders, roughly twenty hours, and nobody is watching it.  Two things
# end a wave silently: the PowerShell host goes away (a reboot, a killed
# console, an unhandled terminating error), and After Effects hangs on a job so
# WaitForAe blocks forever while the log stays perfectly healthy.
#
# This polls every five minutes and does exactly two things:
#
#   RESTART   no wave_copyfix process, and the newest wave SUMMARY has no
#             "done" line -> relaunch it, detached, with the same baseline.
#             wave_copyfix re-applies from the start, but run_batch --resume
#             and the fit narrowing both skip comps that already have an mp4,
#             so a restart costs the apply/rebuild minutes, not the renders.
#
#   UNHANG    we are demonstrably inside a render (<proj>_render.log is the
#             newest file in the wave directory), and neither it nor any mp4
#             has moved for 75 minutes -> kill AfterFX.  A job takes 2.5
#             minutes; 75 is not slowness, it is a hang.  run_batch retries
#             three times, and nothing writes an .aep during a render, so the
#             kill cannot corrupt a project file.
#
# It deliberately will NOT kill AE during an apply, a rebuild, or the closing
# zones pass -- those legitimately go quiet, and AE is saving .aep files.  The
# render-log test is what tells those apart.
#
#   powershell -File scripts\watchdog_wave.ps1 -Baseline run-logs\wavecopy_...\apply_before
param(
  [string]$Baseline = 'run-logs\wavecopy_20260817_013333\apply_before',
  [int]$MaxRestarts = 6,
  [int]$StallMinutes = 75
)
$ErrorActionPreference = 'Continue'
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Set-Location $base
$log = "$base\run-logs\watchdog.log"
# $Baseline and $baseline would be ONE variable; every name here differs by
# more than case, which is the only reliable fix in PowerShell.
$restartCount = 0

function Note($m) {
  $line = "[{0}] {1}" -f (Get-Date -Format 'MM-dd HH:mm:ss'), $m
  $line
  for ($i = 0; $i -lt 5; $i++) {
    try { Add-Content -Path $log -Value $line -Encoding utf8 -ErrorAction Stop; break }
    catch { Start-Sleep -Milliseconds 200 }
  }
}

function WaveProc {
  # '-File ...wave_copyfix.ps1', not merely the name somewhere in the command
  # line: a `powershell -Command "... 'wave_copyfix' ..."` probe contains the
  # string too and counts itself as a running wave.  Harmless in a probe,
  # fatal here -- the inverse mistake would let a dead wave look alive all
  # night, which is the one failure this script exists to prevent.
  @(Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like '*-File*wave_copyfix.ps1*' -and
                   $_.CommandLine -notlike '*watchdog_wave*' })
}

function NewestWaveDir {
  Get-ChildItem "$base\run-logs\wavecopy_*" -Directory -ErrorAction SilentlyContinue |
    Sort-Object Name | Select-Object -Last 1
}

# The wave writes SUMMARY.txt through Add-Content -Encoding utf8, but any file
# this script reads may have come from PowerShell's `*>`, which is UTF-16LE.
# Reading that as UTF-8 finds no matching line and the watchdog would conclude
# a finished wave is still running -- or a running one is finished.
function ReadAny($path) {
  if (-not (Test-Path $path)) { return '' }
  try { $bytes = [System.IO.File]::ReadAllBytes($path) } catch { return '' }
  if ($bytes.Length -gt 1 -and $bytes[1] -eq 0) {
    return [System.Text.Encoding]::Unicode.GetString($bytes)
  }
  return [System.Text.Encoding]::UTF8.GetString($bytes)
}

function NewestMp4Age {
  $f = Get-ChildItem "$base\output\batch" -Recurse -Filter *.mp4 -ErrorAction SilentlyContinue |
       Sort-Object LastWriteTime | Select-Object -Last 1
  if (-not $f) { return 9999 }
  return ((Get-Date) - $f.LastWriteTime).TotalMinutes
}

Note "=== watchdog started (baseline $Baseline, poll 5 min, stall $StallMinutes min) ==="

while ($true) {
  Start-Sleep -Seconds 300
  $dir = NewestWaveDir
  if (-not $dir) { Note 'no wave directory yet'; continue }
  $summary = ReadAny "$($dir.FullName)\SUMMARY.txt"

  if ($summary -match 'wave_copyfix done') {
    Note "wave finished normally ($($dir.Name)) -- watchdog exiting"
    break
  }

  $procs = WaveProc
  if ($procs.Count -eq 0) {
    if ($restartCount -ge $MaxRestarts) {
      Note "wave is DOWN and the restart budget ($MaxRestarts) is spent -- stopping. Needs a human."
      break
    }
    $restartCount++
    Note "wave process GONE and no done line in $($dir.Name) -- restart $restartCount of $MaxRestarts"
    Start-Process -FilePath 'powershell.exe' `
      -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File',
                    "$base\scripts\wave_copyfix.ps1",'-Baseline',$Baseline `
      -WindowStyle Hidden
    Start-Sleep -Seconds 120     # let it claim its own wave directory
    continue
  }

  # ---- hang detection, render phase only ---------------------------------
  $newest = Get-ChildItem $dir.FullName -File -ErrorAction SilentlyContinue |
            Sort-Object LastWriteTime | Select-Object -Last 1
  if (-not $newest) { continue }
  $quiet = ((Get-Date) - $newest.LastWriteTime).TotalMinutes
  if ($newest.Name -notlike '*_render.log') {
    if ($quiet -gt $StallMinutes) {
      Note ("quiet {0:N0} min but the newest file is {1} -- apply/rebuild/zones, not a render. Leaving AE alone." -f $quiet, $newest.Name)
    }
    continue
  }
  $mp4Quiet = NewestMp4Age
  if ($quiet -gt $StallMinutes -and $mp4Quiet -gt $StallMinutes) {
    $ae = @(Get-Process AfterFX -ErrorAction SilentlyContinue)
    Note ("HUNG: {0} quiet {1:N0} min, newest mp4 {2:N0} min, {3} AE process(es) -- killing AE so run_batch retries" -f $newest.Name, $quiet, $mp4Quiet, $ae.Count)
    $ae | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 60
  }
}
Note '=== watchdog stopped ==='
