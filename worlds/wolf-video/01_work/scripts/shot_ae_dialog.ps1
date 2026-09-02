# shot_ae_dialog.ps1 - screenshot ONLY the modal dialog blocking After Effects.
#
# AE's dialogs are drawn with custom control classes, so window-text enumeration
# returns nothing readable and there is no way to know what is being asked. The
# standing rule in this repo, learned the hard way over several hours: when a GUI
# app "won't respond", LOOK AT THE SCREEN before inspecting processes.
#
# Deliberately captures the dialog's own rectangle rather than the whole desktop,
# so nothing else the user happens to have open is copied.

Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public struct RECT { public int Left, Top, Right, Bottom; }
public class Shot {
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassNameW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr h, out int p);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  delegate bool EnumProc(IntPtr h, IntPtr l);
  // the modal is the visible, ENABLED dialog while the main window is disabled
  public static IntPtr FindDialog(int pid) {
    IntPtr found = IntPtr.Zero;
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      int p; GetWindowThreadProcessId(h, out p);
      if (p == pid && IsWindowVisible(h) && IsWindowEnabled(h)) {
        var c = new StringBuilder(256); GetClassNameW(h, c, 256);
        if (c.ToString() == "#32770") { found = h; return false; }
      }
      return true;
    }, IntPtr.Zero);
    return found;
  }
}
"@
Add-Type -AssemblyName System.Drawing

$p = Get-Process AfterFX -ErrorAction SilentlyContinue
if (-not $p) { Write-Output "AfterFX not running"; exit 1 }
$h = [Shot]::FindDialog($p.Id)
if ($h -eq [IntPtr]::Zero) { Write-Output "no #32770 dialog found"; exit 1 }

$r = New-Object RECT
[void][Shot]::GetWindowRect($h, [ref]$r)
$w = $r.Right - $r.Left
$ht = $r.Bottom - $r.Top
Write-Output ("dialog rect " + $r.Left + "," + $r.Top + " " + $w + "x" + $ht)
if ($w -le 0 -or $ht -le 0) { Write-Output "bad rect"; exit 1 }

$bmp = New-Object System.Drawing.Bitmap $w, $ht
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($r.Left, $r.Top, 0, 0, (New-Object System.Drawing.Size($w, $ht)))
$out = "C:\Users\ThomasCortebeeck\wolf-video\01_work\qc\_ae_dialog.png"
$bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
Write-Output ("saved " + $out)
