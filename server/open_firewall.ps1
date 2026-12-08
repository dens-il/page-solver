# Run ONCE in PowerShell "as Administrator".
# Opens port 8787 only for devices in the same local subnet and for Tailscale addresses (100.64.0.0/10).
# Works whatever the network profile is (Public/Private), the rest of the internet stays blocked.
param([int]$Port = 8787)
$name = "Page Solver $Port"
Get-NetFirewallRule -DisplayName $name -ErrorAction SilentlyContinue | Remove-NetFirewallRule
New-NetFirewallRule -DisplayName $name -Direction Inbound -Protocol TCP -LocalPort $Port `
    -RemoteAddress LocalSubnet, "100.64.0.0/10" -Action Allow -Profile Any | Out-Null
Write-Host "Rule '$name' created: TCP $Port from LocalSubnet and Tailscale (100.64.0.0/10)."

# A "Block" rule for python.exe (created if the Windows firewall prompt was dismissed) overrides Allow.
$blocks = Get-NetFirewallApplicationFilter -ErrorAction SilentlyContinue |
    Where-Object { $_.Program -like "*python*" } | Get-NetFirewallRule |
    Where-Object { $_.Action -eq "Block" -and $_.Enabled -eq "True" }
if ($blocks) {
    Write-Host "WARNING: python is blocked by these rules (delete them in 'Windows Defender Firewall with Advanced Security'):"
    $blocks | ForEach-Object { Write-Host "  $($_.DisplayName)" }
}
