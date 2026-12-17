$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class VyronNotepadWindow { [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); }'
$family='Microsoft.WindowsNotepad_8wekyb3d8bbwe'
$packages=@(Get-AppxPackage -Name Microsoft.WindowsNotepad | Where-Object PackageFamilyName -CEQ $family)
$paths=@([IO.Path]::Combine([Environment]::GetFolderPath('System'),'notepad.exe'))
if ($packages.Count -eq 1 -and $packages[0].InstallLocation) {
    $paths+=@(
        [IO.Path]::Combine($packages[0].InstallLocation,'Notepad.exe'),
        [IO.Path]::Combine($packages[0].InstallLocation,'Notepad','Notepad.exe')
    )
}
$session=[System.Diagnostics.Process]::GetCurrentProcess().SessionId
$instances=@(Get-Process notepad -ErrorAction SilentlyContinue | Where-Object {
    $_.SessionId -eq $session -and $_.MainWindowHandle -ne [IntPtr]::Zero -and $paths -contains $_.Path
})
if ($instances.Count -ne 1) {throw 'One stock Notepad window required'}
$p=$instances[0]
$handle=$p.MainWindowHandle
$ae=[System.Windows.Automation.AutomationElement]
$scope=[System.Windows.Automation.TreeScope]::Descendants
$root=$ae::FromHandle($handle)
$windowCondition=New-Object System.Windows.Automation.PropertyCondition($ae::ProcessIdProperty,$p.Id)
$windows=$ae::RootElement.FindAll([System.Windows.Automation.TreeScope]::Children,$windowCondition)
if ($windows.Count -ne 1 -or !$root.Equals($windows[0])) {throw 'Notepad window ambiguous'}
if ($root.Current.ProcessId -ne $p.Id -or $root.Current.ControlType -ne [System.Windows.Automation.ControlType]::Window -or $root.Current.IsOffscreen) {
    throw 'Notepad window unavailable'
}
for ($i=0; $i -lt 32 -and [VyronNotepadWindow]::GetForegroundWindow() -ne $handle; $i++) {
    Start-Sleep -Milliseconds 125
}
function Require-Foreground {
    if ([VyronNotepadWindow]::GetForegroundWindow() -ne $handle -or $p.HasExited -or
        $root.Current.NativeWindowHandle -ne $handle.ToInt32() -or $root.Current.ProcessId -ne $p.Id) {
        throw 'Notepad window changed'
    }
}
$tabsCondition=New-Object System.Windows.Automation.PropertyCondition($ae::ControlTypeProperty,[System.Windows.Automation.ControlType]::TabItem)
function Find-Editor {
    Require-Foreground
    if ($root.FindAll($scope,$tabsCondition).Count -gt 1) {throw 'Close all other Notepad tabs'}
    $classes=@('Edit','RichEditD2DPT','RichEditD2D','RichEdit20W','RichEdit50W')
    $available=@($root.FindAll($scope,[System.Windows.Automation.Condition]::TrueCondition) |
        Where-Object {
            $_.Current.ProcessId -eq $p.Id -and
            $_.Current.ControlType -in @([System.Windows.Automation.ControlType]::Edit,[System.Windows.Automation.ControlType]::Document) -and
            $_.Current.ClassName -cin $classes -and !($_.Current.IsOffscreen)
        })
    if ($available.Count -ne 1) {throw 'One visible stock editor surface required'}
    $e=$available[0]
    if ($e.Current.IsPassword -or !$e.Current.IsEnabled -or !($ae::FocusedElement.Equals($e))) {
        throw 'Focus the visible Notepad document, not a toolbar or dialog'
    }
    $e
}
$editor=Find-Editor
function Confirm-Editor {
    if (!$editor.Equals((Find-Editor))) {throw 'Notepad editor changed'}
}
