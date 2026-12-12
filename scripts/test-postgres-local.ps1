param(
    [string] $ServerBin = (Join-Path $env:USERPROFILE 'AppData\Local\NetLore\local-dev\postgresql\bin'),
    [string] $ClientBin,
    [string] $WorkRoot = $(if ($env:NETLORE_TEST_WORK_ROOT) { $env:NETLORE_TEST_WORK_ROOT } else { Join-Path $PSScriptRoot '..\out' }),
    [string[]] $Suites = @()
)
$ErrorActionPreference = 'Stop'
$initdb = Join-Path $ServerBin 'initdb.exe'
$pgCtl = Join-Path $ServerBin 'pg_ctl.exe'
if (!(Test-Path -LiteralPath $initdb) -or !(Test-Path -LiteralPath $pgCtl)) { throw 'Point ServerBin at PostgreSQL 17 tools.' }
if ($ClientBin -and (
    !(Test-Path -LiteralPath (Join-Path $ClientBin 'pg_dump.exe')) -or
    !(Test-Path -LiteralPath (Join-Path $ClientBin 'pg_restore.exe'))
)) { throw 'ClientBin must contain matching PostgreSQL dump and restore tools.' }

$runRoot = [IO.Path]::GetFullPath($WorkRoot)
$run = Join-Path $runRoot ('phase7-pg-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $run | Out-Null
$data = Join-Path $run 'data'
$log = Join-Path $run 'postgres.log'
$listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0)
$listener.Start()
$port = $listener.LocalEndpoint.Port
$listener.Stop()
$testPass = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(24)).ToLowerInvariant()
$pwfile = Join-Path $run 'init-password'
function Remove-DisposableRun {
    $exact = (Resolve-Path -LiteralPath $run).ProviderPath
    if ((Split-Path -Parent $exact) -ne $runRoot.TrimEnd('\', '/') -or
        (Split-Path -Leaf $exact) -notmatch '^phase7-pg-[a-f0-9]{32}$') { throw 'Unexpected test directory path.' }
    $parent = Get-Item -LiteralPath $exact -Force
    while ($parent) {
        if ($parent.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Test directory has a linked ancestor.' }
        $parent = $parent.Parent
    }
    $pending = [Collections.Generic.Stack[string]]::new()
    $pending.Push($exact)
    while ($pending.Count) {
        foreach ($entry in Get-ChildItem -LiteralPath $pending.Pop() -Force) {
            if ($entry.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Test directory contains a link.' }
            if ($entry.PSIsContainer) { $pending.Push($entry.FullName) }
        }
    }
    Remove-Item -LiteralPath $exact -Recurse -Force
}

$oldAdmin = $env:NETLORE_TEST_ADMIN_URL
$oldRestore = $env:NETLORE_TEST_RESTORE_DIR
$oldClient = $env:NETLORE_PG_BIN
$started = $false
$passed = $false
Push-Location (Split-Path $PSScriptRoot)
try {
    [IO.File]::WriteAllText($pwfile, $testPass)
    try {
        & $initdb -D $data -U postgres -A scram-sha-256 "--pwfile=$pwfile" --locale-provider=builtin --builtin-locale=C.UTF-8 --encoding=UTF8 | Select-Object -Last 3
        if ($LASTEXITCODE -ne 0) { throw 'Disposable cluster initialization failed.' }
    } finally {
        Remove-Item -LiteralPath $pwfile
    }
    & $pgCtl start -D $data -l $log -o "-h 127.0.0.1 -p $port" -w
    if ($LASTEXITCODE -ne 0) { throw 'Disposable cluster startup failed.' }
    $started = $true
    $env:NETLORE_TEST_ADMIN_URL = "postgres://postgres:${testPass}@127.0.0.1:${port}/netlore_test_control"
    $env:NETLORE_TEST_RESTORE_DIR = if ($ClientBin) { Join-Path $run 'backup' } else { $null }
    $env:NETLORE_PG_BIN = $ClientBin
    node --input-type=module -e 'import {Client} from "pg"; const url=new URL(process.env.NETLORE_TEST_ADMIN_URL);url.pathname="/postgres";const client=new Client({connectionString:url.href});await client.connect();try{await client.query("CREATE DATABASE netlore_test_control");}finally{await client.end();}'
    if ($LASTEXITCODE -ne 0) { throw 'Disposable control database creation failed.' }
    node scripts/test-databases.mjs @Suites
    if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL tests failed.' }
    $passed = $true
} finally {
    $env:NETLORE_TEST_ADMIN_URL = $oldAdmin
    $env:NETLORE_TEST_RESTORE_DIR = $oldRestore
    $env:NETLORE_PG_BIN = $oldClient
    Pop-Location
    $pidFile = Join-Path $data 'postmaster.pid'
    if ($started -or (Test-Path -LiteralPath $pidFile)) {
        & $pgCtl stop -D $data -m fast -w
        $stopCode = $LASTEXITCODE
    } else { $stopCode = 0 }
    if ($stopCode -ne 0 -or (Test-Path -LiteralPath $pidFile)) {
        Write-Error "Could not verify shutdown. Preserved disposable test directory $run" -ErrorAction Continue
    } else {
        try {
            if (!$passed -and (Test-Path -LiteralPath $log)) {
                Copy-Item -LiteralPath $log -Destination ($run + '.log')
                Write-Output "Failed PostgreSQL run log: $run.log"
            }
            Remove-DisposableRun
            Write-Output 'Removed the disposable PostgreSQL test directory.'
        } catch {
            Write-Error "Could not clean $run. $($_.Exception.Message)" -ErrorAction Continue
        }
    }
}
