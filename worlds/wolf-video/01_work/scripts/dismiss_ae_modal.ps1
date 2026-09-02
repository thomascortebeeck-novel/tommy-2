# dismiss_ae_modal.ps1 - press the default button on the modal blocking AE.
#
# Only safe for dialogs whose default button is OK/Continue. Verify what the
# dialog SAYS first (shot_ae_main.ps1) - never press blind. In particular never
# use this on AE's "Crash Repair Options", where the wrong button is
# "Reset Preferences": that would destroy the custom output-module template
# `H.264 - Match Render Settings - 15 Mbps` that every render recipe here needs.
#
# A script SYNTAX error raises exactly this kind of alert, and because the file
# never parsed, the script's own try/catch cannot trap it. The alert then blocks
# every later AfterFX.exe -r dispatch, which looks like AE hanging.

Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class Fg {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetLastActivePopup(IntPtr h);
}
"@

$p = Get-Process AfterFX -ErrorAction SilentlyContinue
if (-not $p) { Write-Output "AfterFX not running"; exit 1 }
$main = $p.MainWindowHandle
Write-Output ("blocked(before)=" + (-not [Fg]::IsWindowEnabled($main)))

$popup = [Fg]::GetLastActivePopup($main)
[void][Fg]::SetForegroundWindow($popup)
Start-Sleep -Milliseconds 500
[System.Windows.Forms.SendKeys]::SendWait("{ENTER}")
Start-Sleep -Milliseconds 900

$p2 = Get-Process AfterFX -ErrorAction SilentlyContinue
Write-Output ("blocked(after)=" + (-not [Fg]::IsWindowEnabled($p2.MainWindowHandle)))
