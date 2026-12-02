#!/usr/bin/env bash
# Despliegue en el server Linux (idempotente: se puede correr las veces que haga falta).
#   1. git pull
#   2. crea deploy/.env con la clave del WAHA del server (para las alertas por WhatsApp) si falta
#      docker compose up -d --build
#   3. espera a que el healthcheck de "healthy"
#   4. publica la app en la tailnet con `tailscale serve` si todavia no esta publicada
# Uso:  ./deploy/deploy.sh   (desde cualquier carpeta)
set -euo pipefail

DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(dirname "$DEPLOY_DIR")"
PORT=7720
HTTPS_PORT=7721
CONTAINER=rent
HEALTH_TIMEOUT_S=180

say() { printf '\033[1;36m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m!!\033[0m %s\n' "$*" >&2; }
die() { printf '\033[1;31mxx\033[0m %s\n' "$*" >&2; exit 1; }
as_root() { if [ "$(id -u)" -eq 0 ]; then "$@"; else sudo "$@"; fi; }

command -v docker >/dev/null || die "falta docker"
docker compose version >/dev/null 2>&1 || die "falta el plugin 'docker compose'"

# --- 1. codigo -----------------------------------------------------------------------------
say "Actualizando el repo"
git -C "$REPO_DIR" pull --ff-only

# --- 2. contenedor -------------------------------------------------------------------------
cd "$DEPLOY_DIR"
mkdir -p data
# El contenedor corre como el usuario node (uid 1000): la carpeta de datos tiene que ser suya.
if [ "$(stat -c '%u:%g' data)" != "1000:1000" ]; then
  say "Dando deploy/data al uid 1000 (el usuario del contenedor)"
  as_root chown -R 1000:1000 data
fi
# La clave del WAHA (el que usan los otros proyectos) para mandar las alertas. Queda en deploy/.env,
# fuera del repo; WAHA_DIR cambia de donde se lee.
WAHA_DIR="${WAHA_DIR:-$HOME/Projects/docker-images/waha}"
if [ ! -f .env ]; then
  if [ -f "$WAHA_DIR/.env" ] && grep -q '^WAHA_API_KEY=' "$WAHA_DIR/.env"; then
    say "Creando deploy/.env con la clave de WAHA (alertas por WhatsApp)"
    grep '^WAHA_API_KEY=' "$WAHA_DIR/.env" > .env
    chmod 600 .env
  else
    warn "no encontré la clave de WAHA en $WAHA_DIR/.env: las alertas no van a poder mandar WhatsApp"
  fi
fi
say "Construyendo y levantando el contenedor"
docker compose up -d --build

# --- 3. healthcheck ------------------------------------------------------------------------
say "Esperando el healthcheck"
deadline=$((SECONDS + HEALTH_TIMEOUT_S))
while :; do
  status="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$CONTAINER" 2>/dev/null || echo missing)"
  case "$status" in
    healthy) break ;;
    unhealthy|exited|dead|missing)
      docker compose logs --tail 50 "$CONTAINER" >&2 || true
      die "el contenedor quedo '$status'" ;;
  esac
  [ "$SECONDS" -lt "$deadline" ] || { docker compose logs --tail 50 "$CONTAINER" >&2 || true; die "timeout esperando el healthcheck ($status)"; }
  sleep 2
done
say "La app responde en http://127.0.0.1:${PORT}"
docker image prune -f >/dev/null 2>&1 || true

# --- 4. tailscale serve --------------------------------------------------------------------
# Dos entradas en la tailnet: http://<server>:7720 (TCP directo, la direccion corta; WireGuard ya
# cifra) y https://<server>.ts.net:7721.
if command -v tailscale >/dev/null; then
  ts() { tailscale "$@" 2>/dev/null || as_root tailscale "$@"; }
  status="$(ts serve status 2>/dev/null || true)"
  if printf '%s' "$status" | grep -q "tcp://[^ ]*:${PORT} "; then
    say "tailscale serve ya publica http://<server>:${PORT}"
  else
    say "Publicando http://<server>:${PORT} en la tailnet"
    ts serve --bg --tcp="${PORT}" "tcp://127.0.0.1:${PORT}" >/dev/null
  fi
  if printf '%s' "$status" | grep -q "https://[^ ]*:${HTTPS_PORT}"; then
    say "tailscale serve ya publica https en ${HTTPS_PORT}"
  else
    say "Publicando https en ${HTTPS_PORT}"
    ts serve --bg --https="${HTTPS_PORT}" "http://127.0.0.1:${PORT}" >/dev/null
  fi
  dns="$(ts status --json 2>/dev/null | sed -n 's/.*"DNSName": *"\([^"]*\)\.".*/\1/p' | head -n1)"
  host="${dns%%.*}"
  if [ -n "$dns" ]; then say "Listo: http://${host}:${PORT}  ·  https://${dns}:${HTTPS_PORT}"; fi
else
  warn "tailscale no esta instalado: la app queda solo en http://127.0.0.1:${PORT}"
fi
