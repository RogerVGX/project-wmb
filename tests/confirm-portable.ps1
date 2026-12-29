# Only interact with the dialog belonging to the test's extracted copy.
param([Parameter(Mandatory)][string]$Executable, [Parameter(Mandatory)][ValidateSet('Cancelar','Cerrar')][string]$Choice, [switch]$AlreadyRequested)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
$byName = [System.Windows.Automation.AutomationElement]::NameProperty
$title = [System.Windows.Automation.PropertyCondition]::new($byName,'Cerrar Project WMB')
$button = [System.Windows.Automation.PropertyCondition]::new($byName,$Choice)
$processes = @(Get-Process -Name 'Project WMB' | Where-Object { $_.Path -eq $Executable })
if (!$processes.Count) { throw "No matching process for $Executable" }
$desktop = [System.Windows.Automation.AutomationElement]::RootElement
# Ask Windows to close the framed control as the title-bar X would. Never
# send input to the focused window, which may be the fullscreen projector.
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class TestWindow {
    [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hwnd, uint msg, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hwnd, int index);
}
'@
$controls = @($desktop.FindAll([System.Windows.Automation.TreeScope]::Children,[System.Windows.Automation.Condition]::TrueCondition) |
    Where-Object { $_.Current.ProcessId -in $processes.Id -and $_.Current.ClassName -like 'Chrome_WidgetWin*' -and
        $_.Current.Name -eq 'Project WMB' -and
        ([TestWindow]::GetWindowLong($_.Current.NativeWindowHandle,-16) -band 0x01C00000) -eq 0x01C00000 })
if ($controls.Count -ne 1) { throw "Expected one framed control, found $($controls.Count)" }
$handle = $controls[0].Current.NativeWindowHandle
if (!([TestWindow]::GetWindowLong($handle,-16) -band 0x01000000)) { throw 'Control not maximized' }
if (!$AlreadyRequested) {
    if (![TestWindow]::PostMessage($handle,0x0010,[IntPtr]::Zero,[IntPtr]::Zero)) { throw 'WM_CLOSE failed' }
}
for ($i = 0; $i -lt 40; $i++) {
    foreach ($root in $desktop.FindAll([System.Windows.Automation.TreeScope]::Children,[System.Windows.Automation.Condition]::TrueCondition)) {
        if ($root.Current.ProcessId -notin $processes.Id) { continue }
        if ($i -eq 0) { Write-Output "Test window $($root.Current.Name) $($root.Current.ClassName)" }
        $window = $root.FindFirst([System.Windows.Automation.TreeScope]::Subtree,$title)
        if (!$window) { continue }
        foreach ($target in $window.FindAll([System.Windows.Automation.TreeScope]::Descendants,$button)) {
            if ($target.Current.AutomationId -notlike 'CommandButton_*' -or !$target.Current.NativeWindowHandle) { continue }
            Write-Output "Dialog $($window.Current.Name) - $Choice"
            if (![TestWindow]::PostMessage($target.Current.NativeWindowHandle,0x00F5,[IntPtr]::Zero,[IntPtr]::Zero)) { throw 'BM_CLICK failed' }
            return
        }
    }
    Start-Sleep -Milliseconds 100
}
throw "Missing $Choice in close confirmation for $Executable"
