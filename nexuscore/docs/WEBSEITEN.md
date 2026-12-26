# Webseiten

Der Core kann Webseiten aus fertigen Dateien ausliefern, zum Beispiel die Seite zu deinem Spiel mit einem Download-Knopf für die Demo. Es wird nichts ausgeführt: nur HTML, Bilder und Dateien zum Herunterladen.

## Seite anlegen

1. Admin → **Webseiten** → „Neue Webseite“: Name und Domain (etwa `demo.example.org`). Ohne Domain gilt die Seite für alle Namen, die zu keiner anderen Seite passen.
2. Dateien hochladen. `index.html` ist die Startseite, `404.html` die Fehlerseite (beide optional eigene). Ganze Seiten als `.zip` hochladen und mit „Hier entpacken“ auspacken.
3. Die angelegte Startseite verlinkt auf `demo.zip`: die Demo unter diesem Namen hochladen oder den Link ändern.

Große Dateien gehen in Stücken von 32 MB hoch, auch durch Cloudflare. Die Obergrenze je Datei ist `NEXUSCORE_MAX_UPLOAD_MB` (Vorgabe 2048).

## Der Webserver

Er läuft auf einem eigenen Port (Vorgabe **8080**), nur solange eine Seite eingeschaltet ist, und hat weder Anmeldung noch Schnittstelle. Ohne den Haken „Aus dem Netz erreichbar“ nimmt er nur Verbindungen vom selben Rechner an.

## Hinter Cloudflare

Es gibt drei Wege. Sie sind nach der Cloudflare-Dokumentation beschrieben, **nicht auf einem echten Server erprobt**. Am einfachsten und sichersten sind die ersten beiden.

| Weg | Haken „Aus dem Netz“ | Was einzurichten ist |
| --- | --- | --- |
| **Cloudflare Tunnel** (empfohlen) | aus | Im Tunnel den Namen der Seite auf `http://127.0.0.1:8080` zeigen lassen. Keine Portfreigabe nötig. |
| **Eigener Proxy** (Caddy, nginx) auf dem Server | aus | Der Proxy leitet den Namen an `127.0.0.1:8080` weiter und reicht den `Host`-Namen durch. Caddy: `demo.example.org { reverse_proxy 127.0.0.1:8080 }` |
| **Direkt** auf die öffentliche IP | an | DNS-Eintrag mit orangefarbener Wolke, Port in der Firewall öffnen, dazu die zwei Regeln unten. |

Für den direkten Weg in Cloudflare, jeweils **nur für den Namen der Seite**:

* **Origin Rule**: Zielport auf 8080 setzen.
* **Configuration Rule**: SSL-Modus **Flexible**, weil der Webserver nur HTTP spricht. Die Strecke von Cloudflare zum Server ist dann unverschlüsselt.

Den SSL-Modus nicht für die ganze Domain umstellen: das träfe auch die Oberfläche und alles andere darunter.

Unter Linux darf der Dienst keine Ports unter 1024 öffnen (also nicht 80 oder 443).

## Große Downloads und Cloudflare

Die [Bedingungen von Cloudflare](https://www.cloudflare.com/service-specific-terms-application-services/) erlauben im Gratis-Tarif nicht, Videos und überwiegend große Dateien über ihr Netz zu verteilen; sie können das einschränken. Für eine Demo von einigen hundert MB deshalb besser die **Datei woanders ablegen** (etwa GitHub Releases oder itch.io) und in der Seite darauf verlinken. Die Seite selbst ist unproblematisch.

Wenn die Demo doch von hier kommt: die Versionsnummer in den Dateinamen schreiben (`demo-0.2.zip`), sonst liefern Zwischenspeicher eine Weile noch die alte Datei.

## Gut zu wissen

* Die **Core-Sicherung enthält die Seitendateien nicht**. Eine Kopie auf dem eigenen PC behalten.
* Verwalten dürfen nur Administratoren: was hier liegt, ist öffentlich.
* Liegt die Oberfläche auf derselben Domain (`panel.example.org` neben `demo.example.org`): nur eigene oder vertraute Skripte in die Seite einbauen.
* Ein belegter Port erscheint unter Webseiten und in der Selbstprüfung.
