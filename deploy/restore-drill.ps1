<#
 CRM backup restore test ("restore drill"). It proves a backup can really be restored WITHOUT touching the live database:
   it restores the backup into a temporary database named CRM_drill, checks it (DBCC CHECKDB + table/row counts),
   shows the numbers next to the live ones, and deletes the temporary database again.
 Physical server (Docker):  powershell -ExecutionPolicy Bypass -File C:\crm-update\restore-drill.ps1 -Mode docker
 Windows VPS (admin PowerShell): powershell -ExecutionPolicy Bypass -File C:\crm-update\restore-drill.ps1 -Mode windows
 Optional: -Bak C:\crm-backups\<folder>\<file>.bak  (default: the newest .bak under C:\crm-backups)
#>
param(
  [Parameter(Mandatory = $true)][ValidateSet('docker', 'windows')][string]$Mode,
  [string]$AppDir = 'C:\crm',
  [string]$BackupRoot = 'C:\crm-backups',
  [string]$Bak = ''
)
$ErrorActionPreference = 'Stop'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$LogDir = 'C:\crm-update\logs'; New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$Log = Join-Path $LogDir "restore-drill-$stamp.log"
Start-Transcript -Path $Log | Out-Null
function Say([string]$m) { Write-Host ("[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m) }
$script:P = 'crm'; $script:SqlId = $null; $script:Db = $null; $script:Integrated = $false; $dbCreated = $false; $copiedBak = $null

function Cap([string[]]$a) {
  $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try { $o = & docker @a 2>$null } finally { $ErrorActionPreference = $old }
  return ($o | ForEach-Object { "$_".Trim() } | Where-Object { $_ })
}
function Read-EnvFile([string]$path) {
  $h = @{}
  foreach ($l in (Get-Content -LiteralPath $path -Encoding UTF8)) {
    if ($l -match '^\s*#') { continue }
    if ($l -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*"?(.*?)"?\s*$') { $h[$Matches[1]] = $Matches[2] }
  }
  return $h
}
# run a T-SQL text and return its output lines (throws on error)
function RunSql([string]$sql) {
  $f = Join-Path $env:TEMP 'crm-drill.sql'; [System.IO.File]::WriteAllText($f, "SET NOCOUNT ON;`n" + $sql, (New-Object System.Text.UTF8Encoding($false)))
  $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try {
    if ($Mode -eq 'docker') {
      $sh = Join-Path $env:TEMP 'crm-drill.sh'
      [System.IO.File]::WriteAllText($sh, "#!/bin/bash`nexport SQLCMDPASSWORD=`"`$MSSQL_SA_PASSWORD`"`n/opt/mssql-tools18/bin/sqlcmd -C -S localhost -U sa -b -h -1 -W -i /tmp/crm-drill.sql`n", (New-Object System.Text.UTF8Encoding($false)))
      & docker cp $f ($script:SqlId + ':/tmp/crm-drill.sql') 2>&1 | Out-Null; & docker cp $sh ($script:SqlId + ':/tmp/crm-drill.sh') 2>&1 | Out-Null
      $out = & docker exec $script:SqlId bash /tmp/crm-drill.sh 2>&1; $code = $LASTEXITCODE
    } else {
      $a = @('-S', ($script:Db.Host + ',' + $script:Db.Port), '-C', '-b', '-d', 'master', '-h', '-1', '-W', '-i', $f)
      if ($script:Integrated) { $a += '-E' } else { $a += @('-U', $script:Db.User); $env:SQLCMDPASSWORD = $script:Db.Pass }
      $out = & sqlcmd @a 2>&1; $code = $LASTEXITCODE
    }
  } finally { $ErrorActionPreference = $old }
  if ($code -ne 0) { throw ('SQL failed: ' + (($out | ForEach-Object { "$_" }) -join ' ')) }
  return ($out | ForEach-Object { "$_".Trim() } | Where-Object { $_ })
}
$Counts = @"
SELECT 'tables=' + CAST(COUNT(*) AS varchar(20)) FROM [{DB}].sys.tables;
SELECT 'users=' + CAST(COUNT(*) AS varchar(20)) FROM [{DB}].dbo.users;
SELECT 'customers=' + CAST(COUNT(*) AS varchar(20)) FROM [{DB}].dbo.customers;
SELECT 'invoices=' + CAST(COUNT(*) AS varchar(20)) FROM [{DB}].dbo.invoices;
SELECT 'invoice_items=' + CAST(COUNT(*) AS varchar(20)) FROM [{DB}].dbo.invoice_items;
"@

try {
  Set-Location -Path ($env:SystemDrive + '\')
  Say "CRM restore drill  mode=$Mode  log=$Log"
  if (-not $Bak) {
    $f = Get-ChildItem -Path $BackupRoot -Recurse -Filter '*.bak' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    if (-not $f) { throw "no .bak file found under $BackupRoot (run an update first, or pass -Bak <file>)" }
    $Bak = $f.FullName
  }
  if (-not (Test-Path -LiteralPath $Bak)) { throw "backup file not found: $Bak" }
  $bi = Get-Item -LiteralPath $Bak; Say ("backup file: $Bak  (" + [math]::Round($bi.Length / 1MB, 1) + " MB, made " + $bi.LastWriteTime + ")")
  $dn = 'CRM'
  if ($Mode -eq 'docker') {
    if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { throw 'docker not found' }
    Push-Location $AppDir; try { $script:SqlId = (Cap @('compose', 'ps', '--status', 'running', '-q', 'sqlserver') | Select-Object -First 1) } finally { Pop-Location }
    if (-not $script:SqlId) { throw 'the sqlserver container is not running' }
    $dataDir = '/var/opt/mssql/data/'; $bakIn = '/var/opt/mssql/data/crm_drill.bak'
    & docker cp $Bak ($script:SqlId + ':' + $bakIn) 2>&1 | Out-Null; $copiedBak = $bakIn
  } else {
    $envv = Read-EnvFile "$AppDir\.env"
    if ($envv['DATABASE_URL'] -notmatch '^mssql://([^:@/]+):([^@]*)@([^:/?]+)(?::(\d+))?/([^?]+)') { throw 'DATABASE_URL in .env is not an mssql:// address' }
    $p = '1433'; if ($Matches[4]) { $p = $Matches[4] }
    $script:Db = @{ User = [uri]::UnescapeDataString($Matches[1]); Pass = [uri]::UnescapeDataString($Matches[2]); Host = $Matches[3]; Port = $p; Db = $Matches[5] }; $dn = $script:Db.Db
    $isSa = (RunSql "SELECT IS_SRVROLEMEMBER('sysadmin')" | Select-Object -First 1)
    if ($isSa -ne '1') { $script:Integrated = $true; $isSa = (RunSql "SELECT IS_SRVROLEMEMBER('sysadmin')" | Select-Object -First 1); if ($isSa -ne '1') { throw 'neither the app login nor your Windows login is a SQL Server administrator' } }
    $dataDir = (RunSql "SELECT CAST(SERVERPROPERTY('InstanceDefaultDataPath') AS nvarchar(500))" | Select-Object -First 1)
    $bdir = (RunSql "SELECT CAST(SERVERPROPERTY('InstanceDefaultBackupPath') AS nvarchar(500))" | Select-Object -First 1)
    $copiedBak = (($bdir.TrimEnd('\')) + '\crm_drill.bak'); Copy-Item -LiteralPath $Bak -Destination $copiedBak -Force; $bakIn = $copiedBak
  }
  $mdf = $dataDir + 'CRM_drill.mdf'; $ldf = $dataDir + 'CRM_drill_log.ldf'
  Say 'checking the backup file ...'
  [void](RunSql "RESTORE VERIFYONLY FROM DISK = N'$bakIn' WITH CHECKSUM")
  Say 'restoring into the temporary database CRM_drill ...'
  [void](RunSql "IF DB_ID('CRM_drill') IS NOT NULL BEGIN ALTER DATABASE [CRM_drill] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [CRM_drill]; END")
  [void](RunSql "RESTORE DATABASE [CRM_drill] FROM DISK = N'$bakIn' WITH MOVE N'$dn' TO N'$mdf', MOVE N'${dn}_log' TO N'$ldf', REPLACE, RECOVERY")
  $dbCreated = $true
  Say 'checking the restored database (DBCC CHECKDB) ...'
  [void](RunSql 'DBCC CHECKDB (N''CRM_drill'') WITH NO_INFOMSGS')
  $rest = RunSql ($Counts.Replace('{DB}', 'CRM_drill')); $live = RunSql ($Counts.Replace('{DB}', $dn))
  Say 'numbers  (restored backup  |  live database now):'
  for ($i = 0; $i -lt $rest.Count; $i++) { Write-Host ("   {0,-22} | {1}" -f $rest[$i], $live[$i]) }
  Say '=============================================================='
  Say 'RESTORE DRILL PASSED - this backup can be restored and the data is healthy.'
  Say 'The backup may have fewer rows than the live database if it is older - that is normal.'
}
catch { Say ('RESTORE DRILL FAILED: ' + $_.Exception.Message); Say 'The live database was not touched. Send the log file to the developer.' }
finally {
  try { if ($dbCreated) { [void](RunSql "ALTER DATABASE [CRM_drill] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [CRM_drill]"); Say 'temporary database CRM_drill removed' } } catch { Say ('note: could not remove CRM_drill automatically: ' + $_.Exception.Message) }
  try { if ($copiedBak) { if ($Mode -eq 'docker') { & docker exec $script:SqlId rm -f $copiedBak 2>&1 | Out-Null } else { Remove-Item -LiteralPath $copiedBak -Force -ErrorAction SilentlyContinue } } } catch { }
  Stop-Transcript | Out-Null
  Write-Host "Log file: $Log"
}
