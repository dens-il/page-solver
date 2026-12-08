# Runs the Page Solver server in the background and restarts it if it stops.
# Started by the scheduled task "PageSolver Server" (see install_server_task.ps1).
# Log: server\server.log (trimmed above 1 MB). The token is never written to the log.
param(
    [ValidateSet("cli", "api", "echo")] [string]$Backend = "cli",
    [int]$Port = 8787,
    [string]$BindHost = "0.0.0.0"
)

$ErrorActionPreference = "Continue"
$log = Join-Path $PSScriptRoot "server.log"

function Write-Log([string]$msg) {
    $line = "{0}  {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $msg
    Add-Content -Path $log -Value $line -Encoding UTF8
}

$token = [Environment]::GetEnvironmentVariable("SOLVER_TOKEN", "User")
if (-not $token) { Write-Log "SOLVER_TOKEN is not set - run start_server.ps1 once"; return }

$env:SOLVER_TOKEN = $token
$env:BACKEND = $Backend
$env:PORT = "$Port"
$env:HOST = $BindHost
$env:PYTHONUNBUFFERED = "1"
# Make sure the Claude CLI is found even when PATH is minimal.
$env:PATH = "$env:USERPROFILE\.local\bin;$env:PATH"

$python = (Get-Command python -ErrorAction SilentlyContinue).Source
if (-not $python) { $python = "$env:LOCALAPPDATA\Programs\Python\Python312\python.exe" }

while ($true) {
    if ((Test-Path $log) -and (Get-Item $log).Length -gt 1MB) {
        Get-Content $log -Tail 2000 | Set-Content "$log.tmp" -Encoding UTF8
        Move-Item "$log.tmp" $log -Force
    }
    Write-Log "starting server (backend=$Backend port=$Port)"
    & $python -X utf8 (Join-Path $PSScriptRoot "server.py") 2>&1 |
        ForEach-Object { Add-Content -Path $log -Value "$_" -Encoding UTF8 }
    Write-Log "server exited with code $LASTEXITCODE - restarting in 5 s"
    Start-Sleep -Seconds 5
}
