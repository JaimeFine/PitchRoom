[CmdletBinding()]
param([switch]$NoBrowser, [switch]$Isolated, [switch]$DevUi)

$ErrorActionPreference = 'Stop'
$originalConsoleEncoding = [Console]::OutputEncoding
if ([Console]::IsOutputRedirected) { [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false) }
$root = $PSScriptRoot
$frontend = Join-Path $root 'src/main/ui'
$runtime = Join-Path $root '.runtime'
$replay = Join-Path $root 'scripts/replay.ps1'
$catalog = Join-Path $root 'prediction/artifacts/simulation-catalog.json'
$samples = Join-Path $frontend 'src/mocks/data'
. "$root/scripts/postgres-path.ps1"
$pgRoot = Get-PostgresRoot $root
$pgBin = Join-Path $pgRoot '.runtime/postgres/node_modules/@embedded-postgres/windows-x64/native/bin'
$postgres = Join-Path $pgBin 'postgres.exe'
$pgctl = Join-Path $pgBin 'pg_ctl.exe'
$data = Join-Path $runtime 'pg-replay-demo'
$vite = Join-Path $frontend 'node_modules/vite/bin/vite.js'
$runId = [Guid]::NewGuid().ToString('N')
$logDir = Join-Path $runtime "demo-logs/$runId"
$uiProcess = $apiProcess = $dbProcess = $demoLock = $build = $null
$previousEnv = @{}

function Set-DemoEnv([string]$Name, [string]$Value) {
    if (!$previousEnv.ContainsKey($Name)) { $previousEnv[$Name] = [Environment]::GetEnvironmentVariable($Name, 'Process') }
    [Environment]::SetEnvironmentVariable($Name, $Value, 'Process')
}

function Find-OpenPort([int]$Preferred) {
    # On Windows, a listener probe can miss an outbound client using this port.
    $clientPorts = [Collections.Generic.HashSet[int]]::new()
    foreach ($connection in [Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpConnections()) {
        $null = $clientPorts.Add($connection.LocalEndPoint.Port)
    }
    foreach ($port in $Preferred..($Preferred + 49)) {
        if ($clientPorts.Contains($port)) { continue }
        $listener = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $port)
        $listener.ExclusiveAddressUse = $true
        try { $listener.Start(); return $port }
        catch [Net.Sockets.SocketException] { continue }
        finally { $listener.Stop() }
    }
    throw "在 $Preferred 附近找不到空闲本地端口。"
}

function Test-TcpPort([int]$Port) {
    $client = [Net.Sockets.TcpClient]::new()
    try { $client.Connect([Net.IPAddress]::Loopback, $Port); return $true }
    catch [Net.Sockets.SocketException] { return $false }
    finally { $client.Dispose() }
}

function Test-Http([string]$Url) {
    try { return ((Invoke-WebRequest -UseBasicParsing -Uri $Url -TimeoutSec 2).StatusCode -eq 200) }
    catch { return $false }
}

function Start-LocalProcess([string]$File, [string[]]$Arguments, [string]$Directory, [string]$Label) {
    # Start-Process joins its argument array; quote each token for Windows paths containing spaces.
    $quoted = $Arguments | ForEach-Object { '"' + $_ + '"' }
    Start-Process -FilePath $File -ArgumentList $quoted -WorkingDirectory $Directory `
        -RedirectStandardOutput (Join-Path $logDir "$Label.out.log") `
        -RedirectStandardError (Join-Path $logDir "$Label.err.log") -WindowStyle Hidden -PassThru
}

function Wait-Ready([string]$Label, [Diagnostics.Process]$Process, [scriptblock]$Probe) {
    $deadline = (Get-Date).AddSeconds(45)
    do {
        $Process.Refresh()
        if ($Process.HasExited) { throw "$Label 已退出，退出码 $($Process.ExitCode)。日志：$logDir" }
        if (& $Probe) { return }
        Start-Sleep -Milliseconds 180
    } while ((Get-Date) -lt $deadline)
    throw "$Label 未在规定时间内启动。日志：$logDir"
}

function Stop-OwnedProcess([Diagnostics.Process]$Process) {
    if ($null -eq $Process) { return }
    $Process.Refresh()
    if (!$Process.HasExited) {
        # Stop only the process started by this script and its children (for example Vite's esbuild).
        & taskkill.exe /F /PID $Process.Id /T 2>&1 | Out-Null
        if (!$Process.WaitForExit(5000)) { Write-Warning "进程 $($Process.Id) 未停止。日志：$logDir" }
    }
}

function Open-Replay([string]$Url) {
    if ($NoBrowser) { return }
    try { Start-Process $Url }
    catch { Write-Warning "请手动打开：$Url" }
}

try {
    $java = (Get-Command java -CommandType Application | Select-Object -First 1).Source
    $node = (Get-Command node -CommandType Application | Select-Object -First 1).Source
    Get-Command javac -CommandType Application | Out-Null
    foreach ($file in @($postgres, $pgctl, $catalog)) {
        if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw "找不到演示文件：$file。请先运行 scripts/setup.ps1 并安装配套资源包。" }
    }
    if (!(Test-Path -LiteralPath $vite -PathType Leaf)) { throw '请先安装前端依赖：pnpm --dir src/main/ui install --frozen-lockfile' }
    New-Item -ItemType Directory -Force $logDir | Out-Null
    if ($Isolated) { $data = Join-Path $logDir 'isolated-postgres' }
    else {
        try { $demoLock = [IO.File]::Open((Join-Path $runtime 'pg-replay-demo.lock'), 'OpenOrCreate', 'ReadWrite', 'None') }
        catch [IO.IOException] { throw '已有演示在运行。请在原 PowerShell 中按 Q 退出。' }
    }

    $dbPort = Find-OpenPort 55442
    $uiPort = Find-OpenPort 5173
    $apiPort = $uiPort
    if ($DevUi) { $apiPort = Find-OpenPort 8080 }
    $apiOrigin = "http://127.0.0.1:$apiPort"
    $uiOrigin = "http://127.0.0.1:$uiPort"
    Write-Host "端口：PostgreSQL=$dbPort API=$apiPort UI=$uiPort"
    Write-Host "日志：$logDir"

    Set-DemoEnv 'MATCHROOM_DB_URL' "jdbc:postgresql://127.0.0.1:$dbPort/postgres"
    Set-DemoEnv 'MATCHROOM_DB_USER' 'postgres'
    Set-DemoEnv 'MATCHROOM_DB_PASSWORD' ''
    Set-DemoEnv 'MATCHROOM_DB_INIT_MODE' 'always'
    Set-DemoEnv 'MATCHROOM_PORT' "$apiPort"
    Set-DemoEnv 'MATCHROOM_BIND_ADDRESS' '127.0.0.1'
    Set-DemoEnv 'MATCHROOM_API_TARGET' $apiOrigin

    Write-Host '正在启动 PostgreSQL…'
    $pgData = Join-Path $pgRoot ([IO.Path]::GetRelativePath($root,$data))
    if (!(Test-Path -LiteralPath (Join-Path $data 'PG_VERSION'))) {
        & $replay init-db $pgData *> (Join-Path $logDir 'init-db.log')
        if ($LASTEXITCODE -ne 0) { throw "PostgreSQL 初始化失败。日志：$logDir/init-db.log" }
    }
    $dbProcess = Start-LocalProcess $postgres @('-D',$pgData,'-p',"$dbPort",'-h','127.0.0.1') $pgRoot 'postgres'
    Wait-Ready 'PostgreSQL' $dbProcess { Test-TcpPort $dbPort }

    Write-Host '正在编译赛事服务…'
    $build = Join-Path $root "target/classroom-runs/$runId"
    Set-DemoEnv 'MATCHROOM_CLASSROOM_BUILD_DIR' $build
    & $replay build *> (Join-Path $logDir 'build.log')
    if ($LASTEXITCODE -ne 0) { throw "后端编译失败。日志：$logDir/build.log" }
    $classes = Join-Path $build 'classes'
    if (!$DevUi) {
        Write-Host '正在构建网站…'
        Push-Location $frontend
        try {
            $static = Join-Path $classes 'static'
            Set-DemoEnv 'VITE_DATA_MODE' 'api'
            Set-DemoEnv 'VITE_API_BASE_URL' '/api'
            & $node $vite build --outDir $static *> (Join-Path $logDir 'ui-build.log')
            if ($LASTEXITCODE -ne 0) { throw "网站构建失败。日志：$logDir/ui-build.log" }
        } finally { Pop-Location }
    }
    $classpath = "$classes;$(Join-Path $build 'lib/*')"
    $apiProcess = Start-LocalProcess $java @('-cp',$classpath,'edu.matchroom.MatchRoomApplication',"--matchroom.matchday-catalog=$catalog","--matchroom.curated-samples=$samples","--matchroom.starter-picks=true") $root 'api'
    Wait-Ready 'Spring Boot' $apiProcess { Test-Http "$apiOrigin/api/matchday/catalog" }

    if ($DevUi) {
        Write-Host '正在启动 Vite 热更新…'
        $uiProcess = Start-LocalProcess $node @($vite,'--host','127.0.0.1','--port',"$uiPort",'--strictPort') $frontend 'vite'
        Wait-Ready 'Vite' $uiProcess { (Test-Http $uiOrigin) -and (Test-Http "$uiOrigin/api/matchday/catalog") }
    } elseif (!(Test-Http $uiOrigin)) {
        throw "Spring Boot 没有提供构建后的页面。日志：$logDir/api.err.log"
    }
    Write-Host "网站已就绪：$uiOrigin" -ForegroundColor Green
    Open-Replay $uiOrigin
    Write-Host '在浏览器中选择比赛、查看赛前分析，或进入虚拟竞猜回放。'
    Write-Host '[O] 打开PitchRoom   [Q] 停止演示'
    while ($true) {
        if ([Console]::IsInputRedirected) { $inputLine = [Console]::ReadLine() }
        else { $inputLine = Read-Host 'PitchRoom' }
        if ($null -eq $inputLine -or $inputLine.Trim() -match '^(q|quit)$') { break }
        if ($inputLine.Trim() -match '^(o|open)$') { Write-Host $uiOrigin; Open-Replay $uiOrigin }
        elseif ($inputLine.Trim()) { Write-Host '请输入 O 或 Q。比赛回放在网站内操作。' }
    }
} finally {
    try { Stop-OwnedProcess $uiProcess } catch { Write-Warning "关闭前端时出现问题：$_" }
    try { Stop-OwnedProcess $apiProcess } catch { Write-Warning "关闭后端时出现问题：$_" }
    try {
        if ($dbProcess -and !$dbProcess.HasExited) {
            & $pgctl stop -D $pgData -m fast -w 2>&1 | Out-Null
            if ($LASTEXITCODE -ne 0 -or !$dbProcess.WaitForExit(6000)) { Stop-OwnedProcess $dbProcess }
        }
    } catch { Write-Warning "关闭 PostgreSQL 时出现问题：$_"; Stop-OwnedProcess $dbProcess }
    finally {
        if ($demoLock) { $demoLock.Dispose() }
        foreach ($key in $previousEnv.Keys) { [Environment]::SetEnvironmentVariable($key, $previousEnv[$key], 'Process') }
    }
    if ($Isolated -and $data -eq (Join-Path $logDir 'isolated-postgres') -and (Test-Path -LiteralPath $data) -and (!$dbProcess -or $dbProcess.HasExited)) {
        $resolvedRoot = (Resolve-Path -LiteralPath (Join-Path $runtime 'demo-logs')).Path
        $resolvedData = (Resolve-Path -LiteralPath $data).Path
        $entry = Get-Item -LiteralPath $resolvedData
        if ($resolvedData.StartsWith($resolvedRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase) -and $entry.Name -eq 'isolated-postgres' -and !($entry.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            Remove-Item -LiteralPath $resolvedData -Recurse -Force -ErrorAction Continue
        }
    }
    if ($build -and (!$apiProcess -or $apiProcess.HasExited) -and (!$uiProcess -or $uiProcess.HasExited) -and (Test-Path -LiteralPath $build)) {
        $expected = Join-Path $root "target/classroom-runs/$runId"
        $item = Get-Item -LiteralPath $build
        if ($item.FullName -eq $expected -and !($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            Remove-Item -LiteralPath $item.FullName -Recurse -Force -ErrorAction Continue
        }
    }
    if ($uiProcess -or $apiProcess -or $dbProcess) { Write-Host 'PitchRoom已停止。' }
    if ([Console]::IsOutputRedirected) { [Console]::OutputEncoding = $originalConsoleEncoding }
}
