#!/usr/bin/env bash
# NexusCore mit einer Zeile installieren oder aktualisieren (Debian / Ubuntu, als root):
#
#   curl -fsSL https://raw.githubusercontent.com/BroGamerYT/nxpanel/main/nexuscore/deploy/linux/get.sh | sudo bash
#
# Richtet fehlendes Docker und Node.js aus den offiziellen Paketquellen ein, fragt das Noetigste, laedt das neueste
# Release, prueft dessen SHA-256-Pruefsumme und ruft das darin enthaltene install-core.sh auf.
#
# Ohne Rueckfragen:  ... | sudo NX_YES=1 NX_NETZ=1 bash
#   NX_YES=1      nichts fragen (Vorgaben bzw. die Variablen unten)
#   NX_NETZ=1     im Netzwerk erreichbar (sonst nur dieser Rechner)
#   NX_PORT       Port der Weboberflaeche (8443)
#   NX_PORTS      Ports fuer Spielserver (25565-25664)
#   NX_DOMAIN     Name, unter dem der Core zusaetzlich erreichbar ist
#   NX_USER       Benutzername des Administrators (admin)
#   NX_PKG        schon geladenes Paket NexusCore-linux.tar.gz verwenden (ohne Download)
#
# Alles steht in Funktionen und main kommt ganz am Ende: bricht der Download ab, wird nichts ausgefuehrt.

REPO=BroGamerYT/nxpanel
ASSET=NexusCore-linux.tar.gz
# NX_ROOT verschiebt alle Systempfade (nur fuer Tests)
ROOT="${NX_ROOT:-}"
ENV_FILE="$ROOT/etc/nexuscore/nexuscore.env"
APP_DIR="$ROOT/opt/nexuscore"
DATA_DIR="$ROOT/var/lib/nexuscore"
KEYRINGS="$ROOT/etc/apt/keyrings"
SOURCES="$ROOT/etc/apt/sources.list.d"
WORK=

log()  { printf '\033[1;34m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m[!]\033[0m %s\n' "$*"; }
die()  { printf '\033[1;31m[x]\033[0m %s\n' "$*" >&2; exit 1; }

interactive() { [ "${NX_YES:-0}" != 1 ] && { : </dev/tty; } 2>/dev/null; }

# ask "Frage" "Vorgabe" -> Antwort auf stdout. stdin ist bei "curl | bash" das Skript selbst, deshalb /dev/tty.
ask() {
  local answer=
  if interactive; then
    printf '%s [%s]: ' "$1" "$2" >/dev/tty
    IFS= read -r answer </dev/tty || answer=
  fi
  printf '%s' "${answer:-$2}"
}

confirm() { case "$(ask "$1 (j/n)" j)" in j|J|y|Y|ja|Ja) return 0 ;; *) return 1 ;; esac; }

valid_port()  { [[ "$1" =~ ^[0-9]{1,5}$ ]] && [ "$1" -ge 1024 ] && [ "$1" -le 65535 ]; }
valid_range() {
  [[ "$1" =~ ^[0-9]{1,5}-[0-9]{1,5}$ ]] || return 1
  local from="${1%-*}" to="${1#*-}"
  valid_port "$from" && valid_port "$to" && [ "$from" -le "$to" ]
}
valid_domain() { [[ -z "$1" || "$1" =~ ^[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)+$ ]]; }
valid_user() { [[ "$1" =~ ^[A-Za-z0-9_.-]{3,32}$ ]]; }
envval() { grep -m1 "^$1=" "$ENV_FILE" 2>/dev/null | cut -d= -f2- || true; }

node_ok() { command -v node >/dev/null 2>&1 && node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>22||(a===22&&b>=13)?0:1)'; }

check_system() {
  [ "$(id -u)" -eq 0 ] || die "Bitte als root ausfuehren (curl ... | sudo bash)."
  [ "$(uname -s)" = Linux ] || die "Dieses Skript ist fuer Linux. Windows: NexusCore-Setup.msi aus den Releases."
  case "$(uname -m)" in x86_64|aarch64) ;; *) die "Nicht unterstuetzter Prozessor: $(uname -m)" ;; esac
  [ -r "$ROOT/etc/os-release" ] || die "/etc/os-release fehlt."
  # shellcheck disable=SC1090,SC1091
  . "$ROOT/etc/os-release"
  case "${ID:-}" in debian|ubuntu) ;; *) die "Unterstuetzt werden Debian und Ubuntu (hier: ${ID:-unbekannt})." ;; esac
  OS_ID="$ID"
  OS_CODENAME="${UBUNTU_CODENAME:-${VERSION_CODENAME:-}}"
  [ -n "$OS_CODENAME" ] || die "Der Codename der Distribution fehlt in /etc/os-release."
  command -v systemctl >/dev/null 2>&1 || die "systemd fehlt - der Core laeuft als systemd-Dienst."
}

apt_install() { DEBIAN_FRONTEND=noninteractive apt-get install -y -q "$@" </dev/null || die "Installation fehlgeschlagen: $*"; }
apt_update()  { apt-get update -q </dev/null || die "apt-get update ist fehlgeschlagen."; }

install_docker() {
  command -v docker >/dev/null 2>&1 && { log "Docker ist schon da"; return 0; }
  confirm "Docker fehlt. Aus der offiziellen Docker-Paketquelle installieren?" || die "Ohne Docker geht es nicht."
  install -d -m 0755 "$KEYRINGS" "$SOURCES"
  curl -fsSL "https://download.docker.com/linux/$OS_ID/gpg" -o "$KEYRINGS/docker.asc" || die "Schluessel von Docker nicht ladbar."
  chmod a+r "$KEYRINGS/docker.asc"
  cat > "$SOURCES/docker.sources" <<EOF
Types: deb
URIs: https://download.docker.com/linux/$OS_ID
Suites: $OS_CODENAME
Components: stable
Architectures: $(dpkg --print-architecture)
Signed-By: /etc/apt/keyrings/docker.asc
EOF
  apt_update
  apt_install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
}

install_node() {
  node_ok && { log "Node.js $(node -p process.versions.node) ist schon da"; return 0; }
  local frage="Node.js fehlt. Node.js 22 von NodeSource installieren?"
  command -v node >/dev/null 2>&1 && frage="Node.js $(node -p process.versions.node) ist zu alt. Durch Node.js 22 von NodeSource ersetzen?"
  confirm "$frage" || die "Ohne Node.js 22.13 oder neuer geht es nicht."
  install -d -m 0755 "$KEYRINGS" "$SOURCES"
  curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key | gpg --dearmor --yes -o "$KEYRINGS/nodesource.gpg" || die "Schluessel von NodeSource nicht ladbar."
  chmod a+r "$KEYRINGS/nodesource.gpg"
  cat > "$SOURCES/nodesource.sources" <<EOF
Types: deb
URIs: https://deb.nodesource.com/node_22.x/
Suites: nodistro
Components: main
Signed-By: /etc/apt/keyrings/nodesource.gpg
EOF
  apt_update
  apt_install nodejs
  hash -r
  node_ok || die "Es wird immer noch ein altes Node.js gefunden ($(command -v node)). Bitte entfernen und erneut starten."
}

# Neueste freigegebene Core-Version aus der Liste der Releases: "version adresse sha256"
pick_release() {
  node -e '
    const [file, repo, asset] = process.argv.slice(1);
    const found = [];
    for (const r of JSON.parse(require("fs").readFileSync(file, "utf8"))) {
      const t = /^core-v(\d+)\.(\d+)\.(\d+)$/.exec(r.tag_name || "");
      if (!t || r.draft || r.prerelease) continue;
      const a = (r.assets || []).find((x) => x.name === asset);
      const d = /^sha256:([0-9a-f]{64})$/i.exec((a && a.digest) || "");
      if (!d || !String(a.browser_download_url).startsWith(`https://github.com/${repo}/releases/download/${r.tag_name}/`)) continue;
      found.push({ n: t.slice(1).map(Number), url: a.browser_download_url, sum: d[1].toLowerCase() });
    }
    found.sort((x, y) => y.n[0] - x.n[0] || y.n[1] - x.n[1] || y.n[2] - x.n[2]);
    if (!found.length) process.exit(2);
    console.log(`${found[0].n.join(".")} ${found[0].url} ${found[0].sum}`);
  ' "$1" "$REPO" "$ASSET"
}

fetch_package() {
  if [ -n "${NX_PKG:-}" ]; then
    [ -f "$NX_PKG" ] || die "NX_PKG: Datei nicht gefunden: $NX_PKG"
    cp "$NX_PKG" "$WORK/pkg.tgz"
  else
    local info url sum
    curl -fsSL --max-time 30 -H 'Accept: application/vnd.github+json' -H 'User-Agent: NexusCore-Install' \
      "https://api.github.com/repos/$REPO/releases?per_page=30" -o "$WORK/releases.json" || die "GitHub ist nicht erreichbar."
    info="$(pick_release "$WORK/releases.json")" || die "Kein Release mit $ASSET und Pruefsumme gefunden."
    read -r VERSION url sum <<<"$info"
    log "Lade NexusCore $VERSION"
    curl -fsSL --max-time 900 --max-filesize 400000000 -H 'User-Agent: NexusCore-Install' "$url" -o "$WORK/pkg.tgz" || die "Download fehlgeschlagen."
    [ "$(sha256sum "$WORK/pkg.tgz" | cut -d' ' -f1)" = "$sum" ] || die "Die Pruefsumme des Pakets stimmt nicht - es wird nichts installiert."
    log "Pruefsumme stimmt"
  fi
  mkdir "$WORK/x"
  tar -xzf "$WORK/pkg.tgz" --no-same-owner -C "$WORK/x" || die "Das Paket laesst sich nicht entpacken."
  INSTALLER="$WORK/x/nexuscore-linux/nexuscore/deploy/linux/install-core.sh"
  [ -f "$INSTALLER" ] || die "Das Paket enthaelt kein install-core.sh."
  VERSION="$(cat "$WORK/x/nexuscore-linux/VERSION")"
}

questions() {
  local netz=n
  [ "${NX_NETZ:-0}" = 1 ] && netz=j
  echo
  ADMIN_USER="$(ask 'Benutzername des Administrators' "${NX_USER:-admin}")"
  valid_user "$ADMIN_USER" || die "Ungueltiger Benutzername: 3 bis 32 Zeichen aus Buchstaben, Ziffern, _ . -"
  echo "Die Weboberflaeche laeuft ohne Verschluesselung (http). Im Netzwerk erreichbar also nur im Heimnetz oder"
  echo "Tailscale, nie direkt aus dem Internet."
  case "$(ask "Von anderen Rechnern im Netzwerk erreichbar? (j/n)" "$netz")" in j|J|y|Y|ja|Ja) HOST=0.0.0.0 ;; *) HOST=127.0.0.1 ;; esac
  PORT="$(ask 'Port der Weboberflaeche' "${NX_PORT:-8443}")"
  valid_port "$PORT" || die "Ungueltiger Port: $PORT (1024 bis 65535)"
  RANGE="$(ask 'Ports fuer Spielserver' "${NX_PORTS:-25565-25664}")"
  valid_range "$RANGE" || die "Ungueltiger Bereich: $RANGE (z. B. 25565-25664)"
  DOMAIN="$(ask 'Domain, unter der der Core auch erreichbar ist (leer = keine)' "${NX_DOMAIN:-}")"
  valid_domain "$DOMAIN" || die "Ungueltiger Name: $DOMAIN"
  if command -v ss >/dev/null 2>&1 && ss -ltnH "sport = :$PORT" 2>/dev/null | grep -q .; then
    die "Port $PORT ist schon belegt. Mit einem anderen Port erneut starten."
  fi
}

finish() {
  local url ip pw="$DATA_DIR/ERSTES-PASSWORT.txt"
  url="http://127.0.0.1:$PORT"
  if [ "$HOST" = 0.0.0.0 ]; then
    ip="$(hostname -I 2>/dev/null | awk '{print $1}')"
    url="http://${ip:-<Adresse-dieses-Rechners>}:$PORT"
  fi
  echo
  log "NexusCore $VERSION laeuft: $url"
  [ -n "$DOMAIN" ] && echo "    Domain: $DOMAIN (Weiterleitung auf Port $PORT richtest du selbst ein)"
  if [ "$UPDATE" = 1 ]; then echo "    Anmelden wie bisher."; return 0; fi
  for _ in $(seq 1 20); do [ -s "$pw" ] && break; sleep 1; done
  if [ -s "$pw" ]; then
    echo
    cat "$pw"
    echo
  else
    warn "Das erste Passwort steht gleich in $pw"
  fi
}

main() {
  set -euo pipefail
  check_system

  UPDATE=0
  DOMAIN=
  ADMIN_USER="admin"
  if [ -f "$ENV_FILE" ]; then
    UPDATE=1
    HOST="$(envval NEXUSCORE_HOST)"; HOST="${HOST:-127.0.0.1}"
    PORT="$(envval NEXUSCORE_PORT)"; PORT="${PORT:-8443}"
    RANGE="$(envval NEXUSCORE_PORT_RANGE)"; RANGE="${RANGE:-25565-25664}"
    log "NexusCore ist schon eingerichtet: es wird aktualisiert, die Einstellungen bleiben"
  else
    questions
  fi

  apt_update
  apt_install ca-certificates curl gnupg openssl tar bash-completion
  install_node
  install_docker
  systemctl enable --now docker || die "Der Docker-Dienst startet nicht."

  WORK="$(mktemp -d)"
  trap 'rm -rf "$WORK"' EXIT
  fetch_package
  if [ "$UPDATE" = 1 ] && [ -f "$APP_DIR/package.json" ]; then
    local current
    current="$(node -p 'require(process.argv[1]).version' "$APP_DIR/package.json")"
    if [ "$(printf '%s\n%s\n' "$current" "$VERSION" | sort -V | tail -1)" != "$VERSION" ]; then
      die "Installiert ist $current, das Paket ist aelter ($VERSION). Nichts geaendert."
    fi
  fi

  if [ "$ADMIN_USER" != admin ] && ! grep -q CORE_ADMIN_USER "$INSTALLER"; then
    warn "NexusCore $VERSION kann den Benutzernamen noch nicht festlegen - der Administrator heisst admin."
  fi
  CORE_ADMIN_USER="$ADMIN_USER" CORE_HOST="$HOST" CORE_PORT="$PORT" PORT_RANGE="$RANGE" bash "$INSTALLER" </dev/null || die "Die Installation ist fehlgeschlagen - Meldungen siehe oben."

  if [ -n "$DOMAIN" ]; then
    sed -i "s|^NEXUSCORE_ALLOWED_HOSTS=.*|NEXUSCORE_ALLOWED_HOSTS=$DOMAIN|" "$ENV_FILE"
    systemctl restart nexuscore || die "Neustart mit der Domain fehlgeschlagen (journalctl -u nexuscore)."
  fi
  finish
}

[ "${NX_LIB:-0}" = 1 ] || main "$@"
