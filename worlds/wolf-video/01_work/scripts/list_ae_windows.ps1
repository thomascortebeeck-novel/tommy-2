Add-Type @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class W {
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
}
"@
$pids = @(Get-Process AfterFX -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
$cb = [W+EnumProc]{ param($h,$l)
  $p = 0
  [void][W]::GetWindowThreadProcessId($h, [ref]$p)
  if ($pids -contains $p -and [W]::IsWindowVisible($h)) {
    $sb = New-Object System.Text.StringBuilder 256
    [void][W]::GetWindowText($h, $sb, 256)
    Write-Output ("[$h] title=" + $sb.ToString())
  }
  return $true
}
[void][W]::EnumWindows($cb, [IntPtr]::Zero)
