# Tab-Vervollstaendigung fuer nexuscore / nxp (nach /etc/bash_completion.d/nexuscore).
_nexuscore() {
  local cur="${COMP_WORDS[COMP_CWORD]}" cmd="${COMP_WORDS[1]:-}" name
  COMPREPLY=()
  if [ "$COMP_CWORD" -eq 1 ]; then
    mapfile -t COMPREPLY < <(compgen -W "help version update list status start stop restart kill delete freigabe einladen koppeln entkoppeln cluster reset-password backups restore notaus" -- "$cur")
    return 0
  fi
  case "$cmd" in
    notaus) mapfile -t COMPREPLY < <(compgen -W "status aus an" -- "$cur") ;;
    freigabe) mapfile -t COMPREPLY < <(compgen -W "--ram --cpu --speicher --spiele --verwaltung --updates" -- "$cur") ;;
    koppeln) mapfile -t COMPREPLY < <(compgen -W "--ram --cpu --speicher --spiele --verwaltung --updates --ja" -- "$cur") ;;
    cluster) [ "$COMP_CWORD" -eq 2 ] && mapfile -t COMPREPLY < <(compgen -W "host entfernen update" -- "$cur") ;;
    reset-password) mapfile -t COMPREPLY < <(compgen -W "--2fa-aus" -- "$cur") ;;
    restore) mapfile -t COMPREPLY < <(compgen -W "latest" -- "$cur") ;;
    status|start|stop|restart|kill|update|delete)
      # Servernamen nur, wenn die Shell die Einstellungen lesen darf (root): beim Tab wird nie nach dem Passwort gefragt
      [ "$COMP_CWORD" -eq 2 ] && [ -r /etc/nexuscore/nexuscore.env ] || return 0
      while IFS= read -r name; do
        [[ "${name,,}" == "${cur,,}"* ]] && COMPREPLY+=("$(printf '%q' "$name")")
      done < <(nexuscore list --namen 2>/dev/null)
      ;;
  esac
}
complete -F _nexuscore nexuscore nxp
