# Sign the build manifest with this user's DPAPI-protected publisher key.
Add-Type -AssemblyName System.Security
$manifestPath = Join-Path $PSScriptRoot '../../.codexbridge/desktop/artifacts/latest.json'
$manifest = Get-Content $manifestPath -Raw | ConvertFrom-Json
$manifest.PSObject.Properties.Remove('payload')
$manifest.PSObject.Properties.Remove('signature')
$payload = [Text.Encoding]::UTF8.GetBytes(($manifest | ConvertTo-Json -Compress))
$rsa = New-Object Security.Cryptography.RSACryptoServiceProvider
$rsa.PersistKeyInCsp = $false
try {
    $keyPath = Join-Path $env:LOCALAPPDATA 'Codex2M-Publisher/release-key.dpapi'
    $rsa.FromXmlString([Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($keyPath),$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)))
    $manifest | Add-Member payload ([Convert]::ToBase64String($payload))
    $manifest | Add-Member signature ([Convert]::ToBase64String($rsa.SignData($payload,'SHA256')))
    [IO.File]::WriteAllText([IO.Path]::GetFullPath($manifestPath),($manifest | ConvertTo-Json),[Text.UTF8Encoding]::new($false))
} finally { $rsa.Dispose() }
