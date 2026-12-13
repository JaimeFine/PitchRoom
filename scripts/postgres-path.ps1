# PostgreSQL 17's Windows bootstrap can put ANSI path bytes in UTF-8 SQL.
# Use the existing ASCII alias only for PostgreSQL; keep the original paths for app resources.
function Get-PostgresRoot([string]$Root) {
    if ($Root -cmatch '^[\x20-\x7e]+$') { return $Root }
    Push-Location -LiteralPath $Root
    try { $aliasPath = (cmd.exe /d /c 'for %I in (".") do @echo %~sI' | Out-String).Trim() }
    finally { Pop-Location }
    if ($aliasPath -cnotmatch '^[A-Za-z]:\\[\x20-\x7e]+$' -or !(Test-Path -LiteralPath $aliasPath -PathType Container)) {
        throw 'This Windows volume does not provide an ASCII path alias for PostgreSQL. Move PitchRoom to an ASCII-only directory (spaces are supported). No global settings were changed.'
    }
    return $aliasPath
}
