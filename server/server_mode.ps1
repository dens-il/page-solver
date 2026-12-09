# Перемикач «режиму сервера» на цьому ПК.
#   server_mode.cmd          — меню
#   server_mode.cmd on       — увімкнути: сервер + сторож + Funnel + налаштування «завжди увімкнений»
#   server_mode.cmd off      — вимкнути: зупинити все, повернути звичайні налаштування ПК
#   server_mode.cmd status   — показати стан
# Налаштування живлення/оновлень потребують адміністратора — скрипт сам попросить UAC.
param(
    [ValidateSet("", "on", "off", "status", "power-on", "power-off")] [string]$Mode = ""
)

$ServerTask = "PageSolver Server"
$WatchTask  = "PageSolver Watchdog"
$Port = 8787
$ts = "C:\Program Files\Tailscale\tailscale.exe"
$here = $PSScriptRoot

function Ok([string]$m)   { Write-Host "  [OK] $m" -ForegroundColor Green }
function Warn([string]$m) { Write-Host "  [!!] $m" -ForegroundColor Yellow }

# ---------- частина, що виконується від адміністратора ----------
if ($Mode -eq "power-on") {
    & (Join-Path $here "harden_server_pc.ps1")
    Start-Sleep -Seconds 3
    return
}
if ($Mode -eq "power-off") {
    # Звичайний ПК: диски засинають через 20 хв, Windows Update може перезавантажувати,
    # мережевій карті дозволено енергозбереження. Сон від мережі лишається «ніколи», як було до сервера.
    powercfg /change disk-timeout-ac 20
    powercfg /setacvalueindex SCHEME_CURRENT SUB_SLEEP 7bc4a2f9-d8fc-4469-b07b-33eb785aaca0 120
    powercfg /setactive SCHEME_CURRENT
    Ok "живлення: диски знову засинають через 20 хв"
    Remove-ItemProperty -Path "HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU" `
        -Name NoAutoRebootWithLoggedOnUsers -ErrorAction SilentlyContinue
    Ok "Windows Update: звичайна поведінка"
    Get-NetAdapter -Physical -ErrorAction SilentlyContinue | Where-Object Status -eq "Up" | ForEach-Object {
        Enable-NetAdapterPowerManagement -Name $_.Name -NoRestart -ErrorAction SilentlyContinue
    }
    Ok "мережева карта: енергозбереження дозволено"
    Start-Sleep -Seconds 3
    return
}

function Invoke-Elevated([string]$sub) {
    try {
        Start-Process powershell -Verb RunAs -Wait -ArgumentList @(
            "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "`"$PSCommandPath`"", $sub)
        return $true
    } catch {
        Warn "налаштування ПК не змінено (запит адміністратора відхилено)"
        return $false
    }
}

function Get-Listening {
    [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
}

function Show-Status {
    Write-Host ""
    Write-Host "Стан режиму сервера:" -ForegroundColor Cyan
    foreach ($n in $ServerTask, $WatchTask) {
        $t = Get-ScheduledTask -TaskName $n -ErrorAction SilentlyContinue
        if ($t) { Write-Host ("  {0,-22} {1}" -f $n, $t.State) } else { Write-Host ("  {0,-22} не встановлено" -f $n) }
    }
    Write-Host ("  {0,-22} {1}" -f "Сервер на порту $Port", $(if (Get-Listening) { "працює" } else { "зупинено" }))
    if (Test-Path $ts) {
        $f = (& $ts funnel status 2>&1 | Out-String)
        Write-Host ("  {0,-22} {1}" -f "Funnel", $(if ($f -match "Funnel on") { "увімкнено" } else { "вимкнено" }))
    }
    $wu = Get-ItemProperty "HKLM:\SOFTWARE\Policies\Microsoft\Windows\WindowsUpdate\AU" `
        -Name NoAutoRebootWithLoggedOnUsers -ErrorAction SilentlyContinue
    Write-Host ("  {0,-22} {1}" -f "Захист від вимкнення", $(if ($wu) { "увімкнено" } else { "вимкнено" }))
    Write-Host ""
}

function Set-On {
    Write-Host "Вмикаю режим сервера..." -ForegroundColor Cyan
    foreach ($n in $ServerTask, $WatchTask) {
        if (Get-ScheduledTask -TaskName $n -ErrorAction SilentlyContinue) {
            Enable-ScheduledTask -TaskName $n | Out-Null
        } else { Warn "завдання '$n' не знайдено" }
    }
    if (-not (Get-Listening)) { Start-ScheduledTask -TaskName $ServerTask -ErrorAction SilentlyContinue }
    Ok "сервер і сторож увімкнені"
    if (Test-Path $ts) {
        & $ts funnel --bg $Port 2>&1 | Out-Null
        Ok "Funnel увімкнено"
    }
    if (Invoke-Elevated "power-on") { Ok "захист від сну/перезавантажень увімкнено" }
    Start-Sleep -Seconds 5
    Show-Status
}

function Set-Off {
    Write-Host "Вимикаю режим сервера..." -ForegroundColor Cyan
    # Спершу сторож, інакше він підніме сервер назад.
    foreach ($n in $WatchTask, $ServerTask) {
        if (Get-ScheduledTask -TaskName $n -ErrorAction SilentlyContinue) {
            Stop-ScheduledTask -TaskName $n -ErrorAction SilentlyContinue
            Disable-ScheduledTask -TaskName $n | Out-Null
        }
    }
    Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
        ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
    Ok "сервер і сторож зупинені (і не стартують після перезавантаження)"
    if (Test-Path $ts) {
        & $ts funnel --https=443 off 2>&1 | Out-Null
        Ok "Funnel вимкнено: публічна адреса не відповідає"
    }
    if (Invoke-Elevated "power-off") { Ok "звичайні налаштування ПК повернуто" }
    Start-Sleep -Seconds 2
    Show-Status
}

switch ($Mode) {
    "on"     { Set-On }
    "off"    { Set-Off }
    "status" { Show-Status }
    default {
        Show-Status
        Write-Host "  1 — увімкнути режим сервера"
        Write-Host "  2 — вимкнути режим сервера"
        Write-Host "  інше — вийти"
        $c = Read-Host "Вибір"
        if ($c -eq "1") { Set-On } elseif ($c -eq "2") { Set-Off }
    }
}
