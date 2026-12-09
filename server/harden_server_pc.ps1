# Makes this PC behave like an always-on server. Run ONCE as administrator:
#   powershell -ExecutionPolicy Bypass -File .\harden_server_pc.ps1
# What it does (all reversible, see the end of the file):
#   1. Power (on mains): never sleep, never hibernate, disks never spin down, no unattended sleep.
#   2. Network adapters: Windows may not switch them off to save power.
#   3. Windows Update: no automatic restart while a user is logged on.
#   4. Tailscale service: restarts itself if it crashes.
# Writes a short report and keeps the window open.

$ErrorActionPreference = "Continue"
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).
    IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) { Write-Host "Run this script as administrator." -ForegroundColor Red; return }

function Ok([string]$m) { Write-Host "[OK]  $m" -ForegroundColor Green }
function Warn([string]$m) { Write-Host "[!!]  $m" -ForegroundColor Yellow }

# 1. Power
powercfg /change standby-timeout-ac 0
powercfg /change hibernate-timeout-ac 0
powercfg /change disk-timeout-ac 0
# "System unattended sleep timeout" (hidden setting), 0 = never
powercfg /setacvalueindex SCHEME_CURRENT SUB_SLEEP 7bc4a2f9-d8fc-4469-b07b-33eb785aaca0 0
# Allow wake timers so scheduled tasks can always run
powercfg /setacvalueindex SCHEME_CURRENT SUB_SLEEP bd3b718a-0680-4d9d-8ab2-e1d2b4ac806d 1
powercfg /setactive SCHEME_CURRENT
Ok "power: no sleep / hibernate / disk spin-down on mains"

# 2. Network adapters
Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object Status -eq "Up" | ForEach-Object {
    try {
        Disable-NetAdapterPowerManagement -Name $_.Name -NoRestart -ErrorAction Stop
        Ok "adapter '$($_.Name)': power saving off"
    } catch { Warn "adapter '$($_.Name)': $($_.Exception.Message)" }
}

# 3. Windows Update: no forced restart while logged on
$au = "HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU"
New-Item -Path $au -Force | Out-Null
Set-ItemProperty -Path $au -Name NoAutoRebootWithLoggedOnUsers -Type DWord -Value 1
Ok "Windows Update: no automatic restart while a user is logged on"

# 4. Tailscale service recovery
if (Get-Service Tailscale -ErrorAction SilentlyContinue) {
    sc.exe config Tailscale start= auto | Out-Null
    sc.exe failure Tailscale reset= 86400 actions= restart/5000/restart/5000/restart/30000 | Out-Null
    Ok "Tailscale service: automatic start, restarts on failure"
} else { Warn "Tailscale service not found" }

Write-Host ""
Write-Host "Done. Still manual (needs your password / BIOS):" -ForegroundColor Cyan
Write-Host "  - automatic sign-in: Win+R -> netplwiz"
Write-Host "  - BIOS: 'Restore on AC power loss' = Power On"

# Undo:
#   powercfg /restoredefaultschemes
#   Remove-ItemProperty HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU NoAutoRebootWithLoggedOnUsers
#   Get-NetAdapter -Physical | Enable-NetAdapterPowerManagement
