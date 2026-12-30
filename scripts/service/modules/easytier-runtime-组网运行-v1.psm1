function Get-EasyTierRuntime {
  $root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../..'))
  $directory = Join-Path $root '.codexbridge/network/easytier'
  New-Item -ItemType Directory -Path $directory -Force | Out-Null
  [pscustomobject]@{ Root = $root; Directory = $directory; Settings = Join-Path $directory 'network-private-v1.json' }
}

function Get-EasyTierBinaries {
  param([Parameter(Mandatory)]$Runtime)
  $version = 'v2.6.4'
  $expected = '27af91e270e554709b048bd32327fefd2dfce5062ae1e8701af7550c6f525f84'
  $archive = Join-Path $Runtime.Directory "downloads/easytier-windows-x86_64-$version.zip"
  if (-not (Test-Path -LiteralPath $archive)) {
    New-Item -ItemType Directory -Path (Split-Path $archive) -Force | Out-Null
    & curl.exe --noproxy '*' -fsSL --retry 2 --connect-timeout 15 --max-time 180 -o $archive "https://github.com/EasyTier/EasyTier/releases/download/$version/easytier-windows-x86_64-$version.zip"
    if ($LASTEXITCODE -ne 0) { throw 'EasyTier download failed.' }
  }
  if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant() -ne $expected) { throw 'EasyTier SHA256 mismatch.' }
  $binRoot = Join-Path $Runtime.Directory 'bin'
  $core = Get-ChildItem -LiteralPath $binRoot -Recurse -Filter easytier-core.exe -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $core) {
    Expand-Archive -LiteralPath $archive -DestinationPath $binRoot -Force
    $core = Get-ChildItem -LiteralPath $binRoot -Recurse -Filter easytier-core.exe | Select-Object -First 1
  }
  [pscustomobject]@{ Core = $core.FullName; Cli = Join-Path $core.DirectoryName 'easytier-cli.exe'; Version = $version }
}

function Initialize-EasyTierNetwork {
  param([Parameter(Mandatory)]$Runtime, [string]$RelayUri, [int]$Port = 5659)
  if (Test-Path -LiteralPath $Runtime.Settings) {
    $settings = Get-Content -LiteralPath $Runtime.Settings -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($RelayUri -and $RelayUri -ne $settings.relayUri) { throw 'Relay differs from saved settings; review the private configuration before changing it.' }
    if ($Port -ne $settings.webPort) { throw 'Web port differs from saved settings.' }
    return $settings
  }
  if (-not $RelayUri) { throw 'First setup requires -RelayUri tcp://YOUR-SERVER:2054.' }
  $addresses = @($env:CODEX2M_DESKTOP_IP, $env:CODEX2M_PHONE_IP, $env:CODEX2M_PROBE_IP)
  foreach ($ip in $addresses) {
    $parsed = $null
    if (!$ip -or $ip -notmatch '^10(\.[0-9]{1,3}){3}$' -or ![Net.IPAddress]::TryParse($ip, [ref]$parsed) -or
        $parsed.ToString() -ne $ip -or $ip -match '\.(0|255)$') {
      throw 'Set CODEX2M_DESKTOP_IP, CODEX2M_PHONE_IP and CODEX2M_PROBE_IP to valid host addresses in the private 10/8 range.'
    }
  }
  if (($addresses | Select-Object -Unique).Count -ne 3) { throw 'Overlay addresses must be distinct.' }
  if (@($addresses | ForEach-Object { $_ -replace '\.[0-9]+$', '' } | Select-Object -Unique).Count -ne 1) {
    throw 'Overlay addresses must share the same /24 network.'
  }
  $relay = [uri]$RelayUri
  if ($relay.Scheme -ne 'tcp' -or $relay.Port -le 0 -or $relay.UserInfo) { throw 'Expected a TCP relay URI with an explicit port.' }
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
  $bytes = New-Object byte[] 24
  try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
  $settings = [ordered]@{
    networkName = 'codexbridge-' + [guid]::NewGuid().ToString('N').Substring(0, 12)
    networkSecret = ([BitConverter]::ToString($bytes)).Replace('-', '').ToLowerInvariant()
    relayUri = $RelayUri; relayHost = $relay.Host
    desktopIp = $env:CODEX2M_DESKTOP_IP; phoneIp = $env:CODEX2M_PHONE_IP; probeIp = $env:CODEX2M_PROBE_IP
    webPort = $Port; rpcPort = 15888; probeRpcPort = 15889; probeSocksPort = 1088
  }
  [IO.File]::WriteAllText($Runtime.Settings, ($settings | ConvertTo-Json), [Text.UTF8Encoding]::new($false))
  return [pscustomobject]$settings
}

function Write-EasyTierConfigs {
  param([Parameter(Mandatory)]$Runtime, [Parameter(Mandatory)]$Settings)
  # Generated values are constrained; JSON quoting is compatible with these TOML strings.
  $identity = "[network_identity]`nnetwork_name = " + ($Settings.networkName | ConvertTo-Json -Compress) + "`nnetwork_secret = " + ($Settings.networkSecret | ConvertTo-Json -Compress)
  $peer = "[[peer]]`nuri = " + ($Settings.relayUri | ConvertTo-Json -Compress)
  $desktop = @"
instance_name = "codexbridge-desktop"
hostname = "codexbridge-desktop"
ipv4 = "$($Settings.desktopIp)/24"
listeners = []
tcp_whitelist = ["$($Settings.webPort)"]
$identity
$peer
[flags]
no_tun = true
enable_encryption = true
private_mode = true
relay_network_whitelist = ""
disable_upnp = true
latency_first = false
"@
  # No-TUN traffic uses a proxy; protect both inbound and forward chains.
  foreach ($chain in @(1, 3)) {
    $desktop += @"

[[acl.acl_v1.chains]]
name = "codexbridge-only-$chain"
chain_type = $chain
enabled = true
default_action = 2
[[acl.acl_v1.chains.rules]]
name = "allow-web"
priority = 1000
action = 1
protocol = 1
ports = ["$($Settings.webPort)"]
enabled = true
"@
  }
  $probe = @"
instance_name = "codexbridge-verification"
hostname = "codexbridge-verification"
ipv4 = "$($Settings.probeIp)/24"
listeners = []
socks5_proxy = "socks5://127.0.0.1:$($Settings.probeSocksPort)"
$identity
$peer
[flags]
no_tun = true
enable_encryption = true
private_mode = true
relay_network_whitelist = ""
disable_upnp = true
disable_p2p = true
"@
  $phone = @"
instance_name = "codexbridge-phone"
hostname = "codexbridge-phone"
ipv4 = "$($Settings.phoneIp)/24"
dhcp = false
listeners = []
$identity
$peer
[flags]
enable_encryption = true
relay_network_whitelist = ""
disable_upnp = true
"@
  foreach ($entry in @{ 'desktop-private-v1.toml' = $desktop; 'probe-private-v1.toml' = $probe; 'phone-private-v1.toml' = $phone }.GetEnumerator()) {
    [IO.File]::WriteAllText((Join-Path $Runtime.Directory $entry.Key), ($entry.Value + "`n"), [Text.UTF8Encoding]::new($false))
  }
  $guide = @"
# 手机 EasyTier 连接参数（私密，仅本机保存）

1. 安装官方 Android ARM64 版：https://github.com/EasyTier/EasyTier/releases/download/v2.6.4/app-arm64-release.apk
2. 关闭手机 Tailscale VPN，在 EasyTier 新建网络。
3. 填写下表，允许 Android VPN 连接并运行网络。网络密钥与 CodexBridge 网页连接码是两项不同凭证。

| 字段 | 值 |
|---|---|
| 网络名称 | $($Settings.networkName) |
| 网络密钥 | $($Settings.networkSecret) |
| 初始节点 / 对等节点 | $($Settings.relayUri) |
| 虚拟 IPv4 | $($Settings.phoneIp) |
| DHCP | 关闭，使用上述固定 IP |
| 加密 | 保持开启（默认 AES-GCM） |

连接后打开 http://$($Settings.desktopIp):$($Settings.webPort)/pair ，输入现有网页连接码。支持配置导入的客户端也可导入同目录 phone-private-v1.toml；以客户端实际导入能力为准。

电脑与 EasyTier 均需持续运行。网页使用虚拟网内 HTTP，数据由 EasyTier 加密；浏览器不提供完整 PWA 安装，可保存书签或添加主屏幕快捷方式。旧 Tailscale 桌面图标不会自动改地址。

服务器连接和本机验证不等于手机实测通过；首次请在手机开启流量后验证页面及对话。
"@
  [IO.File]::WriteAllText((Join-Path $Runtime.Directory 'phone-手机接入-v1.md'), $guide, [Text.UTF8Encoding]::new($false))
}

function Start-EasyTierProcess {
  param([Parameter(Mandatory)]$Runtime, [Parameter(Mandatory)]$Binaries, [ValidateSet('desktop', 'probe')][string]$Role, [int]$RpcPort)
  $config = Join-Path $Runtime.Directory "$Role-private-v1.toml"
  $pidFile = Join-Path $Runtime.Directory "$Role.pid"
  if (Test-Path -LiteralPath $pidFile) {
    $processId = [int](Get-Content -LiteralPath $pidFile)
    $candidate = Get-CimInstance Win32_Process -Filter "ProcessId=$processId" -ErrorAction SilentlyContinue
    if ($candidate -and $candidate.ExecutablePath -eq $Binaries.Core -and $candidate.CommandLine.Contains($config)) {
      return Get-Process -Id $processId
    }
  }
  if (Get-NetTCPConnection -LocalPort $RpcPort -State Listen -ErrorAction SilentlyContinue) { throw "RPC port $RpcPort is already in use." }
  $arguments = @('--config-file', ('"' + $config + '"'), '--rpc-portal', "127.0.0.1:$RpcPort", '--no-listener', '--console-log-level', 'warn')
  $process = Start-Process -FilePath $Binaries.Core -ArgumentList $arguments -WorkingDirectory $Runtime.Directory -WindowStyle Hidden -PassThru -RedirectStandardOutput (Join-Path $Runtime.Directory "$Role.stdout.log") -RedirectStandardError (Join-Path $Runtime.Directory "$Role.stderr.log")
  $process.Id | Set-Content -LiteralPath $pidFile
  return $process
}

function Stop-EasyTierProbe {
  param([Parameter(Mandatory)]$Runtime, [Parameter(Mandatory)]$Binaries)
  $pidFile = Join-Path $Runtime.Directory 'probe.pid'
  if (Test-Path -LiteralPath $pidFile) {
    $processId = [int](Get-Content -LiteralPath $pidFile)
    $candidate = Get-CimInstance Win32_Process -Filter "ProcessId=$processId" -ErrorAction SilentlyContinue
    if ($candidate -and $candidate.ExecutablePath -eq $Binaries.Core -and $candidate.CommandLine.Contains((Join-Path $Runtime.Directory 'probe-private-v1.toml'))) { Stop-Process -Id $processId }
    Remove-Item -LiteralPath $pidFile
  }
}

Export-ModuleMember -Function Get-EasyTierRuntime, Get-EasyTierBinaries, Initialize-EasyTierNetwork, Write-EasyTierConfigs, Start-EasyTierProcess, Stop-EasyTierProbe
