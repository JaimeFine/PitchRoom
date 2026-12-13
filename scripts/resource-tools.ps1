Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$ProjectRoot = [IO.Path]::GetFullPath((Split-Path -Parent $PSScriptRoot))
$Layout = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'resource-layout.json') | ConvertFrom-Json
$ResourceFiles = [Collections.Generic.Dictionary[string,string]]::new([StringComparer]::Ordinal)
foreach ($item in $Layout.files) { $ResourceFiles.Add($item.path, $item.category) }
$ReceiptPath = Join-Path $ProjectRoot '.pitchroom-resources.json'

function Get-SafeResourcePath([string]$Relative, [string]$Root = $ProjectRoot) {
    if (!$ResourceFiles.ContainsKey($Relative)) { throw "Unlisted resource path: $Relative" }
    $current = $Root
    foreach ($part in $Relative.Split('/')) {
        $current = Join-Path $current $part
        $item = Get-Item -LiteralPath $current -Force -ErrorAction SilentlyContinue
        if ($item -and ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw "Resource path crosses a link: $current"
        }
    }
    $current
}
function Get-Sha256($File) { (Get-FileHash -LiteralPath $File -Algorithm SHA256).Hash.ToLowerInvariant() }
function Assert-ResourceManifest($Manifest) {
    if ($Manifest.format -cne 'pitchroom-resources' -or $Manifest.version -cne $Layout.version -or $Manifest.sourceTag -cne $Layout.sourceTag) {
        throw "Incompatible resources. This checkout requires $($Layout.sourceTag)."
    }
    if ($Manifest.scope -cnotin @('authorized-teammates','local-verification-only')) { throw 'Unknown resource distribution scope.' }
    $seen = [Collections.Generic.HashSet[string]]::new([StringComparer]::Ordinal)
    foreach ($file in $Manifest.files) {
        if (!$ResourceFiles.ContainsKey($file.path) -or !$seen.Add($file.path)) { throw "Unexpected or duplicate resource: $($file.path)" }
        if ($file.category -cne $ResourceFiles[$file.path] -or $file.sha256 -cnotmatch '^[0-9a-f]{64}$' -or
            ($file.bytes -isnot [int] -and $file.bytes -isnot [long]) -or $file.bytes -le 0 -or $file.bytes -gt 40MB) {
            throw "Invalid resource metadata: $($file.path)"
        }
    }
    if ($seen.Count -ne $ResourceFiles.Count) { throw 'Incomplete resource manifest.' }
}
function Get-ResourceSums($Manifest) {
    (($Manifest.files | ForEach-Object { "$($_.sha256)  $($_.path)" }) -join "`n") + "`n"
}
function Assert-InstalledResources {
    if (!(Test-Path -LiteralPath $ReceiptPath -PathType Leaf)) { throw 'Resources not installed. Run scripts/setup.ps1 -ResourceArchive <owner ZIP>.' }
    $manifest = Get-Content -Raw -LiteralPath $ReceiptPath | ConvertFrom-Json
    Assert-ResourceManifest $manifest
    foreach ($file in $manifest.files) {
        $path = Get-SafeResourcePath $file.path
        if (!(Test-Path -LiteralPath $path -PathType Leaf) -or (Get-Sha256 $path) -cne $file.sha256) { throw "Missing or changed installed resource: $($file.path)" }
    }
}
function Invoke-Checked([string]$Command, [string[]]$Arguments) {
    & $Command @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Command failed (exit $LASTEXITCODE)." }
}
