# shot_ae_main.ps1 - capture After Effects' whole main window.
#
# Companion to dump_ae_dialog.ps1. When a modal is blocking AE but its controls
# carry no readable text (AE draws its own), the only way to know what is being
# asked is to look. Captures the AE frame rather than the desktop so nothing
# else the user has open is copied.

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public struct RECT2 { public int Left, Top, Right, Bottom; }
public class Shot2 {
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT2 r);
}
"@
Add-Type -AssemblyName System.Drawing

$p = Get-Process AfterFX -ErrorAction SilentlyContinue
if (-not $p) { Write-Output "AfterFX not running"; exit 1 }
$h = $p.MainWindowHandle
$r = New-Object RECT2
[void][Shot2]::GetWindowRect($h, [ref]$r)
$w = $r.Right - $r.Left
$ht = $r.Bottom - $r.Top
Write-Output ("main rect " + $r.Left + "," + $r.Top + " " + $w + "x" + $ht)
if ($w -le 0 -or $ht -le 0) { Write-Output "bad rect"; exit 1 }

$bmp = New-Object System.Drawing.Bitmap $w, $ht
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($r.Left, $r.Top, 0, 0, (New-Object System.Drawing.Size($w, $ht)))
$out = "C:\Users\ThomasCortebeeck\wolf-video\01_work\qc\_ae_main.png"
$bmp.Save($out, [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()
Write-Output ("saved " + $out)
