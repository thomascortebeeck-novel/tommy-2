#!/usr/bin/env bash
# ae_start.sh [TRIES] -- bring After Effects up and PROVE it is really up.
#
# READ THIS BEFORE DEBUGGING AN "AE WON'T LAUNCH" PROBLEM AGAIN.
#
# For most of 2026-08-20 this looked like AE wedging before it could create a
# window: ~2 s CPU, 19 threads, zero windows, "Responding" true, forever. RAM,
# disk, network, the Adobe service stack, prefs, cache, MC Prefs and the launch
# method were all investigated and "ruled out". None of that was the problem.
#
# AE was sitting on a modal **"Crash Repair Options"** dialog the whole time -
# the one offering Start in Safe Mode / Reset Preferences / Manage Plugins /
# Continue. That dialog has an EMPTY MainWindowTitle, so the health check used
# everywhere here (MainWindowTitle -ne '') reported "no window" and every layer
# above concluded "wedged". A screenshot settled in seconds what process
# inspection could not settle in hours.
#
# WHY IT KEEPS COMING BACK: AE offers crash repair when the previous session
# ended abnormally - and this pipeline force-kills AE routinely (stopping a
# batch, clearing a hung localize, render_all_enable.sh shutting the GUI). So a
# force-kill essentially GUARANTEES the dialog on the next launch. Prefer a
# clean quit; when you must force-kill, expect this.
#
# So this script now distinguishes the two states instead of conflating them:
#   * process, no windows at all      -> genuinely still starting, or wedged
#   * process, a window with no title -> a modal is blocking startup
# and it tries to dismiss the modal by activating it and pressing Return
# ("Continue" is the default button). If that fails it says so plainly, because
# the remaining fix is a human (or computer-use) clicking Continue - NOT another
# hour spent on prefs.
#
# NEVER answer that dialog with "Reset Preferences": the custom output-module
# template `H.264 - Match Render Settings - 15 Mbps` lives in those prefs, and
# every render recipe here depends on it. "Start in Safe Mode" is equally wrong
# - scripts are not loaded in safe mode, so AfterFX.exe -r would do nothing.
set -u
TRIES="${1:-3}"

# non-empty MainWindowTitle = a real, usable AE
running_title() {
  powershell -NoProfile -Command \
    "if ((Get-Process AfterFX -EA SilentlyContinue | Where-Object {\$_.MainWindowTitle -ne ''}).Count -gt 0) { exit 0 } else { exit 1 }"
}

# count top-level windows owned by AfterFX, titled or not. A titleless window
# here is the crash-repair modal (or another Adobe modal) blocking startup.
ae_window_count() {
  powershell -NoProfile -Command '
    Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class W {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
}
"@
    $pids = @(Get-Process AfterFX -EA SilentlyContinue | ForEach-Object { $_.Id })
    if ($pids.Count -eq 0) { Write-Output 0; exit }
    $script:n = 0
    $cb = [W+EnumProc]{ param($h,$l)
      $p = 0; [void][W]::GetWindowThreadProcessId($h, [ref]$p)
      if ($pids -contains $p -and [W]::IsWindowVisible($h)) { $script:n++ }
      return $true }
    [void][W]::EnumWindows($cb, [IntPtr]::Zero)
    Write-Output $script:n' 2>/dev/null | tr -d '\r' | tail -1
}

# activate AE and press Return, which takes the dialog's default button
# (Continue). Harmless if no dialog is up.
dismiss_modal() {
  powershell -NoProfile -Command '
    $p = Get-Process AfterFX -EA SilentlyContinue | Select-Object -First 1
    if (-not $p) { exit 1 }
    $sig = @"
using System;
using System.Runtime.InteropServices;
public class F {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
}
"@
    Add-Type $sig
    if ($p.MainWindowHandle -ne [IntPtr]::Zero) {
      [void][F]::ShowWindow($p.MainWindowHandle, 5)
      [void][F]::SetForegroundWindow($p.MainWindowHandle)
    }
    Start-Sleep -Milliseconds 800
    $ws = New-Object -ComObject WScript.Shell
    [void]$ws.AppActivate($p.Id)
    Start-Sleep -Milliseconds 800
    $ws.SendKeys("{ENTER}")' >/dev/null 2>&1
}

if running_title; then echo "AE already up"; exit 0; fi

for try in $(seq 1 "$TRIES"); do
  echo "[ae_start] attempt $try/$TRIES"
  powershell -NoProfile -Command "
    taskkill /F /IM AfterFX.exe 2>&1 | Out-Null
    taskkill /F /IM 'AfterFX.com' 2>&1 | Out-Null
    taskkill /F /IM 'Adobe Crash Processor.exe' 2>&1 | Out-Null
    taskkill /F /IM AdobeCrashReport.exe 2>&1 | Out-Null" >/dev/null 2>&1
  sleep 4
  powershell -NoProfile -Command \
    "Start-Process 'C:\Program Files\Adobe\Adobe After Effects 2026\Support Files\AfterFX.exe'"

  tried_modal=0
  for _i in $(seq 1 40); do          # up to ~5 min; a good launch takes ~2
    sleep 8
    if running_title; then
      echo "[ae_start] up after attempt $try"
      exit 0
    fi
    # titleless window(s) = a modal is blocking startup, not a wedge
    if [ "$tried_modal" -eq 0 ] && [ "$(ae_window_count)" -gt 0 ]; then
      echo "[ae_start] a titleless AE window is up - almost certainly the"
      echo "[ae_start] 'Crash Repair Options' modal. Pressing Return (Continue)."
      dismiss_modal
      tried_modal=1
    fi
  done

  if [ "$tried_modal" -eq 1 ]; then
    echo "[ae_start] attempt $try: modal did not clear from a synthetic Return."
    echo "[ae_start] A human (or computer-use) must click Continue - do NOT"
    echo "[ae_start] click Reset Preferences, it destroys the output-module template."
  else
    echo "[ae_start] attempt $try: no window at all - killing and retrying"
  fi
done

echo "[ae_start] FAILED - take a SCREENSHOT before investigating anything else."
exit 1
