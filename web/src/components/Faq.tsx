/** Fragen, die beim Betrieb wirklich aufkamen. Keine Adressen oder Namen: das Repository ist oeffentlich. */
const FAQ: Array<[string, string]> = [
  ['Wo werden meine Backups gespeichert?', 'Im Datenordner des Rechners, auf dem der Server läuft, im Unterordner backups. Windows: C:\\Program Files\\NexusCore\\data\\backups. Linux: /var/lib/nexuscore/backups. Zusätzlich kann jedes Backup auf einen externen Speicher gehen (Admin → Externe Speicher: NAS/SFTP, FTP, SMB, S3 oder ein Ordner); welcher Server wohin sichert, stellst du bei den Backups des Servers ein.'],
  ['Welche Adresse geben Spieler ein?', 'Die Adresse auf der Karte des Servers. Läuft der Server auf einem Zusatzrechner, erst „Für Spieler freigeben“ anklicken: Dann gilt die Adresse des Hauptrechners, und die angezeigten Ports müssen in dessen Firewall und Router offen sein.'],
  ['Braucht ein Zusatzrechner offene Ports?', 'Nein. Er baut selbst eine verschlüsselte Verbindung zum Hauptrechner auf.'],
  ['Woran erkenne ich Haupt- und Zusatzrechner, Windows und Linux?', 'Unten in der Seitenleiste steht die Aufgabe des Rechners, unter dem Logo das System. Windows ist blau, Linux gelb, macOS weiß.'],
  ['Ich habe am Zusatzrechner einen Server angelegt. Warum sieht ihn der Hauptrechner nicht?', 'Eigene Server bleiben privat. Am Zusatzrechner unter Admin → Hosts den Haken „Für den Hauptrechner freigeben“ setzen. Löschen kann ihn der Hauptrechner trotzdem nicht.'],
  ['Kann der Hauptrechner die anderen Rechner aktualisieren?', 'Ja, wenn du es am Zusatzrechner erlaubst (Haken „Updates durch den Hauptrechner erlauben“ oder nexuscore freigabe --updates an). Dann am Hauptrechner unter Admin → Hosts auf „Aktualisieren“, oder auf der Konsole nexuscore cluster update <Name>|alle.'],
  ['Unter Windows bleibt das Update bei „Neue Version startet“ stehen. Was tun?', 'Das betrifft Version 0.3.59 und älter: Der Installer wird geladen, aber nicht gestartet. Das Fenster schließen und einmal die Datei NexusCore-<Version>.msi aus C:\\Program Files\\NexusCore\\data\\updates von Hand ausführen. Deine Daten bleiben erhalten.'],
  ['Ein Server hängt auf „Stoppt“. Was tun?', 'Rechner neu starten. Unter Windows liegt es meist daran, dass die Windows-Verwaltungsschnittstelle (WMI) nicht antwortet; ab 0.3.61 beendet der Core den Prozess dann direkt und schreibt den Grund in die Konsole.'],
  ['Ein Spiel meldet „Server bereit“, aber niemand kann beitreten.', 'Unter Windows gibt es nicht für jedes Spiel eine Installation; dann läuft nur ein Platzhalter ohne Spiel. Solche Spiele auf einem Linux-Rechner anlegen. Manche Spiele brauchen außerdem ein Steam-Konto mit Lizenz oder eine CPU mit AVX2.'],
  ['Läuft der Core unter Windows mit Docker?', 'Standard ist ohne Docker. Mit NEXUSCORE_RUNTIME=docker in der Datei .env und installiertem Docker Desktop läuft der ganze Rechner mit Docker; vorhandene Server ziehen dabei nicht mit um.'],
  ['Welche Befehle gibt es auf der Konsole?', 'Unter Linux nxp help. Unter Windows zuerst in den Ordner wechseln (cd \'C:\\Program Files\\NexusCore\'), dann .\\nexuscore.exe mit dem Befehl. Passwort vergessen: reset-password [Benutzer].'],
  ['Wie ersetze ich ein selbst hochgeladenes Spiel (Egg)?', 'Die neue Datei erneut importieren; die Oberfläche fragt, ob sie ersetzt werden soll. Die Server des Spiels bleiben verbunden.'],
  ['Wird geprüft, ob Spiele sich installieren und löschen lassen?', 'Admin → Spiele-Testbericht legt je Spiel einen Wegwerf-Server an, installiert, startet, stoppt und löscht ihn. Das lädt viele Gigabyte und läuft am besten über Nacht.'],
  ['Wie ändere ich die Farbe der Oberfläche?', 'Im Profil unter „Akzentfarbe“. Die Wahl gilt nur für dein eigenes Konto. Ohne Wahl richtet sie sich nach dem System des Rechners.'],
  ['Was ist der Not-Aus?', 'Admin-Hub → Sicherheit → Not-Aus. Du wählst per Haken, was passieren soll: Zugriff von außen sperren, andere Sitzungen abmelden, Zusatzrechner trennen, Server stoppen. Vom Rechner selbst bleibt der Core erreichbar. Zurück geht es über „Not-Aus beenden“ oder auf der Konsole mit notaus aus.'],
  ['Jemand ist wegen zu vieler Fehlversuche gesperrt. Was tun?', 'Admin-Hub → Sicherheit → Anmeldesperren zeigt gesperrte Benutzer und Adressen und hebt die Sperre auf. Sonst läuft sie von selbst ab.'],
  ['Wo finde ich Updates und die Sicherung des Cores?', 'Admin-Hub → Updates & Sicherung.'],
  ['Warum komme ich mit Steam nicht rein?', 'Konten mit Zwei-Faktor-Anmeldung melden sich mit Passwort und Code an, nicht über Steam. Außerdem geht Steam nur über eine eigene Adresse des Panels.'],
];

export function Faq() {
  return (
    <section className="space-y-2">
      <h2 className="text-base font-semibold text-ink">Häufige Fragen</h2>
      {FAQ.map(([question, answer]) => (
        <details key={question} className="rounded-lg border border-seam bg-rack p-3 text-sm">
          <summary className="cursor-pointer font-medium text-ink">{question}</summary>
          <p className="text-dim mt-2 leading-relaxed">{answer}</p>
        </details>
      ))}
    </section>
  );
}
