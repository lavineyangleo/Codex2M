param([int]$ReplaceProcessId = 0, [string]$ThreadId = $env:CODEX_THREAD_ID)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$logRoot = Join-Path $root '.codexbridge/logs'
$statusPath = Join-Path $logRoot 'admin-start-v68.json'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    $arguments = @('-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', ('"' + $PSCommandPath + '"'), '-ReplaceProcessId', "$ReplaceProcessId")
    if ($ThreadId -match '^[a-f0-9-]{36}$') { $arguments += @('-ThreadId', $ThreadId) }
    try { Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -Verb RunAs -WindowStyle Hidden -ArgumentList $arguments | Out-Null }
    catch { throw 'Windows 未批准管理员启动，现有服务保持运行。请手动以管理员身份运行此脚本。' }
    return
}
$candidate = $null
try {
    Set-Location -LiteralPath $root
    $node = (Get-Command node.exe).Source
    $webRoot = Join-Path $root 'apps/web'
    if (-not (Test-Path (Join-Path $webRoot '.next-v68/BUILD_ID'))) { throw '缺少 v68 网页构建。' }
    New-Item -ItemType Directory -Path $logRoot -Force | Out-Null
    $env:CODEX2M_NEXT_DIST_DIR = '.next-v68'
    if ($ThreadId -match '^[a-f0-9-]{36}$') { $env:CODEX_THREAD_ID = $ThreadId }
    & $node --import tsx (Join-Path $root 'scripts/verification/desktop-权限探测-v65.ts') $statusPath $ThreadId
    if ($LASTEXITCODE -ne 0) { throw '管理员服务仍无法跟随 Codex 桌面，现有服务保持运行。' }
    $desktopProbe = Get-Content $statusPath -Raw | ConvertFrom-Json
    function Start-WebProcess([int]$Port, [string]$Label) {
        Start-Process -FilePath $node -WorkingDirectory $webRoot -WindowStyle Hidden -PassThru -ArgumentList @('node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',"$Port") -RedirectStandardOutput (Join-Path $logRoot "$Label.stdout.log") -RedirectStandardError (Join-Path $logRoot "$Label.stderr.log")
    }
    function Wait-Web([int]$Port, $Process) {
        for ($attempt = 0; $attempt -lt 30; $attempt++) {
            if ($Process.HasExited) { throw '网页进程启动失败，请查看日志。' }
            try { $page = Invoke-WebRequest "http://127.0.0.1:$Port/login" -UseBasicParsing -TimeoutSec 2; if ($page.StatusCode -eq 200 -and $page.Content -match 'Codex2M') { return } } catch { }
            Start-Sleep -Milliseconds 300
        }
        throw '网页健康检查超时。'
    }
    if (Get-NetTCPConnection -State Listen -LocalPort 3001 -ErrorAction SilentlyContinue) { throw '验收端口 3001 已占用，未修改现有服务。' }
    $candidate = Start-WebProcess 3001 'web-admin-v68-candidate'
    Wait-Web 3001 $candidate
    $listeners = @(Get-NetTCPConnection -State Listen -LocalPort 5659 -ErrorAction SilentlyContinue)
    if ($listeners.Count) {
        $existing = Get-CimInstance Win32_Process -Filter "ProcessId=$ReplaceProcessId"
        $savedId = [int](Get-Content (Join-Path $root '.codexbridge/web.pid'))
        if ($ReplaceProcessId -le 0 -or $savedId -ne $ReplaceProcessId -or $existing.Name -ne 'node.exe' -or $existing.CommandLine -notmatch 'next.+start.+--port 5659' -or @($listeners | Where-Object OwningProcess -ne $ReplaceProcessId).Count) { throw '5659 端口进程不匹配，未停止任何服务。' }
        if (Get-CimInstance Win32_Process | Where-Object { $_.ParentProcessId -eq $ReplaceProcessId -and $_.CommandLine -match 'reply-codex-thread' }) { throw '网页正在发送消息，请结束后再运行。' }
        Stop-Process -Id $ReplaceProcessId
        Wait-Process -Id $ReplaceProcessId -Timeout 10 -ErrorAction SilentlyContinue
    }
    $production = Start-WebProcess 5659 'web-admin-v68'
    $production.Id | Set-Content (Join-Path $root '.codexbridge/web.pid')
    Wait-Web 5659 $production
    @{ ready = $true; elevated = $true; pid = $production.Id; build = 'v68'; desktopConnected = $desktopProbe.connected; desktopFollowed = $desktopProbe.followed } | ConvertTo-Json | Set-Content $statusPath -Encoding UTF8
} catch {
    @{ ready = $false; error = $_.Exception.Message } | ConvertTo-Json | Set-Content $statusPath -Encoding UTF8
    exit 1
} finally { if ($candidate -and -not $candidate.HasExited) { Stop-Process -Id $candidate.Id } }
