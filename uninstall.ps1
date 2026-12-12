# Page Solver - full removal from this PC (no admin needed). One line in PowerShell:
#   irm https://raw.githubusercontent.com/dens-il/page-solver/main/uninstall.ps1 | iex
# Removes: the auto-update task, the install folder (%USERPROFILE%\PageSolver by default).
# The browser card itself is removed by the "Delete" button in the extension's chat window
# (or by hand on chrome://extensions / edge://extensions).
param(
    [string]$Dir = (Join-Path $HOME "PageSolver"),
    [string]$TaskName = "PageSolver Update"
)
& {
$ErrorActionPreference = "Continue"
function Say($text, $color = "Gray") { Write-Host $text -ForegroundColor $color }

Say ""
Say "Page Solver: removing from this PC..." Cyan

# 1. Auto-update task (also any leftover task whose name starts with "PageSolver Update").
$tasks = Get-ScheduledTask -ErrorAction SilentlyContinue | Where-Object { $_.TaskName -like "$TaskName*" }
if ($tasks) {
    foreach ($t in $tasks) {
        Stop-ScheduledTask -TaskName $t.TaskName -TaskPath $t.TaskPath -ErrorAction SilentlyContinue
        Unregister-ScheduledTask -TaskName $t.TaskName -TaskPath $t.TaskPath -Confirm:$false -ErrorAction SilentlyContinue
        Say "  [OK] task '$($t.TaskName)' removed" Green
    }
} else { Say "  [--] no auto-update task" }

# 2. A running updater could hold files: stop PowerShell processes that run update.ps1 from this folder.
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -like "*PageSolver*update.ps1*" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

# 3. Install folder (a few retries: antivirus or a browser can hold a file for a moment).
if (Test-Path -LiteralPath $Dir) {
    for ($i = 1; $i -le 5 -and (Test-Path -LiteralPath $Dir); $i++) {
        Remove-Item -LiteralPath $Dir -Recurse -Force -ErrorAction SilentlyContinue
        if (Test-Path -LiteralPath $Dir) { Start-Sleep -Seconds 2 }
    }
    if (Test-Path -LiteralPath $Dir) {
        Say "  [!!] could not delete $Dir completely - close Chrome and Edge, then run this command again" Yellow
    } else { Say "  [OK] folder $Dir deleted" Green }
} else { Say "  [--] no folder $Dir" }

# 4. Leftover downloads in %TEMP%.
Get-ChildItem -LiteralPath $env:TEMP -Filter "pagesolver-*" -ErrorAction SilentlyContinue |
    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue

Say ""
Say "Done. If the extension card is still on chrome://extensions or edge://extensions, press 'Remove' there." Cyan
Say "To install again:  irm https://raw.githubusercontent.com/dens-il/page-solver/main/install.ps1 | iex"
}
