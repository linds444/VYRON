// All executable paths and programs are constants. No model or webview input
// is inserted into a command line or interpreted as script.
pub struct Plan {
    pub preview: &'static str,
    pub executable: &'static str,
    pub args: Vec<&'static str>,
}

pub fn plan(platform: &str, id: &str, assisted: bool) -> Result<Plan, &'static str> {
    if !assisted
        && !matches!(
            id,
            "app.list" | "window.list" | "accessibility.inspect" | "security.status"
        )
    {
        return Err("Observe mode blocks application control");
    }
    let preview = match id {
        "app.list" => "List applications registered in Start or the Applications folders",
        "calculator.focus" => "Bring Calculator to the foreground",
        "calculator.layout" => "Move Calculator to (80, 80) and request a 420 × 580 window",
        "calculator.seven" => {
            "Press digit 7 once in Calculator. This changes the current calculation."
        }
        "app.open.calculator" => "Launch Calculator and verify its process",
        "app.open.editor" => "Launch TextEdit or Notepad and verify its process",
        "app.open.clock" => "Launch the system Clock and check its process or window. No alarms are changed.",
        "window.list" => "Read visible application and window titles",
        "accessibility.inspect" => "Read accessible roles and labels in Calculator",
        "security.status" => "Read firewall and encryption status",
        _ => return Err("Action denied"),
    };
    let (executable, args) = match platform {
        "macos" => {
            let script = match id {
                "app.open.calculator" => {
                    r#"tell application id "com.apple.calculator" to activate
if not (application id "com.apple.calculator" is running) then error "Launch not verified"
return "Calculator running""#
                }
                "app.open.editor" => {
                    r#"tell application id "com.apple.TextEdit" to activate
if not (application id "com.apple.TextEdit" is running) then error "Launch not verified"
return "TextEdit running""#
                }
                "app.open.clock" => {
                    r#"tell application id "com.apple.clock" to activate
repeat 15 times
if application id "com.apple.clock" is running then return "Clock process verified"
delay 0.2
end repeat
error "Clock could not be verified""#
                }
                "window.list" => {
                    r#"tell application "System Events"
set output to ""
repeat with p in (application processes whose background only is false)
set output to output & name of p & ": " & (name of windows of p as text) & linefeed
end repeat
return output
end tell"#
                }
                "accessibility.inspect" => {
                    r#"tell application "System Events" to tell process "Calculator"
set output to ""
repeat with e in entire contents of front window
try
set output to output & role of e & " " & description of e & " enabled=" & (enabled of e as text) & linefeed
end try
end repeat
return output
end tell"#
                }
                "app.list" => r#"do shell script "/bin/ls -1 /Applications /System/Applications""#,
                "calculator.focus" => {
                    r#"tell application "System Events"
set targetApp to first application process whose bundle identifier is "com.apple.calculator"
set frontmost of targetApp to true
delay 0.2
if not (frontmost of targetApp) then error "Focus unavailable"
return "Calculator focused"
end tell"#
                }
                "calculator.layout" => {
                    r#"tell application "System Events"
set targetApp to first application process whose bundle identifier is "com.apple.calculator"
tell front window of targetApp
set position to {80, 80}
set size to {420, 580}
delay 0.2
set {x, y} to position
set {w, h} to size
return "Observed position " & x & ", " & y & " and size " & w & " × " & h
end tell
end tell"#
                }
                "calculator.seven" => {
                    r#"tell application "System Events"
set targetApp to first application process whose bundle identifier is "com.apple.calculator"
repeat with e in entire contents of front window of targetApp
if role of e is "AXButton" and name of e is "7" and enabled of e then
perform action "AXPress" of e
return "AXPress returned. Check the display."
end if
end repeat
error "Digit unavailable"
end tell"#
                }
                "security.status" => {
                    r#"return (do shell script "/usr/libexec/ApplicationFirewall/socketfilterfw --getglobalstate") & linefeed & (do shell script "/usr/bin/fdesetup status")"#
                }
                _ => return Err("Unsupported action"),
            };
            ("/usr/bin/osascript", vec!["-e", script])
        }
        "windows" => {
            macro_rules! calculator {
                ($body:literal) => {concat!(r#"$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient
$p = Get-Process CalculatorApp,Calculator -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 | Select-Object -First 1
if (!$p -or $p.Path -notlike "$env:ProgramFiles\WindowsApps\Microsoft.WindowsCalculator_*\Calculator*.exe") {exit 1}
$root=[System.Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
if ($root.Current.ProcessId -ne $p.Id) {exit 1}
"#,$body)};
            }
            let script = match id {
                "app.open.calculator" => r#"Start-Process "$env:SystemRoot\System32\calc.exe"; Start-Sleep -Milliseconds 900; Get-Process CalculatorApp,Calculator -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty ProcessName"#,
                "app.open.editor" => r#"Start-Process "$env:SystemRoot\System32\notepad.exe"; Start-Sleep -Milliseconds 900; Get-Process notepad | Select-Object -First 1 -ExpandProperty ProcessName"#,
                "app.open.clock" => r#"$ErrorActionPreference='Stop'
$family='Microsoft.WindowsAlarms_8wekyb3d8bbwe'
$packages=@(Get-AppxPackage -Name Microsoft.WindowsAlarms | Where-Object PackageFamilyName -CEQ $family)
if ($packages.Count -ne 1 -or !$packages[0].InstallLocation) {exit 1}
$package=$packages[0]
$manifest=Get-AppxPackageManifest -Package $package
$known=@($manifest.Package.Applications.Application | ForEach-Object { "$family!$($_.Id)" })
$registered=@(Get-StartApps | Where-Object { $known -ccontains $_.AppID })
if ($registered.Count -ne 1) {exit 1}
Start-Process "$env:SystemRoot\explorer.exe" -ArgumentList ('shell:AppsFolder\' + $registered[0].AppID)
$prefix=$package.InstallLocation.TrimEnd('\')+'\'
for ($i=0; $i -lt 15; $i++) {
    $clock=Get-Process -ErrorAction SilentlyContinue | Where-Object {
        $_.SessionId -eq [System.Diagnostics.Process]::GetCurrentProcess().SessionId -and
        $_.MainWindowHandle -ne 0 -and $_.Path -and
        $_.Path.StartsWith($prefix,[System.StringComparison]::OrdinalIgnoreCase)
    } | Select-Object -First 1
    if ($clock) { 'Clock window verified'; exit 0 }
    Start-Sleep -Milliseconds 200
}
exit 1"#,
                "window.list" => "Get-Process | Where-Object MainWindowHandle -ne 0 | Select-Object ProcessName,MainWindowTitle | Out-String",
                "accessibility.inspect" => r#"Add-Type -AssemblyName UIAutomationClient
$p = Get-Process CalculatorApp,Calculator -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 | Select-Object -First 1
if (!$p) {exit 1}
$root=[System.Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
$root.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition) | Select-Object -First 150 | ForEach-Object {$_.Current | Select-Object Name,LocalizedControlType,IsEnabled,BoundingRectangle} | Out-String"#,
                "calculator.focus" => calculator!(r#"$root.SetFocus()
Start-Sleep -Milliseconds 200
if ([System.Windows.Automation.AutomationElement]::FocusedElement.Current.ProcessId -ne $p.Id) {exit 1}
'Calculator focused'"#),
                "calculator.layout" => calculator!(r#"$t=$root.GetCurrentPattern([System.Windows.Automation.TransformPattern]::Pattern)
if (!$t.Current.CanMove -or !$t.Current.CanResize) {exit 1}
$t.Move(80,80)
$t.Resize(420,580)
Start-Sleep -Milliseconds 200
$root.Current.BoundingRectangle.ToString()"#),
                "calculator.seven" => calculator!(r#"$condition=New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::AutomationIdProperty,'num7Button')
$b=$root.FindFirst([System.Windows.Automation.TreeScope]::Descendants,$condition)
if (!$b.Current.IsEnabled) {exit 1}
$b.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
'Invoke returned. Check the display.'"#),
                "app.list" => "Get-StartApps | Select-Object -First 300 -ExpandProperty Name",
                "security.status" => "Get-NetFirewallProfile | Select-Object Name,Enabled | Out-String; Get-BitLockerVolume | Select-Object MountPoint,ProtectionStatus | Out-String",
                _ => return Err("Unsupported action"),
            };
            (
                r"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe",
                vec!["-NoProfile", "-NonInteractive", "-Command", script],
            )
        }
        _ => return Err("Requires macOS or Windows"),
    };
    Ok(Plan {
        preview,
        executable,
        args,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn closed_policy() {
        for platform in ["macos", "windows"] {
            for id in [
                "app.open.editor",
                "app.open.clock",
                "app.open.calculator",
                "calculator.focus",
                "calculator.layout",
                "calculator.seven",
            ] {
                assert!(plan(platform, id, false).is_err());
                assert!(plan(platform, id, true).is_ok());
            }
            assert!(plan(platform, "app.list", false).is_ok());
            assert!(plan(platform, "app.open.editor", true).is_ok());
            assert!(plan(platform, "window.list", false).is_ok());
            assert!(plan(platform, "app.open.editor; cmd", true).is_err());
            assert!(plan(platform, "shell", true).is_err());
        }
    }
    #[test]
    fn unsupported() {
        assert!(plan("linux", "window.list", true).is_err());
    }
}
