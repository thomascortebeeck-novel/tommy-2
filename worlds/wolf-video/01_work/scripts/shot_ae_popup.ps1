# shot_ae_popup.ps1 - capture the exact window AE is blocked behind.
#
# Two earlier attempts failed for two different reasons, both worth keeping:
#   - shot_ae_dialog.ps1 hunts by window CLASS and picked up an unrelated app's
#     popup. GetLastActivePopup on AE's own main window is unambiguous.
#   - a CopyFromScreen region grab captures whatever is on top of that rectangle,
#     and SetForegroundWindow from a background process is refused by Windows,
#     so it kept returning the foreground app. PrintWindow renders the window's
#     OWN pixels, needs no focus, and copies nothing else off the desktop.
Add-Type -AssemblyName System.Drawing
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
public struct R { public int L, T, Rt, B; }
public class P {
  [DllImport("user32.dll")] public static extern IntPtr GetLastActivePopup(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint f);
}
"@
$p = Get-Process AfterFX -ErrorAction SilentlyContinue
if (-not $p) { "AfterFX not running"; exit 1 }
$pop = [P]::GetLastActivePopup($p.MainWindowHandle)
$r = New-Object R
[void][P]::GetWindowRect($pop, [ref]$r)
$w = $r.Rt - $r.L; $h = $r.B - $r.T
"popup=$pop rect $($r.L),$($r.T) ${w}x${h}"
$bmp = New-Object System.Drawing.Bitmap $w, $h
$g = [System.Drawing.Graphics]::FromImage($bmp)
$dc = $g.GetHdc()
# flag 2 = PW_RENDERFULLCONTENT, needed for composited/DirectComposition windows
[void][P]::PrintWindow($pop, $dc, 2)
$g.ReleaseHdc($dc)
$out = "C:\Users\ThomasCortebeeck\wolf-video\01_work\qc\_ae_popup.png"
$bmp.Save($out); "saved $out"
