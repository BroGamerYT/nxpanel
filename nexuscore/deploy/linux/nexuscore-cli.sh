#!/usr/bin/env bash
# Konsolenbefehl des Cores (wird von install-core.sh als /usr/local/bin/nexuscore eingerichtet).
set -euo pipefail
# Hilfe: ohne root und ohne Core. Farben nur im Terminal (NO_COLOR schaltet sie ab).
hilfe() {
  local t='' h='' g='' r=''
  if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then t=$'\e[1;36m'; h=$'\e[1;33m'; g=$'\e[90m'; r=$'\e[0m'; fi
  zeile() { printf '  %s%-44s%s %s\n' "$h" "$1" "$r" "$2"; }
  printf '%sNexusCore - Befehle%s   %s(kurz: nxp, immer mit sudo)%s\n\n' "$t" "$r" "$g" "$r"
  printf '%sCore%s\n' "$t" "$r"
  zeile 'nxp status' 'Uebersicht mit Tabelle aller Server'
  zeile 'nxp version' 'Version und ob es ein Update gibt'
  zeile 'nxp update' 'Core aktualisieren'
  printf '\n%sSpielserver%s   %s<Server> = Name oder Kennung aus "nxp list"%s\n' "$t" "$r" "$g" "$r"
  zeile 'nxp list' 'Tabelle: Status, CPU, RAM, Speicher, Laufzeit, Port'
  zeile 'nxp status <Server>' 'Einzelheiten zu einem Server'
  zeile 'nxp start|stop|restart|kill <Server>' 'kill beendet hart, ohne zu speichern'
  zeile 'nxp update <Server>' 'Spiel aktualisieren (vorher wird gesichert)'
  zeile 'nxp delete <Server>' 'mit allen Dateien; fragt nach dem Namen'
  printf '\n%sRechner koppeln%s\n' "$t" "$r"
  zeile 'nxp einladen [Name]' 'am Hauptrechner: Einladungscode erzeugen'
  zeile 'nxp koppeln <Adresse> <Code>' 'am Zusatzrechner; fragt RAM, CPU und Zustimmung'
  zeile 'nxp cluster' 'gekoppelte Rechner bzw. eigene Verbindung'
  zeile 'nxp cluster host|entfernen <Name>' 'als Host eintragen oder austragen'
  zeile 'nxp cluster update <Name>|alle' 'am Hauptrechner: Zusatzrechner aktualisieren'
  zeile 'nxp freigabe --updates an' 'am Zusatzrechner: das erlauben'
  zeile 'nxp notaus aus' 'Not-Aus beenden (status, aus, an)'
  zeile 'nxp entkoppeln' 'am Zusatzrechner: Verbindung beenden'
  printf '\n%sZusatzrechner%s\n' "$t" "$r"
  zeile 'nxp freigabe' 'zeigt, was dieser Rechner hergibt'
  zeile 'nxp freigabe --ram 8192 --cpu 400' 'RAM in MB, CPU in Prozent eines Kerns'
  zeile 'nxp freigabe --speicher 100 --spiele alle' 'Speicher in GB (ohne = keine Grenze)'
  printf '\n%sZugang und Sicherungen%s\n' "$t" "$r"
  zeile 'nxp reset-password [Benutzer] [--2fa-aus]' 'neues Passwort erzeugen'
  zeile 'nxp backups' 'Sicherungen des Cores'
  zeile 'nxp restore <Kennung|latest>' 'vorher: systemctl stop nexuscore'
  printf '\n%sHinweise%s\n' "$t" "$r"
  echo "  Tab vervollstaendigt die Befehle, in einer Root-Shell (sudo -i) auch Servernamen."
  echo "  Log:    journalctl -u nexuscore -f"
  echo "  Dienst: systemctl status|restart nexuscore"
}
case "${1:-}" in
  version|update|reset-password|backups|restore|list|servers|status|start|stop|restart|kill|delete|freigabe|einladen|koppeln|entkoppeln|cluster) ;;
  help|hilfe|--help|-h) hilfe; exit 0 ;;
  *) hilfe; exit 2 ;;
esac
[ "$(id -u)" -eq 0 ] || { echo "Bitte mit sudo starten." >&2; exit 1; }
set -a
# shellcheck disable=SC1091
. /etc/nexuscore/nexuscore.env
set +a
NEXUSCORE_LOG_LEVEL=error exec node --disable-warning=ExperimentalWarning /opt/nexuscore/dist/index.js "$@"
