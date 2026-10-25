param([ValidateRange(1, 65535)][int]$Port = 3000)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'modules/mobile-runtime-手机运行-v1.psm1') -Force
$runtime = Get-MobileRuntime
$tailscale = Join-Path $env:ProgramFiles 'Tailscale/tailscale.exe'
if (-not (Test-Path -LiteralPath $tailscale)) { throw 'Install Tailscale on this computer first.' }
$status = & $tailscale status --json | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $status.BackendState -ne 'Running') { throw 'Sign in to Tailscale and enable its connection on this computer first.' }
$dnsName = ([string]$status.Self.DNSName).TrimEnd('.')
if (-not $dnsName -or $dnsName -notmatch '^[a-zA-Z0-9.-]+\.ts\.net$') { throw 'Tailscale did not return a valid device DNS name.' }
$origin = "https://$dnsName"
$existing = & $tailscale serve status --json | ConvertFrom-Json
if ($LASTEXITCODE -ne 0) { throw 'Could not inspect the existing Tailscale Serve configuration.' }
$routeKey = $dnsName + ':443'
$oldHandler = $existing.Web.$routeKey.Handlers.'/'
if ($oldHandler -and $oldHandler.Proxy -ne "http://127.0.0.1:$Port") { throw 'Tailscale HTTPS port 443 already serves another application; its configuration was preserved.' }
if ($existing.TCP.'443' -and -not $existing.TCP.'443'.HTTPS) { throw 'Tailscale port 443 already has a different TCP service.' }
if ($existing.AllowFunnel.$routeKey) { throw 'This port is public through Funnel. Disable Funnel on this port before using the private phone connection.' }
Start-MobileWeb -Runtime $runtime -Port $Port
& $tailscale serve --bg --https=443 "http://127.0.0.1:$Port"
if ($LASTEXITCODE -ne 0) { throw 'Tailscale Serve could not start; complete any HTTPS enablement shown above.' }
$httpStatus = & curl.exe --noproxy '*' --connect-timeout 30 --max-time 40 -sS -o NUL -w '%{http_code}' "$origin/pair"
if ($LASTEXITCODE -ne 0 -or $httpStatus -ne '200') { throw 'The Tailscale HTTPS pairing page is not ready; the existing phone address was preserved.' }
if (Test-Path -LiteralPath $runtime.ConfigPath) {
  $previous = Get-Content -LiteralPath $runtime.ConfigPath -Raw -Encoding UTF8 | ConvertFrom-Json
  if ($previous.transport -ne 'tailscale') {
    Copy-Item -LiteralPath $runtime.ConfigPath -Destination (Join-Path $runtime.RuntimeRoot 'mobile-access-before-tailscale-v1.json') -Force
  }
}
Write-MobileOrigin -Runtime $runtime -Config @{ origin = $origin; transport = 'tailscale' }
Write-Output "Computer pairing page: http://127.0.0.1:$Port/connect"
Write-Output "Phone pairing page: $origin/pair"
Write-Output 'The phone must be connected to the same Tailscale network.'
