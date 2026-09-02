# shot_window.ps1 -TitleLike '*Save Project*' [-Out path]
#
# Find a top-level window by title, bring it to the front, and capture ITS rect.
# The existing shot_ae_*.ps1 scripts capture a rect they compute from the main
# AE window, which silently grabs whatever else is on top - twice this morning
# it returned Outlook and this terminal instead of the dialog being diagnosed.
# "LOOK AT THE SCREEN" only works if the screenshot is of the right window.
param(
  [Parameter(Mandatory = $true)][string]$TitleLike,
  [string]$Out = "$PSScriptRoot\..\qc\_win.png"
)
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System;using System.Runtime.InteropServices;using System.Text;
public class WU {
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc f, IntPtr l);
  public delegate bool EnumWindowsProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  public struct R { public int L, T, Rt, B; }
}
'@
$found = [IntPtr]::Zero
$cb = [WU+EnumWindowsProc]{
  param($h, $l)
  if (-not [WU]::IsWindowVisible($h)) { return $true }
  $sb = New-Object System.Text.StringBuilder 512
  [WU]::GetWindowText($h, $sb, 512) | Out-Null
  if ($sb.ToString() -like $using:TitleLike) { $script:found = $h; return $false }
  return $true
}
[WU]::EnumWindows($cb, [IntPtr]::Zero) | Out-Null
if ($found -eq [IntPtr]::Zero) { Write-Output "NOT FOUND: $TitleLike"; exit 1 }
[WU]::BringWindowToTop($found) | Out-Null
[WU]::SetForegroundWindow($found) | Out-Null
Start-Sleep -Milliseconds 600
$r = New-Object WU+R
[WU]::GetWindowRect($found, [ref]$r) | Out-Null
$w = $r.Rt - $r.L; $h2 = $r.B - $r.T
if ($w -le 0 -or $h2 -le 0) { Write-Output "BAD RECT"; exit 1 }
$bmp = New-Object System.Drawing.Bitmap $w, $h2
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($r.L, $r.T, 0, 0, $bmp.Size)
$dir = Split-Path -Parent $Out
if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir | Out-Null }
$bmp.Save($Out)
Write-Output ("captured {0},{1} {2}x{3} -> {4}" -f $r.L, $r.T, $w, $h2, $Out)
