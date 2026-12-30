param([Parameter(Mandatory=$true)][string]$RuntimeRoot)
$ErrorActionPreference='Stop'
$configPath=Join-Path $env:LOCALAPPDATA 'Codex2M/state/shared-desktop-v229.json'
$config=Get-Content -LiteralPath $configPath -Raw -Encoding UTF8|ConvertFrom-Json
if(!$config.enabled){throw '共享连接尚未启用，请在 Codex2M 的更多菜单修复连接。'}
& (Join-Path $PSScriptRoot 'connect-桌面共享连接-v234.ps1') -RuntimeRoot $RuntimeRoot -EnsureGatewayOnly
if($LASTEXITCODE -and $LASTEXITCODE -ne 0){throw '共享服务未就绪'}
$package=Get-AppxPackage -Name OpenAI.Codex|Sort-Object Version -Descending|Select-Object -First 1
if(!$package){throw '未找到 Codex 桌面'}
$env:CODEX_APP_SERVER_WS_URL=$config.url
Start-Process -FilePath (Join-Path $package.InstallLocation 'app/ChatGPT.exe') -WindowStyle Hidden
