# click_ae_popup.ps1 - press the default button on the window AE is blocked
# behind, by POSTING the key to that window rather than typing at the
# foreground. SendKeys needs focus, and SetForegroundWindow is refused to a
# background process, so dismiss_ae_modal.ps1 reported blocked(after)=True
# while never actually reaching the dialog.
# Look at the dialog first (shot_ae_popup.ps1) - never press blind.
Add-Type -TypeDefinition @"
using System; using System.Runtime.InteropServices;
public class K {
  [DllImport("user32.dll")] public static extern IntPtr GetLastActivePopup(IntPtr h);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr h);
}
"@
$p = Get-Process AfterFX -ErrorAction SilentlyContinue
$main = $p.MainWindowHandle
$pop = [K]::GetLastActivePopup($main)
"blocked(before)=" + (-not [K]::IsWindowEnabled($main))
# WM_KEYDOWN / WM_KEYUP, VK_RETURN
[void][K]::PostMessage($pop, 0x0100, [IntPtr]0x0D, [IntPtr]0)
[void][K]::PostMessage($pop, 0x0101, [IntPtr]0x0D, [IntPtr]0)
Start-Sleep -Milliseconds 1200
$p2 = Get-Process AfterFX -ErrorAction SilentlyContinue
"blocked(after)=" + (-not [K]::IsWindowEnabled($p2.MainWindowHandle))
