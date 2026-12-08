# Registers a scheduled task that starts the Page Solver server (hidden) at logon
# and keeps it running. Usage:  .\install_server_task.ps1        (install / update)
#                               .\install_server_task.ps1 -Uninstall
param(
    [string]$TaskName = "PageSolver Server",
    [switch]$Uninstall
)

if ($Uninstall) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    Write-Host "Task '$TaskName' removed."
    return
}

$script = Join-Path $PSScriptRoot "run_server.ps1"
$arg = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`""
$build = [Environment]::OSVersion.Version.Build
if ($build -ge 17763) {
    $action = New-ScheduledTaskAction -Execute "conhost.exe" -Argument "--headless powershell.exe $arg"
} else {
    $action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $arg
}

$user = "$env:USERDOMAIN\$env:USERNAME"
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $user
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) `
    -MultipleInstances IgnoreNew -StartWhenAvailable
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings `
    -Principal $principal -Force | Out-Null
Write-Host "Task '$TaskName' registered: starts at logon, restarts on failure."
Start-ScheduledTask -TaskName $TaskName
Write-Host "Started. Log: $(Join-Path $PSScriptRoot 'server.log')"
