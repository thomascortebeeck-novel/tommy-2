# dump_ae_dialog.ps1 - read the text of whatever modal is blocking After Effects.
#
# A modal disables its parent, so `IsWindowEnabled($mainWindow) -eq $false` is the
# reliable "AE is blocked" test - MainWindowTitle is not, because AE's own crash
# dialog has an EMPTY title and every check built on the title reported "no
# window" and concluded the app had wedged.
#
# Reads only. Never presses anything: what the dialog SAYS decides whether
# Return is safe, and a blind Return on an unknown dialog can reset preferences
# (which would destroy the custom output-module template every render here uses).

Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public class WinEnum {
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, EnumProc cb, IntPtr l);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetWindowTextW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] static extern int GetClassNameW(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr h);
  [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr h, out int p);
  delegate bool EnumProc(IntPtr h, IntPtr l);
  public static List<string> Go(int pid) {
    var res = new List<string>();
    EnumWindows(delegate(IntPtr h, IntPtr l) {
      int p; GetWindowThreadProcessId(h, out p);
      if (p == pid && IsWindowVisible(h)) {
        var t = new StringBuilder(512); GetWindowTextW(h, t, 512);
        var c = new StringBuilder(256); GetClassNameW(h, c, 256);
        res.Add("WIN enabled=" + IsWindowEnabled(h) + " cls=" + c.ToString() + " title=[" + t.ToString() + "]");
        EnumChildWindows(h, delegate(IntPtr h2, IntPtr l2) {
          var t2 = new StringBuilder(512); GetWindowTextW(h2, t2, 512);
          var c2 = new StringBuilder(256); GetClassNameW(h2, c2, 256);
          if (t2.ToString().Trim().Length > 0) res.Add("    [" + c2.ToString() + "] " + t2.ToString());
          return true;
        }, IntPtr.Zero);
      }
      return true;
    }, IntPtr.Zero);
    return res;
  }
}
"@

$p = Get-Process AfterFX -ErrorAction SilentlyContinue
if (-not $p) { Write-Output "AfterFX not running"; exit 0 }
Write-Output ("pid=" + $p.Id + " responding=" + $p.Responding)
[WinEnum]::Go($p.Id) | ForEach-Object { Write-Output $_ }
