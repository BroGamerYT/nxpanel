import { useState } from 'react';
import { intlLocale } from '../lib/i18n';

/** Fragen und Antworten, deutsch und englisch. Keine Adressen oder Namen: das Repository ist oeffentlich. */
type Item = [question: string, answer: string, questionEn: string, answerEn: string];
const FAQ: Array<[string, string, Item[]]> = [
  ['Installation & erste Schritte', 'Installation & first steps', [
    ['Wie installiere ich den Core?', 'Windows: NexusCore-Setup.msi von der GitHub-Release-Seite als Administrator ausführen. Linux: den Einzeiler aus der Dokumentation (deploy/linux/get.sh) mit sudo ausführen. macOS: deploy/macos/install-core.sh, noch wenig erprobt.',
      'How do I install the core?', 'Windows: run NexusCore-Setup.msi from the GitHub releases page as administrator. Linux: run the one-liner from the documentation (deploy/linux/get.sh) with sudo. macOS: deploy/macos/install-core.sh, barely tested so far.'],
    ['Wo finde ich das erste Passwort?', 'Beim ersten Start steht es in ERSTES-PASSWORT.txt im Datenordner (unter Windows nur als Administrator lesbar). Nach der ersten Anmeldung wird die Datei gelöscht. Der Linux-Einzeiler fragt nach dem Benutzernamen und nennt dir am Ende, wo das Passwort steht.',
      'Where is the first password?', 'On first start it is in ERSTES-PASSWORT.txt in the data folder (on Windows readable as administrator only). The file is deleted after the first login.'],
    ['Ich habe mein Passwort vergessen.', 'Auf dem Rechner selbst: nexuscore reset-password [Benutzer]. Mit --2fa-aus wird auch die Zwei-Faktor-Anmeldung abgeschaltet. Unter Windows in einer Eingabeaufforderung als Administrator im Installationsordner.',
      'I forgot my password.', 'On the machine itself: nexuscore reset-password [user]. Add --2fa-aus to also switch off two-factor login. On Windows use an administrator command prompt in the installation folder.'],
    ['Wie erreiche ich die Oberfläche von unterwegs?', 'Den Core hinter HTTPS setzen, zum Beispiel mit Caddy (eigene Domain) oder Tailscale, und den Namen in NEXUSCORE_ALLOWED_HOSTS eintragen. Ohne HTTPS nicht ins Internet stellen: Der Core verschlüsselt selbst nicht.',
      'How do I reach the interface from outside?', 'Put the core behind HTTPS, for example with Caddy (own domain) or Tailscale, and add the name to NEXUSCORE_ALLOWED_HOSTS. Do not expose it without HTTPS: the core does not encrypt by itself.'],
    ['Ich bekomme „403“ beim Aufruf über einen Namen.', 'Der Name fehlt in NEXUSCORE_ALLOWED_HOSTS. Linux: /etc/nexuscore/nexuscore.env, Windows: Datei .env im Installationsordner. Danach den Dienst neu starten.',
      'I get “403” when using a host name.', 'The name is missing in NEXUSCORE_ALLOWED_HOSTS. Linux: /etc/nexuscore/nexuscore.env, Windows: the .env file in the installation folder. Restart the service afterwards.'],
    ['Welche Befehle gibt es auf der Konsole?', 'Linux: sudo nxp help (nxp ist die Kurzform von nexuscore). Windows: Eingabeaufforderung als Administrator, cd "C:\\Program Files\\NexusCore", dann .\\nexuscore.exe und der Befehl, zum Beispiel .\\nexuscore.exe reset-password. Alle „nexuscore …“-Befehle in diesen Fragen werden so aufgerufen.',
      'Which console commands exist?', 'Linux: sudo nxp help (nxp is short for nexuscore). Windows: administrator command prompt, cd "C:\\Program Files\\NexusCore", then .\\nexuscore.exe plus the command, for example .\\nexuscore.exe reset-password. Every “nexuscore …” command in these questions is run like that.'],
  ]],
  ['Server & Spiele', 'Servers & games', [
    ['Wie ändere ich Arbeitsspeicher, CPU oder Name eines Servers?', 'Beim Server im Reiter „Einstellungen“.',
      'How do I change memory, CPU or name of a server?', 'In the server, tab “Settings”.'],
    ['Wie aktualisiere oder installiere ich ein Spiel neu?', 'Gibt es eine neue Version, erscheint beim Server „Update verfügbar“. Unter Linux geht auch sudo nxp update <Server> (mit Sicherung). „Neu installieren“ setzt die Spieldateien neu auf, vorher ein Backup machen.',
      'How do I update or reinstall a game?', 'If there is a new version the server shows “Update available”. On Linux sudo nxp update <server> works too (with a backup). “Reinstall” sets up the game files again, make a backup first.'],
    ['Wie sehe ich Spieler, Protokolle und was passiert ist?', 'Beim Server: Reiter „Spieler“ (bei unterstützten Spielen, mit Kicken und Sperren), „Logs“ für die Logdateien und „Zeitachse“ für Ereignisse.',
      'Where do I see players, logs and events?', 'In the server: tab “Players” (supported games, with kick and ban), “Logs” for log files and “Timeline” for events.'],
    ['Wie lege ich einen Server an?', '„Neuer Server“ in der Seitenleiste: Spiel wählen, Rechner wählen, Arbeitsspeicher und CPU festlegen. Die Installation siehst du in der Konsole des Servers.',
      'How do I create a server?', '“New server” in the sidebar: choose the game and the machine, set memory and CPU. The installation shows up in the server console.'],
    ['Ein Spiel meldet „Server bereit“, aber niemand kann beitreten.', 'Unter Windows gibt es nicht für jedes Spiel eine Installation; dann läuft nur ein Platzhalter ohne Spiel. Solche Spiele auf einem Linux-Rechner anlegen. Außerdem prüfen, ob die Ports in Firewall und Router offen sind.',
      'A game says “server ready” but nobody can join.', 'Not every game can be installed on Windows; then only a placeholder without the game runs. Create such games on a Linux machine. Also check that the ports are open in firewall and router.'],
    ['Warum lässt sich ein bestimmtes Spiel nicht installieren?', 'Manche Spiele brauchen ein Steam-Konto mit Lizenz (zum Beispiel Left 4 Dead 2, Farming Simulator 25, Assetto Corsa) oder eine CPU mit AVX2 (The Bus). Das liegt nicht am Core.',
      'Why can a certain game not be installed?', 'Some games need a Steam account with a licence (for example Left 4 Dead 2, Farming Simulator 25, Assetto Corsa) or a CPU with AVX2 (The Bus). That is not a core problem.'],
    ['Ein Server hängt auf „Stoppt“. Was tun?', 'Rechner neu starten. Unter Windows liegt es meist daran, dass die Windows-Verwaltungsschnittstelle (WMI) nicht antwortet; ab 0.3.61 beendet der Core den Prozess dann direkt und schreibt den Grund in die Konsole.',
      'A server hangs on “Stopping”. What now?', 'Restart the machine. On Windows the usual cause is that Windows Management Instrumentation (WMI) does not answer; from 0.3.61 the core then ends the process directly and writes the reason to the console.'],
    ['Kann ich Aufgaben zeitgesteuert ausführen?', 'Ja, beim Server unter Zeitpläne: Neustart, Backup oder ein Konsolenbefehl in festen Abständen. Dafür brauchst du auch das Recht für die jeweilige Aktion.',
      'Can I run tasks on a schedule?', 'Yes, in the server under schedules: restart, backup or a console command at fixed intervals. You also need the permission for that action.'],
    ['Wie füge ich ein eigenes Spiel (Egg) hinzu oder ersetze es?', 'Die Egg-Datei importieren. Gibt es das Spiel schon, fragt die Oberfläche, ob sie ersetzt werden soll; die Server des Spiels bleiben verbunden.',
      'How do I add or replace my own game (egg)?', 'Import the egg file. If the game already exists, the interface asks whether to replace it; its servers stay connected.'],
    ['Wie komme ich an die Dateien eines Servers?', 'Über den Dateimanager beim Server. SFTP ist standardmäßig aus; einschalten mit NEXUSCORE_SFTP_ENABLED=true (Port 2022), Anmeldung als benutzer.kurzid.',
      'How do I get to the files of a server?', 'Use the file manager in the server. SFTP is off by default; enable it with NEXUSCORE_SFTP_ENABLED=true (port 2022), log in as user.shortid.'],
    ['Wird geprüft, ob Spiele sich installieren und löschen lassen?', 'Admin → Spiele-Testbericht legt je Spiel einen Wegwerf-Server an, installiert, startet, stoppt und löscht ihn. Das lädt viele Gigabyte und läuft am besten über Nacht.',
      'Is it tested whether games install and delete cleanly?', 'Admin → game test report creates a throwaway server per game, installs, starts, stops and deletes it. This downloads many gigabytes and is best run overnight.'],
    ['Läuft der Core unter Windows mit Docker?', 'Standard ist ohne Docker. Mit NEXUSCORE_RUNTIME=docker in der Datei .env und installiertem Docker Desktop läuft der ganze Rechner mit Docker; vorhandene Server ziehen dabei nicht mit um.',
      'Can the core on Windows use Docker?', 'The default is without Docker. With NEXUSCORE_RUNTIME=docker in the .env file and Docker Desktop installed the whole machine uses Docker; existing servers are not moved over.'],
  ]],
  ['Spieler & Netzwerk', 'Players & network', [
    ['Welche Adresse geben Spieler ein?', 'Die Adresse auf der Karte des Servers. Läuft der Server auf einem Zusatzrechner, erst „Für Spieler freigeben“ anklicken: Dann gilt die Adresse des Hauptrechners.',
      'Which address do players enter?', 'The address on the server card. If the server runs on an additional machine, click “Share with players” first: then the address of the main machine applies.'],
    ['Was bedeutet der Haken „UDP“ bei „Für Spieler freigeben“?', 'Ohne Haken werden nur TCP-Ports weitergereicht. Viele Spieleserver sprechen über UDP; dann den Haken setzen. UDP über den Tunnel ist noch experimentell.',
      'What does the “UDP” checkbox mean?', 'Without it only TCP ports are forwarded. Many game servers use UDP; tick it then. UDP through the tunnel is still experimental.'],
    ['Welche Ports muss ich öffnen?', 'Die auf der Serverkarte angezeigten Spielports in Firewall und Router des Rechners, mit dem sich die Spieler verbinden. Die Oberfläche (Standard 8443) gehört nicht offen ins Internet.',
      'Which ports do I have to open?', 'The game ports shown on the server card, in firewall and router of the machine players connect to. The interface (default 8443) should not be open to the internet.'],
    ['Bei Minecraft hinter dem Tunnel heißt es „Connection throttled“.', 'Alle Spieler kommen mit derselben Adresse an. In bukkit.yml connection-throttle: -1 setzen. Aus demselben Grund träfe eine IP-Sperre alle Spieler.',
      'Minecraft behind the tunnel says “Connection throttled”.', 'All players arrive with the same address. Set connection-throttle: -1 in bukkit.yml. For the same reason an IP ban would hit all players.'],
  ]],
  ['Mehrere Rechner', 'Several machines', [
    ['Wie füge ich einen Zusatzrechner hinzu?', 'Am Hauptrechner Admin → Hosts → Einladung erzeugen (15 Minuten gültig, nur einmal). Am neuen Rechner Admin → Hosts → Einem Cluster beitreten. Danach am Hauptrechner „Als Host eintragen“. Der Hauptrechner muss über HTTPS erreichbar sein.',
      'How do I add another machine?', 'On the main machine: Admin → Hosts → create invitation (valid 15 minutes, once). On the new machine: Admin → Hosts → join a cluster. Then add it as a host on the main machine. The main machine must be reachable over HTTPS.'],
    ['Braucht ein Zusatzrechner offene Ports?', 'Nein. Er baut selbst eine verschlüsselte Verbindung zum Hauptrechner auf.',
      'Does an additional machine need open ports?', 'No. It opens an encrypted connection to the main machine itself.'],
    ['Ich habe am Zusatzrechner einen Server angelegt. Warum sieht ihn der Hauptrechner nicht?', 'Eigene Server bleiben privat. Am Zusatzrechner unter Admin → Hosts den Haken „Für den Hauptrechner freigeben“ setzen. Löschen kann ihn der Hauptrechner trotzdem nicht.',
      'I created a server on the additional machine. Why does the main machine not see it?', 'Your own servers stay private. On the additional machine tick “share with the main machine” under Admin → Hosts. The main machine still cannot delete it.'],
    ['Wie bediene ich einen Server, der auf einem anderen Rechner läuft?', 'Auf seiner Kachel: Starten, Neustart und Stoppen. Ein Klick auf Bild oder Name öffnet Verwaltung und Konsole. Dateien und Einstellungen gehen nur, wenn der Zusatzrechner die Verwaltung erlaubt.',
      'How do I control a server on another machine?', 'On its card: start, restart and stop. Clicking the picture or name opens management and console. Files and settings need the additional machine to allow management.'],
    ['Was gebe ich frei, wenn ich einem Hauptrechner beitrete?', 'Du bestimmst Spiele, Arbeitsspeicher und CPU. Vertraue dem Betreiber: Wer Server anlegen oder Dateien schreiben darf, kann auf deinem Rechner Programme ausführen, unter Windows mit vollen Systemrechten.',
      'What do I hand over when joining a main machine?', 'You decide games, memory and CPU. Trust its operator: whoever can create servers or write files can run programs on your machine, on Windows with full system rights.'],
    ['Woran erkenne ich Haupt- und Zusatzrechner, Windows und Linux?', 'Unten in der Seitenleiste steht die Aufgabe des Rechners, unter dem Logo das System. Windows ist blau, Linux gelb, macOS weiß.',
      'How do I tell main and additional machines, Windows and Linux apart?', 'The role is shown at the bottom of the sidebar, the system below the logo. Windows is blue, Linux yellow, macOS white.'],
  ]],
  ['Updates & Sicherung', 'Updates & backups', [
    ['Wo finde ich Updates und die Sicherung des Cores?', 'Admin-Hub → Updates & Sicherung. Auf der Konsole: nexuscore version, update, backups und restore latest.',
      'Where are updates and the core backup?', 'Admin hub → “Updates & Sicherung”. On the console: nexuscore version, update, backups and restore latest.'],
    ['Kann der Hauptrechner die anderen Rechner aktualisieren?', 'Ja, wenn du es am Zusatzrechner erlaubst (Haken „Updates durch den Hauptrechner erlauben“ oder nexuscore freigabe --updates an). Dann am Hauptrechner unter Admin → Hosts auf „Aktualisieren“, oder nexuscore cluster update <Name>|alle.',
      'Can the main machine update the others?', 'Yes, if the additional machine allows it (checkbox or nexuscore freigabe --updates an). Then use “Update” under Admin → Hosts, or nexuscore cluster update <name>|alle.'],
    ['Unter Windows bleibt das Update bei „Neue Version startet“ stehen. Was tun?', 'Das betrifft Version 0.3.59 und älter. Die neue NexusCore-Setup.msi von der GitHub-Release-Seite als Administrator von Hand ausführen. Deine Daten bleiben erhalten.',
      'On Windows the update stays at “new version is starting”.', 'This affects version 0.3.59 and older. Run the new NexusCore-Setup.msi from the GitHub releases page by hand as administrator. Your data is kept.'],
    ['Wo werden meine Backups gespeichert?', 'Im Datenordner des Rechners, auf dem der Server läuft, im Unterordner backups. Windows: C:\\Program Files\\NexusCore\\data\\backups, Linux: /var/lib/nexuscore/backups. Zusätzlich kann jedes Backup auf einen externen Speicher gehen (Admin → Externe Speicher: NAS/SFTP, FTP, SMB, S3 oder ein Ordner).',
      'Where are my backups stored?', 'In the data folder of the machine the server runs on, subfolder backups. Windows: C:\\Program Files\\NexusCore\\data\\backups, Linux: /var/lib/nexuscore/backups. Each backup can also go to external storage (Admin → external storage: NAS/SFTP, FTP, SMB, S3 or a folder).'],
    ['Der Core startet nicht mehr.', 'Dienst beenden, dann als Administrator nexuscore backups und nexuscore restore latest. Fehlen Programmdateien, unter Windows den Installer erneut starten und „Reparieren“ wählen.',
      'The core does not start any more.', 'Stop the service, then as administrator run nexuscore backups and nexuscore restore latest. If program files are missing, run the installer again on Windows and choose repair.'],
    ['Wie spiele ich ein Backup eines Servers zurück?', 'Beim Server im Reiter „Backups“ beim gewünschten Stand auf Wiederherstellen. Dafür den Server vorher stoppen. Wichtige Stände lassen sich sperren, damit sie nicht gelöscht werden.',
      'How do I restore a server backup?', 'In the server, tab “Backups”, click “Restore” on the one you want. Stop the server first. Important backups can be locked against deletion.'],
  ]],
  ['Weitere Bereiche', 'Other areas', [
    ['Kann ich eigene Webseiten ausliefern?', 'Ja, unter Admin-Hub → Webseiten: Dateien hochladen und Domain eintragen, etwa für eine Seite zu deinem Spiel mit Download.',
      'Can I serve my own websites?', 'Yes, under Admin hub → websites: upload files and enter a domain, for example for a page about your game with a download.'],
    ['Gibt es Benachrichtigungen und Tunnel-Dienste?', 'Unter Admin-Hub → Integrationen & Dienste: Discord-Webhook und Playit.gg, soweit dein System sie anbietet. Im Admin-Hub erscheinen nur Bereiche, die auf dem Rechner verfügbar sind.',
      'Are there notifications and tunnel services?', 'Under Admin hub → integrations: Discord webhook and Playit.gg where your system offers them. The admin hub only shows areas available on that machine.'],
  ]],
  ['Konto & Benutzer', 'Account & users', [
    ['Wie ändere ich die Farbe der Oberfläche?', 'Im Profil unter „Akzentfarbe“. Die Wahl gilt nur für dein eigenes Konto. Ohne Wahl richtet sie sich nach dem System des Rechners.',
      'How do I change the colour of the interface?', 'In your profile under “Accent colour”. It only applies to your account. Without a choice it follows the system of the machine.'],
    ['Wie schütze ich mein Konto?', 'Im Profil unter „Passwort & 2FA“ die Zwei-Faktor-Anmeldung einschalten oder einen Passkey anlegen. Unter „Aktive Sitzungen“ siehst du, wo du angemeldet bist.',
      'How do I protect my account?', 'Enable two-factor login or add a passkey in your profile. “Active sessions” shows where you are logged in.'],
    ['Wie gebe ich anderen Zugriff?', 'Benutzer legst du unter Admin → Benutzer & Rechte an. Beim Server kannst du Mitnutzer mit einzelnen Rechten eintragen.',
      'How do I give others access?', 'Create users under Admin → users. In a server you can add sub-users with individual permissions.'],
    ['Warum komme ich mit Steam nicht rein?', 'Konten mit Zwei-Faktor-Anmeldung melden sich mit Passwort und Code an, nicht über Steam. Außerdem geht Steam nur über eine eigene Adresse des Panels.',
      'Why can I not log in with Steam?', 'Accounts with two-factor login use password and code, not Steam. Steam login also only works through the panel’s own address.'],
  ]],
  ['Sicherheit', 'Security', [
    ['Was ist der Not-Aus?', 'Admin-Hub → Sicherheit → Not-Aus. Du wählst per Haken, was passieren soll: Zugriff von außen sperren, andere Sitzungen abmelden, Zusatzrechner trennen, Server stoppen. Vom Rechner selbst bleibt der Core erreichbar. Zurück geht es über „Not-Aus beenden“ oder nexuscore notaus aus.',
      'What is the emergency stop?', 'Admin hub → “Sicherheit” → “Not-Aus”. Tick what should happen: block outside access, log out other sessions, disconnect machines, stop servers. The core stays reachable from the machine itself. Undo it there or with nexuscore notaus aus.'],
    ['Jemand ist wegen zu vieler Fehlversuche gesperrt. Was tun?', 'Admin-Hub → Sicherheit → Anmeldesperren zeigt gesperrte Benutzer und Adressen und hebt die Sperre auf. Sonst läuft sie von selbst ab.',
      'Someone is locked after too many failed logins.', 'Admin hub → “Sicherheit” → login locks shows locked users and addresses and lifts the lock. Otherwise it expires by itself.'],
    ['Wo sehe ich, wer was gemacht hat?', 'Admin → Audit- & Sicherheits-Log. Meldungen zu Problemen können zusätzlich an einen Discord-Webhook gehen.',
      'Where can I see who did what?', 'Admin → audit and security log. Problem reports can also be sent to a Discord webhook.'],
  ]],
];

export function Faq() {
  const [search, setSearch] = useState('');
  const de = String(intlLocale()).startsWith('de');
  const q = search.trim().toLowerCase();
  const groups = FAQ.map(([titleDe, titleEn, items]) => ({
    title: de ? titleDe : titleEn,
    items: items.map((i) => (de ? [i[0], i[1]] : [i[2], i[3]]) as [string, string]).filter(([question, answer]) => !q || `${question} ${answer}`.toLowerCase().includes(q)),
  })).filter((g) => g.items.length > 0);
  const label = de ? 'In den Fragen suchen …' : 'Search the questions …';
  return (
    <div className="space-y-6">
      <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={label} aria-label={label} className="w-full max-w-md rounded-md border border-seam bg-rack-2 px-3 py-2 text-sm" />
      {groups.length === 0 && <p className="text-sm text-dim">{de ? 'Nichts gefunden.' : 'Nothing found.'}</p>}
      {groups.map((g) => (
        <section key={g.title} className="space-y-2">
          <h2 className="text-base font-semibold text-ink">{g.title}</h2>
          {g.items.map(([question, answer]) => (
            <details key={question} className="rounded-lg border border-seam bg-rack p-3 text-sm">
              <summary className="cursor-pointer font-medium text-ink">{question}</summary>
              <p className="text-dim mt-2 leading-relaxed">{answer}</p>
            </details>
          ))}
        </section>
      ))}
    </div>
  );
}
