<p align="center">
  <img src="web/public/branding/banner-github.png" alt="NexusPanel Banner" width="100%">
</p>

<p align="center">
  <b>🇩🇪 Deutsch</b> &nbsp;•&nbsp; <a href="README.en.md"><b>🇬🇧 English</b></a>
</p>

<p align="center">
  <a href="https://github.com/brogameryt/nxpanel/releases"><img src="https://img.shields.io/github/v/release/BroGamerYT/nxpanel?style=for-the-badge&label=NexusCore&color=F2A93B" alt="Version"></a>
  <img src="https://img.shields.io/badge/status-In%20Entwicklung%20(Alpha)-E5484D?style=for-the-badge" alt="Status">
  <a href="https://ko-fi.com/brogameryt" target="_blank"><img src="https://img.shields.io/badge/Ko--fi-Unterst%C3%BCtzen-FF5E5B?style=for-the-badge&logo=ko-fi&logoColor=white" alt="Ko-fi"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/lizenz-AGPL--3.0-3CCB8C?style=for-the-badge" alt="Lizenz"></a>
  <img src="https://img.shields.io/badge/node->=22-5B9DF5?style=for-the-badge&logo=node.js&logoColor=white" alt="Node.js">
  <img src="https://img.shields.io/badge/docker-OCI%20Container-2496ED?style=for-the-badge&logo=docker&logoColor=white" alt="Docker">
</p>

---

> [!CAUTION]
> ### ⚠️ Wichtiger Hinweis: Projekt in aktiver Entwicklung (Alpha / Work in Progress)
> **NexusPanel befindet sich derzeit in einer frühen Alpha-Phase!**
> - Funktionen können sich jederzeit ändern, und es kann zu **Fehlern, Abstürzen oder Datenverlust** kommen.
> - **Bitte noch nicht auf produktiven Live-Servern ohne externe Backups einsetzen!**
> - Wir empfehlen das Testen in isolierten VMs, Containern oder Testumgebungen.
> - Fehler, Ideen und Feedback können gerne unter [Issues](https://github.com/brogameryt/nxpanel/issues) gemeldet werden.

---

## ⚡ Schnellzugriff

| Bereich | Beschreibung | Link |
|---|---|---|
| 📦 **Downloads & Releases** | Neueste Versionen, Pakete und Release-Assets | [👉 Zu den Releases (Rechte Leiste)](https://github.com/brogameryt/nxpanel/releases) |
| 📜 **Changelog** | Vollständige Historie aller Versionen und Änderungen | [CHANGELOG.md](CHANGELOG.md) |
| 📋 **Roadmap & Geplant** | Offene Aufgaben, Meilensteine und Kriterien für 1.0 | [docs/TODO.md](docs/TODO.md) |
| 📐 **Architektur** | Technischer Aufbau, Host-Schicht & NexusCore | [docs/ARCHITEKTUR.md](docs/ARCHITEKTUR.md) |
| 🎮 **Egg-Katalog** | 263 analysierte Spielvorlagen & über 40 mitgelieferte Eggs | [docs/EGG-KATALOG.md](docs/EGG-KATALOG.md) |
| 🧪 **Testberichte** | Automatisierte Installations- und Start-Tests | [docs/GAME-INSTALL-TESTS.md](docs/GAME-INSTALL-TESTS.md) |
| 🌍 **Übersetzungen** | Sprachen & Anleitung zum Mitübersetzen | [#sprachstatus](#-sprachen--übersetzung-localization) |
| ☕ **Projekt unterstützen** | Unterstütze die Entwicklung & Serverkosten | [👉 Ko-fi / brogameryt](https://ko-fi.com/brogameryt) |

---

## Telemetrie

Standardmäßig **aus**. Sie läuft nur, wenn ein Administrator sie im Admin-Hub unter „Telemetrie“ einschaltet; dort lässt sie sich jederzeit wieder ausschalten und zeigt genau, was gesendet würde.

**Wofür:** zur Unterstützung und Weiterentwicklung der Software, also um zu sehen, welche Versionen, Systeme und Spiele genutzt werden.

**Was gesendet wird** (höchstens einmal am Tag):

| Feld | Inhalt |
| --- | --- |
| `id` | zufällige Kennung, nicht aus der Hardware abgeleitet, wechselt alle 90 Tage |
| `version`, `os`, `arch`, `runtime` | Core-Version, System, Prozessorart, Treiber |
| `cores`, `ramGb` | grobe Stufen, z. B. „9-16“ Kerne |
| `games` | je Spiel Anzahl Server und Laufstunden; eigene (importierte) Spiele nur als `custom` |

**Nicht** gesendet werden Namen, Server- oder Rechnernamen, Pfade, Spieler oder Zugangsdaten. Beim Senden sieht der Empfänger technisch bedingt die IP-Adresse; gespeichert wird davon nur das Land. Meldungen werden nach 30 Tagen ohne neue Meldung gelöscht.

**Wohin:** `https://telemetrie.brogameryt.de/v1`, änderbar oder abschaltbar mit `NEXUSCORE_TELEMETRY_URL` (leer = nie senden). Der gesamte Code dazu liegt in [`nexuscore/src/telemetry/`](nexuscore/src/telemetry/).

## 🌟 Über NexusPanel

NexusPanel ist eine moderne, leichtgewichtige Gameserver-Verwaltungsplattform auf Basis von OCI-Docker-Containern. Inspiriert von Pterodactyl und AMP, kombiniert es maximale Leistung mit voller Kontrolle, moderner Benutzeroberfläche und nativer Integration für gängige Spieleserver.

### Kern-Features
- 🎮 **Vielfältige Spieleserver**: Direkte Unterstützung für Minecraft (Java & Bedrock), ARK: Survival Ascended, Palworld, Rust, Valheim, Counter-Strike 2, Satisfactory, 7 Days to Die, Sons of the Forest, TeamSpeak und viele mehr.
- 📦 **Modpack-Integration**: Direkte Suche und 1-Klick-Updates für CurseForge-, Modrinth- und FTB-Modpacks.
- ⏱️ **Automatisierte Zeitpläne**: Minütlicher Hintergrund-Scheduler für automatische Neustarts, Backups und Server-Kommandos.
- 🛡️ **Rechteverwaltung (RBAC)**: Rollen (`admin`, `moderator`, `user`), anpassbare Mitnutzer-Rechte (Zuschauer, Operator, Verwalter, Co-Admin) und Server-Zuweisungen.
- 💾 **Streaming Backups**: Hochkomprimierte `tar.zst` (Zstandard) Archive mit SHA-256 Prüfsummen, Validitätsprüfung und automatischer NAS-Spiegelung (SMB/CIFS).
- 📜 **Dateimanager mit Historie**: Integrierter Quelltext-Editor mit Zeilennummern, Syntax-Highlighting, Revisions-Historie (bis zu 25 Versionen/Datei) und formatierter Markdown-Vorschau.
- 📖 **Dokumentations-Bibliothek**: Vollständiger Dokumentations-Viewer direkt im Webinterface mit Live-Suche und Inhaltsverzeichnis.

---

## 🚀 Installation & Schnellstart

### NexusCore (empfohlen)

**Linux** (Debian 12 oder Ubuntu 22.04+, als root oder mit sudo), eine Zeile:

```bash
curl -fsSL https://raw.githubusercontent.com/BroGamerYT/nxpanel/main/nexuscore/deploy/linux/get.sh | sudo bash
```

Das Skript installiert bei Bedarf Docker und Node.js, fragt Benutzername des Administrators (ohne Eingabe `admin`), Netzwerkzugriff, Ports und Domain ab, prüft die Prüfsumme des Releases und zeigt am Ende Adresse und erstes Passwort. Derselbe Befehl aktualisiert später. Ohne `sudo` (als root) einfach `| bash`.

**Windows:** `NexusCore-Setup.msi` aus den [Releases](https://github.com/BroGamerYT/nxpanel/releases) herunterladen und ausführen.

### Mehrere Rechner

Weitere Rechner lassen sich an einen **Hauptrechner** anschließen. Sie wählen sich selbst bei ihm ein (HTTPS) und brauchen dafür keine Portfreigabe.

1. Auf dem Hauptrechner: **Admin → Hosts → Einladung erzeugen**.
2. Auf dem Zusatzrechner: **Admin → Hosts → Einem Cluster beitreten** (Adresse, Code, freigegebene Spiele und Grenzen).
3. Auf dem Hauptrechner beim neuen Rechner **Als Host eintragen** klicken.

Danach wählst du beim Anlegen den Rechner aus; die Startseite zeigt Erreichbarkeit und Auslastung, und du kannst die Server dort starten, stoppen und per Konsole bedienen.

**Spieler über den Hauptrechner:** Bei einem Server auf dem Zusatzrechner **„Für Spieler freigeben“** wählen. Spieler verbinden sich dann mit der Adresse des Hauptrechners; der Zusatzrechner braucht keine Portfreigabe.

- Am Hauptrechner müssen die angezeigten Ports in Firewall und Router offen sein (Portbereich aus den Netzwerk-Einstellungen).
- UDP (ARK, TeamSpeak und viele Steam-Spiele) ist ein eigener Haken und **experimentell**: die Verzögerung bei Paketverlust ist noch nicht gemessen.
- Der Spielserver sieht alle Spieler mit derselben Adresse. Eine IP-Sperre träfe deshalb alle. Bei Minecraft (Paper/Spigot) kurz hintereinander beitretende Spieler werden sonst abgewiesen („Connection throttled“): in `bukkit.yml` `connection-throttle: -1` setzen.
- Freigegeben werden nur Spiel-, Sprach- und Abfrage-Ports, nie RCON oder Web-Oberflächen.

**Dateien, Backups und Einstellungen** eines Servers auf dem Zusatzrechner verwaltest du am Hauptrechner über **„Verwalten“**. Dafür muss der Zusatzrechner das erlauben (Haken beim Beitritt bzw. in der Freigabe, oder `sudo nexuscore freigabe --verwaltung an`). Ohne Container kann, wer Dateien schreiben darf, auf diesem Rechner Programme ausführen.

### Befehle in der Konsole (Linux)

```bash
sudo nexuscore version                      # Version und ob es ein Update gibt
sudo nexuscore update                       # Core aktualisieren
sudo nexuscore list                         # alle installierten Spielserver mit Status
sudo nexuscore status [Server]              # Zustand des Cores oder eines Servers
sudo nexuscore start <Server>               # auch: stop, restart, kill
sudo nexuscore update <Server>              # Spiel aktualisieren (mit Sicherung)
sudo nexuscore delete <Server>              # fragt nach dem Namen; vorher stoppen
sudo nexuscore reset-password [Benutzer]    # neues Passwort, --2fa-aus schaltet 2FA ab
sudo nexuscore einladen [Name]                  # Hauptrechner: Einladungscode
sudo nexuscore koppeln <Adresse> <Code>         # Zusatzrechner: beitreten
sudo nexuscore cluster [host|entfernen <Name>]  # Rechner ansehen, eintragen, austragen
sudo nexuscore cluster update <Name>|alle       # Hauptrechner: Zusatzrechner aktualisieren (dort: freigabe --updates an)
sudo nexuscore entkoppeln                       # Zusatzrechner: Verbindung beenden
sudo nexuscore freigabe [--ram MB] [--cpu %] [--speicher GB] [--spiele alle]   # Freigabe an den Hauptrechner
sudo nexuscore backups                      # Sicherungen des Cores
sudo nexuscore restore latest               # einspielen (vorher: sudo systemctl stop nexuscore)
```

Statt `nexuscore` geht auch kurz `nxp`. Tab vervollständigt die Befehle, Servernamen nur in einer Root-Shell.

`<Server>` ist der Name oder die Kennung aus `nexuscore list`. Unter Windows geht das in einer Eingabeaufforderung als Administrator **im Installationsordner** (`cd "C:\Program Files\NexusCore"`): `nexuscore.exe version`, `reset-password`, `backups`, `restore`. Updates und Spielserver bedienst du dort im Admin-Hub.

### Altes NexusPanel

Die folgenden Wege installieren das bisherige Panel, das vom Core abgelöst wird.

### 1. Linux-Server oder VM

Voraussetzungen: Debian 12 (Bookworm) oder Ubuntu 22.04+, Docker Engine 26+.

```bash
# Repository klonen
git clone https://github.com/brogameryt/nxpanel.git /opt/nxpanel
cd /opt/nxpanel

# Konfiguration vorbereiten
cp .env.example .env
nano .env  # Passwörter und JWT_SECRET / ENCRYPTION_KEY anpassen!

# Dienste über Docker Compose starten
docker compose -f deploy/docker-compose.yml up -d
```

Das Panel ist anschließend unter `http://<DEINE-SERVER-IP>:8080` erreichbar.

### 2. Automatische Installation via Skript

```bash
sudo bash install/install-linux.sh
```

### 3. Proxmox VE (VM oder LXC)

```bash
# Auf dem Proxmox-Host ausführen:
bash install/proxmox-vm.sh  # Erstellt eine Debian-12-VM
# oder
bash install/proxmox-ct.sh  # Erstellt einen unprivilegierten LXC-Container
```

### 4. Windows 10/11 (Entwicklung & Test)

PowerShell als Administrator ausführen:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\install\install-windows.ps1
```

*Hinweis: Benötigt Docker Desktop mit aktivem WSL2-Backend.*

---

## 🛠️ Entwicklung & Manueller Build

```bash
# Abhängigkeiten installieren
npm install
npm --prefix web install

# Entwicklungsserver starten
npm run dev

# Produktion bauen
npm run build
npm --prefix web run build
```

---

## 🔒 Sicherheit & Vertraulichkeit

- **Sicherheitsmeldungen:** Bitte Sicherheitslücken **nicht** öffentlich in den Issues posten. Siehe [SECURITY.md](SECURITY.md) für den Meldekontakt.
- **Docker-Socket:** Der Panel-Dienst steuert die Docker Engine des Hosts. Aus Sicherheitsgründen sollte NexusPanel immer in einer dedizierten virtuellen Maschine (VM) oder einem isolierten Server betrieben werden.

---

## 🌍 Sprachen & Übersetzung (Localization)

NexusPanel ist von Grund auf mehrsprachig aufgebaut. Die Weboberfläche passt sich automatisch der Browsersprache an oder kann vom Nutzer direkt im Panel flexibel umgestellt werden.

### Sprachstatus

| Sprache | Code | Status | Übersetzungsdatei |
|---|:---:|:---:|---|
| 🇩🇪 **Deutsch** | `de` | ✅ **100%** (Native / Vollständig) | [`web/src/locales/de.json`](web/src/locales/de.json) |
| 🇬🇧 **English** | `en` | ✅ **100%** (Referenzsprache) | [`web/src/locales/en.json`](web/src/locales/en.json) |
| 🇫🇷 **Français** | `fr` | ⏳ Suche Übersetzer | `web/src/locales/fr.json` |
| 🇪🇸 **Español** | `es` | ⏳ Suche Übersetzer | `web/src/locales/es.json` |
| 🇵🇱 **Polski** | `pl` | ⏳ Suche Übersetzer | `web/src/locales/pl.json` |
| 🇮🇹 **Italiano** | `it` | ⏳ Suche Übersetzer | `web/src/locales/it.json` |
| 🌍 **Weitere Sprachen** | `...` | 💡 Jederzeit willkommen! | – |

### 🤝 Bei Übersetzungen mitmachen (So geht's!)

Möchtest du NexusPanel in deine Muttersprache übersetzen oder bestehende Übersetzungen verfeinern? **Jeder Beitrag ist herzlich willkommen!**

1. **Beispiel-/Referenzdatei öffnen:**
   Nimm als Vorlage die englische Referenzdatei:
   👉 **[`web/src/locales/en.json`](web/src/locales/en.json)** *(oder alternativ [`web/src/locales/de.json`](web/src/locales/de.json))*.
2. **Kopieren & Übersetzen:**
   Kopiere die Datei und benenne sie nach dem ISO-Sprachcode (z.&nbsp;B. `fr.json`, `es.json`, `tr.json`). Übersetze darin nur die **Werte** – die Schlüssel links sowie Variablen wie `{name}`, `{count}` oder `{file}` bleiben unverändert.
3. **Einreichen:**
   - **Per Pull Request:** Reiche die neue `.json`-Datei im Ordner `web/src/locales/` ein.
   - **Oder per GitHub Issue:** Erstelle ein [GitHub Issue](https://github.com/brogameryt/nxpanel/issues) und hänge deine übersetzte JSON-Datei einfach an!

*Ausführliche Dokumentation zur Lokalisierung:* 📖 **[`web/src/locales/README.md`](web/src/locales/README.md)**

---

## ☕ Unterstützung & Spenden

Wenn dir NexusPanel gefällt und du die Weiterentwicklung, Test-Server und Hardware unterstützen möchtest, freue ich mich riesig über deine Unterstützung auf **Ko-fi**! Jeder Beitrag hilft direkt bei der Realisierung neuer Funktionen und der Wartung von Vorlagen.

<p align="center">
  <a href="https://ko-fi.com/brogameryt" target="_blank">
    <img src="https://ko-fi.com/img/githubbutton_sm.svg" alt="Buy Me A Coffee at ko-fi.com" height="42">
  </a>
</p>

👉 **[Hier auf Ko-fi unterstützen (ko-fi.com/brogameryt)](https://ko-fi.com/brogameryt)**

---

## 🤖 Entwicklung & KI-Transparenz (Entwicklungsprozess)

NexusPanel wird von **[BroGamerYT](https://github.com/brogameryt)** konzipiert, programmiert und auf dedizierter Bare-Metal- und Proxmox-Hardware auf Herz und Nieren getestet.

> [!NOTE]
> **Transparenz:** Die Entwicklung erfolgt im agilen Pair-Programming mit moderner KI-Unterstützung – maßgeblich durch **Claude** und **Google Antigravity**. Die technische Vision, Architektur, praktische Erprobung im Live-Betrieb auf echten Linux-Systemen und manueller Code-Feinschliff liegen dabei stets in eigener Hand.

---

## 📄 Lizenz

Dieses Projekt steht unter der **[GNU Affero General Public License v3.0 (AGPL-3.0)](LICENSE)**. Wer NexusPanel modifiziert oder als Online-Dienst anbietet, muss den Quellcode seiner Änderungen offenlegen.
