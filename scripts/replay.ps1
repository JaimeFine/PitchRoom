param([ValidateSet('build','api','seed','close','settle','init-db')][string]$Action, [Parameter(ValueFromRemainingArguments=$true)][string[]]$ReplayArgs)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$runtime = Join-Path $root '.runtime'
$build = if ($env:MATCHROOM_CLASSROOM_BUILD_DIR) { $env:MATCHROOM_CLASSROOM_BUILD_DIR } else { Join-Path $root 'target/classroom' }
$build = [IO.Path]::GetFullPath($build, $root)
if (!$build.StartsWith($root + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Classroom build output must stay inside the workspace.'
}
$classes = Join-Path $build 'classes'
$libs = Join-Path $build 'lib'
$classpath = "$classes;$libs/*"
if ($Action -eq 'build') {
    # Reuse dependency JARs previously resolved by setup; no downloads during demos.
    $jar = Join-Path $runtime 'matchroom-backend-0.1.0.jar'
    if (!(Test-Path -LiteralPath $jar -PathType Leaf)) { $jar = Join-Path $root 'target/matchroom-backend-0.1.0.jar' }
    if (!(Test-Path -LiteralPath $jar -PathType Leaf)) { throw 'Dependency JAR missing. Run scripts/setup.ps1 or mvn package first.' }
    New-Item -ItemType Directory -Force $classes,$libs | Out-Null
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [IO.Compression.ZipFile]::OpenRead($jar)
    try {
        foreach ($entry in $zip.Entries) {
            if ($entry.FullName -match '^BOOT-INF/lib/[^/]+\.jar$') {
                $file = Join-Path $libs $entry.Name
                if (!(Test-Path -LiteralPath $file) -or (Get-Item -LiteralPath $file).Length -ne $entry.Length) {
                    [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, $file, $true)
                }
            }
        }
    } finally { $zip.Dispose() }
    $names = @(Get-ChildItem (Join-Path $root 'src/main/java') -Filter '*.java' -Recurse | ForEach-Object FullName)
    & javac --release 17 -parameters -encoding UTF-8 -cp "$libs/*" -d $classes @names
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    Copy-Item (Join-Path $root 'src/main/resources/*') $classes -Recurse -Force
    exit 0
}
if ($Action -eq 'init-db') {
    if ($ReplayArgs.Count -ne 1) { throw 'init-db <absolute scratch data directory>' }
    . "$PSScriptRoot/postgres-path.ps1"
    $pgRoot = Get-PostgresRoot $root
    $init = Join-Path $pgRoot '.runtime/postgres/node_modules/@embedded-postgres/windows-x64/native/bin/initdb.exe'
    & $init -D $ReplayArgs[0] -U postgres --encoding=UTF8 --locale=C --auth=trust
    exit $LASTEXITCODE
}
if (-not (Test-Path (Join-Path $classes 'edu/matchroom/bootstrap/ReplayOperator.class'))) { throw 'Run replay.ps1 build first.' }
if ($Action -eq 'api') {
    & java -cp $classpath edu.matchroom.MatchRoomApplication @ReplayArgs
} else {
    & java -cp $classpath edu.matchroom.bootstrap.ReplayOperator $Action @ReplayArgs
}
exit $LASTEXITCODE
