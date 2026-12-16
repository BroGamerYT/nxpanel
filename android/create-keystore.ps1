<#
  Erzeugt einmalig einen festen Signierschluessel (Keystore) fuer die NexusPanel Android-App,
  damit In-App-Updates ohne Deinstallation funktionieren.
  Die Datei *.keystore wird von .gitignore ausgeschlossen und NICHT ins Git gepusht.
#>
param(
    [string]$Password = "nexuspanel"
)

$ErrorActionPreference = "Stop"
$ksPath = Join-Path $PSScriptRoot "nexuspanel-release.keystore"

if (Test-Path $ksPath) {
    Write-Host "Keystore existiert bereits: $ksPath" -ForegroundColor Yellow
} else {
    & keytool -genkeypair -v `
        -keystore $ksPath `
        -storepass $Password -keypass $Password `
        -alias nexuspanel -keyalg RSA -keysize 2048 -validity 10000 `
        -dname "CN=NexusPanel, O=NexusPanel, C=DE"
    if ($LASTEXITCODE -ne 0) { throw "keytool fehlgeschlagen" }
}

$b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($ksPath))
Set-Clipboard -Value $b64

Write-Host ""
Write-Host "Keystore-Base64 wurde in deine Zwischenablage kopiert!" -ForegroundColor Green
Write-Host "Trage auf GitHub unter Settings -> Secrets and variables -> Actions ein:" -ForegroundColor Cyan
Write-Host "  Name:  ANDROID_KEYSTORE_B64"
Write-Host "  Value: (einfach Strg+V einfuegen)"
if ($Password -ne "nexuspanel") {
    Write-Host "  Name:  ANDROID_KEYSTORE_PASSWORD   Value: $Password"
    Write-Host "  Name:  ANDROID_KEY_PASSWORD        Value: $Password"
}
Write-Host ""
Write-Host "WICHTIG: Bewahre $ksPath sicher auf (z. B. Passwortmanager/Backup)." -ForegroundColor Yellow
