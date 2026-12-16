<#
  Fester Signierschluessel (Keystore) fuer die NexusPanel Android-App,
  damit In-App-Updates ohne Deinstallation funktionieren.

  Was das Skript macht:
    1. Legt den Keystore an, falls er fehlt - mit einem Passwort, das DU eingibst.
    2. Hat ein vorhandener Keystore noch das oeffentliche Standardpasswort
       ("nexuspanel"), wird es durch ein eigenes ersetzt. Der Schluessel selbst
       bleibt gleich (PKCS12: Keystore- und Schluesselpasswort sind dasselbe).
    3. Legt auf Wunsch eine Sicherungskopie in einem Ordner deiner Wahl ab.
    4. Kopiert den Keystore als Base64 in die Zwischenablage (fuer GitHub).

  Das Passwort steht nie in der Befehlszeile: keytool liest es aus einer
  Umgebungsvariable, die am Ende wieder geloescht wird.
  *.keystore ist per .gitignore ausgeschlossen und kommt NICHT ins Git.

  Aufruf:  powershell -ExecutionPolicy Bypass -File android\create-keystore.ps1
           (optional: -BackupDir "D:\Sicherung")
#>
param(
    [string]$BackupDir
)

$ErrorActionPreference = "Stop"
$ksPath = Join-Path $PSScriptRoot "nexuspanel-release.keystore"
$alias = "nexuspanel"
$defaultPassword = "nexuspanel"

function Find-Keytool {
    $kt = Get-Command keytool -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source
    if (-not $kt) {
        $kt = Get-ChildItem "C:\Program Files\Java", "C:\Program Files\Eclipse Adoptium", "C:\Program Files\Android\Android Studio\jbr" `
            -Recurse -Filter "keytool.exe" -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty FullName
    }
    if (-not $kt) { throw "keytool.exe nicht gefunden. Bitte ein JDK installieren (z. B. Eclipse Adoptium)." }
    return $kt
}

function ConvertTo-PlainText([Security.SecureString]$s) {
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
    try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}

function Read-NewPassword {
    while ($true) {
        $p1 = ConvertTo-PlainText (Read-Host "Neues Keystore-Passwort (mind. 12 Zeichen)" -AsSecureString)
        if ($p1.Length -lt 12) { Write-Host "Zu kurz, bitte mindestens 12 Zeichen." -ForegroundColor Red; continue }
        if ($p1 -eq $defaultPassword) { Write-Host "Bitte nicht das Standardpasswort verwenden." -ForegroundColor Red; continue }
        $p2 = ConvertTo-PlainText (Read-Host "Passwort wiederholen" -AsSecureString)
        if ($p1 -ne $p2) { Write-Host "Die Passwoerter stimmen nicht ueberein." -ForegroundColor Red; continue }
        return $p1
    }
}

$keytool = Find-Keytool
$passwordChanged = $false

try {
    if (-not (Test-Path $ksPath)) {
        Write-Host "Kein Keystore vorhanden - es wird ein neuer angelegt." -ForegroundColor Cyan
        $env:NX_KS_NEW = Read-NewPassword
        & $keytool -genkeypair -v `
            -keystore $ksPath -storetype PKCS12 `
            -storepass:env NX_KS_NEW -keypass:env NX_KS_NEW `
            -alias $alias -keyalg RSA -keysize 2048 -validity 10000 `
            -dname "CN=NexusPanel, O=NexusPanel, C=DE"
        if ($LASTEXITCODE -ne 0) { throw "keytool -genkeypair fehlgeschlagen" }
        $passwordChanged = $true
    } else {
        Write-Host "Keystore gefunden: $ksPath" -ForegroundColor Yellow
        $env:NX_KS_OLD = $defaultPassword
        & $keytool -list -keystore $ksPath -storepass:env NX_KS_OLD *> $null
        if ($LASTEXITCODE -eq 0) {
            Write-Host "Der Keystore nutzt noch das oeffentliche Standardpasswort. Lege jetzt ein eigenes fest." -ForegroundColor Yellow
            $env:NX_KS_NEW = Read-NewPassword
            & $keytool -storepasswd -keystore $ksPath -storepass:env NX_KS_OLD -new:env NX_KS_NEW
            if ($LASTEXITCODE -ne 0) { throw "keytool -storepasswd fehlgeschlagen - Keystore unveraendert." }
            & $keytool -list -keystore $ksPath -storepass:env NX_KS_NEW *> $null
            if ($LASTEXITCODE -ne 0) { throw "Pruefung mit dem neuen Passwort fehlgeschlagen." }
            Write-Host "Passwort geaendert. Der Schluessel ist derselbe geblieben." -ForegroundColor Green
            $passwordChanged = $true
        } else {
            Write-Host "Der Keystore hat bereits ein eigenes Passwort - wird nicht geaendert." -ForegroundColor Green
        }
    }
} finally {
    Remove-Item Env:NX_KS_OLD, Env:NX_KS_NEW -ErrorAction SilentlyContinue
}

# Sicherungskopie
if (-not $BackupDir) {
    $BackupDir = Read-Host "Ordner fuer eine Sicherungskopie (z. B. Proton Drive; leer lassen = ueberspringen)"
}
if ($BackupDir) {
    $BackupDir = $BackupDir.Trim('"', ' ')
    if (-not (Test-Path $BackupDir -PathType Container)) { throw "Ordner nicht gefunden: $BackupDir" }
    $target = Join-Path $BackupDir "nexuspanel-release.keystore"
    if (Test-Path $target) {
        $stamp = Get-Date -Format "yyyyMMdd-HHmmss"
        $target = Join-Path $BackupDir "nexuspanel-release-$stamp.keystore"
    }
    Copy-Item $ksPath $target
    if ((Get-FileHash $ksPath).Hash -ne (Get-FileHash $target).Hash) { throw "Sicherungskopie stimmt nicht mit dem Original ueberein." }
    Write-Host "Sicherungskopie abgelegt: $target" -ForegroundColor Green
} else {
    Write-Host "Keine Sicherungskopie angelegt. Ohne diese Datei gibt es nach einem Verlust keine App-Updates mehr!" -ForegroundColor Red
}

$b64 = [Convert]::ToBase64String([IO.File]::ReadAllBytes($ksPath))
Set-Clipboard -Value $b64

Write-Host ""
Write-Host "Keystore-Base64 ist in der Zwischenablage." -ForegroundColor Green
Write-Host "GitHub -> Settings -> Secrets and variables -> Actions -> New repository secret:" -ForegroundColor Cyan
Write-Host "  ANDROID_KEYSTORE_B64        = (Strg+V)"
Write-Host "  ANDROID_KEYSTORE_PASSWORD   = dein Keystore-Passwort"
Write-Host "  ANDROID_KEY_PASSWORD        = dasselbe Passwort"
if ($passwordChanged) {
    Write-Host ""
    Write-Host "Das Passwort zusaetzlich im Passwortmanager speichern - es wird nirgends sonst abgelegt." -ForegroundColor Yellow
}
Write-Host "Danach die Zwischenablage leeren (z. B. etwas anderes kopieren)." -ForegroundColor Yellow
