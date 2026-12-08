# Starts the Page Solver server on this PC so the extension on another laptop can reach it.
# Usage:  .\start_server.ps1            (backend cli = Claude Code CLI, subscription login)
#         .\start_server.ps1 -Backend api   (Anthropic API key)
#         .\start_server.ps1 -Backend echo  (test without Claude)
param(
    [ValidateSet("cli", "api", "echo")] [string]$Backend = "cli",
    [int]$Port = 8787,
    [string]$BindHost = "0.0.0.0"
)

$token = [Environment]::GetEnvironmentVariable("SOLVER_TOKEN", "User")
if (-not $token) {
    $bytes = New-Object byte[] 24
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $token = [Convert]::ToBase64String($bytes).Replace("+", "-").Replace("/", "_").TrimEnd("=")
    [Environment]::SetEnvironmentVariable("SOLVER_TOKEN", $token, "User")
    Write-Host "New SOLVER_TOKEN created and saved to user environment variables."
}

$env:SOLVER_TOKEN = $token
$env:BACKEND = $Backend
$env:PORT = "$Port"
$env:HOST = $BindHost

$ips = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike "127.*" -and $_.IPAddress -notlike "169.254.*" -and $_.PrefixOrigin -ne "WellKnown" } |
    Select-Object -ExpandProperty IPAddress

Write-Host ""
Write-Host "Extension settings on the laptop:"
foreach ($ip in $ips) { Write-Host "  Server URL:  http://${ip}:$Port" }
Write-Host "  Token:       $token"
Write-Host ""

python -X utf8 "$PSScriptRoot\server.py"
