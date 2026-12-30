param([ValidateRange(1, 65535)][int]$Port = 5659, [ValidateSet('auto', 'cloudflare', 'tailscale', 'easytier', 'socks5')][string]$Transport = 'auto')
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'modules/mobile-runtime-手机运行-v1.psm1') -Force
$runtime = Get-MobileRuntime
$projectRoot = $runtime.ProjectRoot
$mobileRoot = $runtime.MobileRoot
if ($Transport -eq 'auto' -and (Test-Path -LiteralPath $runtime.ConfigPath)) {
  $saved = Get-Content -LiteralPath $runtime.ConfigPath -Raw -Encoding UTF8 | ConvertFrom-Json
  if ($saved.transport -in @('tailscale', 'easytier', 'socks5')) { $Transport = $saved.transport }
}
if ($Transport -eq 'auto' -and (Test-Path -LiteralPath (Join-Path $projectRoot '.codexbridge/network/easytier/network-private-v1.json'))) { $Transport = 'easytier' }
if ($Transport -eq 'socks5') {
  & (Join-Path $PSScriptRoot 'socks/start-反向隧道-v1.ps1')
  return
}
if ($Transport -eq 'easytier') {
  & (Join-Path $PSScriptRoot 'start-easytier-私网连接-v1.ps1') -Port $Port
  return
}
if ($Transport -eq 'tailscale') {
  & (Join-Path $PSScriptRoot 'start-tailscale-私网连接-v1.ps1') -Port $Port
  return
}
Start-MobileWeb -Runtime $runtime -Port $Port
$tunnelProcess = $null
$pidFile = Join-Path $mobileRoot 'tunnel.pid'
if (Test-Path -LiteralPath $pidFile) {
  $previousId = [int](Get-Content -LiteralPath $pidFile)
  $candidate = Get-CimInstance Win32_Process -Filter "ProcessId=$previousId" -ErrorAction SilentlyContinue
  if ($candidate.Name -eq 'cloudflared.exe' -and $candidate.CommandLine -match "127\.0\.0\.1:$Port") { $tunnelProcess = Get-Process -Id $previousId }
}
if (-not $tunnelProcess) {
  $tunnelProcess = Start-Process -FilePath (Get-Command cloudflared.exe).Source -ArgumentList @('tunnel','--url',"http://127.0.0.1:$Port",'--protocol','http2','--no-autoupdate') -WindowStyle Hidden -RedirectStandardOutput (Join-Path $mobileRoot 'tunnel.stdout.log') -RedirectStandardError (Join-Path $mobileRoot 'tunnel.stderr.log') -PassThru
  $tunnelProcess.Id | Set-Content -LiteralPath $pidFile
}
$origin = $null
$deadline = (Get-Date).AddSeconds(45)
while ((Get-Date) -lt $deadline) {
  $log = Get-Content -LiteralPath (Join-Path $mobileRoot 'tunnel.stderr.log') -Raw -ErrorAction SilentlyContinue
  $match = [regex]::Match([string]$log, 'https://[a-z0-9-]+\.trycloudflare\.com')
  if ($match.Success) { $origin = $match.Value; break }
  if ($tunnelProcess.HasExited) { throw 'Tunnel exited; inspect .codexbridge/mobile/tunnel.stderr.log' }
  Start-Sleep -Milliseconds 500
}
if (-not $origin) { throw 'Tunnel address not ready; inspect .codexbridge/mobile/tunnel.stderr.log' }
Write-MobileOrigin -Runtime $runtime -Config @{ origin = $origin; pid = $tunnelProcess.Id; transport = 'cloudflare' }
Write-Output "Computer pairing page: http://127.0.0.1:$Port/connect"
Write-Output "Phone pairing page: $origin/pair"
