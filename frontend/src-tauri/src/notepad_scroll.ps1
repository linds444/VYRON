$s=$editor.GetCurrentPattern([System.Windows.Automation.ScrollPattern]::Pattern)
if (!$s.Current.VerticallyScrollable) {throw 'No vertical scroll available'}
$before=$s.Current.VerticalScrollPercent
if ($before -lt 0 -or $before -ge 100) {throw 'No downward scroll available'}
Confirm-Editor
$s.Scroll([System.Windows.Automation.ScrollAmount]::NoAmount,[System.Windows.Automation.ScrollAmount]::SmallIncrement)
for ($i=0; $i -lt 8; $i++) {
    Start-Sleep -Milliseconds 100
    Confirm-Editor
    if ($s.Current.VerticalScrollPercent -gt $before) {'Downward Notepad scroll verified'; exit 0}
}
throw 'Scroll not verified'
