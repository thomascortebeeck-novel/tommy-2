Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes

$p = Get-Process AfterFX -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $p) { Write-Output "no AfterFX process"; exit }

$root = [System.Windows.Automation.AutomationElement]::RootElement
$cond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty, $p.Id)
$windows = $root.FindAll([System.Windows.Automation.TreeScope]::Children, $cond)

Write-Output "found $($windows.Count) top-level window(s) for pid $($p.Id)"

$btnCond = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button)
foreach ($w in $windows) {
    Write-Output ("window: '" + $w.Current.Name + "'")
    $buttons = $w.FindAll([System.Windows.Automation.TreeScope]::Descendants, $btnCond)
    Write-Output ("  " + $buttons.Count + " button(s)")
    foreach ($b in $buttons) {
        Write-Output ("  button: '" + $b.Current.Name + "'")
        if ($b.Current.Name -eq "OK" -or $b.Current.Name -eq "Save") {
            $invokePattern = $b.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
            $invokePattern.Invoke()
            Write-Output ("  INVOKED: " + $b.Current.Name)
        }
    }
}
