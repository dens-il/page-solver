# Health watchdog for the Page Solver server. Run every few minutes by the task "PageSolver Watchdog".
# Any HTTP answer from /health (even 401) means the server is alive. If it does not answer:
#   - the process holding the port is killed (run_server.ps1 restarts it in 5 s);
#   - if the server task is not running at all, it is started.
# Also makes sure Tailscale is up. Log: server\watchdog.log (only problems are logged).
param(
    [int]$Port = 8787,
    [string]$TaskName = "PageSolver Server"
)

$log = Join-Path $PSScriptRoot "watchdog.log"
function Write-Log([string]$msg) {
    if ((Test-Path $log) -and (Get-Item $log).Length -gt 512KB) { Remove-Item $log -Force }
    Add-Content -Path $log -Value ("{0}  {1}" -f (Get-Date -Format "yyyy-MM-dd HH:mm:ss"), $msg) -Encoding UTF8
}

function Test-Alive {
    try {
        $r = Invoke-WebRequest "http://127.0.0.1:$Port/health" -UseBasicParsing -TimeoutSec 15
        return $true
    } catch {
        # A 401 "bad token" is still an HTTP answer -> alive.
        if ($_.Exception.Response) { return $true }
        return $false
    }
}

$task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
if ($task -and $task.State -ne "Running") {
    Write-Log "server task state '$($task.State)' - starting it"
    Start-ScheduledTask -TaskName $TaskName
    Start-Sleep -Seconds 15
}

if (-not (Test-Alive)) {
    Start-Sleep -Seconds 20
    if (-not (Test-Alive)) {
        $owners = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
            Select-Object -ExpandProperty OwningProcess -Unique
        if ($owners) {
            foreach ($id in $owners) { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue }
            Write-Log "server did not answer - killed pid(s) $($owners -join ',') so it restarts"
        } else {
            Write-Log "nothing listens on port $Port - restarting the server task"
            Stop-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
            Start-Sleep -Seconds 2
            Start-ScheduledTask -TaskName $TaskName
        }
    }
}

$ts = "C:\Program Files\Tailscale\tailscale.exe"
if (Test-Path $ts) {
    $svc = Get-Service Tailscale -ErrorAction SilentlyContinue
    if ($svc -and $svc.Status -ne "Running") {
        Write-Log "Tailscale service was '$($svc.Status)' - starting"
        Start-Service Tailscale -ErrorAction SilentlyContinue
    }
}
