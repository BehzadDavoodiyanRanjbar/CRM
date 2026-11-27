<#
 Turns the Windows Firewall ON safely on the VPS (it is currently OFF for all profiles, so every port is open to the internet).
 Order: 1) allow rules for what must stay reachable (website 80/443, Remote Desktop, ping) are created FIRST,
        2) a safety net is scheduled: in 10 minutes the firewall is switched OFF again automatically,
        3) the firewall is switched ON and SQL Server (1433) is explicitly blocked from outside.
 You then check that the site and a NEW Remote Desktop connection work. Only if everything works you cancel the safety net.
 Run in an ADMINISTRATOR PowerShell (ideally inside a Remote Desktop session; keep it open):
   powershell -ExecutionPolicy Bypass -File C:\crm-update\firewall-on.ps1
 Optional: -RdpFrom 1.2.3.4   allow Remote Desktop ONLY from that IP (recommended once you know your fixed IP)
           -ExtraTcpPorts 25,110,143,465,587,993,53,3400 -ExtraUdpPorts 53   keep other services (mail, DNS ...) reachable
 To cancel the safety net after checking:  Unregister-ScheduledTask -TaskName CRM-Firewall-Revert -Confirm:$false
 To switch the firewall off again by hand:  Set-NetFirewallProfile -Profile Domain,Private,Public -Enabled False
#>
param(
  [string]$RdpFrom = '',
  [int]$MinutesToRevert = 10,
  [string[]]$ExtraTcpPorts = @(),   # other services that must stay reachable from outside, e.g. mail: 25,110,143,465,587,993 and 3400
  [string[]]$ExtraUdpPorts = @(),   # e.g. DNS: 53
  [string[]]$BlockTcpPorts = @('1433', '2383')   # database ports that must never be reachable from outside
)
# With -File, a list like 25,110 arrives as ONE string; split it ourselves.
function ToPorts($v) { @(@($v) | ForEach-Object { ([string]$_) -split '[,;\s]+' } | Where-Object { $_ -ne '' } | ForEach-Object { [int]$_ }) }
$ExtraTcpPorts = ToPorts $ExtraTcpPorts; $ExtraUdpPorts = ToPorts $ExtraUdpPorts; $BlockTcpPorts = ToPorts $BlockTcpPorts
$ErrorActionPreference = 'Stop'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$LogDir = 'C:\crm-update\logs'; New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$Log = Join-Path $LogDir "firewall-on-$stamp.log"
Start-Transcript -Path $Log | Out-Null
function Say([string]$m) { Write-Host ("[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m) }
$TaskName = 'CRM-Firewall-Revert'
try {
  $adm = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  if (-not $adm) { throw 'Run this in an ADMINISTRATOR PowerShell.' }
  if ($RdpFrom -and $RdpFrom -notmatch '^\d{1,3}(\.\d{1,3}){3}(/\d{1,2})?$') { throw "-RdpFrom must be an IPv4 address like 1.2.3.4 (got '$RdpFrom')" }
  $rdpPort = 3389
  try { $v = (Get-ItemProperty -Path 'HKLM:\SYSTEM\CurrentControlSet\Control\Terminal Server\WinStations\RDP-Tcp' -Name PortNumber -ErrorAction Stop).PortNumber; if ($v) { $rdpPort = [int]$v } } catch { }
  Say "Remote Desktop port: $rdpPort"
  $before = Get-NetFirewallProfile | ForEach-Object { "$($_.Name)=$($_.Enabled)" }
  Say ('firewall before: ' + ($before -join ', '))

  # ---------- 1. allow rules FIRST ----------
  function Ensure-Allow([string]$name, [string]$proto, [string]$port, [string]$remote) {
    if (Get-NetFirewallRule -DisplayName $name -ErrorAction SilentlyContinue) { Remove-NetFirewallRule -DisplayName $name }
    if ($proto -eq 'ICMPv4') { New-NetFirewallRule -DisplayName $name -Direction Inbound -Protocol ICMPv4 -IcmpType 8 -Action Allow -Profile Any | Out-Null }
    elseif ($remote) { New-NetFirewallRule -DisplayName $name -Direction Inbound -Protocol $proto -LocalPort $port -RemoteAddress $remote -Action Allow -Profile Any | Out-Null }
    else { New-NetFirewallRule -DisplayName $name -Direction Inbound -Protocol $proto -LocalPort $port -Action Allow -Profile Any | Out-Null }
    Say "allow rule: $name"
  }
  Ensure-Allow 'CRM-Allow-HTTP' 'TCP' '80' ''
  Ensure-Allow 'CRM-Allow-HTTPS' 'TCP' '443' ''
  Ensure-Allow 'CRM-Allow-HTTPS-UDP' 'UDP' '443' ''
  Ensure-Allow 'CRM-Allow-RDP-TCP' 'TCP' ([string]$rdpPort) $RdpFrom
  Ensure-Allow 'CRM-Allow-RDP-UDP' 'UDP' ([string]$rdpPort) $RdpFrom
  Ensure-Allow 'CRM-Allow-Ping' 'ICMPv4' '' ''
  foreach ($pt in $ExtraTcpPorts) { Ensure-Allow "CRM-Allow-TCP-$pt" 'TCP' ([string]$pt) '' }
  foreach ($pt in $ExtraUdpPorts) { Ensure-Allow "CRM-Allow-UDP-$pt" 'UDP' ([string]$pt) '' }
  foreach ($pt in $BlockTcpPorts) {
    $bn = "CRM-Block-TCP-$pt"; if (Get-NetFirewallRule -DisplayName $bn -ErrorAction SilentlyContinue) { Remove-NetFirewallRule -DisplayName $bn }
    New-NetFirewallRule -DisplayName $bn -Direction Inbound -Protocol TCP -LocalPort $pt -Action Block -Profile Any | Out-Null
    Say "block rule: $bn (from outside)"
  }

  # ---------- 2. safety net: the firewall is switched OFF again in N minutes unless you cancel this task ----------
  if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) { Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false }
  $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument '-NoProfile -Command "Set-NetFirewallProfile -Profile Domain,Private,Public -Enabled False; Unregister-ScheduledTask -TaskName CRM-Firewall-Revert -Confirm:$false"'
  $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes($MinutesToRevert)
  Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -User 'SYSTEM' -RunLevel Highest -Force | Out-Null
  Say "safety net set: the firewall will be switched OFF again at $((Get-Date).AddMinutes($MinutesToRevert).ToString('HH:mm:ss')) unless you cancel it"

  # ---------- 3. switch the firewall on ----------
  Set-NetFirewallProfile -Profile Domain, Private, Public -Enabled True
  $after = Get-NetFirewallProfile | ForEach-Object { "$($_.Name)=$($_.Enabled)" }
  Say ('firewall now: ' + ($after -join ', '))
  Say '=============================================================='
  Say 'THE FIREWALL IS ON. NOW CHECK (within the time above):'
  Say ' 1) open https://crm.mointarazkhuzestan.ir in your browser and log in'
  Say ' 2) open a NEW Remote Desktop connection to this server (keep the current one open)'
  Say ' 3) from the other server run: Test-NetConnection crm.mointarazkhuzestan.ir -Port 1433   (must say TcpTestSucceeded : False)'
  Say '    and the services that must stay open (mail 25, DNS 53 if you use them) must say True'
  Say 'If everything works, KEEP the firewall by cancelling the safety net:'
  Say '   Unregister-ScheduledTask -TaskName CRM-Firewall-Revert -Confirm:$false'
  Say 'If you do nothing, the firewall goes back OFF automatically.'
}
catch {
  Say ('ERROR: ' + $_.Exception.Message)
  Say 'Switching the firewall back to its previous state (nothing is left half-done) ...'
  try { Set-NetFirewallProfile -Profile Domain, Private, Public -Enabled False; Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue } catch { }
}
finally {
  Stop-Transcript | Out-Null
  Write-Host "Log file: $Log"
}
