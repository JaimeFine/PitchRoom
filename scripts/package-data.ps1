[CmdletBinding(DefaultParameterSetName='Authorized')]
param(
    [Parameter(ParameterSetName='Authorized')][string]$ApprovalFile,
    [Parameter(Mandatory,ParameterSetName='Local')][switch]$LocalVerificationOnly,
    [string]$OutputDirectory
)
. "$PSScriptRoot/resource-tools.ps1"
if (!$OutputDirectory) { $OutputDirectory = Join-Path $ProjectRoot '.distribution' }
$scope = if ($LocalVerificationOnly) { 'local-verification-only' } else { 'authorized-teammates' }
$files = @(foreach ($item in $Layout.files) {
    $source = Get-SafeResourcePath $item.path
    if (!(Test-Path -LiteralPath $source -PathType Leaf)) { throw "Missing resource: $($item.path)" }
    [ordered]@{ path=$item.path; category=$item.category; bytes=(Get-Item -LiteralPath $source).Length; sha256=Get-Sha256 $source }
})
if (!$LocalVerificationOnly) {
    if (!$ApprovalFile) { throw 'Pass -ApprovalFile after reviewing docs/data-sources.md, or use -LocalVerificationOnly for a non-shareable test artifact.' }
    $approval = Get-Content -Raw -LiteralPath $ApprovalFile | ConvertFrom-Json
    if ($approval.version -cne $Layout.version) { throw 'Approval is not for this resource version.' }
    foreach ($category in ($files.category | Sort-Object -Unique)) {
        $entry = $approval.categories.PSObject.Properties[$category]
        if (!$entry -or [string]::IsNullOrWhiteSpace([string]$entry.Value)) { throw "Missing private redistribution approval for: $category" }
    }
}
$manifest = [ordered]@{ format='pitchroom-resources'; version=$Layout.version; sourceTag=$Layout.sourceTag; scope=$scope; files=$files }
Assert-ResourceManifest $manifest
$null = New-Item -ItemType Directory -Path $OutputDirectory -Force
$suffix = if ($LocalVerificationOnly) { '-LOCAL-ONLY' } else { '' }
$destination = Join-Path $OutputDirectory "PitchRoom-Resources-v$($Layout.version)$suffix.zip"
if (Test-Path -LiteralPath $destination) { throw "Archive exists; move it aside first: $destination" }
$temp = "$destination.$([guid]::NewGuid().ToString('N')).tmp"
$stamp = [DateTimeOffset]::new(2000,1,1,0,0,0,[TimeSpan]::Zero)
$zip = [IO.Compression.ZipFile]::Open($temp, [IO.Compression.ZipArchiveMode]::Create)
try {
    try {
        foreach ($file in $files) {
            $path = Get-SafeResourcePath $file.path
            $entry = $zip.CreateEntry("payload/$($file.path)", [IO.Compression.CompressionLevel]::Optimal)
            $entry.LastWriteTime = $stamp
            $sourceStream = [IO.File]::OpenRead($path)
            try {
                $targetStream = $entry.Open()
                try { $sourceStream.CopyTo($targetStream) } finally { $targetStream.Dispose() }
            } finally { $sourceStream.Dispose() }
        }
        $metadata = [ordered]@{
            'manifest.json' = (($manifest | ConvertTo-Json -Depth 5) -replace "`r`n", "`n") + "`n"
            'SHA256SUMS' = Get-ResourceSums $manifest
            'README.md' = "PitchRoom resources $($Layout.version) ($scope).`nInstall with scripts/setup.ps1 -ResourceArchive <this ZIP>.`nNever upload this archive to GitHub. See docs/data-sources.md in the matching checkout.`n"
        }
        foreach ($name in $metadata.Keys) {
            $entry = $zip.CreateEntry($name); $entry.LastWriteTime = $stamp
            $writer = [IO.StreamWriter]::new($entry.Open(), [Text.UTF8Encoding]::new($false))
            try { $writer.Write($metadata[$name]) } finally { $writer.Dispose() }
        }
    } finally { $zip.Dispose() }
    Move-Item -LiteralPath $temp -Destination $destination
} finally {
    if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp }
}
Write-Host "$destination ($((Get-Item -LiteralPath $destination).Length) bytes, $($files.Count) files)"
Write-Host "SHA-256: $(Get-Sha256 $destination)"
Write-Host "Scope: $scope"
