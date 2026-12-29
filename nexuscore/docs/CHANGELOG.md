# Änderungen am NexusCore

Neueste Version oben. Nummerierung wie beim Panel: `0.MINOR.PATCH`, 1.0 erst, wenn der Besitzer den Core für fertig erklärt.

## [0.3.65] - 2026-12-29

### Behoben

- Windows: Beim Deinstallieren entfernt der Core jetzt auch die Firewall-Freigaben, die er für Spielserver angelegt hat. Bei einem Update bleiben sie bestehen; andere Regeln fasst er nicht an. Von Hand geht es mit `nexuscore.exe firewall-entfernen`.
- Windows: Umlaute in Meldungen von Spielen und Windows-Werkzeugen stimmen jetzt auch dann, wenn das Programm kein UTF-8 schreibt. Sonderzeichen gehen außerdem nicht mehr verloren, wenn die Ausgabe mitten im Zeichen in zwei Teilen ankommt.

## [0.3.64] - 2026-12-29

### Neu

- Ports am Router automatisch freigeben (je Server, standardmäßig aus): Der Core öffnet die Spielports per UPnP, solange der Server läuft, und schließt sie danach. Eigene Freigaben am Router fasst er nicht an; Verwaltungsports öffnet er nie. Der Hauptrechner darf das an einem Zusatzrechner nur mit `nexuscore freigabe --router an` einschalten.
- Autostart je Server (Einstellungen, standardmäßig aus): Lief ein Server vor dem Neustart des Rechners oder des Cores, startet er danach von selbst wieder. Selbst gestoppte Server bleiben aus. Der bisherige Schalter „Auto-Start“ heißt jetzt „Absturz-Neustart“, denn genau das tut er.
- Beitrittskennung: Spiele wie The Bus finden Server nicht über IP und Port, sondern über eine Kennung (GUID). Das Panel liest sie beim Start aus der Konsole und zeigt sie statt der Adresse mit Kopierknopf, auch bei Servern auf Zusatzrechnern. Eigene Spielvorlagen nutzen dafür `join_code`. Solche Spiele verbinden sich direkt mit dem Rechner, auf dem sie laufen; das Panel nennt den Port, der dort am Router frei sein muss.

### Geändert

- Konsole zu einem Server auf einem Zusatzrechner prüft laufend, ob die Sitzung noch gilt (nicht nur beim Verbindungsaufbau) - bei Sperre, Abmeldung oder Not-Aus schließt sie sofort.
- Ohne eingeschaltete Verwaltung (`nexuscore freigabe --verwaltung an`) kann der Hauptrechner an einem freigegebenen eigenen Server Dateien, Backups und Einstellungen nicht mehr ändern, löschen oder wiederherstellen. Lesen bleibt erlaubt, auch das Herunterladen von Dateien und Backups und die Startvariablen; Start, Stopp und Konsole ebenso.
- Der automatische Spieletest schliesst beim Aufräumen eines Testservers jetzt auch dessen Firewall-Freigabe; vorher blieben nach jedem Testlauf verwaiste "erlaubt für dieses Programm"-Regeln liegen.
- Server auf einem Zusatzrechner haben eine eigene Serverseite (Konsole, Dateien, Backups, Einstellungen) wie eigene Server; die Kachel klappt nichts mehr auf.

### Behoben

- Windows: Stürzt ein Spielserver ab, erkennt der Core das jetzt als Absturz (wie unter Linux). Vorher galt er als normal gestoppt; der automatische Neustart und die Absturz-Meldung blieben aus. Fehlt dem Spiel eine Windows-Bibliothek oder ein Prozessorbefehl, steht das verständlich in der Konsole.
- Speicherlimit eines Servers gilt jetzt auch beim Hochladen, Bearbeiten und Entpacken im Dateimanager und über SFTP (nicht für Administratoren). Auf dem Laufwerk bleibt dabei immer 1 GB frei.
- Telemetrie-Empfaenger: Cloudflare-Kopfzeilen gelten nur noch hinter einem Proxy im eigenen Netz; die Begrenzung je Absender hat eine Obergrenze im Speicher.
- Live-Verbindung eines Servers endet nach Abmeldung, Sperre oder Rechteentzug auch dann, wenn der Server selbst nichts ausgibt; vorher liefen die Auslastungsdaten weiter.
- UDP-Weiterleitung für Spieler: Absender, die nie auf eine Antwort reagieren (z. B. gefälschte Adressen), halten ihren Platz nur noch 15 statt 60 Sekunden und weichen bei voller Weiterleitung neuen Spielern.
- Telemetrie-Empfänger: Die Größengrenze zählt jetzt Bytes statt Zeichen.

## [0.3.63] - 2026-12-29

### Neu
- Telemetrie, standardmäßig aus: ein Administrator schaltet sie im Admin-Hub ein und sieht dort genau, was gesendet wird.
- Empfänger für den Betreiber der Software (NEXUSCORE_TELEMETRY_PORT) mit Auswertung und Export als Markdown mit Diagrammen.

## [0.3.62] - 2026-12-29

### Neu
- Not-Aus im Admin-Bereich: per Haken Zugriff von außen sperren, andere Sitzungen abmelden, Zusatzrechner trennen, Server stoppen. Vom Rechner selbst bleibt der Core erreichbar; `nexuscore notaus aus` hebt ihn auf.
- Alle Unterseiten haben dieselbe Breite und sind zentriert.
- Admin-Hub in Unterreiter geteilt (Bereiche, Sicherheit, Updates & Sicherung).
- Kacheln von Servern auf Zusatzrechnern: Klick auf Bild oder Name öffnet Verwaltung und Konsole.
- FAQ als eigener Reiter unter „Hilfe & Doku“, mit Suche und Kategorien.
- Akzentfarbe je Benutzer im Profil; Standard je nach System (Windows blau, Linux gelb, macOS weiß). Die Farbwahl am System-Zeichen entfällt.

### Sicherheit
- Weitere Härtung bei Dateipfaden, Zeitplänen, Kopplung, Verbindungen zu Zusatzrechnern, Info-Seite und Konsolen.
- Windows: Der Datenordner ist beim installierten Dienst nur noch für System und Administratoren zugänglich; die Spielordner bleiben lesbar.

### Verhalten geändert
- Konten mit Zwei-Faktor melden sich nicht mehr über Steam an, sondern mit Passwort und Code.
- Steam-Anmeldung nur über eigene Adressen oder Namen aus `NEXUSCORE_ALLOWED_HOSTS`.
- Zusatzrechner über das Internet nur noch mit `https://`.
- `/core/v1/info` nennt ohne Anmeldung nur Version und System.

## [0.3.61] – 2026-12-29 – Zusatzrechner vom Hauptrechner aus aktualisieren

### Neu
- Die Karten der Server anderer Rechner sehen aus wie die eigenen: Adresse, Laufzeit, Starten/Neu starten/Stoppen und Balken für CPU, RAM und Speicher (Werte ab Zusatzrechner 0.3.61).
- Unter dem Logo steht mit Zeichen und Schrift, ob dieser Rechner unter Windows oder Linux läuft (Linux gelb, Windows blau, macOS weiß; die Farbe lässt sich per Klick ändern).
- Die Tests spielen ein Update unter Windows und Linux vollständig durch (GitHub und Installer sind Attrappen).
- Am Zusatzrechner lassen sich eigene Server einzeln für den Hauptrechner freigeben (Admin → Hosts): sehen, starten, stoppen und bearbeiten, aber nicht löschen; sie zählen nicht zum Budget.
- „Hilfe & FAQ“ beantwortet häufige Fragen (Backups, Adressen, Zusatzrechner, Updates, Befehle).
- Admin → Hosts zeigt die Version jedes Zusatzrechners und aktualisiert einzeln oder alle; auf der Konsole `nexuscore cluster update <Name>|alle`.
- Nur mit Erlaubnis am Zusatzrechner (Haken oder `nexuscore freigabe --updates an`, Standard aus). Er lädt das offizielle Release selbst, höchstens bis zur Version des Hauptrechners. Laufen dort Server, wird vorher nachgefragt.
- Der Zusatzrechner braucht diese Version einmal von Hand.

### Behoben
- Im Admin-Bereich zeigt „Anmeldesperren“ Fehlversuche und Sperren, mit Entsperren.
- Wichtiges Sicherheitsupdate bei der Prüfung von Anfragen. Bitte bald aktualisieren.
- Sicherheit: Mit erfundenen Proxy-Kopfzeilen ließ sich die Sperre nach falschen Passwörtern umgehen. Zusätzlich gilt jetzt eine Grenze je echter Verbindung (30 Versuche in 15 Minuten).
- Windows: Scheitert `taskkill` (etwa bei gestörtem WMI), blieb ein Server für immer auf „Stoppt“. Der Core beendet den Prozess jetzt direkt und schreibt den Grund in die Konsole.

## [0.3.60] – 2026-12-29 – Windows-Update über den Knopf

### Behoben
- Windows: „Jetzt aktualisieren“ startete den Installer nicht, weil der Pfad unter `C:\Program Files` ohne Anführungszeichen an den Aufgabenplaner ging. Von 0.3.59 oder älter einmal die MSI von Hand ausführen.

## [0.3.59] – 2026-12-29 – Rechner koppeln von der Konsole

### Neu
- `nexuscore einladen`, `koppeln`, `entkoppeln` und `cluster` (auch als `nxp`). Unter Windows in einem Administrator-Terminal als `& 'C:\Program Files\NexusCore\nexuscore.exe' <Befehl>`.
- Server auf anderen Rechnern erscheinen in der Kachelansicht als Karten neben den eigenen, mit blauem Rahmen und Rechnername.
- Arbeitsspeicher für den Cluster wird in der Oberfläche in GB angegeben (Pfeiltasten in 0,5-GB-Schritten).

### Behoben
- Windows: ohne eigenes `NEXUSCORE_TOKEN` legt der Core eines an (nur für System und Administratoren lesbar). Damit kann eine frische MSI-Installation einem Cluster beitreten.
- Windows: kein Demo-Server mehr. Er entsteht nur noch bei ausdrücklich gesetztem `NEXUSCORE_MODE=test`; ein vorhandener lässt sich löschen und kommt nicht wieder.

## [0.3.58] – 2026-12-29 – Zusatzrechner vom Hauptrechner aus nutzen

### Neu
- Beim Anlegen eines Servers lässt sich der Rechner wählen. Ungeeignete sind ausgegraut mit Grund (Spiel nicht freigegeben, zu wenig RAM/CPU, nicht erreichbar). Dafür braucht auch der Knoten diese Version.
- Server auf anderen Rechnern stehen in der Serverliste, mit Starten, Stoppen, Konsole und Löschen.
- Seitenleiste, Hosts-Seite und `nexuscore status` zeigen, ob ein Rechner Hauptrechner oder Zusatzrechner ist.
- Linux-Einzeiler: der Benutzername des Administrators ist wählbar (ohne Eingabe `admin`).
- Linux: `nxp` als Kurzform für den Konsolenbefehl `nexuscore`, mit Tab-Vervollständigung (Servernamen in einer Root-Shell).
- `nexuscore status` und `list`: Tabelle mit jedem Server (Status, CPU, RAM, Speicher, Laufzeit, Port), auf dem Hauptrechner auch die Zusatzrechner.
- Konsole: farbige Ausgabe und `nexuscore help` mit allen Befehlen und Hinweisen.
- Zusatzrechner: Speicherplatz als Freigabe einstellbar; alles auch per `nexuscore freigabe` in der Konsole.
- Startseite des Hauptrechners: Übersicht der Zusatzrechner mit an/aus, Antwortzeit, CPU, RAM und Serverzahl.
- Spieler über den Hauptrechner: Server auf Zusatzrechnern lassen sich freigeben, der Zusatzrechner braucht keine Portfreigabe (TCP; UDP als experimenteller Haken). RCON und Web-Oberflächen werden nie freigegeben.
- Dateien, Backups und Einstellungen von Servern auf Zusatzrechnern vom Hauptrechner aus. Am Zusatzrechner standardmäßig aus (`nexuscore freigabe --verwaltung an`).

### Behoben
- Abhängigkeiten mit bekannten Sicherheitslücken aktualisiert (u. a. zod 4, ws, vite, dompurify, uuid).
- Die Anmeldeseite zeigt die echte Version statt fest `v0.18.0`.
- Speicherplatz je Server und die Kachel „Host“ zeigten feste Platzhalterwerte (1 GB je Server, CPU 5 %, 117 von 488 GB). Jetzt wird gemessen.
- Die beim Anlegen gewählte Speichergröße wird gespeichert.
- Wechselt der Spielbenutzer eines Eggs (`run_as`), übergibt der Core auch die vorhandenen Dateien, nicht nur den obersten Ordner.

## [0.3.57] – 2026-12-29 – Konsolenbefehle

### Neu
- `sudo nexuscore reset-password [Benutzer] [--2fa-aus]` (Linux) bzw. `nexuscore.exe reset-password` (Windows) erzeugt ein neues Passwort; der laufende Core übernimmt es sofort, ohne Neustart.
- `sudo nexuscore version` zeigt die Version und ob es ein Update gibt, `sudo nexuscore update` spielt es ein.
- Spielserver von der Konsole: `sudo nexuscore list`, `status`, `start`, `stop`, `restart`, `kill`, `update <Server>`, `delete <Server>`.

## [0.3.56] – 2026-12-28 – Linux in einer Zeile

### Neu
- Installieren und aktualisieren unter Debian/Ubuntu mit einem Befehl (`deploy/linux/get.sh`): richtet Docker und Node.js ein, fragt Netzwerk, Ports und Domain ab, prüft die Prüfsumme.

## [0.3.55] – 2026-12-28 – Update als Benachrichtigung

### Neu
- Gibt es ein Update, meldet es die Glocke (mit Browser-Push, falls eingeschaltet) und Discord, falls eingerichtet – jede Version einmal. Der Core sucht dafür alle 10 Minuten selbst.

## [0.3.54] – 2026-12-28 – Version vom Server erfragen

### Neu
- Laufende Server werden selbst nach ihrer Version gefragt (Steam-Serverabfrage, Minecraft-Serverliste); die letzte Antwort bleibt gespeichert.

## [0.3.53] – 2026-12-28 – Version aus der Konsole

### Neu
- Eigene Eggs können die Version aus der Konsole lesen lassen: `"version_detect": { "console": true, "regex": "Version ([0-9.]+)" }`. Gefunden wird sie beim nächsten Start des Servers und bleibt gespeichert.

## [0.3.52] – 2026-12-28 – Update-Hinweis

### Neu
- Unten in der Seitenleiste steht für Administratoren „Update“ mit der neuen Version; gesucht wird alle 10 Minuten. Ein Klick führt zum Einspielen.

## [0.3.51] – 2026-12-28 – Eggs ersetzen

### Neu
- Ein importiertes Spiel lässt sich durch eine neue Version der Egg-Datei ersetzen: beim erneuten Import fragt die Oberfläche nach. Die Server des Spiels bleiben verbunden.

## [0.3.50] – 2026-12-28 – Version automatisch erkennen

### Neu
- Die Spielversion wird selbst aus den Dateien des Servers gelesen, auch bei übernommenen Servern: ARK und Minecraft aus dem Log (Muster im Egg), Steam-Spiele als Build-Nummer.

## [0.3.49] – 2026-12-28 – Spielversion

### Neu
- Serverliste und Kopfzeile eines Servers zeigen die Spielversion und den Servertyp (bei Steam-Spielen die Build-Nummer), bei Modpacks auch deren Namen.

## [0.3.48] – 2026-12-26 – Webseiten

### Neu
- Admin → Webseiten: Seiten aus fertigen Dateien ausliefern (HTML, Bilder, Downloads), mit eigener Domain je Seite, Upload in Stücken und Entpacken von ZIP-Dateien.
- Eigener Webserver auf eigenem Port (Vorgabe 8080), nur an, solange eine Seite eingeschaltet ist; ohne Haken nur vom selben Rechner erreichbar. Anleitung unter „Hilfe & Doku“.

### Behoben
- WebSocket-Verbindungen mit Anmeldung aus dem Cookie prüfen jetzt die Herkunft. Eine Seite auf einer Nachbar-Domain hätte sonst die Konsole eines anderen Rechners bedienen können.

## [0.3.47] – 2026-12-24

### Behoben
- Admin → Hosts: Ein Server, dessen Installation auf dem anderen Rechner fehlschlug, ließ sich dort nicht löschen (Knopf gesperrt). Installierende Server werden als solche angezeigt.
- Selbstprüfung: „Noch keine Sicherung“ wird angezeigt, aber nicht mehr als Problem gemeldet.

## [0.3.46] – 2026-12-24 – Anleitung für Cluster und Fehlersuche

### Neu
- Unter „Hilfe & Doku“: Cluster einrichten (HTTPS, Einladung, Grenzen), Selbstprüfung und Fehlerbilder.

### Behoben
- Ein Knoten hielt eine Abweisung mit 403 (Name fehlt in `NEXUSCORE_ALLOWED_HOSTS`, sperrender Proxy) für einen Widerruf und gab auf. Jetzt versucht er es weiter und nennt den Grund.

## [0.3.45] – 2026-12-24 – Cluster: Server auf anderen Rechnern verwalten, Systemtest

### Neu
- Admin → Hosts: auf einem gekoppelten Core oder Cluster-Rechner Server anlegen, starten, stoppen, löschen und (im Tunnel) die Konsole bedienen.
- Der Master kann seine Server wieder löschen, damit wird das Budget des Rechners frei. Laufende vorher stoppen.
- `npm run systemtest`: zwei echte Cores mit TLS dazwischen vom Beitritt bis zum Widerruf. Läuft auch in der CI.

### Behoben
- Die Selbstprüfung aus 0.3.44 meldete auf verbundenen Cluster-Rechnern fälschlich „Nicht verbunden“.
- Über den Cluster angelegte Server übernehmen keine vorhandenen Dateien mehr, die unter demselben Namen liegen.
- Scheitert das Anlegen mittendrin, zählt der Rest zum Cluster und lässt sich von dort löschen.

## [0.3.44] – 2026-12-24 – Selbstprüfung

### Neu
- Der Core prüft sich selbst: kurz nach dem Start, einmal am Tag und über Admin → Core-Sicherung → „Prüfen“.
- Geprüft werden Datenbank, Datenordner, Speicherplatz, Treiber, gespeicherte Passwörter, Server-Ordner, Installationen, Backups, externe Kopien, globale Speicherziele und der Cluster.
- Neue Probleme stehen unter Aktivitäten und gehen an den Discord-Webhook, jedes nur einmal.
- Auf Rechnern ohne Oberfläche: `GET /core/v1/self-check`.

### Behoben
- Windows: Schlug die Prozessabfrage fehl, zeigte die Statistik nur den Speicher des Hilfsprogramms (wenige MB). Jetzt gibt es dann keinen Messwert.

## [0.3.43] – 2026-12-22 – Cluster: jeder Rechner setzt seine eigenen Grenzen (T6, erster Teil)

### Neu
- Beim Beitritt und danach unter Admin → Hosts legt der Rechner fest, welche Spiele er ausführt und wie viel Arbeitsspeicher und CPU er hergibt. Der Rechner prüft das selbst, beim Anlegen und bei jedem Start durch den Master.
- Server des Clusters werden unter Windows immer begrenzt, auch wenn „Grenzen durchsetzen“ aus ist. Kann ein Rechner nicht begrenzen, nimmt er keine Server an.
- Rechner ohne Oberfläche: `NEXUSCORE_CLUSTER_EGGS`, `NEXUSCORE_CLUSTER_MAX_RAM_MB`, `NEXUSCORE_CLUSTER_MAX_CPU` oder `PUT /core/v1/cluster/limits`.

### Geändert
- **Ohne gesetzte Grenzen ist nichts erlaubt** – auch bei bereits beigetretenen Rechnern.
- Der Master sieht und steuert nur noch die Server, die er selbst angelegt hat, nicht mehr die eigenen des Besitzers.
- Über den Cluster stehen Steam-Konten, Dateien und gesperrte Spielvariablen des Rechners nicht zur Verfügung.

## [0.3.42] – 2026-12-22 – Cluster: Nachbesserungen

### Behoben
- Ein Rechner im Knoten-Modus konnte den Cluster nicht verlassen (und nach einem Widerruf nicht neu beitreten). Die Mitgliedschaft ist jetzt auch unter `/core/v1/cluster/membership` mit dem Administrator-Token erreichbar.
- Beim Schutz gegen Raten zählt IPv6 je /64-Netz, damit ein einzelner Anschluss andere Einladungen nicht sperren kann.

## [0.3.41] – 2026-12-22 – Cluster: Einladung per Code und eigenes Zugangstoken je Rechner (T3)

### Neu
- **Einladen:** Unter Admin → Hosts erzeugt ein Administrator einen einmaligen Code (15 Minuten gültig, zurückziehbar).
- **Beitreten:** Am anderen Rechner unter Admin → Hosts Adresse und Code eintragen. Vorher muss bestätigt werden, dass der Master dort Programme starten darf. Rechner ohne Oberfläche (Knoten-Modus) treten beim Start über `NEXUSCORE_CLUSTER_URL` und `NEXUSCORE_CLUSTER_CODE` bei.
- **Ein Token je Rechner:** Der Master speichert nur dessen Hash, der Rechner legt es verschlüsselt ab. Die Kennung vergibt der Master.
- **Widerrufen und verlassen:** Der Master trennt einen Rechner sofort; der Rechner kann den Cluster selbst verlassen.
- **Schutz gegen Raten:** Fehlversuche zählen je Herkunft. Eine fremde Herkunft sperrt nur sich selbst.

### Geändert
- Das gemeinsame Übergangstoken entfällt (`NEXUSCORE_TUNNEL_TOKEN`, `NEXUSCORE_TUNNEL_URL`, `NEXUSCORE_NODE_ID`).

### Behoben
- Antwortete der Master beim Verbinden mit einem Fehler (z. B. 502 während eines Neustarts), versuchte der Rechner es nicht erneut.

### Noch nicht
- Ein beigetretener Rechner kann noch nicht festlegen, welche Spiele und wie viel RAM/CPU er hergibt.

## [0.3.40] – 2026-12-22 – Sicherheitsupdate der WebSocket-Bibliothek

### Sicherheit

- `ws` auf 8.23.4 aktualisiert (Speicherlücke in der WebSocket-Bibliothek hinter Konsole und Tunnel), dazu `glob` und `minimatch`.

## [0.3.39] – 2026-12-20 – Tunnel: Live-Konsole und Flusssteuerung (T2)

### Neu
- **Datenströme durch den Tunnel:** Zusätzlich zu einzelnen Anfragen kennt der Tunnel jetzt Ströme (OPEN/DATA/CLOSE). Jeder Strom hat ein eigenes Fenster (64 KiB). Wartet beim Knoten mehr als 256 KiB auf Freigabe, oder hält sich ein Knoten nicht ans Fenster, wird nur dieser eine Strom beendet (Grund „slow“) – der Tunnel und die anderen Ströme laufen weiter. Höchstens 16 offene Ströme je Knoten.
- **Live-Konsole für Tunnel-Knoten:** `GET /api/v1/admin/hosts/:id/servers/:serverId/console` (WebSocket, nur Admin) zeigt die letzten Zeilen, dann jede neue Zeile und jeden Statuswechsel des Servers auf dem Knoten. Befehle (`{type:'command', data}`) gehen über den Tunnel zurück und werden protokolliert.
- Über den Tunnel erreichbar sind jetzt zusätzlich Konsolen-Verlauf (`logs`) und Befehle (`command`) eines Servers; Dateien, Konto und Updates des Knotens bleiben gesperrt.

### Hinweise
- Die Oberfläche hat noch keine Konsolenansicht für Tunnel-Server; die Schnittstelle steht und ist getestet.

## [0.3.38] – 2026-12-20 – Tunnel für Knoten hinter dem Router (Grundgerüst T1 fertig)

### Neu
- **Knoten verbindet sich ausgehend mit dem Master (ohne Portfreigabe):** Ein zweiter Core im Knoten-Modus (`NEXUSCORE_ROLE=node`) wählt sich per WebSocket beim Master ein (`NEXUSCORE_TUNNEL_URL`, `NEXUSCORE_TUNNEL_TOKEN`, `NEXUSCORE_NODE_ID`). Lebenszeichen alle 2 s, ein stilles Wegbrechen wird nach ca. 5 s erkannt, danach baut der Knoten die Verbindung mit Backoff und Streuung selbst wieder auf. Anfragen des Masters laufen nur über eine feste Liste erlaubter Routen.
- **Hosts-Seite:** Neue Karte „Per Tunnel verbundene Knoten“. Ein verbundener Knoten lässt sich mit einem Klick als Host eintragen und erscheint dann mit Typ „Tunnel“ samt CPU, RAM und Serverzahl; Auflisten, Anlegen, Start und Stopp laufen über den Tunnel. Tunnel-Hosts lassen sich wieder entfernen.
- Der Master legt auf einem Knoten im Knoten-Modus Server über `/core/v1` an.

### Hinweise
- Noch ohne Einladung je Knoten: Bis T3 gilt ein gemeinsames Tunnel-Token. Das ist nur zum Testen im eigenen Netz gedacht, nicht für fremde Rechner.
- Konsole, Live-Strom und Spielverkehr über den Tunnel sowie Tailscale/WireGuard als weitere Wege folgen (siehe `docs/SPEZIFIKATION-TUNNEL.md`, Abschnitt 13).

## [0.3.37] – 2026-12-19 – Externe Speicher für Backups (SFTP, FTP/FTPS, SMB, S3, lokaler Pfad)

### Neu
- **Admin-Hub → „Externe Speicher“:** Hier verbindest du Speicher für Backups, testest sie und trennst sie wieder. Unterstützt werden SFTP (SSH), FTP/FTPS, SMB (Windows-Freigabe), S3 (AWS, Backblaze, MinIO, Hetzner …) und ein lokaler Pfad (z. B. ein im Betriebssystem eingehängtes NAS). Nichts davon ist fest eingebaut: Die Angaben stehen nur in der Datenbank des jeweiligen Cores, Passwörter und Schlüssel verschlüsselt im Geheimnis-Speicher, nie im Repository.
- **Backups auf externe Speicher kopieren:** Je Server wird unter „Speicherziele“ gewählt, auf welche Speicher jedes neue Backup (auch die automatischen) zusätzlich geht. Nach dem Hochladen prüft der Core die Größe auf dem Ziel. Ein halber Upload sieht nie wie ein fertiges Backup aus (erst Zwischenname, dann Umbenennen; bei S3 Multipart-Upload, auch für 10-GB-Archive).
- **Nur extern speichern:** Auf Wunsch wird die lokale Datei gelöscht, sobald **jedes** gewählte Ziel sie sicher hat. Scheitert ein Upload, bleibt die lokale Datei liegen. Beim Wiederherstellen holt der Core die Datei vom Ziel zurück und prüft die SHA-256-Prüfsumme, bevor irgendetwas im Server geändert wird.
- **Nachträglich kopieren:** Ein vorhandenes Backup lässt sich später auf ein Ziel kopieren (Wolken-Symbol in der Backup-Liste); eine einzelne Kopie lässt sich dort wieder löschen. Die einzige Kopie eines Backups wird nicht einzeln gelöscht. Löschen und Aufbewahrungsregel räumen die Kopien auf den Zielen mit auf.
- **Ziel trennen:** „Trennen“ vergisst nur die Verbindung, die Dateien auf dem Speicher bleiben liegen. Liegt dort die einzige Kopie eines Backups, fragt der Core vorher nach.

### Geändert
- Der Verbindungstest der Speicherziele macht jetzt für alle Arten eine echte Anfrage (S3 prüft bisher nur die Angaben) und schreibt eine kleine Probedatei, die er sofort wieder löscht.
- Nicht-Administratoren dürfen Ziele im eigenen Netz (Heimnetz, Loopback) nicht anlegen, nicht nur nicht testen.

### Hinweise
- SMB läuft direkt über eine reine JS-Bibliothek (SMB 2). Verlangt das NAS SMB-Signierung oder -Verschlüsselung, die Freigabe im Betriebssystem einhängen und „Lokaler Pfad“ nehmen.
- FTP/FTPS und SMB sind bisher nur gegen die Schnittstelle, nicht gegen einen echten Server getestet; SFTP, S3 (Fake-Server) und lokaler Pfad haben Tests mit echtem Protokoll.

## [0.3.36] – 2026-12-18 – Mobile Backup-Liste ohne überlappende Icons & Spalten

### Behoben
- **Backups-Ansicht (Android-App & Handy-Browser):** Auf schmalen Bildschirmen (`< md`) wird jetzt eine eigene mobile Karten-Ansicht statt der `table-fixed`-Tabelle gerendert, sodass sich `NAME` / Archiv-Icon und `STATUS` / `Abgeschlossen` nicht mehr überlappen. Außerdem brechen die Kopf-Buttons (`Auto-Backup einrichten`, `Backup erstellen`) sauber um, ohne Text abzuschneiden.

## [0.3.35] – 2026-12-17 – Vollständige ARK INI-Vorlagen (GameUserSettings.ini & Game.ini) mit nicht-überschreibenden Defaults

### Neu
- **ARK: Survival Ascended – komplette `GameUserSettings.ini` & `Game.ini`:** Über 140 wichtige ARK-Einstellungen (Schwierigkeit, Tag/Nacht, Dino-/Spieler-/Struktur-Multiplikatoren, Zucht/Brut/Prägung, Ernte/Verderb, Loot-Qualität, Stamm- & QoL-Regeln, `MessageOfTheDay` sowie `PerLevelStatsMultiplier_Player/DinoTamed/DinoWild`) werden automatisch als Standardwerte angelegt, falls sie noch fehlen – **alle** mit deutscher & englischer Beschreibung im Konfigurations-Formular.
- **Schutz für Nutzer-Änderungen (`config_files.defaults`):** Der INI-Patcher unterstützt jetzt `defaults` (trägt fehlende Schlüssel ein, ohne bestehende Änderungen des Nutzers beim Neustart zu überschreiben) sowie indizierte Schlüssel wie `PerLevelStatsMultiplier_Player[0]`.

## [0.3.34] – 2026-12-17 – Vollständige DE/EN-Beschreibungen für alle 46 Eggs & Spiele-Konfigs

### Neu
- **Alle 46 Eggs vollständig kommentiert:** Alle bisher fehlenden Egg-Beschreibungen (21 Eggs) und alle 90 bisher unkommentierten Egg-Variablen haben jetzt verständliche deutsche und englische Beschreibungen (`description` + `description_locales`).
- **Konfigurations-Formular massiv erweitert:** `configDescriptions.ts` enthält jetzt über 170 zusätzliche DE/EN-Erklärungen für 7 Days to Die (`serverconfig.xml`), Enshrouded (`enshrouded_server.json`), Rust (`server.cfg`), V Rising, Project Zomboid, Factorio, Velocity (`velocity.toml`), TeamSpeak 3 & Mumble, Source/CS2/GMod/L4D2, Vintage Story, Terraria und Arma Reforger – inklusive automatischer Erkennung verschachtelter JSON-/TOML-Schlüssel.

## [0.3.33] – 2026-12-17 – Mobiles Menü in der Android-App antippbar

### Behoben
- **Mobiles Seitenmenü (Android-App & Handy-Browser):** Explizite `z-index`-Trennung zwischen abgedunkeltem Hintergrund (`z-0`) und Menü-Drawer (`z-10`), verzögertes Schließen erst nach der Router-Navigation statt synchronem Unmount beim Tippen sowie `overflow-y-auto` für kleine Bildschirme. Alle Menü-Reiter (Server, Neuer Server, Community, Admin-Hub, Hilfe & Doku, Konto) lassen sich wieder zuverlässig antippen.

## [0.3.32] – 2026-12-17 – Login-Benachrichtigungen (Browser/PWA) & Core-Update-Fortschritt

### Neu
- **Browser-/PWA-Benachrichtigungen & Login-Alarm:** In der Benachrichtigungs-Glocke lassen sich jetzt System-/PWA-Benachrichtigungen sowie ein eigener Schalter „Bei Anmeldung (Login) melden“ aktivieren. Neue Anmeldungen und fehlgeschlagene Logins erscheinen inkl. Benutzername & IP direkt als Benachrichtigung und führen per Klick ins Audit-Log.

### Behoben
- **Core-Update-Dialog bleibt nicht mehr am Button hängen:** Nach Klick auf „Jetzt installieren“ wechselt das Fenster sofort in die Live-Fortschritts- & Protokollansicht und erkennt laufende Updates auch dann weiter, wenn die HTTP-Verbindung beim Neustart abreißt.
- **Test-Suite:** Veralteten Test in `tests/files.test.ts` angepasst, der noch auf die frühere leere Dummy-Antwort von `/api/v1/notifications` geprüft hatte.

## [0.3.30] – 2026-12-17 – Echte Client-IPs hinter Reverse-Proxys

### Behoben
- **Echte Client-IPs im Audit-Log, in Sitzungen & beim Login-Schutz:** Fastify vertraut jetzt lokalen/LAN-Reverse-Proxys (`loopback`, `linklocal`, `uniquelocal`) und liest `CF-Connecting-IP`, `X-Forwarded-For` und `X-Real-IP` sauber aus (bei direkten öffentlichen Verbindungen werden Proxy-Header weiterhin ignoriert). Damit steht im Audit-Log die echte Besucher-IP statt der lokalen Proxy-IP (z. B. `10.0.0.200`).

## [0.3.29] – 2026-12-17 – Echte Benachrichtigungen, Live-Präsenz, Server-Timeline & Verlaufsdaten

### Neu
- **Benachrichtigungen (Glocke im Panel):** `/api/v1/notifications` liefert jetzt echte Server- und Core-Warnungen/Fehler (Crashes, fehlgeschlagene Backups/Installationen/Updates, Brute-Force-Sperren) samt Klick-Navigation zum Server bzw. Admin-Hub.
- **Server-Timeline & Aktivitäts-Tab:** `/api/v1/servers/:id/events` und `/api/v1/servers/:id/activity` zeigen jetzt das echte Ereignis- und Audit-Protokoll des jeweiligen Servers.
- **Live-Präsenz:** `/api/v1/presence/ping`, `/api/v1/presence` und `/api/v1/servers/:id/presence` zeigen aktiv angemeldete Benutzer und auf welchem Server sie gerade arbeiten.
- **Server-Verlauf:** `/api/v1/servers/:id/history` zeichnet CPU- und RAM-Werte laufender Server über die letzte Stunde (10s-Takt) auf.

## [0.3.28] – 2026-12-17 – Vollständiges Audit-Protokoll (Core, Instanzen & Benutzer)

### Neu
- **Core-Audit-Ereignisse:** Fehlgeschlagene Core-Updates (`core.update_failed`), fehlgeschlagene Core-Sicherungen/Wiederherstellungen/Löschungen (`core.backup_failed`, `core.restore_failed`, `core.backup_delete_failed`) sowie Kanal-Wechsel (`core.update_channel`) werden jetzt lückenlos protokolliert.
- **Benutzer- & Sicherheits-Audit:** Abmeldungen (`auth.logout`), Brute-Force-Sperren (`auth.login_locked`), fehlgeschlagene Passwortänderungen (`auth.password_change_failed`) und Passkey-Umbenennungen (`user.passkey_renamed`) erscheinen jetzt im Audit-Log.
- **Instanz-Audit:** Konsolenbefehle über REST und WebSocket (`server.command`), fehlgeschlagene Power-Aktionen (`server.power_failed`) sowie entfernte Server-Icons (`server.icon_delete`) werden vollständig mit Akteur protokolliert.
- **Audit-Oberfläche:** Alle Core-, Instanz- und Benutzer-Aktionen haben nun lesbare deutsche Bezeichnungen, passende Filterkategorien und klare Fehler-/Befehls-Zusammenfassungen.

## [0.3.27] – 2026-12-17 – Core-Backup mit SteamCMD-Symlinks & API-Fehlerbehandlung

### Behoben
- **Core-Sicherung vor Updates (SteamCMD-Symlinks):** Defekte bzw. container-interne Symlinks in `steam-login/` (z. B. `home/.steam/root`) werden beim Sichern und Wiederherstellen übersprungen, statt das Backup mit `ENOENT` abzubrechen.
- **API-Fehleranzeige hinter Reverse-Proxys:** Lokale Update-/Backup-Fehler liefern HTTP `500` statt `502` (werden von Reverse-Proxys nicht mehr durch HTML ersetzt), und der Web-Client fängt Nicht-JSON-Fehlerantworten sauber ab statt `JSON.parse: unexpected character…` anzuzeigen.

## [0.3.26] – 2026-12-17 – Android-App-Download-Link im Panel behoben

### Behoben
- **Android-App-Download-Link (Seitenleiste & Community):** Verweist jetzt direkt auf die Android-App-Releases (`releases?q=android-v&expanded=true`) statt auf den veralteten `latest/download/NexusPanel-android.apk`-Link, der bei versionierten APK-Dateinamen (`NexusPanel-android-vX.Y.Z.apk`) zu einem 404-Fehler führte.

## [0.3.25] – 2026-12-16 – Admin-Hub Container-Zähler & Handy-Layout

### Behoben
- **Admin-Hub – Docker-Container-Zähler:** Zeigt im Docker-Betrieb jetzt die echte Anzahl aktiver und verwalteter Container statt fest `0 von 0`.
- **Handy-Darstellung (Admin-Hub & Server-Liste):** KPI-Kacheln im Admin-Hub schneiden keine Icons mehr über den Kartenrand ab; in der Server-Liste passen alle 3 Power-Buttons sauber auf schmale Handy-Bildschirme.

## [0.3.24] – 2026-12-16 – Unterbrechungsfreie Core-Updates & Android In-App-Updater

### Neu
- **Android-App – In-App-Updater:** Die App prüft automatisch (und per „Update“-Button) auf neue GitHub-Releases mit `NexusPanel-android.apk`, lädt sie herunter und öffnet direkt den Android-Installer. Eigene App-only-Releases über Tag `android-v*` ohne Server-Update.

### Behoben
- **Docker-Spielserver bleiben bei Core-Updates online:** Beim Neustart oder Update von `nexuscore.service` unter Linux werden laufende Spielcontainer nicht mehr gestoppt, sondern laufen unterbrechungsfrei unter Docker weiter und werden beim Hochfahren nahtlos wieder übernommen.

## [0.3.23] – 2026-12-16 – Android-App: Benachrichtigungen & Android-15-Statusleiste

### Neu
- **Android-App – Einstellbare Benachrichtigungen:** Über den neuen `🔔`-Button lassen sich Alarme bei Server-Abstürzen/Fehlern (`crashed`/`error`/`install_failed`), nicht erreichbaren Panels, Offline-Wechseln und Server-Starts samt Prüf-Intervall (15 / 30 / 60 Min.) und Test-Button konfigurieren.

### Behoben
- **Android-App – Statusleisten-Überlappung unter Android 15:** Korrekte Berücksichtigung von `WindowInsets` (`systemBars`, `displayCutout`, `ime`), sodass die App-Kopfzeile nicht mehr hinter Uhrzeit, Kamera-Aussparung oder Akku-Anzeige liegt.

## [0.3.22] – 2026-12-16 – Konfig-Beschreibungen (DE/EN) & ARK Server-Region

### Neu
- **Konfigurations-Formular mit DE/EN-Beschreibungen:** Nicht kommentierte Einträge in Konfigurationsdateien (ARK `Game.ini` & `GameUserSettings.ini` inkl. `PerLevelStatsMultiplier_*`, Minecraft `server.properties`, Palworld `PalWorldSettings.ini` u. a.) zeigen automatisch verständliche Erklärungen in Deutsch oder Englisch passend zur gewählten Sprache. Eigene Kommentare in der Datei behalten Vorrang; die Suchleiste durchsucht auch die Beschreibungen.
- **ARK: Survival Ascended – Server-Region:** Neue Grundeinstellung `Server-Region` (`ARK_SERVER_REGION`: `EU`, `NA`, `AS`, `OC`, `SA`, Standard `EU`), die sowohl als Umgebungsvariable als auch als `-region=`-Startparameter unter Linux/Proton und Windows übergeben wird.
- **Android-App (APK):** Offizielle NexusPanel Android-App (`NexusPanel-android.apk`) direkt im Release und über das Panel (Seitenleiste & Community) herunterladbar – mit Multi-Server-Profilen (Name, IP/URL, verschlüsselter Benutzername/Passwort-Speicherung per Android Keystore, Auto-Login und schnellem Server-Wechsel).

## [0.3.21] – 2026-11-15 – Update per Knopf auch unter Linux

### Neu
- **Linux: „Jetzt aktualisieren“ geht jetzt auch hier.** Der Core hat unter Linux keine Root-Rechte und ersetzt sich nicht selbst. Er sichert sich, legt nur eine Anforderung (den Release-Tag) in seinem Datenordner ab und ein kleiner Dienst (`nexuscore-update`, root, ausgelöst von `nexuscore-update.path`) erledigt den Rest: Er holt Adresse und SHA-256-Prüfsumme des Pakets selbst bei GitHub (nicht vom Core), prüft Tag, Version (nur neuere) und Prüfsumme, installiert mit `install-core.sh` und prüft, dass die neue Version antwortet. Schlägt etwas fehl, spielt er den bisherigen Stand zurück; die Oberfläche zeigt dann die Meldung. Ergebnis und Protokoll liegen in root-eigenen Ordnern (`/run/nexuscore-update`, `/var/log/nexuscore-update`), der Core liest dort nur.
- **Einmalig von Hand:** Der Dienst wird von `install-core.sh` eingerichtet. Wer von einer älteren Version kommt, spielt 0.3.21 einmal von Hand ein (Paket entpacken, `sudo bash nexuscore/deploy/linux/install-core.sh`); danach geht jedes Update per Knopf. Bis dahin zeigt die Karte, was zu tun ist.
- „Was ist neu“ zeigt die Änderungsliste jetzt formatiert statt als Rohtext.

### Geändert
- `install-core.sh` startet einen schon laufenden Core neu (vorher blieb nach dem Kopieren der alte Code im Speicher).

## [0.3.20] – 2026-11-15 – Keine leere Seite mehr beim Seitenwechsel

### Behoben
- Beim Wechsel der Seite blieb die Oberfläche manchmal leer: ein Fehler beim Laden oder Anzeigen einer Seite (typisch: eine nachgeladene Seitendatei, die es nach einem Update nicht mehr gibt) riss die ganze Oberfläche mit. Die Seiten sind jetzt abgesichert: bei einer fehlenden Seitendatei lädt die Oberfläche einmal selbst neu, sonst erscheint eine Meldung mit „Neu laden“ und „Erneut versuchen“; beim Wechsel der Seite verschwindet die Meldung wieder.

## [0.3.19] – 2026-11-15 – Oberfläche lädt nach dem Update neu

### Behoben
- Nach einem Core-Update zeigte die Oberfläche weiter die alte Fassung, bis man von Hand neu lud (Strg+Umschalt+R): der Neustart meldet ab, dabei verschwand die Update-Karte, die sonst selbst neu lädt. Die Oberfläche fragt jetzt alle 20 Sekunden die öffentliche Info-Route (`/core/v1/info`) und lädt sich neu, sobald der Core eine andere Version meldet – auch auf der Anmeldeseite. Beim Neustart (Core kurz nicht erreichbar) passiert nichts.

## [0.3.18] – 2026-11-14 – Sicherere Updates, keine Zugänge im Log

### Neu
- **Linux-Paket im Release:** Jedes Core-Release enthält jetzt auch `NexusCore-linux.tar.gz` (Core, Weboberfläche, Spielvorlagen, Einrichtungsskript). Auspacken und `sudo bash nexuscore/deploy/linux/install-core.sh` genügt; Quellcode, Build-Werkzeuge und ein Git-Klon sind nicht mehr nötig. Das Release entsteht erst, wenn beide Pakete (Windows und Linux) gebaut sind; der Bau prüft das Archiv und bricht sonst ab.

### Geändert
- Die Lizenz des Cores in `package.json` ist jetzt AGPL-3.0-or-later wie beim Panel und im Installer-Text (stand dort noch MIT).
- Der Ordner `scratch/` (Debug-Skripte) ist nicht mehr im Repository.
- Das Start-Passwort steht nicht mehr in der Ausgabe des Dienstes (und damit nicht im Core-Log und unter Host-Logs): es erscheint nur noch im Fenster, wenn der Core von Hand in einem Terminal gestartet wird. Sonst steht es in der Hinweisdatei `ERSTES-PASSWORT.txt` im Datenordner.
- Das Core-Update bietet nur noch freigegebene Releases an. Vorabversionen (auf GitHub als „Pre-release“ markiert) gibt es nur, wenn im Admin-Hub „Auch Vorabversionen anbieten“ angehakt ist. So erreicht ein ungetestetes Release nicht mehr jeden Rechner. Ein Release wird freigegeben, indem auf GitHub der Haken „Pre-release“ entfernt wird.

### Behoben
- Zugänge in der Adresse (`?token=`, `?ticket=` der Live-Verbindungen) werden im Log ersetzt; bisher konnten sie im Core-Log und damit in den Host-Logs des Admin-Hubs stehen.
- Scheitert der Installer, ohne den Core zu beenden, blieb das Update für immer auf „läuft“ und jeder neue Versuch wurde abgelehnt. Nach 15 Minuten gilt es jetzt als gescheitert und lässt sich neu starten.
- Der SFTP-Host-Schlüssel wird nach dem Erzeugen gegengeprüft: die Bibliothek erzeugt in etwa 0,5 % der Fälle einen Schlüssel, der sich nicht wieder einlesen lässt – der SFTP-Zugang wäre dann dauerhaft nicht gestartet.

## [0.3.17] – 2026-11-14 – Exe-Bau auf dem Release-Rechner

### Behoben
- Auf dem Release-Rechner (GitHub) werden die optionalen nativen Module von `ssh2` und `cpu-features` tatsächlich gebaut; `esbuild` konnte die `.node`-Dateien nicht bündeln, der Bau brach (unbemerkt) ab und es entstand eine `nexuscore.exe` ohne Core-Code. Die `.node`-Dateien bleiben jetzt extern (das Programm fällt dort auf reines JavaScript zurück).

## [0.3.16] – 2026-11-14 – Bau der Exe repariert

### Behoben
- Im Release-Bau fehlte die Datei `sea-prep.blob`, weil ein vorheriger Schritt still scheiterte (Bundle über `esbuild.cmd` mit verschachtelten Anführungszeichen unter PowerShell 7). Das Bundle wird jetzt per `scripts/bundle-sea.mjs` ohne Shell-Quoting gebaut, und jeder Bau-Schritt (Kompilieren, Bundle, Blob, Hilfsprogramme) bricht bei einem Fehler mit einer lesbaren Meldung ab.

## [0.3.14] – 2026-11-14 – Installer enthält wieder den Core

### Behoben
- Die vom Release-Bau erzeugte `nexuscore.exe` war nur das nackte Node.js (der Core-Code war nicht eingebaut): der Dienst lief, aber der Core startete nie. Der Bau prüft jetzt, ob der Code wirklich in der Exe steckt, versucht den Einbau mehrfach und bricht mit einer Fehlermeldung ab, statt eine kaputte Version zu veröffentlichen.

## [0.3.13] – 2026-11-14 – Update lässt die Exe nicht mehr verschwinden

### Behoben
- Beim Update (0.3.11 → 0.3.12) blieb keine `nexuscore.exe` übrig: MSI überschrieb die gleich versionierte Exe nicht, und das Entfernen der alten Version löschte sie danach. Jetzt wird die alte Version zuerst entfernt und die neue danach installiert.

## [0.3.12] – 2026-11-14 – Dienst startet auf frischem Windows

### Behoben
- Der Dienst startete auf Windows ohne Visual-C++-Paket nicht (Fehler 1053, `VCRUNTIME140.dll` fehlte): `nxsvc.exe` und `nxjob.exe` tragen die C-Laufzeit jetzt fest in sich.

### Neu
- **Update-Fenster:** „Jetzt aktualisieren“ öffnet ein Fenster mit Schritten (prüfen, laden, Prüfsumme, sichern, installieren, neu starten), Download-Balken, Zähler während der Core weg ist und vier Protokollen (Update, Installer, Core, Audit). Nach dem Neustart lädt sich die Seite selbst neu.

## [0.3.11] – 2026-11-14 – Update-Reparatur (Windows)

### Behoben
- Das Update per Knopf hat die neue `nexuscore.exe` nicht installiert (MSI hielt die alte Exe wegen der Node-Versionsnummer für gleich/neuer); der Dienst startete nicht und die Installation wurde zurückgerollt, nachdem die alte Version schon entfernt war.
- Die Exe-Komponente hat je Version eine eigene GUID, die alte Version wird erst nach erfolgreicher Neuinstallation entfernt (bei Fehlern bleibt sie erhalten), und der Installer wartet nicht mehr auf den Dienststart.

## [0.3.10] – 2026-11-14 – Testversion für das Update-Verfahren

### Geändert
- Keine Funktionsänderung: diese Version dient nur dazu, das Update per Knopf (Admin-Hub → Core-Update) von 0.3.9 aus durchzuspielen.

## [0.3.9] – 2026-11-14 – Core-Sicherung, Reparatur und Sandbox-Test

### Neu
- **Core-Sicherung:** Admin-Hub → „Core-Sicherung & Reparatur“ sichert Server-Liste, Einstellungen, Benutzer, Schlüssel und Firewall-Regeln des Cores (Datenbank als in sich stimmige Momentaufnahme, Prüfsummen je Datei, die neuesten 10 bleiben). Vor jedem Update passiert das automatisch; schlägt die Sicherung fehl, wird nicht aktualisiert.
- **Wiederherstellen:** Ein Klick spielt eine Sicherung beim nächsten Start ein, der jetzige Stand wird vorher selbst gesichert (`…-vor-wiederherstellung`). Beschädigte Sicherungen werden abgelehnt.
- **Reparatur-Modus:** „Prüfen“ untersucht Datenbank, Datenordner, Benutzerkonten, Weboberfläche, Spielvorlagen und Sicherungen und sagt, wie man ein Problem behebt. Startet der Core gar nicht mehr: `nexuscore.exe backups` und `nexuscore.exe restore latest` (Dienst vorher beenden). Fehlen Programmdateien: Installer erneut starten, „Reparieren“ wählen.
- **Sandbox-Test:** `nexuscore/scripts/sandbox-test.bat` startet die Windows-Sandbox mit dem Installer (mit Installationsprotokoll `install.log`) und dem Editor (Notepad); der Ordner ist auch auf dem PC unter `%USERPROFILE%\sbx-nexuscore` sichtbar.

### Offen
- Gesichert wird der Core selbst, nicht die Spieldaten (die haben ihre eigenen Backups je Server).

## [0.3.8] – 2026-11-14 – Core-Update von GitHub (Windows)

### Neu
- Admin-Hub: Karte „Core-Update“ zeigt die laufende und die neueste Version von GitHub; „Jetzt aktualisieren“ lädt den Installer, prüft seine SHA-256-Prüfsumme und installiert ihn still (nur Windows, nur aus dem Installer; `GET /api/v1/admin/core-update`, `POST …/install`, nur Administratoren). Ohne Prüfsumme von GitHub wird nicht installiert, der Installer muss von `github.com/<Repository>/releases/download/` kommen.
- GitHub-Release für den Core: ein Tag `core-vX.Y.Z` baut den MSI und legt ihn als Release an (`.github/workflows/core-release.yml`).
- Einstellungen: `NEXUSCORE_UPDATE_REPO` (Standard `BroGamerYT/nxpanel`) und `NEXUSCORE_UPDATE_CHECK=false` (nie bei GitHub nachfragen).

### Offen
- Linux und macOS: die Karte zeigt die neue Version, aktualisiert aber noch nicht selbst.
- Der Release-Ablauf auf GitHub und das Einspielen sind noch nicht mit einem echten Release erprobt.

## [0.3.7] – 2026-11-13 – Desktop-Symbol und eigenes Icon

### Neu
- Der Windows-Installer legt ein Symbol „NexusCore“ auf dem Desktop an (öffnet die Oberfläche im eigenen Fenster).
- Das NexusPanel-Symbol gehört jetzt zu Desktop- und Startmenü-Verknüpfungen und zum Eintrag unter „Apps & Features“ (`deploy/windows/nexuscore.ico`, erzeugt mit `scripts/make-icon.py`).

## [0.3.6] – 2026-11-13 – Oberfläche als App

### Neu
- Die Oberfläche lässt sich als App installieren (Web-App-Manifest und Symbole): in Chrome, Edge oder Opera erscheint „Als App installieren“; sie öffnet sich dann in einem eigenen Fenster ohne Adressleiste.
- Windows-Installer: Startmenü-Eintrag „NexusCore öffnen“ öffnet die Oberfläche mit Edge im App-Modus.

## [0.3.5] – 2026-11-13 – Windows-Dienst startet

### Behoben
- Der Dienst „NexusCore Host Daemon“ startete nach der Installation nicht: der Arbeitsordner `[INSTALLFOLDER]` endet mit `\`, und `\"` zerlegte die Befehlszeile des Dienstes (`nxsvc`: „Es fehlt das Programm“). Der Backslash wird jetzt verdoppelt.

## [0.3.4] – 2026-11-13 – Windows-Installer enthält Oberfläche und Spielvorlagen

### Neu
- Der Windows-Installer hat jetzt ein Installationsfenster mit Willkommensseite, Zielordner, Fortschrittsbalken und Fertig-Seite (Deutsch).

### Behoben
- Die `nexuscore.exe` stürzte beim Start sofort ab (`fileURLToPath(undefined)`): im gebündelten Code fehlte `import.meta.url`. Der Dienst „NexusCore Host Daemon“ konnte deshalb nach der Installation nie starten. Der Bau setzt jetzt den Ort der Programmdatei dafür ein.
- Der Bau-Skript meldete „erfolgreich“, auch wenn der MSI-Bau fehlschlug; jetzt bricht es ab.
- Der Windows-Installer (MSI) enthielt nur die Programme, aber weder die Weboberfläche noch die Spielvorlagen (`eggs`) noch die Doku. Ein damit installierter Core hätte keine Oberfläche und keine Spiele gehabt. Jetzt liegen `web`, `eggs` und `docs` neben `nexuscore.exe`.

## [0.3.3] – 2026-11-13 – Schnelleres Dashboard, Modpack-Version wählbar, Hilfe gefüllt

### Neu
- Modpack-Version beim Anlegen wählbar: Unter „Leistung“ steht eine Liste aller Versionen (neueste vorausgewählt); die Java-Version stellt sich passend ein (`GET /api/v1/modpacks/versions`).
- „Hilfe & Doku“: „Was ist neu“, „Geplant“ und „Entwickler-Log“ sind nicht mehr leer, sie lesen `CHANGELOG.md`, `TODO.md` und `ENTWICKLUNGSLOG.md` aus den docs-Ordnern.

### Geändert
- Server-Übersicht (Dashboard) lädt viel schneller: die Auslastung der Server wird gleichzeitig statt nacheinander gemessen (vorher rund 5 s bei 3 Servern), gleichzeitige Anfragen teilen sich eine Messung und frische Werte kommen aus einem kurzen Zwischenspeicher.
- Der Changelog des Cores liegt jetzt in `docs/CHANGELOG.md`.

## [0.3.2] – 2026-11-13 – Sven Co-op startet wieder

### Behoben
- Sven Co-op stürzte beim Start ab (Segfault, Code 130): Die Steam-Aktualisierung beim Start legt eine `steamclient.so` in den Spielordner, die der Server nicht verträgt. Das Egg löscht sie jetzt vor dem Start; der Server nutzt die Datei aus `.steam/sdk32`.

### Offen
- Astroneer beendet sich unter Proton still mit Code 0 (kein Spiel-Log). Ursache auf der Test-VM nicht geklärt; möglicherweise die CPU ohne AVX2 oder ein Proton-Problem. Test auf einem anderen Rechner steht aus.

## [0.3.1] – 2026-11-13 – Steam-Wiederholung auch beim Start

### Neu
- Testlauf: Steam meldet beim anonymen Start oft erst beim 2. oder 3. Versuch Erfolg („Missing configuration“). Der Test startet das Spiel deshalb bis zu dreimal (Satisfactory und V Rising laufen damit durch).
- Testbericht nennt die fehlende Lizenz bei Assetto Corsa.

### Offen
- Astroneer (beendet sich unter Proton still mit Code 0) und Sven Co-op (Absturz in `svends`, Code 130) scheitern weiterhin; Ursache noch unklar.

## [0.3.0] – 2026-11-13 – Linux-Test auf echter VM, Installer-Log, Steam-Wiederholung

### Neu
- Spiele-Testbericht nennt den Grund bei fehlender Steam-Lizenz (Left 4 Dead 2, Farming Simulator 25, Arma 3) und bei CPU ohne AVX2 (The Bus, Code 132).
- Steam-Fehler bei der Installation werden erkannt; vorübergehende Fehler („Missing configuration“, Zeitüberschreitung) wiederholt der Core bis zu dreimal.
- Windows-Installer (MSI) nimmt die Versionsnummer automatisch aus `package.json`.

### Behoben
- Das Installer-Log kam nie an, weil es vor dem Start des Containers abgerufen wurde.
- Tests laufen auch auf Linux-Runnern und Node 22 (temporärer Datenordner, argon2 nur ab Node 24.7, WebSocket-Ablehnung unter Node 22).

## [0.2.0] – 2026-11-10 – Erster lauffähiger Core
Core mit Weboberfläche, Windows- und Docker-Treiber, Benutzerverwaltung, SFTP, Panel-Übernahme.
