[CmdletBinding()]
param([string]$ResourceArchive, [switch]$AllowLocalVerification)
. "$PSScriptRoot/resource-tools.ps1"
if (!$IsWindows -or [Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne 'X64') { throw 'The bundled demo launcher requires Windows x64.' }
if ($PSVersionTable.PSVersion.Major -lt 7) { throw 'Install PowerShell 7 (pwsh).' }
foreach ($tool in @('java','javac','node','pnpm','npm','mvn')) {
    if (!(Get-Command $tool -ErrorAction SilentlyContinue)) { throw "Missing $tool on PATH. See README.md (prerequisites)." }
}
$javaVersion = (& javac -version | Out-String).Trim()
if ($LASTEXITCODE -ne 0 -or $javaVersion -notmatch '^javac\s+(\d+)' -or [int]$Matches[1] -lt 17) { throw 'Install a JDK 17 or newer (javac and java on PATH).' }
Invoke-Checked node @('-e', 'const [m,n]=process.versions.node.split(".").map(Number); if(m<22||(m===22&&n<12)) throw Error("Node.js 22.12+ is required")')
Invoke-Checked java @('--version')
if ($ResourceArchive) { & "$PSScriptRoot/install-data.ps1" -Archive $ResourceArchive -AllowLocalVerification:$AllowLocalVerification }
Assert-InstalledResources
Push-Location $ProjectRoot
try {
    $postgres = Join-Path $ProjectRoot '.runtime/postgres'
    $null = New-Item -ItemType Directory -Force -Path $postgres
    foreach ($name in 'package.json','package-lock.json') { Copy-Item -LiteralPath "$PSScriptRoot/postgres/$name" -Destination $postgres }
    Invoke-Checked npm @('--prefix',$postgres,'ci','--no-audit','--no-fund')
    Invoke-Checked pnpm @('--dir','src/main/ui','install','--frozen-lockfile')
    Invoke-Checked mvn @('--batch-mode','--no-transfer-progress','package')
    # Keep the dependency seed across `mvn clean`. The launcher compiles current Java
    # sources and reads only BOOT-INF/lib from this locally built jar.
    Copy-Item -LiteralPath 'target/matchroom-backend-0.1.0.jar' -Destination '.runtime/matchroom-backend-0.1.0.jar'
    Write-Host 'Ready. Start PitchRoom: pwsh -NoProfile -File .\demo.ps1'
} finally { Pop-Location }
