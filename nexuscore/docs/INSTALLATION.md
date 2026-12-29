# NexusCore installieren — ein System, drei Betriebssysteme

Der Core, die API und die Weboberfläche sind auf **Windows, Linux und macOS derselbe Code**. Nur die unterste Schicht
(`src/platform/index.ts`) kennt das Betriebssystem. Dort steht, welcher Treiber läuft, wie der Core als Dienst eingerichtet
wird und was die Firewall kann. Nichts sonst im Core hängt vom System ab (ein Test sorgt dafür).

| | Windows | Linux | macOS |
| --- | --- | --- | --- |
| **Spiele laufen als** | direkter Prozess (`windows-native`, mit harten Grenzen über `nxjob`) **oder** Docker Desktop | Docker Engine | Docker Desktop |
| **Standard-Treiber** | `windows-native` | `docker` | `docker` |
| **Dienst** | Windows-Dienst `nxsvc` + Tray | systemd | LaunchAgent (launchd) |
| **Einrichten** | `scripts\install-service.ps1` | `sudo bash deploy/linux/install-core.sh` | `bash deploy/macos/install-core.sh` |
| **Entfernen** | `scripts\uninstall-service.ps1` | `deploy/linux/uninstall-core.sh` | `deploy/macos/uninstall-core.sh` |
| **Firewall je Spielprogramm** | ja (`netsh`) | nein — Docker umgeht die Rechner-Firewall, die Ports regelt die Firewall des Rechners | nein |
| **Getestet** | ja, auf diesem PC (Dienst-Einrichtung braucht Administrator: nicht live geprüft) | Auf einer echten Debian-12-VM (Docker) getestet: Dienst, Updates und ein Gesamtlauf über alle 47 Spiele (39 bestanden, Stand 13.11.2026; der Rest braucht eine Steam-Lizenz, eine CPU mit AVX2 oder wird noch geprüft). **Noch kein Lauf auf einer frischen Hyper-V-VM mit dem Installer** | Skripte nur per Probelauf. **Noch kein Lauf auf einem Mac** |

## Installer ausprobieren (Windows-Sandbox)

`nexuscore\scripts\sandbox-test.bat` per Doppelklick: startet die Windows-Sandbox mit dem Installer aus `nexuscore\dist` (Protokoll `install.log`) und Notepad. Im Sandbox-Ordner „NexusCore-Test“ liegen `Logs-ansehen.cmd` und `Logs-kopieren.cmd`; was dort liegt, sieht man auch auf dem PC unter `%USERPROFILE%\sbx-nexuscore`.

## Linux in einer Zeile

```bash
curl -fsSL https://raw.githubusercontent.com/BroGamerYT/nxpanel/main/nexuscore/deploy/linux/get.sh | sudo bash
```

Gefragt wird unter anderem nach dem Benutzernamen des Administrators (ohne Eingabe: `admin`). Fragen lassen sich vorab beantworten: `NX_YES=1 NX_USER=admin NX_NETZ=1 NX_PORT=8443 NX_PORTS=25565-25664 NX_DOMAIN=...` (Details im Kopf von `deploy/linux/get.sh`). Ein zweiter Lauf aktualisiert und lässt die Einstellungen unverändert. Auf einem frischen Debian 13 getestet: Installation, Dienst und Anmeldung (29.12.2026).

## Befehle in der Konsole (Linux)

Statt `nexuscore` geht auch kurz `nxp`, z. B. `sudo nxp list`. Tab vervollständigt die Befehle; Servernamen nur in einer Root-Shell (`sudo -i`), denn beim Tab wird nicht nach dem Passwort gefragt. Wirkt ab der nächsten Anmeldung.

```bash
sudo nexuscore version                      # Version und ob es ein Update gibt
sudo nexuscore update                       # Core aktualisieren
sudo nexuscore list                         # alle installierten Spielserver mit Status
sudo nexuscore status [Server]              # Zustand des Cores oder eines Servers
sudo nexuscore start <Server>               # auch: stop, restart, kill
sudo nexuscore update <Server>              # Spiel aktualisieren (mit Sicherung)
sudo nexuscore delete <Server>              # fragt nach dem Namen; vorher stoppen
sudo nexuscore reset-password [Benutzer]    # neues Passwort, --2fa-aus schaltet 2FA ab
sudo nexuscore freigabe [--ram MB] [--cpu %] [--speicher GB] [--spiele alle]   # Freigabe an den Hauptrechner
sudo nexuscore backups                      # Sicherungen des Cores
sudo nexuscore restore latest               # einspielen (vorher: sudo systemctl stop nexuscore)
```

Die Befehle für Status, Spielserver und Updates sprechen mit dem laufenden Core. `reset-password` wirkt ohne Neustart. Unter Windows geht das in einer Eingabeaufforderung als Administrator **im Installationsordner** (`cd "C:\Program Files\NexusCore"`): `nexuscore.exe version`, `reset-password`, `backups`, `restore`.

## Sichern und Reparieren

Update per Knopf: Windows (Installer) und Linux (ab 0.3.21, Dienst `nexuscore-update`, wird von `install-core.sh` eingerichtet; Details im Kopf von `deploy/linux/apply-update.sh`). Wer unter Linux von einer älteren Version kommt, spielt 0.3.21 einmal von Hand ein.

Im Admin-Hub: „Core-Sicherung & Reparatur“ (sichern, prüfen, wiederherstellen; vor jedem Update automatisch). Startet der Core nicht mehr: Dienst beenden, dann in einer Eingabeaufforderung **als Administrator** `nexuscore.exe backups` und `nexuscore.exe restore latest`. Fehlen Programmdateien: den Installer erneut starten und „Reparieren“ wählen.

## Gemeinsam auf allen Systemen

* Node.js **22.13 oder neuer**
* bauen: `npm ci && npm run build` in `nexuscore` und in `web`
* Einstellungen in der Umgebung (`NEXUSCORE_*`, Vorlage `.env.example`); `NEXUSCORE_RUNTIME` wählt den Treiber
* Systemtest mit zwei Cores (Cluster): `npm run build && npm run systemtest`
* Selbsttest für den Docker-Weg: `NEXUSCORE_TOKEN=<Token> bash scripts/smoke-test.sh`
* Wird ein Treiber gewählt, den das System nicht kann (z. B. `windows-native` unter Linux), bricht der Core beim Start mit
  einer klaren Meldung ab.

## Was die Oberfläche vom System erfährt

`GET /api/v1/about` liefert `platform` (System, Treiber, Dienstart, Firewall mit Begründung) und `features`. Funktionen, die es
auf diesem System nicht gibt (z. B. Firewall-Freigaben unter Linux), stehen nicht in `features` — die Oberfläche blendet sie aus.

Weitere Anleitungen: [BETRIEB-CLUSTER.md](BETRIEB-CLUSTER.md) · [LINUX-VM-TEST.md](LINUX-VM-TEST.md) · [../README.md](../README.md)
