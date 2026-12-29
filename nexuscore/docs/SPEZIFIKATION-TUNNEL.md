# NexusCore – Spezifikation Tunnel und Cluster (Block C)

**Status:** Entwurf zur Freigabe durch den Besitzer – es wird erst gebaut, wenn Abschnitt 11 beantwortet ist.
**Stand:** 19.11.2026, Core 0.3.21
**Grundlage:** `docs/KONZEPT-NEXUSCORE-ECOSYSTEM.md` (Abschnitte 3–5), Entscheidung vom 19.11.2026:
Der Master hat eine öffentliche IPv4, kein zusätzlicher VPS.

---

## 1. Ziel und Abgrenzung

Ein Rechner hinter Router, CGNAT oder DS-Lite soll als Knoten Gameserver für einen Master hosten, **ohne
Portfreigabe**. Der Knoten wählt sich ausgehend beim Master ein. Spieler verbinden sich mit dem Master;
der leitet den Verkehr durch den Tunnel zum Knoten.

Nicht Teil dieser Spezifikation: Failover und Spielstand-Sicherung (Abschnitt 9 ist nur eine Skizze),
weitere Plattformen, die Weboberfläche.

---

## 2. Ausgangslage im Code

Was schon da ist und genutzt wird, statt es neu zu bauen:

| Baustein | Datei | Bedeutung für den Tunnel |
| --- | --- | --- |
| Gekoppelte Cores | `src/hosts/remote.ts` (`RemoteHosts`) | Der Master fragt Knoten **per HTTP ab** (Status, Serverliste, anlegen, starten, stoppen, beenden). Das ist die Gegenrichtung zum Tunnel. |
| Austauschbarer Transport | `RemoteHosts` bekommt `io.fetch` (`HostFetch`) | Hier setzt der Tunnel an: ein `fetch`, das die Anfrage nicht ins Netz, sondern in den Tunnel schreibt. Die Logik darüber bleibt unverändert. |
| Adressen | `normalizeAddress` | Erlaubt nur `http(s)://`. Für Tunnelknoten braucht es ein eigenes Schema (Abschnitt 4.4). |
| Rolle | `NEXUSCORE_ROLE=standalone\|node` | `node` sperrt `/api/v1` und `/api/panel` bereits. Der Tunnelclient ist die ausgehende Hälfte davon. **Dafür gibt es keinen einzigen Test.** |
| Lücke Knoten-Modus ↔ Master | `RemoteHosts.createServer` ruft `POST /api/v1/servers` auf, **ohne Ausweichweg** | Gegen einen Core im Knoten-Modus antwortet das mit 403: Der Master kann dort heute **keine Server anlegen**. Auch das Auflisten schlug fehl (`token_rejected`, weil der 403 nicht auf den Ausweichweg führte). **Behoben mit T0 (19.11.2026).** Der Tunnel darf nur `/core/v1` brauchen, also braucht es dort einen Anlegeweg aus einem Egg (Abschnitt 4.4). |
| Kopplung | `src/http/routes/pair.ts`, `src/protocol/security.ts` | **Liefert kein Zugangstoken**, nur einen Fingerabdruck. Fehlversuche werden **global** gezählt (ein Angreifer sperrt die Kopplung für alle). Beides muss vor dem Tunnel anders werden (Abschnitt 6). |
| Zugang | ein gemeinsames `NEXUSCORE_TOKEN` je Core | Für Knoten ungeeignet: nicht widerrufbar, nicht je Knoten. |
| Portbereich | `NEXUSCORE_PORT_RANGE` | Gilt für den lokalen Core. Der Master braucht einen eigenen, öffentlichen Bereich für Tunnel-Spielports (Abschnitt 7.1). |

---

## 3. Rollen und Verbindungsrichtung

```
 Spieler ──TCP/UDP──▶  MASTER (öffentliche IPv4)  ◀──WSS (ausgehend)──  KNOTEN (hinter NAT)
                       · Ingress-Ports                                    · führt Server aus
                       · Tunnel-Endpunkt                                  · hört nur lokal
                       · Knotenverwaltung
```

* Der Knoten baut die Verbindung auf und hält sie. Der Master ruft den Knoten **nie** direkt an.
* Der Tunnel-Endpunkt am Master (`/core/v1/tunnel`) steht hinter dem vorhandenen Reverse-Proxy (TLS dort).
* Ein Knoten hat genau eine aktive Tunnelverbindung. Baut er eine zweite auf, ersetzt sie die erste.

---

## 4. Steuerkanal

### 4.1 Transport

Ein WebSocket über TLS. Binäre Rahmen, ein Rahmen pro Nachricht:

```
[ Typ: 1 Byte ][ Strom-ID: 4 Byte ][ Länge: 4 Byte ][ Nutzdaten ]
```

| Typ | Richtung | Inhalt |
| --- | --- | --- |
| `HELLO` / `HELLO_OK` | Knoten → Master / zurück | Protokollversion, Knoten-ID, Core-Version, Fähigkeiten; Antwort mit Sitzungsparametern |
| `PING` / `PONG` | beide | Lebenszeichen mit Zeitstempel (Abschnitt 4.3) |
| `REQ` / `RES` | Master → Knoten / zurück | Eine HTTP-Anfrage und ihre Antwort (Abschnitt 4.4) |
| `OPEN` / `DATA` / `CLOSE` | beide | Ein Datenstrom: Konsole, Live-Strom, Spielverbindung (TCP) |
| `DGRAM` | beide | Ein UDP-Paket mit Sitzungskennung (Abschnitt 7.3) |
| `WINDOW` | beide | Flusssteuerung je Strom (Abschnitt 4.5) |

Eigenes Binärformat statt JSON, weil Spielverkehr durch denselben Kanal läuft und jedes zusätzliche Kodieren
Latenz kostet.

### 4.2 Anmeldung

1. Knoten verbindet sich mit `wss://<master>/core/v1/tunnel`.
2. Beim Upgrade sendet er sein **Knoten-Zugangstoken** (Abschnitt 6.2) im `Authorization`-Header, nicht in der Adresse
   (Adressen landen in Logs).
3. Master prüft das Token gegen den gespeicherten Hash, legt die Sitzung an und antwortet mit `HELLO_OK`.
4. Ungültiges oder widerrufenes Token: Master schließt mit einem festen Code. Der Knoten versucht es danach **nicht**
   endlos erneut, sondern meldet „Zugang widerrufen“ und wartet auf eine neue Einladung.

### 4.3 Lebenszeichen und Wiederverbindung

* `PING` alle 2 s, Verbindung gilt nach 2 ausgebliebenen `PONG` (also nach ca. 5 s) als tot. Danach Wiederverbindung mit
  exponentiellem Backoff (1 s, 2 s, 4 s … bis 30 s) und Streuung von ±20 %, damit nicht alle Knoten gleichzeitig
  nach einem Master-Neustart anklopfen.
* **Abweichung vom Konzept:** Das Konzept nennt „unter 2 Sekunden“. Ein sauberes Schließen ist sofort sichtbar; ein
  stilles Wegbrechen (Router gezogen, WLAN weg) ist es nur über Lebenszeichen, und 2 s bei Lebenszeichen im
  Sekundentakt würde schon bei einem einzelnen verlorenen Paket auslösen. **Vorschlag: ca. 5 s.** Muss der Besitzer bestätigen.
* Der Zustand „Tunnel getrennt“ ist **nicht** „Knoten ausgefallen“. Für den Ausfall gilt die 30-Sekunden-Regel aus
  Konzept 5.2 (Abschnitt 9). Während der Tunnel kurz weg ist, laufen die Spiele auf dem Knoten weiter.

### 4.4 Bestehende Master-Logik über den Tunnel nutzen

* **Master:** `RemoteHosts` bekommt für Knoten vom Typ `tunnel` ein `HostFetch`, das die Anfrage als `REQ` in den
  Tunnel schreibt und aus `RES` eine `Response` baut. Adresse intern `tunnel:<knoten-id>`; `normalizeAddress` erkennt
  das Schema und lässt es nur für diesen Weg zu.
* **Knoten:** Der Tunnelclient reicht jede `REQ` per `server.inject()` in den **eigenen** Fastify. Damit laufen die
  vorhandenen `/core/v1`-Routen und – wichtig – **dieselben Hooks** (Host-, Origin-, Rechteprüfung). Es gibt keinen
  zweiten Weg am Schutz vorbei. Der Knoten setzt dafür selbst `Host` und die interne Anmeldung.
* **Nur `/core/v1`, nie `/api/v1`:** Im Knoten-Modus ist `/api/v1` gesperrt und soll es bleiben. Deshalb braucht es einen
  Anlegeweg unter `/core/v1` (Name, Egg, Ressourcen, Variablen), der die Installation auf dem Knoten startet und eine
  Aufgabenkennung zurückgibt. `RemoteHosts.createServer` wechselt darauf, und `servers()` liest ebenfalls
  `/core/v1/servers` mit Namen und Spiel, sodass der Rückfall auf die alte Liste entfällt.
* **Allowlist am Knoten:** Zusätzlich zu den Hooks erlaubt der Tunnelclient nur eine feste Liste von Routen
  (Status, Serverliste, anlegen, Power, Konsole, Live-Strom). Dateien, Konto, Benutzer, Update sind über den Tunnel **nicht**
  erreichbar. Wer den Master kompromittiert, bekommt so nicht automatisch alles.
* Konsole und Live-Strom sind Datenströme (`OPEN`/`DATA`/`CLOSE`), keine einzelnen `REQ`.

### 4.5 Flusssteuerung

Ohne Flusssteuerung verstopft eine langsame Gegenseite (Spieler mit schlechter Leitung) den ganzen Tunnel und damit
alle anderen Server dieses Knotens. Je Strom ein Fenster (`WINDOW`), je Knoten eine Obergrenze offener Ströme
und Puffer. Beim Überschreiten wird der **einzelne** Strom geschlossen, nicht der Tunnel.

---

## 5. Vertrauensmodell (muss vor der Einladung sichtbar sein)

* Der Master kann auf dem Knoten **Programme starten** (Spielserver aus den Eggs, Installationsskripte). Wer einen
  Knoten einlädt, vertraut dem Master damit vollständig. Das gehört im Einladungsdialog in klaren Worten auf den
  Bildschirm, nicht in die Doku.
* Pfadgrenze (`resolveInsideRoot`) und Prozessisolierung gelten auch hier: Ein Server sieht nur sein Verzeichnis.
  Auf Windows begrenzt der Core ihn zusätzlich mit Job-Objekten.
* Der Knoten legt fest, **welche Spiele** er ausführt (Liste der erlaubten Eggs) und **wie viel** er hergibt
  (Obergrenze RAM/CPU). Der Master kann beides nicht überschreiben.
* Der Knoten kann den Tunnel jederzeit trennen und das Token widerrufen („Cluster verlassen“). Danach hat der Master
  keinen Zugriff mehr.
* Umgekehrt vertraut der Master einem Knoten nur begrenzt: Metriken und Statusmeldungen eines Knotens sind
  **Angaben**, keine Tatsachen. Das ist für die Lastverteilung wichtig (Abschnitt 10).

---

## 6. Kopplung und Einladung

### 6.1 Ablauf

1. Admin am Master erzeugt eine Einladung: ein Code, **einmalig**, gültig z. B. 15 Minuten.
2. Am Knoten: „Einem Cluster beitreten“, Adresse des Masters und Code eintragen.
3. Knoten ruft `POST /core/v1/join` am Master auf. Bei gültigem Code erzeugt der Master ein **Knoten-Zugangstoken**,
   speichert nur dessen Hash und gibt das Klartext-Token **genau einmal** zurück.
4. Der Knoten legt das Token im verschlüsselten Speicher ab (`SecretStore`) und baut den Tunnel auf.

### 6.2 Anforderungen

* Zugangstoken je Knoten, widerrufbar, mit Fingerabdruck in der Oberfläche. Das gemeinsame `NEXUSCORE_TOKEN` wird
  für Knoten **nicht** verwendet.
* Der Code ist kurz genug zum Abtippen, aber nicht erratbar: mindestens 40 Bit Zufall, Alphabet ohne
  verwechselbare Zeichen (wie die vorhandene PIN).
* **Fehlversuche je Herkunft zählen**, nicht global (heute ein Fehler in `validatePairingPin`). Zusätzlich eine globale
  Obergrenze gegen verteiltes Raten, die aber nur die Einladung sperrt, nie bestehende Knoten.
* Code verfällt nach Gebrauch und nach Ablauf; Widerruf möglich, solange er nicht eingelöst ist.
* Die Einladungsadresse läuft über TLS. Der Knoten prüft den Master (Zertifikat, optional Fingerabdruck wie
  `cert_fingerprint` in der Host-Tabelle).

---

## 7. Spieler-Verkehr (Ingress)

**Stand 0.3.58 (weicht vom Entwurf ab):** Jeder Spieler bekommt eine **eigene** ausgehende WSS-Verbindung des Knotens (`/core/v1/tunnel/data`, Knoten-Token und Einmal-Kennung), statt Ströme auf der Steuerleitung zu bündeln. So bremst ein voller Server weder andere Spieler noch die Lebenszeichen, und TCP regelt das Tempo selbst. Derselbe Weg überträgt Dateien und Backups. UDP läuft über dieselbe Verbindungsart und ist standardmäßig aus, bis die Messung aus 7.3 vorliegt.

### 7.1 Ports

* Der Master reserviert einen eigenen Bereich für Tunnel-Spielports (aus dem vorhandenen öffentlichen Portbereich),
  getrennt von den Ports lokaler Server.
* Beim Anlegen eines Servers auf einem Tunnelknoten vergibt der Master einen öffentlichen Port, der Knoten
  nutzt einen lokalen. Zuordnung und Freigabe (mit Sperrfrist wie in `allocations.ts` des Panels) liegen beim Master.

### 7.2 TCP

Je Spielerverbindung ein Strom (`OPEN`/`DATA`/`CLOSE`). Der Knoten öffnet lokal eine Verbindung zum Serverport.

### 7.3 UDP – das größte technische Risiko

Der Tunnel ist ein WebSocket und damit TCP. UDP-Pakete in einem TCP-Strom bekommen **Kopfblockade**: geht ein
Paket verloren, warten alle folgenden, bis es erneut gesendet ist. Für Spiele (ARK, Palworld, Enshrouded, CS2)
ist das genau das Falsche – es zeigt sich als Ruckeln bei Paketverlust, nicht als Dauerverzögerung, und fällt
im Labor ohne Verlust nicht auf.

* Sitzungen: je (Quell-IP, Quell-Port) eine Sitzung, Leerlaufzeit z. B. 60 s, Obergrenze je Server.
* Pakete über `DGRAM`, mit Größenprüfung (MTU des Tunnels beachten, zu große Pakete verwerfen und zählen).
* **Pflicht vor dem Ausbau:** Messung mit künstlichem Paketverlust (1 %, 3 %) und echtem Spielverkehr, Vergleich
  direkte Verbindung gegen Tunnel. Die Zahlen kommen in den Logeintrag.
* Ist das Ergebnis schlecht, ist der Ausweg ein eigener Datagrammweg (z. B. QUIC-Datagramme oder WireGuard).
  Beides ist eine zusätzliche Komponente neben Node und gehört **nicht** in den ersten Wurf. Entscheidung nach der Messung.

### 7.4 Spieleradresse und Missbrauch

* Der Server auf dem Knoten sieht als Quelle immer den Tunnel, nie den Spieler. **IP-Sperren und Ratenbegrenzung im
  Spiel greifen dadurch nicht mehr.** Deshalb begrenzt der Master selbst: Verbindungen je Quell-IP, neue Verbindungen
  je Sekunde, offene Ströme je Knoten.
* Für Minecraft mit Proxy kann PROXY-Protokoll v2 die echte Adresse weiterreichen; das muss das Spiel können und ist optional.
* Ein öffentlicher Spielport am Master ist ein Angriffsziel (Überflutung). Der Tunnel darf unter Last die
  Steuerung nicht mitreißen: Steuerkanal und Spielverkehr sind getrennte Warteschlangen, Steuerrahmen haben Vorrang.

---

## 8. Tunnel und Panel-Funktionen

Heute können gekoppelte Cores nur Status, Serverliste, anlegen, starten, stoppen, beenden (`remote.ts`). Für den
Freundeskreis ist mehr nötig; das kommt **nach** dem ersten Wurf und nur über die Allowlist aus 4.4:

Konsole und Live-Strom (Meilenstein T2), danach Backups/Dateien nur lesend und je Knoten abschaltbar.
Dateizugriff über den Tunnel ist ein bewusster Schritt und wird eigens freigegeben.

---

## 9. Failover (nur Skizze, eigene Spezifikation folgt)

Konzept 5.3 fragt „Bin ich der berechtigte Host?“. Eine Ja/Nein-Antwort hält nicht, wenn das Netz mitten in der
Antwort wegbricht. Vorschlag: **Pacht mit Ablauf und laufender Nummer (Epoche).**

* Der Master vergibt je Server eine Pacht (Knoten, Epoche, Ablaufzeit). Der Knoten verlängert regelmäßig.
* Ohne gültige Pacht startet der Knoten den Server nicht. Läuft die Pacht ab, **hält** er ihn an – mit Vorwarnung
  an die Spieler und einer Karenzzeit, damit ein kurzer Netzaussetzer kein Spiel beendet.
* Jede Spielstand-Sicherung trägt die Epoche. Der Master lehnt Sicherungen alter Epochen ab. Das ist der Schutz
  gegen den zurückkehrenden Knoten, der alte Stände überschreiben will.
* Offene Abwägung: Karenzzeit gegen Doppelbetrieb – je länger die Karenz, desto länger kann ein Server doppelt laufen.

Vor jeder Umsetzung: eigene Spezifikation, Besitzer liest sie. Bis dahin **kein** automatisches Umziehen von Servern.

---

## 10. Lastverteilung

Der Master wählt nur unter Knoten mit gültigem Tunnel und unterhalb des eigenen Budgets des Knotens. Gemeldete Werte
gelten als Angaben und werden gegen die Obergrenze des Knotens geprüft, die der Knoten selbst durchsetzt (Job-Objekte
auf Windows, Container-Grenzen auf Linux). Auswahl: manuell oder „geringste Last, meiste Reserve“.

---

## 11. Meilensteine und Abnahme

| Nr. | Inhalt | Abgenommen, wenn |
| --- | --- | --- |
| **T0** (umgesetzt 19.11.2026) | Vorarbeit ohne Tunnel: Tests für `NEXUSCORE_ROLE=node`; Anlegeweg unter `/core/v1`; `RemoteHosts` darauf umstellen | Im Knoten-Modus antworten `/api/v1` und `/api/panel` mit 403 (Test); ein Master legt auf einem Knoten im Knoten-Modus einen Server an und sieht ihn mit Namen und Spiel (Test mit zwei Cores) |
| **T1** (umgesetzt 20.12.2026) | Tunnelclient und -endpunkt, `HELLO`, `PING`, Wiederverbindung; Knoten in der Knotenliste; Status über `REQ` | Zwei Cores auf einem Rechner (eigene Ports und Datenordner) verbinden sich; Tunnel wird nach hartem Abbruch (Prozess beenden, Netzwerk trennen) in unter 10 s erkannt und danach selbst wiederhergestellt; Test deckt Backoff und Streuung ab; eine `REQ` an eine Route außerhalb der Allowlist wird abgewiesen (Test) |
| **T2** | Konsole, Live-Strom, Start/Stopp über den Tunnel; Flusssteuerung | Ein langsamer Strom stoppt die anderen nicht (Test mit absichtlich blockiertem Leser) |
| **T3** (umgesetzt 22.12.2026) | Einladung, Zugangstoken je Knoten, Widerruf, Fehlversuche je Herkunft | Fremde Herkunft kann die Einladung eines anderen nicht sperren; widerrufenes Token wird abgewiesen; Klartext-Token nie im Log |
| **T4** | TCP-Spielverkehr (Minecraft) | Spieler verbindet sich über den Master; Zusatzlatenz und Durchsatz gemessen und notiert |
| **T5** | UDP-Messung (kein Ausbau) | Messwerte mit 0 %, 1 %, 3 % Paketverlust gegen direkte Verbindung liegen vor; Besitzer entscheidet über den Weg |
| **T6** | Budget und erlaubte Spiele je Knoten, Lastverteilung | Knoten lehnt Server über seinem Budget ab, auch wenn der Master es verlangt |
| **T7** | Spezifikation Failover | Besitzer hat sie gelesen und freigegeben |

**Stand T1 (20.12.2026):** `src/tunnel/` (Rahmen, Allowlist, Hub am Master, Client am Knoten), Route `GET /core/v1/tunnel` (Verbindung, eigene Anmeldung)
und `GET /core/v1/tunnel/nodes` (Admin). Lebenszeichen alle 2 s, Ausfall nach 5 s. `RemoteHosts` kennt Tunnel-Knoten (Adresse `tunnel://<id>`):
Auflisten, Anlegen, Start/Stopp und Status laufen als REQ durch den Tunnel.
**Stand T2 (20.12.2026):** Ströme (`OPEN`/`DATA`/`CLOSE`/`WINDOW`) mit Fenster 64 KiB, Warteschlange 256 KiB, höchstens 16 Ströme je Knoten (`src/tunnel/streams.ts`). Quelle `console` am Knoten; Master-Route `GET /api/v1/admin/hosts/:id/servers/:serverId/console` (WebSocket). Offen: Anzeige in der Oberfläche, Live-Werte (Stats) als zweite Quelle.
**Stand T3 (22.12.2026):** Einladung (12 Zeichen, 15 Minuten, einmalig, nur im Speicher) und Knoten mit eigenem Token, gespeichert als SHA-256 (`src/tunnel/access.ts`);
Knoten-Seite mit Beitritt und Austritt (`src/tunnel/membership.ts`), öffentlich nur `POST /core/v1/join` und `/core/v1/leave`. Fehlversuche: 5 je Herkunft in 10 Minuten,
200 gesamt (sperrt nur neue Beitritte). Die Verbindung nutzt nur TLS (`https`, außer zum eigenen Rechner). Offen: Zertifikat-Fingerabdruck fest hinterlegen (optional, 6.2),
erlaubte Spiele und RAM/CPU-Grenze je Knoten (T6).

**Stand T6 (22.12.2026, erster Teil):** Grenzen je Knoten (`src/tunnel/limits.ts`): erlaubte Spiele, Arbeitsspeicher, CPU; der Master sieht nur selbst angelegte Server.
Einstellen unter `/api/v1/admin/cluster/limits` bzw. `/core/v1/cluster/limits`, nicht über den Tunnel erreichbar. Seit 0.3.45 auch `DELETE /core/v1/servers/{id}` (nur eigene Server des Clusters). Offen: Lastverteilung.
Betrieb: [BETRIEB-CLUSTER.md](BETRIEB-CLUSTER.md).

Reihenfolge fest: T0 bis T3 vor jeder Spieleranbindung. Ein Tunnel, der Spielverkehr trägt, bevor Zugang und
Widerruf stimmen, ist ein offener Zugang zum Heimrechner anderer Leute.

---

## 12. Fragen an den Besitzer (vor T1 zu klären)

1. **Erkennungszeit:** ca. 5 s statt „unter 2 s“ – einverstanden (Abschnitt 4.3)?
2. **Vertrauensmodell:** Soll der Knoten die erlaubten Spiele selbst festlegen (Vorschlag), oder darf der Master alles
   starten, was ein Egg beschreibt?
3. **Wer lädt ein?** Nur der Administrator des Masters, oder dürfen Benutzer mit Recht „Knoten einladen“ andere
   Rechner anbinden?
4. **Latenzbudget:** Ab welcher Zusatzlatenz ist ein Spiel über den Tunnel für dich nicht mehr akzeptabel? Das legt
   fest, ob UDP über WebSocket überhaupt eine Option ist oder gleich der eigene Datagrammweg geplant wird.
5. **Standort der Knoten:** Stehen die Knoten (Freunde) im selben Land/Netz wie der Master? Bei großem Abstand
   verdoppelt der Umweg über den Master die Strecke (Spieler → Master → Knoten).

---

## 13. Entscheidungen des Besitzers (20.12.2026)

| Frage | Entscheidung |
| --- | --- |
| 1. Erkennungszeit | ca. 5 s statt „unter 2 s“ (Annahme, kein Widerspruch) |
| 2. Vertrauensmodell | **Der Knoten legt die erlaubten Spiele selbst fest** und setzt eine Obergrenze für RAM/CPU. Der Master kann darüber hinaus nichts starten. |
| 3. Wer lädt ein | **Nur Administratoren** des Masters |
| 4. Latenzbudget | **bis ca. 20 ms Zusatz** sind in Ordnung |
| 5. Standort | Knoten im **selben Land** |
| Neu: Transport | **Alle drei Wege, der Knoten wählt automatisch:** Tailscale, WireGuard, eigener Tunnel (WSS). Der Core richtet Tailscale/WireGuard bei Bedarf selbst ein. |

### 13.1 Transportschicht (Entwurf)

Der Tunnel aus Abschnitt 4 bleibt der **Rückfall, der immer geht** (nur ausgehendes HTTPS, keine Installation). Tailscale und WireGuard sind
zusätzliche Verbindungsarten hinter einer gemeinsamen Schnittstelle (`LinkProvider`: erkennen, einrichten, verbinden, Zustand, trennen):

1. **Tailscale**, wenn auf dem Knoten schon vorhanden oder installierbar. Direkter Weg auch für UDP.
2. **WireGuard**, wenn der Master einen erreichbaren UDP-Port hat und der Knoten es installieren darf.
3. **Eigener Tunnel (WSS)**, sonst.

Die Wahl trifft der Knoten beim Anbinden (Reihenfolge einstellbar); der Master zeigt je Knoten, welcher Weg gerade genutzt wird. Fällt ein Weg aus,
fällt der Knoten auf den nächsten zurück, ohne dass die Server neu gestartet werden.

**Was dafür nötig ist (und was nicht von selbst geht):**
* **Rechte:** Installieren und ein Netzwerkgerät anlegen verlangt auf dem Knoten Administrator/Root. Ohne Rechte bleibt nur der eigene Tunnel.
  Der Core fragt vor der Installation und führt nichts ohne Bestätigung des Knoten-Besitzers aus.
* **Tailscale:** Der Knoten muss ins Tailnet des Masters. Dafür braucht der Master einen Auth-Key (kurzlebig, einmalig, mit Tag); den erzeugt er über
  die Tailscale-API, wofür der Besitzer einmal einen API-Zugang (OAuth-Client) im Master hinterlegt. Ohne den: Anmelde-Link zum Bestätigen.
* **WireGuard:** Der Master erzeugt Schlüsselpaar und Peer-Eintrag je Knoten, öffnet einen UDP-Port und legt das Gerät an (Root). Der Knoten bekommt
  nur seinen Teil der Einstellungen über die Einladung. Schlüssel liegen im Geheimnis-Speicher, nicht im Klartext in Dateien.
* **Spieler-Verkehr:** Über Tailscale/WireGuard geht auch UDP direkt (kein Umweg durch WebSocket). Der Master leitet Spielports an die Tunnel-Adresse
  des Knotens weiter (Abschnitt 7 bleibt die Grundlage).
* **Sicherheit:** Der Knoten bleibt mit dem Master-Netz nur so weit verbunden, wie es der Einladungscode erlaubt; Widerruf entfernt Peer/Key und trennt.

### 13.2 Reihenfolge

T1 (Rest) und T2 bleiben vorn, weil sie für jeden Weg gebraucht werden. Danach T3 (Einladung, Zugang je Knoten, Widerruf). Die Transportschicht
(13.1) kommt als **T3b** direkt nach der Einladung, weil die Einladung die Einstellungen für Tailscale/WireGuard trägt. Vor T3 bekommt kein Freund einen Zugang.
