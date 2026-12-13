[CmdletBinding()]
param([Parameter(Mandatory)][string]$Archive, [switch]$AllowLocalVerification)
. "$PSScriptRoot/resource-tools.ps1"
$zipPath = (Resolve-Path -LiteralPath $Archive).Path
$zip = [IO.Compression.ZipFile]::OpenRead($zipPath)
$stage = Join-Path $ProjectRoot ".task-tmp/resources-$([guid]::NewGuid().ToString('N'))"
try {
    $entries = [Collections.Generic.Dictionary[string,IO.Compression.ZipArchiveEntry]]::new([StringComparer]::Ordinal)
    $meta = @('manifest.json','SHA256SUMS','README.md')
    foreach ($entry in $zip.Entries) {
        $name = $entry.FullName
        if ($name -cnotin $meta -and (!$name.StartsWith('payload/',[StringComparison]::Ordinal) -or !$ResourceFiles.ContainsKey($name.Substring(8)))) { throw "Unexpected archive entry: $name" }
        if (!$entries.TryAdd($name,$entry)) { throw "Duplicate archive entry: $name" }
    }
    if ($entries.Count -ne ($ResourceFiles.Count + $meta.Count)) { throw 'Archive is incomplete.' }
    function Read-Metadata([string]$Name) {
        if ($entries[$Name].Length -gt 256KB) { throw "Oversized metadata: $Name" }
        $reader = [IO.StreamReader]::new($entries[$Name].Open())
        try { $reader.ReadToEnd() } finally { $reader.Dispose() }
    }
    $manifest = Read-Metadata 'manifest.json' | ConvertFrom-Json
    Assert-ResourceManifest $manifest
    if ($manifest.scope -ceq 'local-verification-only' -and !$AllowLocalVerification) { throw 'Local-only package is not approved for teammate installation.' }
    if ((Read-Metadata 'SHA256SUMS') -cne (Get-ResourceSums $manifest)) { throw 'SHA256SUMS does not match the manifest.' }
    $todo = @(foreach ($file in $manifest.files) {
        if ($entries["payload/$($file.path)"].Length -ne $file.bytes) { throw "Archive entry has wrong size: $($file.path)" }
        $dest = Get-SafeResourcePath $file.path
        if (Test-Path -LiteralPath $dest) {
            if (!(Test-Path -LiteralPath $dest -PathType Leaf) -or (Get-Sha256 $dest) -cne $file.sha256) { throw "Refusing to overwrite existing file: $dest" }
        } else { $file }
    })
    $stageParent = Split-Path -Parent $stage
    $parentItem = Get-Item -LiteralPath $stageParent -Force -ErrorAction SilentlyContinue
    if ($parentItem -and ($parentItem.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Staging folder must not be a link.' }
    $null = New-Item -ItemType Directory -Path $stage -Force
    foreach ($file in $manifest.files) {
        $staged = Get-SafeResourcePath $file.path $stage
        $null = New-Item -ItemType Directory -Path (Split-Path -Parent $staged) -Force
        [IO.Compression.ZipFileExtensions]::ExtractToFile($entries["payload/$($file.path)"], $staged)
        if ((Get-Sha256 $staged) -cne $file.sha256) { throw "Checksum mismatch: $($file.path)" }
    }
    foreach ($file in $todo) {
        $dest = Get-SafeResourcePath $file.path
        $null = New-Item -ItemType Directory -Path (Split-Path -Parent $dest) -Force
        [IO.File]::Move((Get-SafeResourcePath $file.path $stage), $dest)
    }
    $stagedReceipt = Join-Path $stage 'receipt.json'
    $manifest | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $stagedReceipt
    [IO.File]::Move($stagedReceipt, $ReceiptPath, $true)
    Write-Host "Verified $($manifest.files.Count) resources for $($manifest.sourceTag); installed $($todo.Count) new files."
} finally {
    $zip.Dispose()
    if (Test-Path -LiteralPath $stage) {
        $item = Get-Item -LiteralPath $stage -Force
        if ($item.FullName -ceq $stage -and $item.FullName.StartsWith((Join-Path $ProjectRoot '.task-tmp') + [IO.Path]::DirectorySeparatorChar,[StringComparison]::OrdinalIgnoreCase) -and !($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) { Remove-Item -LiteralPath $stage -Recurse -Force }
    }
}
