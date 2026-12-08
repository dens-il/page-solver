# Page Solver updater: no git, no admin. Compares the extension version on GitHub with the local one and,
# if it differs, downloads the repository zip and replaces the extension folder (manifest.json last, so the
# running extension only reloads once every other file is in place). Run by the "PageSolver Update" task.
param(
    [string]$Dir = $PSScriptRoot,
    [string]$Repo = "dens-il/page-solver",
    [string]$Branch = "main",
    [switch]$Force
)
& {
$ErrorActionPreference = "Stop"
# Older Windows 10 PowerShell may not offer TLS 1.2 by default; GitHub requires it.
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$ProgressPreference = "SilentlyContinue" # the progress bar makes downloads in PowerShell 5.1 very slow

$ext = Join-Path $Dir "extension"
$log = Join-Path $Dir "update.log"
function Log($m) {
    if ((Test-Path $log) -and (Get-Item $log).Length -gt 100KB) {
        Set-Content $log (Get-Content $log | Select-Object -Last 200)
    }
    Add-Content $log ("{0:yyyy-MM-dd HH:mm:ss} {1}" -f (Get-Date), $m)
}

$tmp = $null
try {
    $stamp = [DateTime]::UtcNow.Ticks
    $remote = (Invoke-RestMethod -UseBasicParsing "https://raw.githubusercontent.com/$Repo/$Branch/extension/manifest.json?t=$stamp").version
    $local = ""
    if (Test-Path (Join-Path $ext "manifest.json")) {
        $local = (Get-Content (Join-Path $ext "manifest.json") -Raw | ConvertFrom-Json).version
    }
    if (-not $Force -and $remote -and $remote -eq $local) { return }

    $tmp = Join-Path $env:TEMP ("pagesolver-" + [guid]::NewGuid().ToString("N"))
    New-Item -ItemType Directory $tmp | Out-Null
    $zip = Join-Path $tmp "repo.zip"
    Invoke-WebRequest -UseBasicParsing "https://codeload.github.com/$Repo/zip/refs/heads/$Branch" -OutFile $zip
    Expand-Archive $zip $tmp -Force
    $src = (Get-ChildItem $tmp -Directory | Select-Object -First 1).FullName   # page-solver-main
    if (-not (Test-Path (Join-Path $src "extension\manifest.json"))) { throw "no extension in the downloaded zip" }

    New-Item -ItemType Directory $ext -Force | Out-Null
    robocopy (Join-Path $src "extension") $ext /MIR /XF manifest.json /R:2 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "robocopy failed with code $LASTEXITCODE" }
    Copy-Item (Join-Path $src "extension\manifest.json") (Join-Path $ext "manifest.json") -Force
    foreach ($f in "update.ps1", "install.ps1") {
        if (Test-Path (Join-Path $src $f)) { Copy-Item (Join-Path $src $f) (Join-Path $Dir $f) -Force }
    }
    Log "updated '$local' -> '$remote'"
    Write-Host "Page Solver extension: $remote"
} catch {
    Log "error: $($_.Exception.Message)"
    Write-Host "Update failed: $($_.Exception.Message)" -ForegroundColor Red
} finally {
    if ($tmp) { Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue }
}
}
