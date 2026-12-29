# NexusCore – Aufgaben

Was ansteht und was erledigt ist. Die Oberfläche zeigt diese Datei unter „Hilfe & Doku → Geplant“.

Format: `- [ ] Aufgabe` offen, `- [x] Aufgabe (0.3.2)` erledigt mit der Version, in der es kam.

## Bis 1.0

1.0 gibt es erst, wenn der Besitzer den Core für fertig erklärt.

- [x] Core ersetzt das Panel 1:1 auf Linux (Docker-Treiber, getestet auf einer Linux-VM) (0.3.0)
- [x] Windows-Dienst, Firewall je Spielprogramm und MSI-Installer (0.2.0)
- [x] Übernahme der Daten aus dem alten Panel (Benutzer, Server, Backups, Steam-Konten) (0.2.0)
- [x] Gesamttestlauf über alle 47 Spiele auf dem echten Core (0.3.2)
- [ ] Doku fertig schreiben (Installation, Betrieb, Fehlerbilder)
- [ ] Installation auf einer frischen Hyper-V-VM mit dem Installer testen
- [ ] Windows: MSI-Installation und Direktbetrieb (`windows-native`) in der Windows-Sandbox / Hyper-V prüfen
- [ ] macOS-Installer auf einem echten Mac testen

## Spiele

- [x] Satisfactory und V Rising: Steam-Wiederholung beim Start (0.3.1)
- [x] Sven Co-op startet wieder (0.3.2)
- [ ] Astroneer startet unter Proton nicht (Code 0 ohne Log), vermutlich CPU/Proton – auf einem Rechner mit AVX2 prüfen
- [ ] The Bus braucht eine CPU mit AVX2 (Test auf anderem Rechner)
- [ ] Left 4 Dead 2, Farming Simulator 25, Assetto Corsa brauchen ein Steam-Konto mit Lizenz – mit echtem Konto testen
- [ ] Steam-Wiederholung auch beim normalen Start (nicht nur im Testlauf)
- [ ] ATM11-Modpack nach „Neu installieren“ prüfen

## Tunnel und Cluster (Konzept: docs/KONZEPT-NEXUSCORE-ECOSYSTEM.md, Spezifikation: nexuscore/docs/SPEZIFIKATION-TUNNEL.md)

- [ ] Spezifikation Tunnel prüfen und freigeben (Besitzer)
- [x] Vorarbeit: Tests für den Knoten-Modus, Anlegeweg unter /core/v1 (Master kann heute auf einem Knoten keine Server anlegen)
- [x] Knoten verbindet sich ausgehend mit dem Master (WSS), Master zeigt ihn an und fragt Status über den Tunnel ab (T1: Grundgerüst, RemoteHosts, Tests und Hosts-Seite stehen)
- [ ] Start, Stopp, Konsole und Live-Strom eines Knotens über den Tunnel (Start/Stopp und Konsolen-Schnittstelle stehen; Konsolenansicht und Live-Werte fehlen)
- [x] Spieler-Verkehr TCP über den Hauptrechner (0.3.58); offen: Messung gegen direkte Verbindung mit echten Spielern
- [ ] Spieler-Verkehr UDP: gebaut als experimenteller Haken (0.3.58); Messung mit 0/1/3 % Verlust, danach Entscheidung über den Weg
- [ ] Mumble über den Hauptrechner: Egg sagt „both“, gespeichert wird nur UDP
- [x] Einladung per Code: eigenes, widerrufbares Zugangstoken je Knoten, Fehlversuche je Herkunft zählen (0.3.41)
- [x] Ressourcenbudget je Knoten (Obergrenze RAM/CPU) und Hinweis, was der Master auf dem Rechner ausführen darf (0.3.43)
- [x] Server auf einem Cluster-Rechner in der Oberfläche anlegen, steuern, löschen (0.3.45)
- [x] Cluster: der Master kann seine Server löschen und damit das Budget freigeben (0.3.45)
- [ ] Cluster: beim Anlegen vom Master aus die Variablen des Spiels eingeben (bisher nur Vorgaben)
- [x] Cluster: Speicherplatz je Rechner begrenzen (0.3.58, nach Zuteilung)
- [ ] Windows-Test zur Speicher-Statistik schlägt zeitweise fehl (misst dann nur das Hilfsprogramm, 4 MB; seit 0.3.44 wird eine gescheiterte Abfrage verworfen, ob das die Ursache war, ist offen: danach noch ein Fehlschlag ohne festgehaltene Meldung)
- [ ] Lastverteilung: Server auf Wunsch oder automatisch auf dem Knoten mit der geringsten Last anlegen
- [ ] Failover mit Pacht und Spielstand-Sicherung (erst nach eigener Spezifikation und Freigabe)

## Betrieb

- [ ] Steam-Guard „Testen“ für die zwei Steam-Konten (nur der Besitzer kann den Code bestätigen)
- [ ] ARK und TeamSpeak mit echten Spielern
- [ ] Hetzner-DNS testen; externe Speicher (S3, FTP/FTPS, SMB, SFTP-NAS) mit echten Zugangsdaten und einem echten Backup testen
- [ ] Oberfläche in allen Bereichen im Browser durchgehen

## Webseiten

- [x] Statische Seiten mit eigener Domain und Downloads (0.3.48)
- [ ] Seitendateien in die Sicherung aufnehmen
- [ ] Cloudflare-Wege auf einem echten Server erproben
