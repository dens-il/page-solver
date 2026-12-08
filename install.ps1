# Page Solver - install / update the extension on a laptop or any PC (Chrome or Edge).
#   irm https://raw.githubusercontent.com/dens-il/page-solver/main/install.ps1 | iex   (new PC, one line)
#   powershell -ExecutionPolicy Bypass -File install.ps1                 (from a cloned repo)
#   powershell -ExecutionPolicy Bypass -File install.ps1 -Uninstall      (stop auto-update)
# What it does:
#   1. installs Git if missing (winget), clones or updates the repo into -Dir;
#   2. registers a hidden scheduled task that runs "git pull" every 5 minutes (no admin needed),
#      the extension then reloads itself within a minute when its version changes;
#   3. copies the extension folder path and opens the browser's extensions page for "Load unpacked".
param(
    [string]$RepoUrl = "https://github.com/dens-il/page-solver.git",
    [string]$Dir = "",
    [ValidateSet("chrome", "edge", "both", "none")] [string]$Browser = "both",
    [int]$EveryMinutes = 5,
    [string]$TaskName = "PageSolver Update",
    [switch]$Uninstall
)
# Everything runs in a child scope: with "irm | iex" nothing leaks into the user's session, and
# "return" (not "exit") ends the script without closing their PowerShell window.
& {
$ErrorActionPreference = "Stop"

function Say($text, $color = "Gray") { Write-Host $text -ForegroundColor $color }

if ($Uninstall) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    Say "Auto-update task '$TaskName' removed. The folder and the extension stay; remove them by hand if needed." Green
    return
}

# Running from inside a cloned repo: use it as is.
# (Run through "irm ... | iex" there is no script folder: then the default folder is used.)
if (-not $Dir) {
    if ($PSScriptRoot -and (Test-Path (Join-Path $PSScriptRoot ".git"))) { $Dir = $PSScriptRoot }
    else { $Dir = Join-Path $HOME "PageSolver" }
}

# 1. Git
if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
    Say "Git not found, installing with winget..." Yellow
    winget install -e --id Git.Git --accept-source-agreements --accept-package-agreements
    $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
    if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
        Say "Git is still not on PATH. Open a new PowerShell window and run this script again." Red
        return
    }
}
$git = (Get-Command git).Source

if (Test-Path (Join-Path $Dir ".git")) {
    Say "Updating $Dir ..."
    & $git -C $Dir pull --ff-only
} else {
    if (-not $RepoUrl) { Say "Pass -RepoUrl https://github.com/<user>/<repo>.git (folder $Dir has no repo yet)." Red; return }
    Say "Cloning $RepoUrl into $Dir ..."
    & $git clone $RepoUrl $Dir
}
if ($LASTEXITCODE -ne 0) { Say "git failed (see above)." Red; return }

$ext = Join-Path $Dir "extension"
if (-not (Test-Path (Join-Path $ext "manifest.json"))) { Say "No extension\manifest.json in $Dir" Red; return }

# 2. Hidden auto-update: conhost --headless runs git without flashing a console window.
$action = New-ScheduledTaskAction -Execute "conhost.exe" `
    -Argument "--headless `"$git`" -C `"$Dir`" pull --ff-only -q"
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) `
    -RepetitionInterval (New-TimeSpan -Minutes $EveryMinutes)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit (New-TimeSpan -Minutes 5) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings `
    -Description "git pull for Page Solver every $EveryMinutes min" -Force | Out-Null
Say "Auto-update: task '$TaskName' runs git pull every $EveryMinutes min." Green

# 3. Browser
$version = (Get-Content (Join-Path $ext "manifest.json") -Raw | ConvertFrom-Json).version
Set-Clipboard -Value $ext
Say ""
Say "Extension folder (already copied to the clipboard):" Cyan
Say "  $ext" White
Say "Installed version: $version"
Say ""
Say "First time in this browser:" Cyan
Say "  1. On the extensions page turn on 'Developer mode'."
Say "  2. 'Load unpacked' -> paste the folder path (Ctrl+V) -> Select folder."
Say "  3. Extension Details -> Extension options: server addresses and token."
Say "Later updates arrive by themselves: git pull every $EveryMinutes min, the extension reloads within 1 min."
$pages = @()
if ($Browser -in "chrome", "both") { $pages += , @("chrome", "chrome://extensions") }
if ($Browser -in "edge", "both") { $pages += , @("msedge", "edge://extensions") }
foreach ($p in $pages) {
    try { Start-Process $p[0] $p[1] } catch { Say "Open $($p[1]) by hand ($($p[0]) not found)." Yellow }
}
}
