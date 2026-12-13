[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Get-Command mvn -ErrorAction Stop | Out-Null
Get-Command pnpm -ErrorAction Stop | Out-Null
$oldMode = $env:VITE_DATA_MODE
$oldApi = $env:VITE_API_BASE_URL
Push-Location $root
try {
    $env:VITE_DATA_MODE = 'api'
    $env:VITE_API_BASE_URL = '/api'
    & mvn clean
    if ($LASTEXITCODE -ne 0) { throw 'Maven clean failed.' }
    & pnpm --dir src/main/ui run build:bundle
    if ($LASTEXITCODE -ne 0) { throw 'UI type-check or build failed.' }
    & mvn package
    if ($LASTEXITCODE -ne 0) { throw 'Maven package failed.' }
    Write-Host 'Application: target/matchroom-backend-0.1.0.jar'
} finally {
    $env:VITE_DATA_MODE = $oldMode
    $env:VITE_API_BASE_URL = $oldApi
    Pop-Location
}
