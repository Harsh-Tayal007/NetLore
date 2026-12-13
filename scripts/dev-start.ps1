[CmdletBinding()]
param(
    [ValidateSet('start','status','all','worker','services','stop')]
    [string] $Mode = 'start',
    [switch] $Migrate,
    [string] $PostgresRoot = $env:NETLORE_LOCAL_PG_ROOT,
    [string] $ServerBin = $env:NETLORE_LOCAL_PG_BIN,
    [string] $DataDir = $env:NETLORE_LOCAL_PG_DATA
)

$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
if (!$IsWindows) { throw 'Use an independently managed PostgreSQL instance and npm run dev on this operating system.' }
if (!$PostgresRoot) {
    $defaultRoot = Join-Path $env:LOCALAPPDATA 'NetLore/local-dev'
    $profileRoot = Join-Path $env:USERPROFILE 'AppData/Local/NetLore/local-dev'
    $PostgresRoot = if (Test-Path -LiteralPath (Join-Path $defaultRoot 'postgresql/bin/pg_ctl.exe') -PathType Leaf) { $defaultRoot } else { $profileRoot }
}
if (!$ServerBin) { $ServerBin = Join-Path $PostgresRoot 'postgresql/bin' }
if (!$DataDir) { $DataDir = Join-Path $PostgresRoot 'data' }
$pgCtl = Join-Path $ServerBin 'pg_ctl.exe'
$node = Get-Command node -CommandType Application -ErrorAction Stop | Select-Object -First 1
$npm = Get-Command npm.cmd -CommandType Application -ErrorAction Stop | Select-Object -First 1
if (!(Test-Path -LiteralPath $pgCtl -PathType Leaf)) { throw 'PostgreSQL pg_ctl.exe is missing. Set NETLORE_LOCAL_PG_BIN.' }
if (!(Test-Path -LiteralPath (Join-Path $DataDir 'PG_VERSION') -PathType Leaf)) { throw 'A valid local PostgreSQL data directory is required. Set NETLORE_LOCAL_PG_DATA.' }
$DataDir = (Resolve-Path -LiteralPath $DataDir).ProviderPath

Push-Location $project
try {
    $configMode = if ($Migrate) { 'migration' } elseif ($Mode -in 'all','worker') { 'worker' } else { 'runtime' }
    $result = & $node.Source scripts/local-dev-config.mjs $configMode
    if ($LASTEXITCODE -ne 0) { throw 'Local configuration validation failed.' }
    $settings = $result | ConvertFrom-Json
    & $pgCtl status -D $DataDir | Out-Null
    $status = $LASTEXITCODE
    if ($status -notin 0,3) { throw "pg_ctl status failed with exit code $status." }
    if ($status -eq 3) {
        if ($Mode -in 'status','services','stop') {
            Write-Output 'The configured local PostgreSQL cluster is stopped.'
            if ($Mode -eq 'services') { & $node.Source scripts/dev-stack.mjs status }
            if ($Mode -eq 'stop') { exit 0 }
            exit 3
        }
        $probe = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback,[int]$settings.port)
        try { $probe.Start() }
        catch { throw 'The configured PostgreSQL port is already in use. Check the existing local instance.' }
        finally { $probe.Stop() }
        $log = Join-Path (Split-Path -Parent $DataDir) 'netlore-dev-postgres.log'
        & $pgCtl start -D $DataDir -l $log -o "-h 127.0.0.1 -p $($settings.port)" -w -t 15
        if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL could not start. Check the local PostgreSQL log.' }
    }
    $pidFile = Get-Content -LiteralPath (Join-Path $DataDir 'postmaster.pid') -TotalCount 4
    if ($pidFile.Count -ne 4 -or $pidFile[3] -ne [string]$settings.port) {
        throw 'The configured database port does not match the running cluster.'
    }
    if ($Mode -eq 'stop') {
        & $pgCtl stop -D $DataDir -m smart -w -t 15
        exit $LASTEXITCODE
    }
    Write-Output "Local PostgreSQL ready on loopback port $($settings.port)."
    if ($Mode -eq 'status') { exit 0 }
    if ($Mode -in 'services','all') {
        & $node.Source --import tsx scripts/dev-database.mjs $Mode $pidFile[2]
        $schemaStatus = $LASTEXITCODE
        if ($schemaStatus -ne 0 -and $Mode -eq 'all') { throw 'Managed startup stopped before launching services.' }
    }
    if ($Mode -eq 'services') {
        & $node.Source scripts/dev-stack.mjs status
        if ($schemaStatus -ne 0) { exit $schemaStatus }
        exit $LASTEXITCODE
    }
    if ($Migrate -and $Mode -ne 'all') {
        & $npm.Source run db:migrate
        if ($LASTEXITCODE -ne 0) { throw 'Local database migration failed.' }
    }
    $services = if ($Mode -eq 'start') { 'app' } else { $Mode }
    & $node.Source scripts/dev-stack.mjs $services
    exit $LASTEXITCODE
}
finally { Pop-Location }
