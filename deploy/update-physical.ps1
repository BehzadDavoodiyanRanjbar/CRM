<#
 CRM safe updater for the physical server (Docker: sqlserver + app).
 Order (the running site is not touched until the new image is fully built):
   1. checks, 2. unpacks the update to C:\crm-new and BUILDS the new image (old site keeps running),
   3. stops only the app, backs up the database (verified), 4. swaps folders, starts the new app
   (the app updates the database structure by itself on start), 5. checks the site answers.
 If ANY step fails it automatically restores the old folder, the old image and the old database.
 Run in PowerShell (Docker Desktop must be running):
   powershell -ExecutionPolicy Bypass -File C:\crm-update\update-physical.ps1
 Test without changing anything:   add  -DryRun
#>
param(
  [string]$Zip = 'C:\crm-update\crm-app.zip',
  [string]$AppDir = 'C:\crm',
  [string]$BackupRoot = 'C:\crm-backups',
  [int]$Port = 3003,
  [int]$KeepOld = 2,
  [int]$HealthSeconds = 300,
  [switch]$DryRun
)
$ErrorActionPreference = 'Stop'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$NewDir = "$AppDir-staging"; $OldDir = "$AppDir-old-$stamp"; $FailDir = "$AppDir-failed-$stamp"
$LogDir = 'C:\crm-update\logs'; New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$Log = Join-Path $LogDir "update-physical-$stamp.log"
Start-Transcript -Path $Log | Out-Null

function Say([string]$m) { Write-Host ("[{0}] {1}" -f (Get-Date -Format 'HH:mm:ss'), $m) }
function Fail([string]$m) { throw $m }
function Exec([string]$exe, [string[]]$a) {
  $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try { & $exe @a; $code = $LASTEXITCODE } finally { $ErrorActionPreference = $old }
  if ($code -ne 0) { Fail "$exe $($a[0]) failed (exit code $code)" }
}
# run docker and return its text output (errors are ignored; check the result yourself)
function Cap([string[]]$a) {
  $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try { $o = & docker @a 2>$null } finally { $ErrorActionPreference = $old }
  return ($o | ForEach-Object { "$_".Trim() } | Where-Object { $_ })
}
function Robo([string]$from, [string]$to, [string[]]$extra) {
  $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
  try { & robocopy $from $to /E /NFL /NDL /NJH /NJS /NP /R:2 /W:2 @extra | Out-Null; $code = $LASTEXITCODE } finally { $ErrorActionPreference = $old }
  if ($code -ge 8) { Fail "robocopy failed ($from -> $to), code $code" }
}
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
function Rename-Retry([string]$from, [string]$toName) {
  for ($i = 1; $i -le 6; $i++) {
    try { Rename-Item -LiteralPath $from -NewName $toName -ErrorAction Stop; return } catch { if ($i -eq 6) { Fail "cannot rename $from (close PowerShell/Explorer windows opened inside it): $($_.Exception.Message)" }; Start-Sleep -Seconds 3 }
  }
}
# compose command inside a folder (project name fixed so volumes/containers are the same everywhere)
function Compose([string]$dir, [string[]]$a) {
  Push-Location $dir
  try { Exec 'docker' (@('compose', '-p', $script:P) + $a) } finally { Pop-Location }
}
function ComposeCap([string]$dir, [string[]]$a) {
  Push-Location $dir
  try { return (Cap (@('compose', '-p', $script:P) + $a)) } finally { Pop-Location }
}
function Test-Health([int]$port, [int]$seconds, [string]$dir) {
  $end = (Get-Date).AddSeconds($seconds)
  while ((Get-Date) -lt $end) {
    try { $r = Invoke-WebRequest -Uri "http://127.0.0.1:$port/login" -UseBasicParsing -TimeoutSec 10; if ($r.StatusCode -eq 200) { return $true } } catch { }
    $id = ComposeCap $dir @('ps', '-a', '-q', 'app') | Select-Object -First 1
    if ($id) { $st = Cap @('inspect', '-f', '{{.State.Status}}', $id) | Select-Object -First 1; if ($st -eq 'exited' -or $st -eq 'dead') { Say 'the app container stopped (see: docker compose logs app)'; return $false } }
    Start-Sleep -Seconds 4
  }
  return $false
}

# helper executed INSIDE the sql server container (written here so quoting problems cannot happen)
$DbOp = @'
#!/bin/bash
export SQLCMDPASSWORD="$MSSQL_SA_PASSWORD"
S=/opt/mssql-tools18/bin/sqlcmd
case "$1" in
  count)   $S -C -S localhost -U sa -b -h -1 -W -Q "SET NOCOUNT ON; SELECT COUNT(*) FROM [CRM].sys.tables" ;;
  backup)  $S -C -S localhost -U sa -b -Q "BACKUP DATABASE [CRM] TO DISK = N'$2' WITH INIT, CHECKSUM" && $S -C -S localhost -U sa -b -Q "RESTORE VERIFYONLY FROM DISK = N'$2' WITH CHECKSUM" ;;
  restore) $S -C -S localhost -U sa -b -Q "ALTER DATABASE [CRM] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; RESTORE DATABASE [CRM] FROM DISK = N'$2' WITH REPLACE, RECOVERY; ALTER DATABASE [CRM] SET MULTI_USER" ;;
  prune)   ls -t /var/opt/mssql/data/CRM_pre_update_*.bak 2>/dev/null | tail -n +4 | xargs -r rm -f ;;
esac
'@
function DbOp([string[]]$a, [switch]$Capture) {
  $h = Join-Path $env:TEMP 'crm-dbop.sh'
  [System.IO.File]::WriteAllText($h, ($DbOp -replace "`r`n", "`n"), (New-Object System.Text.UTF8Encoding($false)))
  Exec 'docker' @('cp', $h, ($script:SqlId + ':/tmp/crm-dbop.sh'))
  $args2 = @('exec', $script:SqlId, 'bash', '/tmp/crm-dbop.sh') + $a
  if ($Capture) { $o = Cap $args2; if (-not $o) { Fail 'the database did not answer' }; return $o }
  Exec 'docker' $args2
}

$script:P = 'crm'; $script:SqlId = $null
$stopped = $false; $swapped = $false; $dbTouched = $false; $bakIn = $null; $bakHost = $null; $img = 'crm-app'; $rbTag = $null; $okDone = $false; $createdNew = $false

function Do-Rollback {
  Say '!!! UPDATE FAILED - putting the old version back automatically'
  try {
    if (Test-Path -LiteralPath $AppDir) { try { Compose $AppDir @('stop', 'app') } catch { } ; try { Compose $AppDir @('rm', '-f', 'app') } catch { } }
    if ($dbTouched -and $bakIn) {
      Say 'restoring the database from the pre-update backup ...'
      Compose $AppDir @('up', '-d', 'sqlserver')
      $script:SqlId = ComposeCap $AppDir @('ps', '-q', 'sqlserver') | Select-Object -First 1
      if (-not (Cap @('exec', $script:SqlId, 'ls', $bakIn)) -and $bakHost -and (Test-Path -LiteralPath $bakHost)) { Exec 'docker' @('cp', $bakHost, ($script:SqlId + ':' + $bakIn)) }
      DbOp @('restore', $bakIn); Say 'database restored'
    }
    if ($swapped) {
      if (Test-Path -LiteralPath $AppDir) { Rename-Retry $AppDir (Split-Path $FailDir -Leaf) }
      Rename-Retry $OldDir (Split-Path $AppDir -Leaf); Say 'old program folder restored'
    }
    if ($rbTag) { Exec 'docker' @('tag', $rbTag, $img); Say 'old image restored' }
    Compose $AppDir @('up', '-d', '--no-build', 'app')
    if (Test-Health $Port $HealthSeconds $AppDir) { Say 'ROLLED BACK OK - the old version is running again. Nothing was lost.' }
    else { Say ('ROLLBACK DONE BUT THE SITE DOES NOT ANSWER YET - send the log file to the developer: ' + $Log) }
  } catch {
    Say ('ROLLBACK ALSO FAILED: ' + $_.Exception.Message)
    Say "MANUAL RECOVERY: old folder = $OldDir ; database backup (inside sql container) = $bakIn ; copy on disk = $bakHost ; log = $Log"
  }
}

try {
  Set-Location -Path ($env:SystemDrive + '\')
  Say "CRM update (physical server)  stamp=$stamp  log=$Log"
  # ---------- 1. checks ----------
  if (-not (Test-Path -LiteralPath $Zip)) { Fail "Update file not found: $Zip" }
  if (-not (Test-Path -LiteralPath "$AppDir\docker-compose.yml")) { Fail "$AppDir\docker-compose.yml not found - wrong folder?" }
  if (-not (Test-Path -LiteralPath "$AppDir\.env")) { Fail "$AppDir\.env not found" }
  if (Test-Path -LiteralPath $NewDir) { Fail "$NewDir already exists (left over from an earlier try). Check it is not needed, then rename or delete it and run again." }
  if (-not (Get-Command docker -ErrorAction SilentlyContinue)) { Fail 'docker is not installed / not in PATH' }
  $old = $ErrorActionPreference; $ErrorActionPreference = 'Continue'; & docker info *> $null; $dc = $LASTEXITCODE; $ErrorActionPreference = $old
  if ($dc -ne 0) { Fail 'Docker is not running - start Docker Desktop, wait until it says "running", then run again.' }
  $freeGB = [math]::Round((Get-Item -LiteralPath $AppDir).PSDrive.Free / 1GB, 1)
  if ($freeGB -lt 8) { Fail "Only $freeGB GB free on the drive - need at least 8 GB for the new image. Free some space and run again." }
  Say "free disk space: $freeGB GB"
  # find the compose project the running app belongs to
  $aid = ComposeCap $AppDir @('ps', '-a', '-q', 'app') | Select-Object -First 1
  if ($aid) {
    $lj = Cap @('inspect', '-f', '{{json .Config.Labels}}', $aid) | Select-Object -First 1
    if ($lj) { try { $pp = ($lj | ConvertFrom-Json).'com.docker.compose.project'; if ($pp) { $script:P = $pp } } catch { } }
    $ii = Cap @('inspect', '-f', '{{.Config.Image}}', $aid) | Select-Object -First 1
    if ($ii) { $img = ($ii -replace ':latest$', '') }
  } else { $img = $script:P + '-app' }
  Say "compose project: $($script:P) ; app image: $img"
  $script:SqlId = ComposeCap $AppDir @('ps', '--status', 'running', '-q', 'sqlserver') | Select-Object -First 1
  if (-not $script:SqlId) { Fail 'the sqlserver container is not running (start it with: docker compose up -d sqlserver)' }
  $cnt = [string](DbOp @('count') -Capture | Select-Object -First 1)
  Say "database reachable ($cnt tables)"
  if ($DryRun) { Say 'DRY RUN finished: every check passed. Nothing was changed.'; $okDone = $true; return }

  # ---------- 2. build the new image while the old site keeps running ----------
  Say 'unpacking the update ...'
  $createdNew = $true
  Expand-Zip $Zip $NewDir
  foreach ($f in 'package.json', 'Dockerfile', 'docker-compose.yml', 'drizzle', 'src') { if (-not (Test-Path -LiteralPath "$NewDir\$f")) { Fail "the update file looks incomplete (missing $f)" } }
  Copy-Item -LiteralPath "$AppDir\.env" -Destination "$NewDir\.env" -Force
  $oldId = Cap @('image', 'inspect', '-f', '{{.Id}}', $img) | Select-Object -First 1
  if ($oldId) { $rbTag = "${img}:rollback-$stamp"; Exec 'docker' @('tag', $img, $rbTag); Say "old image kept as $rbTag" }
  Say 'building the new image (several minutes; the site stays up) ...'
  Compose $NewDir @('build', 'app')
  $newId = Cap @('image', 'inspect', '-f', '{{.Id}}', $img) | Select-Object -First 1
  if (-not $newId) { Fail 'the build did not produce an image' }
  Say 'new image built successfully (the running site was not touched so far)'

  # ---------- 3. short downtime starts here ----------
  Say 'stopping the app (the database keeps running) ...'
  Compose $AppDir @('stop', 'app'); $stopped = $true
  $bakIn = "/var/opt/mssql/data/CRM_pre_update_$stamp.bak"
  Say "backing up the database inside the sql container: $bakIn ..."
  DbOp @('backup', $bakIn); Say 'backup verified'
  New-Item -ItemType Directory -Force -Path "$BackupRoot\$stamp" | Out-Null
  $bakHost = "$BackupRoot\$stamp\CRM_pre_update_$stamp.bak"
  try { Exec 'docker' @('cp', ($script:SqlId + ':' + $bakIn), $bakHost); Say "extra copy on disk: $bakHost" } catch { Say 'note: could not copy the backup out of the container (the backup itself is fine)'; $bakHost = $null }
  Say 'syncing uploaded files to the new folder ...'
  if (Test-Path -LiteralPath "$AppDir\data") { Robo "$AppDir\data" "$NewDir\data" @('/MIR', '/MT:8') }
  Say 'switching folders ...'
  Rename-Retry $AppDir (Split-Path $OldDir -Leaf)
  $swapped = $true
  Rename-Retry $NewDir (Split-Path $AppDir -Leaf)
  Say 'starting the new app (it updates the database structure on start) ...'
  $dbTouched = $true
  Compose $AppDir @('up', '-d', '--no-build', 'app')
  if (-not (Test-Health $Port $HealthSeconds $AppDir)) { Fail "the site did not answer on port $Port within $HealthSeconds seconds" }
  $okDone = $true
  Say '=============================================================='
  Say 'UPDATE SUCCEEDED - the new version is running.'
  Say "old version kept for rollback:  $OldDir  (image $rbTag)"
  Say "database backup:                $bakHost"
  Say 'Please open the site and check an invoice and a customer. If something looks wrong, tell the developer: the old folder, old image and database backup above are kept.'
  # tidy up: old folders, old rollback images, old backups inside the container, unused image layers
  Get-ChildItem -Path (Split-Path $AppDir -Parent) -Directory -Filter ((Split-Path $AppDir -Leaf) + '-old-*') | Sort-Object Name -Descending | Select-Object -Skip $KeepOld | ForEach-Object { Say "removing old folder $($_.FullName)"; Remove-Item -LiteralPath $_.FullName -Recurse -Force -ErrorAction SilentlyContinue }
  Cap @('images', '--format', '{{.Tag}}', $img) | Where-Object { $_ -like 'rollback-*' } | Sort-Object -Descending | Select-Object -Skip $KeepOld | ForEach-Object { Say "removing old image tag $_"; [void](Cap @('rmi', "${img}:$_")) }
  try { $script:SqlId = ComposeCap $AppDir @('ps', '-q', 'sqlserver') | Select-Object -First 1; if ($script:SqlId) { DbOp @('prune') } } catch { }
  [void](Cap @('image', 'prune', '-f'))
}
catch {
  Say ('ERROR: ' + $_.Exception.Message)
  if ($stopped) { Do-Rollback; if ($createdNew -and (Test-Path -LiteralPath $NewDir)) { try { Remove-Item -LiteralPath $NewDir -Recurse -Force } catch { } } }
  else {
    Say 'The running site was NOT touched. Nothing to roll back.'
    if ($rbTag) { [void](Cap @('rmi', $rbTag)) }
    if ($createdNew -and (Test-Path -LiteralPath $NewDir)) { try { Remove-Item -LiteralPath $NewDir -Recurse -Force } catch { } }
  }
}
finally {
  if ($okDone) { Say 'finished OK' }
  Stop-Transcript | Out-Null
  Write-Host "Log file: $Log"
}
