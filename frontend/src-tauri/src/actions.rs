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
        "editor.type.sample" => "Open a new unsaved TextEdit document and insert the fixed text VYRON test. Existing documents are not edited.",
        "editor.scroll.next" => "Scroll the single focused TextEdit window down. No document text is read or changed.",
        "notepad.type.sample" => "Switch to and focus the single blank Untitled Notepad document within four seconds after approval. Insert the fixed text VYRON test without saving.",
        "notepad.scroll.next" => "Switch to and focus the single Notepad document within four seconds after approval. Scroll down once without reading or changing document text.",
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
                    r#"tell application id "com.apple.calculator" to activate
tell application "System Events"
set candidates to every application process whose bundle identifier is "com.apple.calculator"
if (count of candidates) is not 1 then error "Calculator process ambiguous"
set targetApp to item 1 of candidates
if not (frontmost of targetApp) or (count of windows of targetApp) is not 1 then error "Calculator window unavailable"
set win to front window of targetApp
set buttonsFound to {}
set displayFound to {}
repeat with e in entire contents of win
if role of e is "AXButton" and name of e is "7" and enabled of e then set end of buttonsFound to contents of e
if role of e is "AXStaticText" and (description of e is "Display" or name of e is "Display") then set end of displayFound to contents of e
end repeat
if (count of buttonsFound) is not 1 or (count of displayFound) is not 1 then error "Calculator controls ambiguous"
set buttonRef to item 1 of buttonsFound
set displayRef to item 1 of displayFound
set beforeValue to value of displayRef as text
if not (frontmost of targetApp) or not (exists buttonRef) or not (enabled of buttonRef) then error "Target changed"
perform action "AXPress" of buttonRef
repeat 8 times
delay 0.1
if not (frontmost of targetApp) or not (exists displayRef) then error "Target changed"
set afterValue to value of displayRef as text
if afterValue is not beforeValue and afterValue ends with "7" then return "Calculator display change verified"
end repeat
error "Press not verified"
end tell"#
                }
                "editor.type.sample" => r#"tell application id "com.apple.TextEdit"
activate
set sampleDocument to make new document
if (count of documents) is 0 then error "No new document"
if text of sampleDocument as text is not "" then error "New document is not empty"
set text of sampleDocument to "VYRON test"
if text of sampleDocument as text is not "VYRON test" then error "Insertion not verified"
return "Fixed sample inserted and verified in a new unsaved document"
end tell"#,
                "editor.scroll.next" => r#"tell application "System Events"
set candidates to every application process whose bundle identifier is "com.apple.TextEdit"
if (count of candidates) is not 1 then error "TextEdit process ambiguous"
set targetApp to item 1 of candidates
if (count of windows of targetApp) is not 1 then error "TextEdit window ambiguous"
set frontmost of targetApp to true
set win to front window of targetApp
if subrole of win is not "AXStandardWindow" then error "Nonstandard window"
set scrollAreas to {}
repeat with e in entire contents of win
if role of e is "AXScrollArea" then set end of scrollAreas to contents of e
end repeat
if (count of scrollAreas) is not 1 then error "Scroll area ambiguous"
set barsFound to {}
repeat with e in entire contents of item 1 of scrollAreas
if role of e is "AXScrollBar" and (value of attribute "AXOrientation" of e) is "AXVerticalOrientation" then set end of barsFound to contents of e
end repeat
if (count of barsFound) is not 1 then error "Vertical scroll bar ambiguous"
set barRef to item 1 of barsFound
set beforeValue to value of barRef as real
if beforeValue < 0 or beforeValue ≥ 1 then error "No downward scroll available"
set expectedValue to beforeValue + 0.15
if expectedValue > 1 then set expectedValue to 1
if not (frontmost of targetApp) or not (exists barRef) then error "Target changed"
set value of barRef to expectedValue
delay 0.15
if not (frontmost of targetApp) or not (exists barRef) then error "Target changed"
if (value of barRef as real) ≤ beforeValue then error "Scroll not verified"
return "TextEdit downward scroll verified"
end tell"#,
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
$procs = @(Get-Process CalculatorApp,Calculator -ErrorAction SilentlyContinue | Where-Object {
    $_.SessionId -eq [System.Diagnostics.Process]::GetCurrentProcess().SessionId -and $_.MainWindowHandle -ne 0 -and
    $_.Path -like "$env:ProgramFiles\WindowsApps\Microsoft.WindowsCalculator_*\Calculator*.exe"
})
if ($procs.Count -ne 1) {exit 1}
$p=$procs[0]
$root=[System.Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
if ($root.Current.ProcessId -ne $p.Id) {exit 1}
"#,$body)};
            }
            let script = match id {
                "app.open.calculator" => r#"Start-Process "$env:SystemRoot\System32\calc.exe"; Start-Sleep -Milliseconds 900; Get-Process CalculatorApp,Calculator -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty ProcessName"#,
                "notepad.type.sample" => concat!(include_str!("notepad_guard.ps1"), "\n", include_str!("notepad_type.ps1")),
                "notepad.scroll.next" => concat!(include_str!("notepad_guard.ps1"), "\n", include_str!("notepad_scroll.ps1")),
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
                "calculator.seven" => calculator!(r#"function Find-Unique($id,$type) {
    $condition=New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::AutomationIdProperty,$id)
    $results=$root.FindAll([System.Windows.Automation.TreeScope]::Descendants,$condition)
    if ($results.Count -ne 1) {throw 'Selector ambiguous'}
    $e=$results[0]
    if ($e.Current.ProcessId -ne $p.Id -or $e.Current.ControlType -ne $type -or $e.Current.IsPassword -or $e.Current.IsOffscreen -or !$e.Current.IsEnabled) {throw 'Unexpected control'}
    $e
}
$root.SetFocus()
$b=Find-Unique 'num7Button' ([System.Windows.Automation.ControlType]::Button)
$d=Find-Unique 'CalculatorResults' ([System.Windows.Automation.ControlType]::Text)
$before=$d.Current.Name
if ([System.Windows.Automation.AutomationElement]::FocusedElement.Current.ProcessId -ne $p.Id -or $b.Current.AutomationId -cne 'num7Button') {exit 1}
$b.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke()
for ($i=0; $i -lt 8; $i++) {
    Start-Sleep -Milliseconds 100
    if ([System.Windows.Automation.AutomationElement]::FocusedElement.Current.ProcessId -ne $p.Id) {exit 1}
    $after=$d.Current.Name
    if ($after -cne $before -and $after.TrimEnd().EndsWith('7',[System.StringComparison]::Ordinal)) {'Calculator display change verified'; exit 0}
}
exit 1"#),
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
    fn gated_editor_actions() {
        for id in ["editor.type.sample", "editor.scroll.next"] {
            assert!(plan("macos", id, false).is_err());
            assert!(plan("macos", id, true).is_ok());
            assert!(plan("windows", id, true).is_err());
        }
        assert!(plan("macos", "editor.type.sample replacement", true).is_err());
        assert!(plan("macos", "editor.scroll.next; shell", true).is_err());
    }
    #[test]
    fn gated_stock_windows_editor_actions_have_fixed_scripts() {
        for id in ["notepad.type.sample", "notepad.scroll.next"] {
            assert!(plan("windows", id, false).is_err());
            assert!(plan("macos", id, true).is_err());
            let p = plan("windows", id, true).unwrap();
            assert_eq!(&p.args[..3], &["-NoProfile", "-NonInteractive", "-Command"]);
            assert!(p.args[3].contains("Confirm-Editor"));
            assert!(p.args[3].contains("GetForegroundWindow"));
            assert!(!p.args[3].contains("SendKeys"));
            assert!(plan("windows", &format!("{id}; cmd"), true).is_err());
        }
        let typing = plan("windows", "notepad.type.sample", true).unwrap();
        let scrolling = plan("windows", "notepad.scroll.next", true).unwrap();
        assert!(typing.args[3].contains("$v.Current.Value -ceq 'VYRON test'"));
        assert!(scrolling.args[3].contains("$s.Current.VerticalScrollPercent -gt $before"));
        assert!(!scrolling.args[3].contains("ValuePattern"));
    }
    #[test]
    fn unsupported() {
        assert!(plan("linux", "window.list", true).is_err());
    }
}
