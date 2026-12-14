# Registers the daily "Businessflow Tender Sync (Daily)" task, the same way tools\flow-sync-task\install-task.ps1 does.
# Run once in PowerShell on the office machine that runs the Business Flow sync:
#   powershell -NoProfile -ExecutionPolicy Bypass -File tools\tender-sync-task\install-task.ps1
# Remove:  Unregister-ScheduledTask -TaskName "Businessflow Tender Sync (Daily)" -Confirm:$false
$name = "Businessflow Tender Sync (Daily)"
$script = Join-Path $PSScriptRoot "run-tender-sync.ps1"
$action = New-ScheduledTaskAction -Execute "powershell.exe" `
  -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`"" `
  -WorkingDirectory (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
# 07:30 IST: after laser-tender's own 07:00 run (infrastructure ofelia), so the two do not read Smartsheet at the same time.
$trigger = New-ScheduledTaskTrigger -Daily -At "07:30"
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -DontStopIfGoingOnBatteries -AllowStartIfOnBatteries `
  -ExecutionTimeLimit (New-TimeSpan -Hours 2) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings `
  -Description "Businessflow Dashboard: npm run sync:tender steps every day (tools/tender-sync-task)" -Force | Out-Null
Get-ScheduledTask -TaskName $name | Select-Object TaskName, State
