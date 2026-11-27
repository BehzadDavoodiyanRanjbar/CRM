<#
 CRM security check / hardening for the Windows VPS (SQL Server on the same machine as the app).
 Default mode is READ-ONLY: it only reports what is exposed and what is risky.
   powershell -ExecutionPolicy Bypass -File C:\crm-update\harden-vps.ps1
 With -Apply it makes the SAFE fixes, then checks the site still works and UNDOES them if it does not:
   1. adds a Windows Firewall rule that blocks outside access to SQL Server (port 1433) and disables old "allow 1433" rules
   2. (only with -DisableSa) disables the 'sa' login - but only if you can still administer SQL Server with Windows login
 Nothing about the app, the database content or the service is changed. Run in an ADMINISTRATOR PowerShell.
#>
param(
  [string]$AppDir = 'C:\crm',
  [string]$Service = 'CRM',
  [int]$Port = 3401,
  [int]$SqlPort = 1433,
  [switch]$Apply,
  [switch]$DisableSa
)
$ErrorActionPreference = 'Stop'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$LogDir = 'C:\crm-update\logs'; New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$Log = Join-Path $LogDir "harden-vps-$stamp.log"
Start-Transcript -Path $Log | Out-Null
$RuleName = 'CRM-Block-SQL-Inbound'
$script:warn = 0; $script:undo = New-Object System.Collections.ArrayList

function Say([string]$m) { Write-Host ("[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m) }
function Warn([string]$m) { $script:warn++; Write-Host ("   [!] " + $m) -ForegroundColor Yellow }
function Ok([string]$m) { Write-Host ("   [ok] " + $m) -ForegroundColor Green }
function Read-EnvFile([string]$path) {
  $h = @{}
  foreach ($l in (Get-Content -LiteralPath $path -Encoding UTF8)) {
    if ($l -match '^\s*#') { continue }
    if ($l -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*"?(.*?)"?\s*$') { $h[$Matches[1]] = $Matches[2] }
  }
  return $h
}
function Parse-DbUrl([string]$u) {
  if ($u -notmatch '^mssql://([^:@/]+):([^@]*)@([^:/?]+)(?::(\d+))?/([^?]+)') { throw 'DATABASE_URL in .env is not in the expected mssql://user:password@host:port/database form' }
  $port = '1433'; if ($Matches[4]) { $port = $Matches[4] }
  return @{ User = [uri]::UnescapeDataString($Matches[1]); Pass = [uri]::UnescapeDataString($Matches[2]); Host = $Matches[3]; Port = $port; Db = $Matches[5] }
}
# run a query. $integrated = Windows login of the person running this script (needs no password)
function Sql([string]$q, [switch]$Integrated) {
  $a = @('-S', ($script:Db.Host + ',' + $script:Db.Port), '-C', '-b', '-d', 'master', '-h', '-1', '-W', '-Q', ('SET NOCOUNT ON; ' + $q))
  if ($Integrated) { $a += '-E' } else { $a += @('-U', $script:Db.User); $env:SQLCMDPASSWORD = $script:Db.Pass }
  $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try { $out = & sqlcmd @a 2>&1; $code = $LASTEXITCODE } finally { $ErrorActionPreference = $old }
  if ($code -ne 0) { throw ('sqlcmd failed: ' + ($out -join ' ')) }
  return ($out | ForEach-Object { "$_".Trim() } | Where-Object { $_ })
}
function Test-Health([int]$port, [int]$seconds) {
  $end = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $end) {
    try { $r = Invoke-WebRequest -Uri "http://127.0.0.1:$port/login" -UseBasicParsing -TimeoutSec 10; if ($r.StatusCode -eq 200) { return $true } } catch { }
    Start-Sleep -Seconds 3
  }
  return $false
}
function Undo-All {
  Say 'undoing the changes made by this run ...'
  for ($i = $script:undo.Count - 1; $i -ge 0; $i--) { try { & $script:undo[$i] } catch { Say ('undo step failed: ' + $_.Exception.Message) } }
}

try {
  Set-Location -Path ($env:SystemDrive + '\')
  $adm = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  if (-not $adm) { throw 'Run this in an ADMINISTRATOR PowerShell.' }
  if (-not (Test-Path -LiteralPath "$AppDir\.env")) { throw "$AppDir\.env not found" }
  $envv = Read-EnvFile "$AppDir\.env"; $port = [string]$Port   # the VPS site port (3401); PORT in .env is ignored
  if ($envv['DB_DIALECT'] -ne 'mssql') { throw 'this server does not use SQL Server (DB_DIALECT is not mssql) - nothing to harden here' }
  $script:Db = Parse-DbUrl $envv['DATABASE_URL']
  Say ("CRM security check  mode=" + $(if ($Apply) { 'APPLY' } else { 'REPORT ONLY (nothing is changed)' }) + "  log=$Log")

  # ---------- 1. who can reach SQL Server from outside ----------
  Say '1) Network exposure of SQL Server'
  $isLocal = @('127.0.0.1', 'localhost', '::1', '.', '(local)') -contains $script:Db.Host.ToLower()
  if ($isLocal) { Ok "the app connects to SQL Server through '$($script:Db.Host)' (this machine only)" } else { Warn "the app connects to '$($script:Db.Host)' - not the local machine; a firewall block could cut the app off, so firewall changes will be SKIPPED" }
  $listen = @(Get-NetTCPConnection -State Listen -LocalPort $SqlPort -ErrorAction SilentlyContinue)
  if ($listen.Count -eq 0) { Ok "nothing listens on port $SqlPort" }
  else {
    $addrs = ($listen | ForEach-Object { $_.LocalAddress } | Sort-Object -Unique) -join ', '
    if ($addrs -match '0\.0\.0\.0|::$|^::') { Warn "port $SqlPort listens on ALL addresses ($addrs) - reachable from the internet unless a firewall blocks it" } else { Ok "port $SqlPort listens only on: $addrs" }
  }
  $allow = @(Get-NetFirewallRule -Direction Inbound -Action Allow -Enabled True -ErrorAction SilentlyContinue | ForEach-Object {
      $pf = $_ | Get-NetFirewallPortFilter -ErrorAction SilentlyContinue
      if ($pf -and (@($pf.LocalPort) -contains [string]$SqlPort)) { $_ } })
  $block = Get-NetFirewallRule -DisplayName $RuleName -ErrorAction SilentlyContinue
  if (-not $block) { $block = Get-NetFirewallRule -DisplayName 'CRM-Block-TCP-1433' -ErrorAction SilentlyContinue }
  if ($allow.Count -gt 0) { Warn ("firewall rules that ALLOW inbound port ${SqlPort}: " + (($allow | ForEach-Object { $_.DisplayName }) -join ' | ')) } else { Ok "no firewall rule explicitly allows port $SqlPort" }
  if ($block) { Ok "block rule '$RuleName' exists" } else { Warn "no block rule for port $SqlPort yet" }
  $rdp = @(Get-NetTCPConnection -State Listen -LocalPort 3389 -ErrorAction SilentlyContinue)
  if ($rdp.Count -gt 0) { Warn 'Remote Desktop (3389) is open: make sure the Administrator password is strong and, if possible, allow only your own IP in the firewall' }

  # ---------- 2. database logins ----------
  Say '2) Database logins'
  $me = (Sql 'SELECT IS_SRVROLEMEMBER(''sysadmin'')' | Select-Object -First 1)
  $myName = $script:Db.User
  if ($me -eq '1') { Warn "the app's own login '$myName' is a SQL Server ADMINISTRATOR - if the site were hacked the attacker would control the whole server. Best: use a limited login (see deploy\mssql-setup.sql: db_owner on CRM only)" } else { Ok "the app's login '$myName' is not an administrator" }
  $sysadmins = @(Sql 'SELECT m.name + CASE WHEN m.is_disabled=1 THEN '' (disabled)'' ELSE '''' END FROM sys.server_role_members r JOIN sys.server_principals p ON p.principal_id=r.role_principal_id JOIN sys.server_principals m ON m.principal_id=r.member_principal_id WHERE p.name=''sysadmin''' -Integrated:($me -ne '1'))
  Say ('   administrators: ' + ($sysadmins -join ' ; '))
  $sa = (Sql 'SELECT is_disabled FROM sys.server_principals WHERE name=''sa''' -Integrated:($me -ne '1') | Select-Object -First 1)
  if ($sa -eq '1') { Ok "'sa' login is disabled" } else { Warn "'sa' login is ENABLED (the most attacked login). Use a long random password, or disable it after confirming you can administer with the Windows login (run again with -Apply -DisableSa)" }
  $weak = @(Sql 'SELECT name FROM sys.sql_logins WHERE is_policy_checked=0 AND is_disabled=0 AND name NOT LIKE ''##%''' -Integrated:($me -ne '1'))
  if ($weak.Count -gt 0) { Warn ('logins without password policy: ' + ($weak -join ', ') + ' (use long random passwords of 16+ characters)') }
  if ($script:Db.Pass.Length -lt 12) { Warn "the password of '$myName' in .env is short ($($script:Db.Pass.Length) characters) - use 16+ random characters" } else { Ok "the app login password is $($script:Db.Pass.Length) characters" }

  # ---------- 3. other ----------
  Say '3) Other'
  if (-not $envv['SESSION_SECRET'] -or $envv['SESSION_SECRET'].Length -lt 32) { Warn 'SESSION_SECRET in .env is missing or short' } else { Ok 'SESSION_SECRET is long enough' }
  $appPort = @(Get-NetTCPConnection -State Listen -LocalPort ([int]$port) -ErrorAction SilentlyContinue | ForEach-Object { $_.LocalAddress } | Sort-Object -Unique)
  if ($appPort -match '0\.0\.0\.0|::$') { Warn "the app port $port listens on all addresses; only Caddy (80/443) should be open in the firewall - make sure port $port is NOT allowed from outside" }

  if (-not $Apply) {
    Say ("REPORT FINISHED: $($script:warn) warning(s). Nothing was changed. To apply the safe fixes run again with -Apply")
    return
  }

  # ---------- APPLY ----------
  Say 'APPLY: making the safe fixes (the site is checked afterwards; everything is undone if it stops working)'
  if (-not (Test-Health ([int]$port) 20)) { throw "the site does not answer on port $port even BEFORE any change - fix that first" }
  if ($isLocal) {
    foreach ($r in $allow) { $n = $r.Name; Disable-NetFirewallRule -Name $n; Say "disabled allow rule: $($r.DisplayName)"; $script:undo.Add({ Enable-NetFirewallRule -Name $n }.GetNewClosure()) | Out-Null }
    if (-not $block) {
      New-NetFirewallRule -DisplayName $RuleName -Direction Inbound -Protocol TCP -LocalPort $SqlPort -Action Block -Profile Any | Out-Null
      Say "added block rule '$RuleName' for port $SqlPort"; $script:undo.Add({ Remove-NetFirewallRule -DisplayName $RuleName }) | Out-Null
    }
  } else { Say 'firewall changes skipped (database is not local)' }
  if ($DisableSa -and $sa -ne '1') {
    $win = $null; try { $win = (Sql 'SELECT IS_SRVROLEMEMBER(''sysadmin'')' -Integrated | Select-Object -First 1) } catch { }
    if ($win -ne '1') { Warn 'cannot administer SQL Server with your Windows login - NOT disabling sa (you would be locked out)' }
    else {
      [void](Sql 'ALTER LOGIN sa DISABLE' -Integrated); Say "'sa' login disabled"
      $script:undo.Add({ [void](Sql 'ALTER LOGIN sa ENABLE' -Integrated) }) | Out-Null
    }
  }
  Restart-Service -Name $Service -Force
  try { [void](Sql 'SELECT 1') } catch { throw ('the app login can no longer reach the database: ' + $_.Exception.Message) }
  if (-not (Test-Health ([int]$port) 90)) { throw "the site stopped answering after the changes" }
  Say 'the site still works after the changes'
  Say ("DONE: $($script:warn) warning(s) remain (see above). To undo the firewall rule later: Remove-NetFirewallRule -DisplayName $RuleName")
}
catch {
  Say ('ERROR: ' + $_.Exception.Message)
  if ($script:undo.Count -gt 0) { Undo-All; try { Restart-Service -Name $Service -Force; if (Test-Health ([int]$port) 90) { Say 'everything is back as before and the site works' } else { Say 'changes undone but the site does not answer - send the log file to the developer' } } catch { Say ('could not restart the service: ' + $_.Exception.Message) } }
}
finally {
  Stop-Transcript | Out-Null
  Write-Host "Log file: $Log"
}
