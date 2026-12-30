param([Parameter(Mandatory=$true)][string]$RuntimeRoot,[switch]$Restore)
$ErrorActionPreference='Stop'
$state=Join-Path $env:LOCALAPPDATA 'Codex2M/state'
$config=Get-Content -LiteralPath (Join-Path $state 'shared-desktop-v229.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$backup=Join-Path $state 'shared-startup-before-v235.json'
$run='HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$runName='Codex2M.SharedGateway'
$shell=Join-Path $env:WINDIR 'System32/WindowsPowerShell/v1.0/powershell.exe'
$launcher=Join-Path $RuntimeRoot 'scripts/service/launch-共享桌面-v235.ps1'
$startup=Join-Path $RuntimeRoot 'scripts/service/connect-桌面共享连接-v234.ps1'
if(!(Test-Path -LiteralPath $backup)){
  $old=[pscustomobject]@{url=[Environment]::GetEnvironmentVariable('CODEX_APP_SERVER_WS_URL','User');run=(Get-ItemProperty -LiteralPath $run -Name $runName -ErrorAction SilentlyContinue).$runName}
  [IO.File]::WriteAllText($backup,($old|ConvertTo-Json),(New-Object Text.UTF8Encoding($false)))
}
if($Restore){
  $old=Get-Content -LiteralPath $backup -Raw -Encoding UTF8|ConvertFrom-Json
  if([Environment]::GetEnvironmentVariable('CODEX_APP_SERVER_WS_URL','User') -eq $config.url){[Environment]::SetEnvironmentVariable('CODEX_APP_SERVER_WS_URL',$old.url,'User')}
  $registered=(Get-ItemProperty -LiteralPath $run -Name $runName -ErrorAction SilentlyContinue).$runName
  if($registered -like '*connect-桌面共享连接-v234.ps1*'){
    if($old.run){Set-ItemProperty -LiteralPath $run -Name $runName -Value $old.run}else{Remove-ItemProperty -LiteralPath $run -Name $runName}
  }
}else{
  if(!(Test-Path -LiteralPath $launcher) -or !(Test-Path -LiteralPath $startup)){throw '持久启动组件未安装，未更改用户环境。'}
  [Environment]::SetEnvironmentVariable('CODEX_APP_SERVER_WS_URL',$config.url,'User')
  $runKey=[Microsoft.Win32.Registry]::CurrentUser.CreateSubKey('Software\Microsoft\Windows\CurrentVersion\Run')
  try{$runKey.SetValue($runName,('"'+$shell+'" -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "'+$startup+'" -RuntimeRoot "'+$RuntimeRoot+'" -EnsureGatewayOnly'),[Microsoft.Win32.RegistryValueKind]::String)}finally{$runKey.Dispose()}
  $ws=New-Object -ComObject WScript.Shell
  $link=$ws.CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Codex（手机共享连接）.lnk'))
  $link.TargetPath=$shell
  $link.Arguments='-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "'+$launcher+'" -RuntimeRoot "'+$RuntimeRoot+'"'
  $link.WorkingDirectory=$RuntimeRoot
  $link.Save()
}
Add-Type @'
using System;using System.Runtime.InteropServices;
public static class SharedEnvironment235 {
 [DllImport("user32.dll",CharSet=CharSet.Unicode,SetLastError=true)] public static extern IntPtr SendMessageTimeout(IntPtr h,uint m,UIntPtr w,string l,uint f,uint t,out UIntPtr r);
}
'@
$result=[UIntPtr]::Zero
[void][SharedEnvironment235]::SendMessageTimeout([IntPtr]0xffff,0x1a,[UIntPtr]::Zero,'Environment',2,3000,[ref]$result)
Write-Output '共享启动设置已保存。'
