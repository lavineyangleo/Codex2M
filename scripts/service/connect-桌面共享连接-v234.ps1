param([Parameter(Mandatory=$true)][string]$RuntimeRoot,[switch]$RestartDesktop,[switch]$PrepareOnly,[switch]$Rollback,[switch]$EnsureGatewayOnly)
$ErrorActionPreference='Stop'
$runtime=(Resolve-Path -LiteralPath $RuntimeRoot).Path
$node=Join-Path $runtime 'node.exe'
$gatewayScript=Join-Path $PSScriptRoot 'shared-desktop-共享会话-v229.cjs'
if(!(Test-Path -LiteralPath $node) -or !(Test-Path -LiteralPath $gatewayScript)){throw '共享连接组件缺失，请重新安装电脑端。'}
$stateRoot=Join-Path $env:LOCALAPPDATA 'Codex2M/state'
New-Item -ItemType Directory -Path $stateRoot -Force | Out-Null
$configPath=Join-Path $stateRoot 'shared-desktop-v229.json'
$utf8=New-Object Text.UTF8Encoding($false)
function Save-Config($value) {
  $tmp=$configPath+'.pending'
  [IO.File]::WriteAllText($tmp,($value | ConvertTo-Json -Depth 12),$utf8)
  if(Test-Path -LiteralPath $configPath){[IO.File]::Replace($tmp,$configPath,$configPath+'.previous')}else{[IO.File]::Move($tmp,$configPath)}
}
function Capability { $rng=[Security.Cryptography.RandomNumberGenerator]::Create();try{$b=New-Object byte[] 32;$rng.GetBytes($b);return ([BitConverter]::ToString($b)).Replace('-','').ToLowerInvariant()}finally{$rng.Dispose()} }
$package=Get-AppxPackage -Name OpenAI.Codex | Sort-Object Version -Descending | Select-Object -First 1
if(!$package){throw '未找到已安装的 Codex 桌面。'}
$nativeApp=Join-Path $package.InstallLocation 'app/ChatGPT.exe'
$executable=Join-Path $package.InstallLocation 'app/resources/codex.exe'
if(!(Test-Path -LiteralPath $nativeApp) -or !(Test-Path -LiteralPath $executable)){throw 'Codex 桌面程序不完整。'}
$existing=@(Get-CimInstance Win32_Process | Where-Object {$_.ExecutablePath -eq $nativeApp})
$nativeIds=@($existing | ForEach-Object ProcessId)
$native=@(Get-CimInstance Win32_Process | Where-Object {$_.Name -eq 'codex.exe' -and $_.ParentProcessId -in $nativeIds -and $_.CommandLine -match 'app-server' -and $_.CommandLine -notmatch '--listen'})
if($native.Count -gt 1){throw '存在多个原生会话后台，未改动任何进程。'}
if($native.Count -eq 1){$executable=$native[0].ExecutablePath}
if(Test-Path -LiteralPath $configPath){
  $config=Get-Content -LiteralPath $configPath -Raw -Encoding UTF8 | ConvertFrom-Json
  Copy-Item -LiteralPath $configPath -Destination ($configPath+'.before-v234-'+(Get-Date -Format 'yyyyMMddHHmmss'))
}else{
  $listener=New-Object Net.Sockets.TcpListener([Net.IPAddress]::Loopback,0);$listener.Start();$port=$listener.LocalEndpoint.Port;$listener.Stop()
  $tokenFile=Join-Path $stateRoot 'shared-backend-token-v229.txt'
  [IO.File]::WriteAllText($tokenFile,(Capability),$utf8)
  $config=[pscustomobject]@{enabled=$false;url=('ws://127.0.0.1:'+ $port +'/connect/'+(Capability));backendTokenFile=$tokenFile;executable=$executable;nativeArgs=@('app-server','--analytics-default-enabled')}
}
if($native.Count -eq 1){
  Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class SharedArgs234 {
 [DllImport("shell32.dll",SetLastError=true)] static extern IntPtr CommandLineToArgvW([MarshalAs(UnmanagedType.LPWStr)] string s,out int n);
 [DllImport("kernel32.dll")] static extern IntPtr LocalFree(IntPtr p);
 public static string[] Parse(string s) {int n;var p=CommandLineToArgvW(s,out n);if(p==IntPtr.Zero)throw new Exception("Invalid launch arguments");try{var a=new string[n];for(int i=0;i<n;i++)a[i]=Marshal.PtrToStringUni(Marshal.ReadIntPtr(p,i*IntPtr.Size));return a;}finally{LocalFree(p);}}
}
'@
  $config.nativeArgs=@([SharedArgs234]::Parse($native[0].CommandLine) | Select-Object -Skip 1)
}elseif(Test-Path -LiteralPath $config.executable){
  $executable=$config.executable
}else{
  throw 'Codex 后台路径已失效。请先普通启动 Codex，以读取新版本启动参数。'
}
$config.executable=$executable
Save-Config $config
if($PrepareOnly){Write-Output '连接组件和当前版本参数已准备；未重启 Codex。';exit 0}
$mutex=New-Object Threading.Mutex($false,'Local\Codex2M.SharedConnection234')
if(!$mutex.WaitOne(0)){throw '已有连接修复正在进行。'}
try {
  if($EnsureGatewayOnly){
    if(!$config.enabled){exit 0}
    $listener=Get-NetTCPConnection -LocalPort ([uri]$config.url).Port -State Listen -ErrorAction SilentlyContinue
    if($listener){
      $owner=Get-CimInstance Win32_Process -Filter "ProcessId=$($listener[0].OwningProcess)"
      if($owner.CommandLine -like '*shared-desktop-共享会话-v229.cjs*' -and $owner.CommandLine.Contains($configPath)){exit 0}
      throw '共享端口被其他程序占用，未改动现有进程。'
    }
    $statusPath=Join-Path $stateRoot 'shared-status-v229.json'
    if(Test-Path -LiteralPath $statusPath){
      $oldStatus=Get-Content -LiteralPath $statusPath -Raw -Encoding UTF8|ConvertFrom-Json
      if($oldStatus.backendPid){
        $orphan=Get-CimInstance Win32_Process -Filter "ProcessId=$($oldStatus.backendPid)"
        if($orphan -and $orphan.ExecutablePath -eq $config.executable -and $orphan.CommandLine -match '--listen' -and $orphan.CommandLine.Contains($config.backendTokenFile)){Stop-Process -Id $orphan.ProcessId}
      }
    }
    Start-Process -FilePath $node -ArgumentList ('"'+$gatewayScript+'" "'+$configPath+'"') -WindowStyle Hidden -RedirectStandardOutput (Join-Path $stateRoot 'shared-gateway-v234.log') -RedirectStandardError (Join-Path $stateRoot 'shared-gateway-error-v234.log') | Out-Null
    exit 0
  }
  if($existing.Count -and !$RestartDesktop){throw '请先退出原生 Codex，或选择修复连接并确认重启。'}
  if($existing.Count){
    # Called only after the user explicitly confirms interruption in the desktop UI.
    $config.enabled=$false;Save-Config $config
    foreach($process in $existing){Stop-Process -Id $process.ProcessId -ErrorAction SilentlyContinue}
    foreach($process in $native){Stop-Process -Id $process.ProcessId -ErrorAction SilentlyContinue}
    for($i=0;$i -lt 50;$i++){if(!(Get-CimInstance Win32_Process | Where-Object {$_.ExecutablePath -eq $nativeApp})){break};Start-Sleep -Milliseconds 200}
    if(Get-CimInstance Win32_Process | Where-Object {$_.ExecutablePath -eq $nativeApp}){throw 'Codex 尚未退出，连接未切换。'}
  }
  $gateways=@(Get-CimInstance Win32_Process | Where-Object {$_.Name -eq 'node.exe' -and $_.CommandLine -like '*shared-desktop-共享会话-v229.cjs*' -and $_.CommandLine.Contains($configPath)})
  foreach($gateway in $gateways){
    Get-CimInstance Win32_Process | Where-Object {$_.ParentProcessId -eq $gateway.ProcessId -and $_.Name -eq 'codex.exe' -and $_.CommandLine.Contains($config.backendTokenFile)} | ForEach-Object {Stop-Process -Id $_.ProcessId}
    Stop-Process -Id $gateway.ProcessId
  }
  $config.enabled=$false;Save-Config $config
  Remove-Item Env:CODEX_APP_SERVER_WS_URL -ErrorAction SilentlyContinue
  Remove-Item Env:CODEX_APP_SERVER_FORCE_CLI -ErrorAction SilentlyContinue
  if($Rollback){
    & (Join-Path $PSScriptRoot 'persist-共享启动-v235.ps1') -RuntimeRoot $runtime -Restore
    Start-Process -FilePath $nativeApp -WindowStyle Hidden;Write-Output '已恢复普通 Codex 启动；聊天记录未修改。';exit 0
  }
  $gateway=Start-Process -FilePath $node -ArgumentList ('"'+$gatewayScript+'" "'+$configPath+'"') -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $stateRoot 'shared-gateway-v234.log') -RedirectStandardError (Join-Path $stateRoot 'shared-gateway-error-v234.log')
  $ready=$false
  for($i=0;$i -lt 40;$i++){
    if($gateway.HasExited){throw '共享服务启动失败，请查看连接日志。'}
    if(Get-NetTCPConnection -LocalPort ([uri]$config.url).Port -State Listen -ErrorAction SilentlyContinue | Where-Object {$_.OwningProcess -eq $gateway.Id}){$ready=$true;break}
    Start-Sleep -Milliseconds 200
  }
  if(!$ready){throw '共享连接未监听，未启用手机发送。'}
  $env:CODEX_APP_SERVER_WS_URL=$config.url
  Start-Process -FilePath $nativeApp -WindowStyle Hidden
  Remove-Item Env:CODEX_APP_SERVER_WS_URL
  $connected=$false
  for($i=0;$i -lt 60;$i++){
    Start-Sleep -Seconds 1
    try{
      $status=Get-Content (Join-Path $stateRoot 'shared-status-v229.json') -Raw | ConvertFrom-Json
      $nativeIds=@(Get-CimInstance Win32_Process | Where-Object {$_.ExecutablePath -eq $nativeApp} | ForEach-Object ProcessId)
      $nativeSocket=Get-NetTCPConnection -RemotePort ([uri]$config.url).Port -State Established -ErrorAction SilentlyContinue | Where-Object {$_.OwningProcess -in $nativeIds}
      if($status.gatewayPid -eq $gateway.Id -and $status.clients -gt 0 -and $status.backendPid -and $nativeSocket){$connected=$true;break}
    }catch{}
  }
  if(!$connected){throw 'Codex 未接入共享服务；手机发送仍关闭。可通过恢复普通连接回退。'}
  & $node (Join-Path $PSScriptRoot 'probe-共享连接-v234.cjs') $configPath
  if($LASTEXITCODE -ne 0){throw '共享协议验收失败，未启用手机发送。'}
  $config.enabled=$true;Save-Config $config
  & (Join-Path $PSScriptRoot 'persist-共享启动-v235.ps1') -RuntimeRoot $runtime
  Write-Output '原生桌面与手机已接入同一服务。请从手机验证发送；未自动重发历史消息。'
}finally{$mutex.ReleaseMutex();$mutex.Dispose()}
