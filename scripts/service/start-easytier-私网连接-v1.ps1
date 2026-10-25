param([ValidateRange(1,65535)][int]$Port = 3000, [string]$RelayUri, [switch]$PrepareOnly, [switch]$KeepProbe)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'modules/mobile-runtime-手机运行-v1.psm1') -Force
Import-Module (Join-Path $PSScriptRoot 'modules/easytier-runtime-组网运行-v1.psm1') -Force
$mobile = Get-MobileRuntime
$network = Get-EasyTierRuntime
$settings = Initialize-EasyTierNetwork -Runtime $network -RelayUri $RelayUri -Port $Port
$binaries = Get-EasyTierBinaries -Runtime $network
Write-EasyTierConfigs -Runtime $network -Settings $settings
Copy-Item -LiteralPath (Join-Path $network.Directory 'phone-private-v1.toml') -Destination (Join-Path $mobile.RuntimeRoot 'easytier-phone-v1.toml') -Force
if ($PrepareOnly) { Write-Output 'EasyTier private configuration prepared.'; return }
$origin = "http://$($settings.desktopIp):$Port"
if ($mobile.PublicUrl -and $mobile.PublicUrl.TrimEnd('/') -ne $origin) { throw 'Explicit public URL conflicts with EasyTier; update it first.' }
Start-MobileWeb -Runtime $mobile -Port $Port
$desktop = Start-EasyTierProcess -Runtime $network -Binaries $binaries -Role desktop -RpcPort $settings.rpcPort
try {
  $probe = Start-EasyTierProcess -Runtime $network -Binaries $binaries -Role probe -RpcPort $settings.probeRpcPort
  $verified = $false
  $deadline = (Get-Date).AddSeconds(50)
  $pageFile = Join-Path $network.Directory 'probe-page.html'
  $savedNoProxy = $env:NO_PROXY
  try {
    $env:NO_PROXY = ''
    while ((Get-Date) -lt $deadline) {
      if ($desktop.HasExited -or $probe.HasExited) { throw 'EasyTier exited. Inspect its private logs.' }
      & curl.exe --proxy "socks5h://127.0.0.1:$($settings.probeSocksPort)" --silent --max-time 6 --fail --output $pageFile "$origin/pair"
      if ($LASTEXITCODE -eq 0 -and (Get-Content -LiteralPath $pageFile -Raw -Encoding UTF8) -match 'CodexBridge') { $verified = $true; break }
      Start-Sleep -Milliseconds 700
    }
  } finally { $env:NO_PROXY = $savedNoProxy }
  if (-not $verified) { throw 'The real EasyTier relay path is not ready; the previous mobile origin was kept.' }
  Write-MobileOrigin -Runtime $mobile -Config @{ origin = $origin; transport = 'easytier'; virtualIp = $settings.desktopIp; pid = $desktop.Id }
  @{ version = $binaries.Version; origin = $origin; relayPathVerified = $true; remotePhoneVerified = $false; verifiedAt = [DateTimeOffset]::UtcNow.ToString('o') } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $network.Directory 'connection-status-v1.json') -Encoding UTF8
  Write-Output "EasyTier phone page: $origin/pair"
  Write-Output ('Private phone settings: ' + (Join-Path $network.Directory 'phone-手机接入-v1.md'))
} finally {
  if (-not $KeepProbe) { Stop-EasyTierProbe -Runtime $network -Binaries $binaries }
}
