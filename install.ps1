# Page Solver - install / update the extension on any Windows 10/11 PC (Chrome or Edge).
# No git and no admin rights needed. One line in a normal PowerShell window:
#   irm https://raw.githubusercontent.com/dens-il/page-solver/main/install.ps1 | iex
# Stop auto-update:  & ([scriptblock]::Create((irm https://raw.githubusercontent.com/dens-il/page-solver/main/install.ps1))) -Uninstall
# What it does:
#   1. downloads the extension (zip from GitHub, a few seconds) into -Dir (default %USERPROFILE%\PageSolver);
#   2. registers a hidden scheduled task that checks GitHub every 5 minutes and replaces the files when the
#      version changes; the extension then reloads itself within a minute;
#   3. copies the extension folder path and opens the browser's extensions page for "Load unpacked".
param(
    [string]$Dir = (Join-Path $HOME "PageSolver"),
    [ValidateSet("chrome", "edge", "both", "none")] [string]$Browser = "both",
    [int]$EveryMinutes = 5,
    [string]$TaskName = "PageSolver Update",
    [string]$Repo = "dens-il/page-solver",
    [string]$Branch = "main",
    [switch]$Uninstall
)
# Everything runs in a child scope: with "irm | iex" nothing leaks into the user's session, and
# "return" (not "exit") ends the script without closing their PowerShell window.
& {
$ErrorActionPreference = "Stop"
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$ProgressPreference = "SilentlyContinue"

function Say($text, $color = "Gray") { Write-Host $text -ForegroundColor $color }

if ($Uninstall) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    Say "Auto-update task '$TaskName' removed. The folder $Dir and the extension stay; remove them by hand if needed." Green
    return
}

# 1. Download: fetch the updater, then let it download the whole extension.
New-Item -ItemType Directory $Dir -Force | Out-Null
$updater = Join-Path $Dir "update.ps1"
Say "Downloading Page Solver into $Dir ..."
Invoke-WebRequest -UseBasicParsing "https://raw.githubusercontent.com/$Repo/$Branch/update.ps1?t=$([DateTime]::UtcNow.Ticks)" -OutFile $updater
# Run as a script block: works even where the execution policy forbids running .ps1 files.
& ([scriptblock]::Create((Get-Content $updater -Raw))) -Dir $Dir -Repo $Repo -Branch $Branch -Force
$ext = Join-Path $Dir "extension"
if (-not (Test-Path (Join-Path $ext "manifest.json"))) {
    Say "Download failed. Details: $(Join-Path $Dir 'update.log')" Red
    return
}

# 2. Hidden auto-update task (current user, no admin). conhost --headless hides the console window
#    (Windows 10 1809+); on older builds PowerShell starts hidden (a window may flash for a moment).
$ps = Join-Path $env:WINDIR "System32\WindowsPowerShell\v1.0\powershell.exe"
$cmd = "& ([scriptblock]::Create((Get-Content -Raw -LiteralPath '$updater'))) -Dir '$Dir' -Repo '$Repo' -Branch '$Branch'"
$psArgs = "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -Command `"$cmd`""
if ([Environment]::OSVersion.Version.Build -ge 17763) {
    $action = New-ScheduledTaskAction -Execute "conhost.exe" -Argument "--headless `"$ps`" $psArgs"
} else {
    $action = New-ScheduledTaskAction -Execute $ps -Argument $psArgs
}
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes $EveryMinutes)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit (New-TimeSpan -Minutes 5) -MultipleInstances IgnoreNew
try {
    Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings `
        -Description "Page Solver: check GitHub for a new extension version every $EveryMinutes min" -Force | Out-Null
    Say "Auto-update: every $EveryMinutes min (task '$TaskName')." Green
} catch {
    Say "Auto-update could not be set up on this PC ($($_.Exception.Message))." Yellow
    Say "The extension works; to update it later just run the same install command again." Yellow
}

# 3. Browser
$version = (Get-Content (Join-Path $ext "manifest.json") -Raw | ConvertFrom-Json).version
Set-Clipboard -Value $ext
Say ""
Say "Installed version $version. Extension folder (already copied to the clipboard):" Cyan
Say "  $ext" White
Say ""
Say "First time in this browser:" Cyan
Say "  1. On the extensions page turn on 'Developer mode'."
Say "  2. 'Load unpacked' -> paste the folder path (Ctrl+V) -> Select folder."
Say "  3. A settings tab opens by itself: paste your token -> 'Save and check' (green = ready)."
Say "     The server address is built in, nothing else to enter."
$pages = @()
if ($Browser -in "chrome", "both") { $pages += , @("chrome", "chrome://extensions") }
if ($Browser -in "edge", "both") { $pages += , @("msedge", "edge://extensions") }
foreach ($p in $pages) {
    try { Start-Process $p[0] $p[1] } catch { Say "$($p[0]) not found, skipped." DarkGray }
}
}
