<#
 CRM: switch the Windows Firewall ON safely on the VPS (it is currently OFF, so every listening port is open to the internet).
 Two modes:
   REPORT (default, changes nothing): lists every port that is open to the outside right now, which of them will stay open
       (80, 443, 3389 by default) and which will be closed, and shows the IP address you are connected from.
   -Enable: adds the allow rules, turns the firewall ON for all profiles, checks the site, and then asks you to confirm from OUTSIDE.
       SAFETY NET: before turning it on it schedules an automatic "firewall OFF" task a few minutes later. If you lose the
       Remote Desktop connection (or do not confirm), the firewall switches itself off again and you can reconnect.
 Run in an ADMINISTRATOR PowerShell:
   powershell -ExecutionPolicy Bypass -File C:\crm-update\firewall-vps.ps1
   powershell -ExecutionPolicy Bypass -File C:\crm-update\firewall-vps.ps1 -Enable
 Options: -AllowPorts 80,443,3389,8080 (extra ports that must stay open)   -RdpFrom 1.2.3.4 (only this IP may use Remote Desktop)
#>
param(
  [int[]]$AllowPorts = @(80, 443, 3389),
  [string]$RdpFrom = 'Any',
  [string]$AppDir = 'C:\crm',
  [int]$Port = 3401,
  [string]$Domain = 'crm.mointarazkhuzestan.ir',
  [int]$ConfirmMinutes = 4,
  [switch]$Enable
)
$ErrorActionPreference = 'Stop'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$LogDir = 'C:\crm-update\logs'; New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$Log = Join-Path $LogDir "firewall-vps-$stamp.log"
Start-Transcript -Path $Log | Out-Null
$TaskName = 'CRM-Firewall-Safety-Off'; $Prefix = 'CRM-FW-'; $script:origProfiles = @()
function Say([string]$m) { Write-Host ("[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m) }

function Get-Exposed {
  $rows = @()
  foreach ($c in (Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue)) {
    if ($c.LocalAddress -in @('127.0.0.1', '::1')) { continue }
    $p = $null; try { $p = (Get-Process -Id $c.OwningProcess -ErrorAction SilentlyContinue).ProcessName } catch { }
    $rows += [pscustomobject]@{ Port = [int]$c.LocalPort; Process = $p }
  }
  return ($rows | Sort-Object Port, Process -Unique)
}
function Test-Health([int]$port, [int]$seconds) {
  $end = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $end) {
    try { $r = Invoke-WebRequest -Uri "http://127.0.0.1:$port/login" -UseBasicParsing -TimeoutSec 10; if ($r.StatusCode -eq 200) { return $true } } catch { }
    Start-Sleep -Seconds 3
  }
  return $false
}
# put every profile back to the state it had when this script started (never switches ON a profile that was OFF, or the reverse)
function Restore-Profiles { foreach ($o in $script:origProfiles) { Set-NetFirewallProfile -Profile $o.Name -Enabled $(if ($o.Enabled -eq 'True' -or $o.Enabled -eq $true) { 'True' } else { 'False' }) } }
function Remove-Safety { try { Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue } catch { } }

try {
  Set-Location -Path ($env:SystemDrive + '\')
  $adm = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  if (-not $adm) { throw 'Run this in an ADMINISTRATOR PowerShell.' }
  Say ("CRM firewall  mode=" + $(if ($Enable) { 'ENABLE' } else { 'REPORT ONLY (nothing is changed)' }) + "  log=$Log")

  $profiles = @(Get-NetFirewallProfile); $script:origProfiles = @($profiles | ForEach-Object { [pscustomobject]@{ Name = $_.Name; Enabled = $_.Enabled } })
  Say 'Firewall state now:'; $profiles | ForEach-Object { Write-Host ("   {0,-8} enabled={1}" -f $_.Name, $_.Enabled) }
  $exposed = @(Get-Exposed)
  Say 'Ports that listen on the network (open to the outside while the firewall is OFF):'
  foreach ($e in $exposed) {
    $verdict = 'will be CLOSED'; if ($AllowPorts -contains $e.Port) { $verdict = 'stays OPEN' }
    Write-Host ("   {0,-6} {1,-22} {2}" -f $e.Port, $e.Process, $verdict)
  }
  $mine = @(Get-NetTCPConnection -State Established -LocalPort 3389 -ErrorAction SilentlyContinue | ForEach-Object { $_.RemoteAddress } | Sort-Object -Unique)
  if ($mine.Count -gt 0) { Say ('Remote Desktop sessions are connected from: ' + ($mine -join ', ') + '   (use -RdpFrom <your IP> to allow only that address)') }
  if (-not ($exposed | Where-Object { $_.Port -eq 3389 })) { Say 'WARNING: nothing listens on 3389 - make sure how you reach this server before enabling the firewall' }
  $dyn = @($exposed | Where-Object { $AllowPorts -notcontains $_.Port -and $_.Port -ne 1433 -and $_.Port -lt 49152 -and $_.Port -notin @(135, 139, 445, 5985, 5040) })
  if ($dyn.Count -gt 0) { Say ('Check this list: if one of the CLOSED ports above must stay reachable from outside, add it with -AllowPorts 80,443,3389,<port>') }

  if (-not $Enable) { Say 'REPORT FINISHED. Nothing was changed. If the list looks right, run again with -Enable'; return }

  # ---------- ENABLE ----------
  if (-not (Get-Service -Name mpssvc -ErrorAction SilentlyContinue)) { throw 'the Windows Firewall service (mpssvc) was not found' }
  if ((Get-Service -Name mpssvc).Status -ne 'Running') { Start-Service -Name mpssvc }
  if (-not (Test-Health $Port 20)) { throw "the site does not answer on port $Port even BEFORE the change - fix that first" }
  # 1. safety net first
  $until = (Get-Date).AddMinutes($ConfirmMinutes)
  $act = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument '-NoProfile -Command "Set-NetFirewallProfile -Profile Domain,Private,Public -Enabled False"'
  $trg = New-ScheduledTaskTrigger -Once -At $until
  Register-ScheduledTask -TaskName $TaskName -Action $act -Trigger $trg -User 'SYSTEM' -RunLevel Highest -Force | Out-Null
  Say "safety net set: the firewall switches itself OFF again at $($until.ToString('HH:mm:ss')) unless you confirm"
  # 2. rules
  Get-NetFirewallRule -DisplayName "$Prefix*" -ErrorAction SilentlyContinue | Remove-NetFirewallRule
  foreach ($p in $AllowPorts) {
    if ($p -eq 3389 -and $RdpFrom -ne 'Any') { New-NetFirewallRule -DisplayName "${Prefix}Allow-$p" -Direction Inbound -Protocol TCP -LocalPort $p -Action Allow -RemoteAddress $RdpFrom -Profile Any | Out-Null }
    else { New-NetFirewallRule -DisplayName "${Prefix}Allow-$p" -Direction Inbound -Protocol TCP -LocalPort $p -Action Allow -Profile Any | Out-Null }
    Say "allow rule: TCP $p"
  }
  New-NetFirewallRule -DisplayName "${Prefix}Allow-Ping" -Direction Inbound -Protocol ICMPv4 -IcmpType 8 -Action Allow -Profile Any | Out-Null
  New-NetFirewallRule -DisplayName "${Prefix}Block-SQL-1433" -Direction Inbound -Protocol TCP -LocalPort 1433 -Action Block -Profile Any | Out-Null
  Say 'block rule: TCP 1433 (SQL Server)'
  # 3. switch on
  Set-NetFirewallProfile -Profile Domain, Private, Public -Enabled True -DefaultInboundAction Block -DefaultOutboundAction Allow
  Say 'Windows Firewall is now ON for all profiles'
  Start-Sleep -Seconds 3
  if (-not (Test-Health $Port 30)) { throw "the site stopped answering on port $Port after enabling the firewall" }
  Say 'the site still answers locally'
  Write-Host ''
  Write-Host '  NOW CHECK FROM OUTSIDE (this is the real test):' -ForegroundColor Yellow
  Write-Host "   1) open https://$Domain in your browser (or from your phone) - it must open and log in" -ForegroundColor Yellow
  Write-Host '   2) this Remote Desktop window must still be working (it is, if you can read this)' -ForegroundColor Yellow
  Write-Host ("   3) type YES and press Enter before " + $until.ToString('HH:mm:ss') + " to keep the firewall on. Type NO to switch it off again.") -ForegroundColor Yellow
  $ans = Read-Host 'Answer (YES / NO)'
  $task = Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue
  if ($ans.Trim().ToUpper() -eq 'YES' -and $task -and (Get-Date) -lt $until) {
    Remove-Safety; Say 'CONFIRMED: the firewall stays ON. Safety task removed.'
    Say 'Now test from the other computer:  Test-NetConnection crm.mointarazkhuzestan.ir -Port 1433   (must say TcpTestSucceeded : False)'
  } else {
    Remove-Safety; Restore-Profiles
    Say 'NOT confirmed (or too late): the firewall was put back exactly as it was before. You can run -Enable again.'
  }
}
catch {
  Say ('ERROR: ' + $_.Exception.Message)
  if ($Enable) { try { Remove-Safety; Restore-Profiles; Say 'the firewall was put back as it was before' } catch { Say ('could not switch it off: ' + $_.Exception.Message) } }
}
finally {
  Stop-Transcript | Out-Null
  Write-Host "Log file: $Log"
}
