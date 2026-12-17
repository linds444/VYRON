function Require-Untitled {
    if ($root.Current.Name -cnotin @('Untitled - Notepad','Untitled')) {
        throw 'An empty Untitled Notepad tab in English is required'
    }
}
Require-Untitled
$v=$editor.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
if ($v.Current.IsReadOnly -or $v.Current.Value -cne '') {throw 'Document must be blank and editable'}
Confirm-Editor
Require-Untitled
if ($root.FindAll($scope,$tabsCondition).Count -gt 1 -or $v.Current.Value -cne '') {throw 'Document changed'}
$v.SetValue('VYRON test')
for ($i=0; $i -lt 8; $i++) {
    Start-Sleep -Milliseconds 100
    Confirm-Editor
    if ($v.Current.Value -ceq 'VYRON test') {'Fixed sample verified in blank Notepad document'; exit 0}
}
throw 'Insertion not verified'
