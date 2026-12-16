// All executable paths and programs are constants. No model or webview input
// is inserted into a command line or interpreted as script.
pub struct Plan {
    pub preview: &'static str,
    pub executable: &'static str,
    pub args: Vec<&'static str>,
}

pub fn plan(platform: &str, id: &str, assisted: bool) -> Result<Plan, &'static str> {
    if !assisted && id.starts_with("app.open.") {
        return Err("Observe mode blocks application control");
    }
    let preview = match id {
        "app.open.calculator" => "Launch Calculator and verify its process",
        "app.open.editor" => "Launch TextEdit or Notepad and verify its process",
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
                _ => {
                    r#"return (do shell script "/usr/libexec/ApplicationFirewall/socketfilterfw --getglobalstate") & linefeed & (do shell script "/usr/bin/fdesetup status")"#
                }
            };
            ("/usr/bin/osascript", vec!["-e", script])
        }
        "windows" => {
            let script = match id {
                "app.open.calculator" => r#"Start-Process "$env:SystemRoot\System32\calc.exe"; Start-Sleep -Milliseconds 900; Get-Process CalculatorApp,Calculator -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty ProcessName"#,
                "app.open.editor" => r#"Start-Process "$env:SystemRoot\System32\notepad.exe"; Start-Sleep -Milliseconds 900; Get-Process notepad | Select-Object -First 1 -ExpandProperty ProcessName"#,
                "window.list" => "Get-Process | Where-Object MainWindowHandle -ne 0 | Select-Object ProcessName,MainWindowTitle | Out-String",
                "accessibility.inspect" => r#"Add-Type -AssemblyName UIAutomationClient
$p = Get-Process CalculatorApp,Calculator -ErrorAction SilentlyContinue | Where-Object MainWindowHandle -ne 0 | Select-Object -First 1
if (!$p) {exit 1}
$root=[System.Windows.Automation.AutomationElement]::FromHandle($p.MainWindowHandle)
$root.FindAll([System.Windows.Automation.TreeScope]::Descendants,[System.Windows.Automation.Condition]::TrueCondition) | Select-Object -First 150 | ForEach-Object {$_.Current | Select-Object Name,LocalizedControlType,IsEnabled,BoundingRectangle} | Out-String"#,
                _ => "Get-NetFirewallProfile | Select-Object Name,Enabled | Out-String; Get-BitLockerVolume | Select-Object MountPoint,ProtectionStatus | Out-String",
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
            assert!(plan(platform, "app.open.editor", false).is_err());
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
