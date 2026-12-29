#!/usr/bin/env bash
# Konsolenbefehl des Cores (wird von install-core.sh als /usr/local/bin/nexuscore eingerichtet).
set -euo pipefail
case "${1:-}" in
  version|update|reset-password|backups|restore|list|servers|status|start|stop|restart|kill|delete|freigabe) ;;
  *)
    echo "Kurzform: sudo nxp ... (dasselbe wie sudo nexuscore ...)"
    echo "Aufruf:  sudo nexuscore version"
    echo "         sudo nexuscore update                      (Core)"
    echo "         sudo nexuscore list                        (alle Spielserver)"
    echo "         sudo nexuscore status [Server]             (Core oder ein Server)"
    echo "         sudo nexuscore start|stop|restart|kill <Server>"
    echo "         sudo nexuscore update <Server>             (Spiel aktualisieren, mit Sicherung)"
    echo "         sudo nexuscore delete <Server>"
    echo "         sudo nexuscore freigabe [--ram MB] [--cpu %] [--speicher GB|ohne] [--spiele alle|keine|id,id]"
    echo "         sudo nexuscore reset-password [Benutzer] [--2fa-aus]"
    echo "         sudo nexuscore backups"
    echo "         sudo nexuscore restore <Kennung|latest>   (vorher: systemctl stop nexuscore)"
    exit 2 ;;
esac
[ "$(id -u)" -eq 0 ] || { echo "Bitte mit sudo starten." >&2; exit 1; }
set -a
# shellcheck disable=SC1091
. /etc/nexuscore/nexuscore.env
set +a
NEXUSCORE_LOG_LEVEL=error exec node --disable-warning=ExperimentalWarning /opt/nexuscore/dist/index.js "$@"
