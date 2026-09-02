# Resume the COOLANT render after the 14 Aug sleep kill.
#
# The batch died inside job 16: the laptop entered Modern Standby for 57 min
# during job 15 and the whole process tree was gone when it came back.  Nothing
# is wrong with the render itself -- --resume re-reads the state file and skips
# every job already marked done, so this picks up where it stopped.
#
# Launched DETACHED on purpose: the previous run was a child of the agent
# session, and anything that takes the session down takes the render with it.
#
# Start-Process -RedirectStandardOutput, NOT Tee-Object: PowerShell 5.1 writes
# UTF-16 and the log is UTF-8, so teeing produces a file where every progress
# command reads NUL between the characters.  -Redirect hands python's own bytes
# straight to the file.
#
# AE_CACHE_GB_PER_MPX raised 2.53 -> 2.90 because job 15 logged a real cache of
# 8.6 GB against an 8.3 GB reserve.  The reserve is the disk-full guard, so an
# under-estimate is the one that bites.
$ErrorActionPreference = 'Stop'
$base = 'C:\Users\ThomasCortebeeck\wolfoil\video-localization'
Set-Location $base
$env:AE_CACHE_GB_PER_MPX = '2.90'
$env:PYTHONIOENCODING    = 'utf-8'

Start-Process -FilePath 'python' `
  -ArgumentList '-u', 'scripts\run_batch.py',
                '--jobs', 'run-logs\jobs_coolant_only.json',
                '--skip-apply', '--resume' `
  -WorkingDirectory $base `
  -RedirectStandardOutput "$base\run-logs\coolant_resume.log" `
  -RedirectStandardError  "$base\run-logs\coolant_resume.err" `
  -WindowStyle Hidden
