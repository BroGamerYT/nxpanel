# Cluster, Selbstprüfung und Fehlersuche

Mehrere Rechner mit NexusCore zusammenschalten: ein **Hauptsystem** verwaltet, die anderen stellen Leistung bereit. Sie wählen sich selbst beim Hauptsystem ein, bei ihnen muss kein Port freigegeben werden.

## Voraussetzung: das Hauptsystem ist über HTTPS erreichbar

Ohne HTTPS verbindet sich nur ein Core auf demselben Rechner. Der Core spricht selbst kein HTTPS, davor gehört ein Proxy, der WebSockets durchleitet. Zwei Wege:

* **Caddy** mit eigenem Domainnamen (holt das Zertifikat selbst):

  ```
  core.example.org {
    reverse_proxy 127.0.0.1:8443
  }
  ```

* **Tailscale** auf beiden Rechnern: `tailscale serve` stellt für den Tailscale-Namen ein gültiges Zertifikat bereit.

Den Namen, unter dem der Core erreicht wird, in `NEXUSCORE_ALLOWED_HOSTS` eintragen (mehrere mit Komma), sonst antwortet er mit 403. Unter Linux steht das in `/etc/nexuscore/nexuscore.env`, unter Windows in einer Datei `.env` im Installationsordner oder als Systemvariable. Danach den Dienst neu starten.

> Diese beiden Wege sind noch nicht auf echten Rechnern erprobt. Getestet ist eine TLS-Verbindung mit eigenem Zertifikat auf einem Rechner (`npm run systemtest`).

## Rechner hinzufügen

1. **Hauptsystem:** Admin → Hosts → „Cluster: eingeladene Rechner“ → „Einladung erzeugen“. Der Code gilt 15 Minuten und nur einmal.
2. **Neuer Rechner:** Admin → Hosts → „Einem Cluster beitreten“: Adresse, Code, und festlegen, was er hergibt (Spiele, Arbeitsspeicher, CPU).
3. **Hauptsystem:** den Rechner „als Host eintragen“. Danach lassen sich dort unter Admin → Hosts Server anlegen, starten, stoppen, löschen und über die Konsole bedienen.

Ohne Oberfläche (Knoten-Modus, `NEXUSCORE_ROLE=node`): `NEXUSCORE_CLUSTER_URL` und `NEXUSCORE_CLUSTER_CODE` setzen, dazu `NEXUSCORE_CLUSTER_EGGS` (`*` oder Spiel-Kennungen mit Komma), `NEXUSCORE_CLUSTER_MAX_RAM_MB` und `NEXUSCORE_CLUSTER_MAX_CPU` (Prozent eines Kerns, 400 = vier Kerne). Nach dem Beitritt Code wieder entfernen.

## Was der beitretende Rechner zulässt

* Er selbst bestimmt Spiele, Arbeitsspeicher und CPU. Ohne Angabe ist nichts erlaubt, das Hauptsystem kann die Werte weder lesen noch ändern.
* Das Hauptsystem sieht nur die Server, die es selbst angelegt hat, und kommt nicht an Dateien, Benutzer, Steam-Konten oder Updates des Rechners.
* **Trotzdem gilt:** Server starten auch Installationsskripte der Spiele. Nur einem Hauptsystem beitreten, dessen Betreiber man vertraut.
* Der **Speicherplatz** ist nicht begrenzt.
* Verlassen geht jederzeit unter Admin → Hosts, widerrufen am Hauptsystem.

## Selbstprüfung

Läuft kurz nach dem Start und einmal am Tag, von Hand unter Admin → „Core-Sicherung & Reparatur“ → „Prüfen“. Ohne Oberfläche: `GET /core/v1/self-check` mit dem Token des Cores. Neue Probleme stehen unter Aktivitäten und gehen an den Discord-Webhook. Sie liest nur und ändert nichts.

Geprüft werden Datenbank, Datenordner, Speicherplatz, Treiber, gespeicherte Passwörter, Server-Ordner, Installationen, Backups und externe Kopien, globale Speicherziele (etwa eine NAS) und der Cluster.

## Fehlersuche

| Meldung | Ursache und Abhilfe |
| --- | --- |
| „Die Adresse muss mit https:// beginnen“ | Siehe oben: HTTPS einrichten. |
| „Der Master lehnt die Adresse ab (403)“ | Name fehlt in `NEXUSCORE_ALLOWED_HOSTS` am Hauptsystem, oder der Proxy sperrt. |
| Knoten zeigt „widerrufen“ | Zugang wurde entzogen: am Hauptsystem neu einladen. |
| „Dieses Spiel ist auf diesem Rechner für den Cluster nicht erlaubt“ | Am Knoten das Spiel freigeben. |
| „Arbeitsspeicher-/CPU-Grenze erreicht“ | Am Knoten die Grenze erhöhen oder einen Cluster-Server löschen. Angelegte Server zählen beim Anlegen auch dann, wenn sie aus sind. |
| „Dieser Rechner kann Speicher und CPU nicht begrenzen“ | Windows: `nxjob.exe` fehlt, Installation reparieren. Sonst Docker nutzen. |

## Testen (Entwickler)

```
npm run build
npm run systemtest
```

Startet zwei echte Cores auf freien Ports mit eigenen Datenordnern im Temp-Verzeichnis und dem Mock-Treiber: Beitritt über TLS, Server anlegen bis löschen, Konsole, Ausfall und Neustart des Knotens, Widerruf. Vorhandene Daten bleiben unberührt.
