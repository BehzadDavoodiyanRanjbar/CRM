<#
 CRM safe updater for the Windows VPS (service + SQL Server on the same machine).
 What it does, in this order (nothing live is touched until the new version is fully built):
   1. checks everything it needs, 2. unpacks and BUILDS the new version next to the live one (C:\crm-new),
   3. stops the service, backs up the database (verified), 4. swaps folders, runs the database update,
   5. starts the service and checks the site answers. If ANY step fails it automatically puts the old
   folder and the old database back and starts the old version again.
 Run in an Administrator PowerShell:
   powershell -ExecutionPolicy Bypass -File C:\crm-update\update-vps.ps1
 Test without changing anything:   add  -DryRun
#>
param(
  [string]$Zip = 'C:\crm-update\crm-app.zip',
  [string]$AppDir = 'C:\crm',
  [string]$Service = 'CRM',
  [int]$KeepOld = 2,
  [int]$HealthSeconds = 120,
  [int]$Port = 3401,
  [switch]$DryRun
)
$ErrorActionPreference = 'Stop'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$NewDir = "$AppDir-staging"; $OldDir = "$AppDir-old-$stamp"; $FailDir = "$AppDir-failed-$stamp"
$LogDir = 'C:\crm-update\logs'; New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$Log = Join-Path $LogDir "update-vps-$stamp.log"
Start-Transcript -Path $Log | Out-Null

function Say([string]$m) { Write-Host ("[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m) }
function Fail([string]$m) { throw $m }
# run a native program; fail on non-zero exit code
function Exec([string]$exe, [string[]]$a) {
  $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try { & $exe @a; $code = $LASTEXITCODE } finally { $ErrorActionPreference = $old }
  if ($code -ne 0) { Fail "$exe failed (exit code $code)" }
}
# robocopy: exit codes 0-7 are success
function Robo([string]$from, [string]$to, [string[]]$extra) {
  $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try { & robocopy $from $to /E /NFL /NDL /NJH /NJS /NP /R:2 /W:2 @extra | Out-Null; $code = $LASTEXITCODE } finally { $ErrorActionPreference = $old }
  if ($code -ge 8) { Fail "robocopy failed ($from -> $to), code $code" }
}
function Read-EnvFile([string]$path) {
  $h = @{}
  foreach ($l in (Get-Content -LiteralPath $path -Encoding UTF8)) {
    if ($l -match '^\s*#') { continue }
    if ($l -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*"?(.*?)"?\s*$') { $h[$Matches[1]] = $Matches[2] }
  }
  return $h
}
function Parse-DbUrl([string]$u) {
  if ($u -notmatch '^mssql://([^:@/]+):([^@]*)@([^:/?]+)(?::(\d+))?/([^?]+)') { Fail 'DATABASE_URL in .env is not in the expected mssql://user:password@host:port/database form' }
  $port = '1433'; if ($Matches[4]) { $port = $Matches[4] }
  return @{ User = [uri]::UnescapeDataString($Matches[1]); Pass = [uri]::UnescapeDataString($Matches[2]); Host = $Matches[3]; Port = $port; Db = $Matches[5] }
}
$script:Sql = $null
function Sql([string]$q, [switch]$Scalar) {
  $a = @('-S', ($script:Sql.Host + ',' + $script:Sql.Port), '-C', '-b', '-d', 'master', '-Q', $q)
  if ($script:Sql.Integrated) { $a += '-E' } else { $a += @('-U', $script:Sql.User); $env:SQLCMDPASSWORD = $script:Sql.Pass }
  if ($Scalar) { $a += @('-h', '-1', '-W') }
  $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try { $out = & sqlcmd @a 2>&1; $code = $LASTEXITCODE } finally { $ErrorActionPreference = $old }
  if ($code -ne 0) { Fail ("sqlcmd failed: " + ($out -join ' ')) }
  return ($out | ForEach-Object { "$_".Trim() } | Where-Object { $_ })
}
# file names inside the zip are UTF-8 (the template files have Persian names): extract with an explicit encoding
function Expand-Zip([string]$zip, [string]$dest) {
  try {
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [System.IO.Compression.ZipFile]::ExtractToDirectory($zip, $dest, [System.Text.Encoding]::UTF8)
  } catch {
    if (Test-Path -LiteralPath $dest) { Remove-Item -LiteralPath $dest -Recurse -Force }
    Say 'note: using the standard unzip (older Windows)'
    Expand-Archive -LiteralPath $zip -DestinationPath $dest -Force
  }
}
function Test-Health([int]$port, [int]$seconds) {
  $end = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $end) {
    try { $r = Invoke-WebRequest -Uri "http://127.0.0.1:$port/login" -UseBasicParsing -TimeoutSec 10; if ($r.StatusCode -eq 200) { return $true } } catch { }
    Start-Sleep -Seconds 3
  }
  return $false
}
function Stop-App {
  $s = Get-Service -Name $Service -ErrorAction Stop
  if ($s.Status -ne 'Stopped') { Stop-Service -Name $Service -Force; $s.WaitForStatus('Stopped', '00:01:30') }
  # leftover node processes that still run from the app folder would block the folder rename
  Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -and $_.CommandLine -like "*$AppDir*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Seconds 2
}
function Rename-Retry([string]$from, [string]$toName) {
  for ($i = 1; $i -le 6; $i++) {
    try { Rename-Item -LiteralPath $from -NewName $toName -ErrorAction Stop; return } catch { if ($i -eq 6) { Fail "cannot rename $from (a window or program is using the folder; close PowerShell/Explorer windows opened inside it): $($_.Exception.Message)" }; Start-Sleep -Seconds 3 }
  }
}

# state used by the rollback
$swapped = $false; $dbTouched = $false; $bakPath = $null; $stopped = $false; $port = '3401'; $isMssql = $true; $okDone = $false; $createdNew = $false

function Do-Rollback {
  Say '!!! UPDATE FAILED - putting the old version back automatically'
  try {
    Stop-App
    if ($swapped) { # $swapped = the old folder was already moved aside
      if (Test-Path -LiteralPath $AppDir) { Rename-Retry $AppDir (Split-Path $FailDir -Leaf) }
      Rename-Retry $OldDir (Split-Path $AppDir -Leaf)
      Say 'old program folder restored'
    }
    if ($dbTouched -and $isMssql -and $bakPath) {
      Say 'restoring the database from the pre-update backup ...'
      $d = $script:Sql.Db
      [void](Sql "ALTER DATABASE [$d] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; RESTORE DATABASE [$d] FROM DISK = N'$bakPath' WITH REPLACE, RECOVERY; ALTER DATABASE [$d] SET MULTI_USER")
      Say 'database restored'
    }
    Start-Service -Name $Service
    if (Test-Health ([int]$port) $HealthSeconds) { Say 'ROLLED BACK OK - the old version is running again. Nothing was lost.' }
    else { Say ('ROLLBACK DONE BUT THE SITE DOES NOT ANSWER YET - send the log file to the developer: ' + $Log) }
  } catch {
    Say ('ROLLBACK ALSO FAILED: ' + $_.Exception.Message)
    Say "MANUAL RECOVERY: old folder = $OldDir ; database backup = $bakPath ; log = $Log"
  }
}

try {
  Set-Location -Path ($env:SystemDrive + '\')
  Say "CRM update (VPS)  stamp=$stamp  log=$Log"
  # ---------- 1. checks ----------
  $adm = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  if (-not $adm) { Fail 'Run this in an ADMINISTRATOR PowerShell (right-click PowerShell > Run as administrator).' }
  if (-not (Test-Path -LiteralPath $Zip)) { Fail "Update file not found: $Zip" }
  if (-not (Test-Path -LiteralPath "$AppDir\.env")) { Fail "$AppDir\.env not found - wrong folder?" }
  if (Test-Path -LiteralPath $NewDir) { Fail "$NewDir already exists (left over from an earlier try). Check it is not needed, then rename or delete it and run again." }
  if (-not (Get-Service -Name $Service -ErrorAction SilentlyContinue)) { Fail "Windows service '$Service' not found" }
  foreach ($c in 'node', 'npm') { if (-not (Get-Command $c -ErrorAction SilentlyContinue)) { Fail "$c is not installed / not in PATH" } }
  $drive = (Get-Item -LiteralPath $AppDir).PSDrive; $freeGB = [math]::Round($drive.Free / 1GB, 1)
  if ($freeGB -lt 4) { Fail "Only $freeGB GB free on drive $($drive.Name): - need at least 4 GB. Free some space (delete old crm-old-* folders) and run again." }
  Say "free disk space: $freeGB GB"
  $envv = Read-EnvFile "$AppDir\.env"
  $port = [string]$Port   # the VPS site port (3401); the PORT line in .env is deliberately ignored
  $isMssql = ($envv['DB_DIALECT'] -eq 'mssql')
  if ($isMssql) {
    if (-not (Get-Command sqlcmd -ErrorAction SilentlyContinue)) { Fail 'sqlcmd is not installed / not in PATH (needed for the database backup)' }
    $script:Sql = Parse-DbUrl $envv['DATABASE_URL']
    $isSa = [string](Sql 'SET NOCOUNT ON; SELECT IS_SRVROLEMEMBER(''sysadmin'')' -Scalar | Select-Object -First 1)
    if ($isSa -ne '1') {
      # first try the Windows login of the person running this script (works even if the 'sa' login is disabled)
      $script:Sql.Integrated = $true
      try { $isSa = [string](Sql 'SET NOCOUNT ON; SELECT IS_SRVROLEMEMBER(''sysadmin'')' -Scalar | Select-Object -First 1) } catch { $isSa = '0' }
      if ($isSa -eq '1') { Say 'using your Windows login for the database backup (no password needed)' }
      else {
        $script:Sql.Integrated = $false
        Say "database user '$($script:Sql.User)' cannot back up / restore the whole database - enter the SQL Server 'sa' password (not saved anywhere):"
        $sec = Read-Host -AsSecureString 'sa password'
        $script:Sql.User = 'sa'; $script:Sql.Pass = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
        $isSa = [string](Sql 'SET NOCOUNT ON; SELECT IS_SRVROLEMEMBER(''sysadmin'')' -Scalar | Select-Object -First 1)
        if ($isSa -ne '1') { Fail 'that login is not a SQL Server administrator' }
      }
    }
    $bakDir = [string](Sql 'SET NOCOUNT ON; SELECT CAST(SERVERPROPERTY(''InstanceDefaultBackupPath'') AS nvarchar(512))' -Scalar | Select-Object -First 1)
    if (-not $bakDir) { Fail 'SQL Server did not report its backup folder' }
    $dbn = $script:Sql.Db
    $cnt = [string](Sql "SET NOCOUNT ON; SELECT COUNT(*) FROM [$dbn].sys.tables" -Scalar | Select-Object -First 1)
    Say "database '$dbn' reachable ($cnt tables); backup folder: $bakDir"
  } else { Say 'database type is not mssql (file database): the data folder is backed up with the old program folder' }
  $svc = Get-Service -Name $Service; Say "service '$Service' is $($svc.Status); site port $port"
  if ($DryRun) { Say 'DRY RUN finished: every check passed. Nothing was changed.'; $okDone = $true; return }

  # ---------- 2. build the new version next to the live one ----------
  Say 'unpacking the update ...'
  $createdNew = $true
  Expand-Zip $Zip $NewDir
  foreach ($f in 'package.json', 'drizzle', 'src', 'scripts\prepare.mjs') { if (-not (Test-Path -LiteralPath "$NewDir\$f")) { Fail "the update file looks incomplete (missing $f)" } }
  Copy-Item -LiteralPath "$AppDir\.env" -Destination "$NewDir\.env" -Force
  if (Test-Path -LiteralPath "$AppDir\node_modules") { Say 'copying installed packages (saves a long download) ...'; Robo "$AppDir\node_modules" "$NewDir\node_modules" @('/MT:8') }
  Push-Location $NewDir
  try {
    Say 'installing packages if they changed ...'; Exec 'node' @('scripts/prepare.mjs', 'deps')
    Say 'building the new version (a few minutes) ...'; Exec 'node' @('scripts/prepare.mjs', 'build')
  } finally { Pop-Location }
  if (-not (Test-Path -LiteralPath "$NewDir\.next\BUILD_ID")) { Fail 'the build did not finish' }
  Say 'new version built successfully (the live site was not touched so far)'

  # ---------- 3. short downtime starts here ----------
  Say 'stopping the live service ...'; Stop-App; $stopped = $true
  if ($isMssql) {
    $bakName = "$($script:Sql.Db)_pre_update_$stamp.bak"; $bakPath = (($bakDir.TrimEnd('\')) + '\' + $bakName)
    Say "backing up the database to $bakPath ..."
    [void](Sql "BACKUP DATABASE [$($script:Sql.Db)] TO DISK = N'$bakPath' WITH INIT, CHECKSUM")
    [void](Sql "RESTORE VERIFYONLY FROM DISK = N'$bakPath' WITH CHECKSUM")
    Say 'backup verified'
    try { New-Item -ItemType Directory -Force -Path "C:\crm-backups\$stamp" | Out-Null; Copy-Item -LiteralPath $bakPath -Destination "C:\crm-backups\$stamp\$bakName" -Force; Say "extra copy: C:\crm-backups\$stamp\$bakName" } catch { Say 'note: could not make the extra copy (the backup itself is fine)' }
  }
  Say 'syncing uploaded files to the new folder ...'
  if (Test-Path -LiteralPath "$AppDir\data") { Robo "$AppDir\data" "$NewDir\data" @('/MIR', '/MT:8') }
  Say 'switching folders ...'
  Rename-Retry $AppDir (Split-Path $OldDir -Leaf)
  $swapped = $true
  Rename-Retry $NewDir (Split-Path $AppDir -Leaf)
  Say 'updating the database structure ...'
  $dbTouched = $true
  Push-Location $AppDir
  try { Exec 'npm' @('run', 'setup') } finally { Pop-Location }
  Say 'starting the service ...'
  Start-Service -Name $Service
  if (-not (Test-Health ([int]$port) $HealthSeconds)) { Fail "the site did not answer on port $port within $HealthSeconds seconds" }
  $okDone = $true
  Say '=============================================================='
  Say 'UPDATE SUCCEEDED - the new version is running.'
  Say "old version kept for rollback:  $OldDir"
  if ($bakPath) { Say "database backup:                $bakPath" }
  Say 'Please open the site and check an invoice and a customer. If something looks wrong, tell the developer: the old folder and the database backup above are kept.'
  # keep only the newest old folders
  Get-ChildItem -Path (Split-Path $AppDir -Parent) -Directory -Filter ((Split-Path $AppDir -Leaf) + '-old-*') | Sort-Object Name -Descending | Select-Object -Skip $KeepOld | ForEach-Object { Say "removing old folder $($_.FullName)"; Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue }
}
catch {
  Say ('ERROR: ' + $_.Exception.Message)
  if ($stopped) { Do-Rollback; if ($createdNew -and (Test-Path -LiteralPath $NewDir)) { try { Remove-Item -LiteralPath $NewDir -Recurse -Force } catch { } } }
  else {
    Say 'The live site was NOT touched. Nothing to roll back.'
    if ($createdNew -and (Test-Path -LiteralPath $NewDir)) { try { Remove-Item -LiteralPath $NewDir -Recurse -Force } catch { } }
  }
}
finally {
  if ($okDone) { Say 'finished OK' }
  Stop-Transcript | Out-Null
  Write-Host "Log file: $Log"
}
