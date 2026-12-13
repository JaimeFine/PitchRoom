[CmdletBinding()]
param([switch]$SkipBrowser, [string]$Python='python')
. "$PSScriptRoot/resource-tools.ps1"
Assert-InstalledResources
foreach ($tool in @('java','javac','node','pnpm','mvn',$Python)) { Get-Command $tool -ErrorAction Stop | Out-Null }
$pg = Join-Path $ProjectRoot '.runtime/postgres/node_modules/@embedded-postgres/windows-x64/native/bin/postgres.exe'
if (!(Test-Path -LiteralPath $pg -PathType Leaf)) { throw 'PostgreSQL not installed. Run scripts/setup.ps1.' }
Invoke-Checked $pg @('--version')
Push-Location $ProjectRoot
$prior = $env:PYTHONPATH
$priorBrowser = $env:MATCHROOM_PLAYWRIGHT
try {
    $env:PYTHONPATH = Join-Path $ProjectRoot 'prediction'
    Invoke-Checked $Python @('-m','unittest','discover','-s','prediction/tests','-v')
    Invoke-Checked pnpm @('--dir','src/main/ui','test')
    Invoke-Checked pwsh @('-NoProfile','-File','scripts/build-app.ps1')
    if ($SkipBrowser) { $env:MATCHROOM_PLAYWRIGHT = $null }
    Invoke-Checked node @('tests/integration/verify-demo-console.mjs')
} finally {
    $env:PYTHONPATH = $prior
    $env:MATCHROOM_PLAYWRIGHT = $priorBrowser
    Pop-Location
}
