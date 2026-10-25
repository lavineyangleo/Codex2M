param()
$ErrorActionPreference = 'Stop'
$launcher = Join-Path $PSScriptRoot 'start-easytier-私网连接-v1.ps1'
$startup = [Environment]::GetFolderPath('Startup')
$link = Join-Path $startup 'CodexBridge-EasyTier.lnk'
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($link)
$arguments = '-NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + $launcher + '"'
if ((Test-Path -LiteralPath $link) -and $shortcut.Arguments -ne $arguments) { throw 'A different EasyTier startup shortcut already exists; nothing changed.' }
$shortcut.TargetPath = Join-Path $PSHOME 'powershell.exe'
$shortcut.Arguments = $arguments
$shortcut.WorkingDirectory = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../..'))
$shortcut.WindowStyle = 7
$shortcut.Description = 'Start CodexBridge and its private EasyTier network after Windows sign-in'
$shortcut.Save()
Write-Output 'CodexBridge EasyTier will start hidden after this Windows user signs in.'
