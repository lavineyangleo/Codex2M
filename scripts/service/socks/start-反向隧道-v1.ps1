param([switch]$Supervise)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../..'))
Import-Module (Join-Path $root 'scripts/service/modules/mobile-runtime-手机运行-v1.psm1') -Force
$state = Join-Path (Get-MobileRuntime).StateRoot 'network/socks5'
$settingsPath = Join-Path $state 'private-v1.json'
if (-not (Test-Path -LiteralPath $settingsPath -PathType Leaf)) {
  throw 'Configure your own SOCKS5 relay and SSH tunnel in your private state directory first.'
}
if ((Get-Content -LiteralPath $settingsPath -Raw -Encoding UTF8 | ConvertFrom-Json).desktopManaged) {
  Write-Output 'Tunnel is managed by Codex2M desktop.'
  return
}
if (-not $Supervise) {
  $process = Start-Process -FilePath (Join-Path $PSHOME 'powershell.exe') -ArgumentList @('-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File',('"' + $PSCommandPath + '"'),'-Supervise') -WorkingDirectory $root -WindowStyle Hidden -PassThru
  Write-Output "SOCKS reverse tunnel supervisor launched: $($process.Id)"
  return
}
$mutex = New-Object Threading.Mutex($false, 'Local\CodexBridgeSocksReverseV1')
if (-not $mutex.WaitOne(0)) { $mutex.Dispose(); return }
$sshProcess = $null
try {
  $PID | Set-Content (Join-Path $state 'supervisor.pid')
  while ($true) {
    try {
      $settings = Get-Content -LiteralPath $settingsPath -Raw -Encoding UTF8 | ConvertFrom-Json
      $mobile = Get-MobileRuntime
      Start-MobileWeb -Runtime $mobile -Port $settings.allowedPort
      # Relative paths avoid OpenSSH's space-separated UserKnownHostsFile parsing.
      $sshArguments = @('-N','-T','-o','BatchMode=yes','-o','ExitOnForwardFailure=yes','-o','ServerAliveInterval=15','-o','ServerAliveCountMax=3','-o','ConnectTimeout=15','-o','StrictHostKeyChecking=yes','-o','UserKnownHostsFile=known_hosts','-i','tunnel-ed25519','-R',"127.0.0.1:$($settings.tunnelPort):127.0.0.1:$($settings.allowedPort)","$($settings.sshUser)@$($settings.host)")
      $sshProcess = Start-Process -FilePath (Get-Command ssh.exe).Source -ArgumentList $sshArguments -WindowStyle Hidden -WorkingDirectory $state -PassThru -RedirectStandardOutput (Join-Path $state 'ssh.stdout.log') -RedirectStandardError (Join-Path $state 'ssh.stderr.log')
      $sshProcess.Id | Set-Content (Join-Path $state 'ssh.pid')
      Write-MobileOrigin -Runtime $mobile -Config @{ origin = "http://$($settings.allowedHost):$($settings.allowedPort)"; transport = 'socks5'; virtualIp = $settings.allowedHost; pid = $PID }
      $sshProcess.WaitForExit()
    } catch {
      ('{0:o} {1}' -f [DateTimeOffset]::Now, $_.Exception.Message) | Add-Content (Join-Path $state 'supervisor.log')
    }
    Start-Sleep -Seconds 10
  }
} finally {
  if ($sshProcess -and -not $sshProcess.HasExited) { Stop-Process -Id $sshProcess.Id }
  $mutex.ReleaseMutex(); $mutex.Dispose()
}
