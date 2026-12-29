# NexusCore

Gameserver-Verwaltung für Windows, Linux und macOS aus einer Codebasis: Weboberfläche, Benutzer und Rechte, Spielserver, Backups und Updates. Der Core löst das bisherige NexusPanel ab.

## Installieren

**Linux** (Debian/Ubuntu):

```bash
curl -fsSL https://raw.githubusercontent.com/BroGamerYT/nxpanel/main/nexuscore/deploy/linux/get.sh | sudo bash
```

**Windows:** `NexusCore-Setup.msi` aus den [Releases](https://github.com/BroGamerYT/nxpanel/releases). Mehr dazu: [docs/INSTALLATION.md](docs/INSTALLATION.md).

## Mehrere Rechner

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

## Befehle in der Konsole (Linux)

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

---

## Aus dem Quellcode starten (Windows)

```powershell
# 1. Abhängigkeiten + Build
npm install
npm run build

# 2. Daemon starten (Beenden mit Strg+C)
.\start-nexuscore.ps1
```

Danach ist der Core unter <http://127.0.0.1:8443> erreichbar:

```powershell
curl.exe http://127.0.0.1:8443/core/v1/info
```

### Vollständiger Selbsttest

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\smoke-test.ps1
```

Der Selbsttest startet einen eigenen Daemon auf Port 18443, prüft alle Endpunkte
und meldet je Schritt PASS oder FAIL. Ein bereits laufender Daemon lässt sich
mit `-BaseUrl` und `-Token` prüfen.

### Entwicklung

```powershell
npm run dev        # Watch-Modus (tsx)
npm test           # Vitest
npm run typecheck  # tsc --noEmit
```

---

## Als Windows-Dienst

Mit Administratorrechten (PowerShell → „Als Administrator ausführen“) im Ordner `nexuscore`:

```powershell
npm run build; npm run build:service
powershell -ExecutionPolicy Bypass -File scripts\install-service.ps1 -DryRun   # nur ansehen
powershell -ExecutionPolicy Bypass -File scripts\install-service.ps1           # einrichten
```

Der Dienst startet verzögert mit Windows, startet den Core nach einem Absturz neu und beendet ihn beim Stoppen
sauber. Das Log liegt in `%ProgramData%\NexusCore\logs\core.log`. Das Systray-Symbol (`scripts\nexuscore-tray.ps1`)
zeigt den Status und kopiert die Kopplungs-PIN. Entfernen: `scripts\uninstall-service.ps1`. Der Core braucht
`NEXUSCORE_TOKEN` in der `.env` im Core-Ordner.

## Als Linux-Dienst (Docker)

Auf Debian/Ubuntu mit Docker und Node.js ≥ 22.13: `sudo bash nexuscore/deploy/linux/install-core.sh` (vorher bauen, mit `--dry-run` nur ansehen).
Schritt für Schritt, Selbsttest und Fehlerbilder: [docs/LINUX-VM-TEST.md](docs/LINUX-VM-TEST.md).

## Windows, Linux, macOS

Ein Core für alle Systeme: [docs/INSTALLATION.md](docs/INSTALLATION.md) (Tabelle mit Treiber, Dienst und Einrichten je System).

## Voraussetzungen

* Node.js 22 oder neuer (`node --version`)
* Für den Windows-Treiber: Windows. Für den Docker-Treiber: ein erreichbarer
  Docker-Daemon. Für Tests: nichts – die Tests laufen ohne Docker und ohne Netz.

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

**Wohin:** `https://telemetrie.brogameryt.de/v1`, änderbar oder abschaltbar mit `NEXUSCORE_TELEMETRY_URL` (leer = nie senden). Der gesamte Code dazu liegt in [`nexuscore/src/telemetry/`](src/telemetry/).

## Konfiguration

Alles kommt aus der Umgebung. Eine `.env` im Projektordner wird automatisch
gelesen; Vorlage ist `.env.example` (**nur leere Werte**).

| Variable | Standard | Bedeutung |
| --- | --- | --- |
| `NEXUSCORE_MODE` | `test` | `test` \| `production` |
| `NEXUSCORE_HOST` | `127.0.0.1` | Bindeadresse |
| `NEXUSCORE_PORT` | `8443` | HTTP-Port |
| `NEXUSCORE_RUNTIME` | plattformabhängig | `windows-native` \| `docker` \| `mock` |
| `NEXUSCORE_DATA_DIR` | `<Projekt>/data` | Datenbank `core.db` und Laufzeitdaten |
| `NEXUSCORE_TOKEN` | leer | Bearer-Token für geschützte Routen |
| `NEXUSCORE_PAIRING_PIN` | leer | Kopplungs-PIN (leer = zufällig erzeugen) |
| `NEXUSCORE_CORS_ORIGINS` | leer | erlaubte CORS-Herkünfte |
| `NEXUSCORE_ALLOWED_HOSTS` | leer | zusätzliche Hostnamen, unter denen der Core erreichbar sein darf (IP-Adressen und `localhost` gehen immer) |
| `NEXUSCORE_SERVER_ROOT` | `<Datenverzeichnis>/servers` | hier müssen alle Server liegen; Pfade außerhalb werden abgelehnt |
| `NEXUSCORE_MAX_UPLOAD_MB` | `2048` | größte Datei, die der Dateimanager hochladen darf |
| `NEXUSCORE_PORT_RANGE` | `25565-25664` | Bereich, aus dem der Core Spielports vergibt |
| `NEXUSCORE_ADMIN_USER` | `admin` | Name des lokalen Kontos der Standalone-Oberfläche |
| `NEXUSCORE_ADMIN_PASSWORD` | leer | festes Passwort des lokalen Kontos (mindestens 10 Zeichen) |
| `NEXUSCORE_LOG_LEVEL` | `info` | Log-Level |

**Minecraft Paper installieren:** Legt man in der Standalone-Oberfläche einen Server mit dem
Egg „Minecraft Java“ (Typ `PAPER`) an, lädt der Core Paper und das passende Java selbst –
Java nach `<Datenverzeichnis>/runtimes`, den Server nach `<Datenverzeichnis>/servers/<id>`.
Alle Downloads kommen über HTTPS von PaperMC und Eclipse Temurin und werden gegen ihre
SHA-256-Prüfsumme geprüft. Andere Spiele und Minecraft-Typen legt der Core noch als
Platzhalter an.

**Anmeldung an der Standalone-Oberfläche:** Ohne `NEXUSCORE_ADMIN_PASSWORD` erzeugt
der Core beim ersten Start ein Passwort, zeigt es einmal im Fenster und schreibt es
nach `ERSTES-PASSWORT.txt` im Datenverzeichnis. Unter Windows als Dienst darf sie nur ein Administrator
lesen. Die Datei wird nach der ersten
erfolgreichen Anmeldung gelöscht. Passwort vergessen: `account.json` im
Datenverzeichnis löschen und den Core neu starten.

Im Modus `production` sind Token (mindestens 24 Zeichen) und PIN Pflicht – ohne
sie startet der Core nicht, statt halb offen zu laufen.

> **Geheimnisse gehören in die `.env`, nicht ins Repository.** `.env` und `data/`
> sind von Git ausgenommen. Es gibt keine Default-Passwörter im Code: ohne
> gesetztes Token sind alle geschützten Routen gesperrt.

---

## Protokoll

Die vollständige Beschreibung steht in [`CORE_PROTOCOL.md`](./CORE_PROTOCOL.md).

| Methode | Endpunkt | Beschreibung |
| --- | --- | --- |
| GET | `/core/v1/info` | Host-Status und Systemauslastung (öffentlich) |
| POST | `/core/v1/pair` | Kopplung per PIN (öffentlich) |
| GET | `/core/v1/servers` | Liste der Instanzen |
| POST | `/core/v1/servers` | Instanz registrieren |
| POST | `/core/v1/servers/:id/start` | Starten |
| POST | `/core/v1/servers/:id/stop` | Beenden |
| POST | `/core/v1/servers/:id/kill` | Abbrechen |
| GET | `/core/v1/servers/:id/stats` | CPU, RAM, Laufzeit |
| GET | `/core/v1/servers/:id/logs` | Konsolenausgaben |
| WS | `/core/v1/stream` | Live-Ereignisse (`?serverId=` filtert) |

---

## Aufbau

```
src/
├── index.ts             Bootstrap, Treiberwahl, geordneter Shutdown
├── config/index.ts      Konfiguration aus der Umgebung (zod)
├── logger.ts            pino-Logger mit Redaction
├── protocol/
│   ├── security.ts      Token, PIN, Rate-Limit, zeit-sicherer Vergleich
│   └── events.ts        Event-Bus mit Ringpuffer je Server
├── store/registry.ts    Persistenz der Instanzen (JSON, atomar geschrieben)
├── system/monitor.ts    CPU-, RAM- und Plattenwerte
├── drivers/             windows-native · docker · mock
└── http/                Fastify-Server und Routen
```

Daten liegen in `data/` (`core.db` = Datenbank des Cores). Der Ordner ist von Git
ausgenommen und kann jederzeit gelöscht werden – der Core legt ihn neu an.

---

## Sprache

Der Core ist und bleibt TypeScript (Entscheidung 11.11.2026). Der frühere
Rust-Prototyp unter `rust/` ist entfernt. Rust ist nur noch für ein kleines
Windows-Hilfsprogramm vorgesehen (Job Objects, Dienst, Tray), das der Core als
Prozess aufruft. Das Zielbild steht in
[`../docs/ARCHITEKTUR.md`](../docs/ARCHITEKTUR.md).

## Version und Dokumentation aktuell halten

Bei jeder Änderung, die man als Nutzer merkt, in dieser Reihenfolge:

1. Versionsnummer erhöhen: `src/version.ts` **und** `package.json` (ein Test prüft, dass beide gleich sind).
   Neue Funktion: mittlere Zahl, Fehlerbehebung: letzte Zahl.
2. Eintrag oben in `docs/CHANGELOG.md` schreiben.
3. Betroffene Doku anpassen (`docs/INSTALLATION.md`, `docs/ABNAHME-PANEL-CORE.md`, diese Datei).
4. Tests und Typecheck: `npm test` und `npx tsc --noEmit`.
5. Release für das Update per Knopf: `git tag core-vX.Y.Z` (X.Y.Z wie in `package.json`) und den Tag pushen - GitHub baut den MSI und legt das Release an.
6. Windows-Installer neu bauen: `pwsh scripts/build-windows-package.ps1` (die MSI-Version kommt automatisch aus `package.json`).
   Die MSI liegt danach in `dist/` und gehört nicht ins Git.
