function Get-MobileRuntime {
  $projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../..'))
  $stateRoot = if ($env:CODEXBRIDGE_WEB_STATE_DIR) { $env:CODEXBRIDGE_WEB_STATE_DIR } elseif ($env:CODEXBRIDGE_STATE_DIR) { $env:CODEXBRIDGE_STATE_DIR } else { Join-Path $env:USERPROFILE '.codexbridge' }
  $settings = @{}
  $envFile = Join-Path $projectRoot 'apps/web/.env.local'
  if (Test-Path -LiteralPath $envFile) {
    foreach ($line in Get-Content -LiteralPath $envFile -Encoding UTF8) {
      if ($line -match '^(CODEXBRIDGE_WEB_STATE_DIR|CODEXBRIDGE_STATE_DIR|CODEXBRIDGE_WEB_PUBLIC_URL)=(.*)$') { $settings[$Matches[1]] = $Matches[2].Trim().Trim('"').Trim("'") }
    }
    if ($settings['CODEXBRIDGE_WEB_STATE_DIR']) { $stateRoot = $settings['CODEXBRIDGE_WEB_STATE_DIR'] }
    elseif ($settings['CODEXBRIDGE_STATE_DIR']) { $stateRoot = $settings['CODEXBRIDGE_STATE_DIR'] }
  }
  $runtimeRoot = Join-Path $stateRoot 'runtime'
  $mobileRoot = Join-Path $projectRoot '.codexbridge/mobile'
  New-Item -ItemType Directory -Path $runtimeRoot, $mobileRoot -Force | Out-Null
  [pscustomobject]@{
    ProjectRoot = $projectRoot
    StateRoot = $stateRoot
    RuntimeRoot = $runtimeRoot
    MobileRoot = $mobileRoot
    ConfigPath = Join-Path $runtimeRoot 'mobile-access-v1.json'
    PublicUrl = if ($env:CODEXBRIDGE_WEB_PUBLIC_URL) { $env:CODEXBRIDGE_WEB_PUBLIC_URL } else { $settings['CODEXBRIDGE_WEB_PUBLIC_URL'] }
  }
}

function Start-MobileWeb {
  param([Parameter(Mandatory)]$Runtime, [ValidateRange(1, 65535)][int]$Port = 5659)
  $listener = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
  if (-not $listener) {
    $webRoot = Join-Path $Runtime.ProjectRoot 'apps/web'
    if (-not (Test-Path -LiteralPath (Join-Path $webRoot '.next/BUILD_ID'))) { throw 'Build the web app first: npm --prefix apps/web run build' }
    $logRoot = Join-Path $Runtime.ProjectRoot '.codexbridge/logs'
    New-Item -ItemType Directory -Path $logRoot -Force | Out-Null
    $webProcess = Start-Process -FilePath (Get-Command node.exe).Source -ArgumentList @('node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', "$Port") -WorkingDirectory $webRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logRoot 'web.stdout.log') -RedirectStandardError (Join-Path $logRoot 'web.stderr.log') -PassThru
    $webProcess.Id | Set-Content -LiteralPath (Join-Path $Runtime.ProjectRoot '.codexbridge/web.pid')
  }
  $deadline = (Get-Date).AddSeconds(45)
  while ((Get-Date) -lt $deadline) {
    try {
      $page = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/login" -UseBasicParsing -TimeoutSec 5
      if ($page.StatusCode -eq 200 -and $page.Content -match 'CodexBridge|Codex2M') { return }
    } catch { }
    Start-Sleep -Milliseconds 400
  }
  throw "CodexBridge is not responding at 127.0.0.1:$Port. Check the web logs and port owner."
}

function Write-MobileOrigin {
  param([Parameter(Mandatory)]$Runtime, [Parameter(Mandatory)][hashtable]$Config)
  $origin = [uri]$Config.origin
  $privateEasyTier = $Config.transport -in @('easytier','socks5') -and $origin.Scheme -eq 'http' -and $origin.Host -eq $Config.virtualIp -and $origin.Host -match '^10\.(\d{1,3}\.){2}\d{1,3}$'
  if (-not $origin.IsAbsoluteUri -or ($origin.Scheme -ne 'https' -and -not $privateEasyTier) -or $origin.UserInfo) { throw 'HTTPS or an explicitly configured EasyTier private IPv4 origin is required.' }
  if ($Runtime.PublicUrl -and ([uri]$Runtime.PublicUrl).GetLeftPart([UriPartial]::Authority) -ne $origin.GetLeftPart([UriPartial]::Authority)) {
    throw 'CODEXBRIDGE_WEB_PUBLIC_URL overrides this address; update that explicit setting first.'
  }
  $Config.updatedAt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
  $temporaryPath = $Runtime.ConfigPath + '.tmp'
  [IO.File]::WriteAllText($temporaryPath, ($Config | ConvertTo-Json), [Text.UTF8Encoding]::new($false))
  if (Test-Path -LiteralPath $Runtime.ConfigPath) { [IO.File]::Replace($temporaryPath, $Runtime.ConfigPath, ($Runtime.ConfigPath + '.previous')) }
  else { [IO.File]::Move($temporaryPath, $Runtime.ConfigPath) }
}

Export-ModuleMember -Function Get-MobileRuntime, Start-MobileWeb, Write-MobileOrigin
