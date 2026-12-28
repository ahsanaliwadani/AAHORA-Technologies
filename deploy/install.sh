#!/usr/bin/env bash
set -euo pipefail

ENV_ONLY=false
if [[ "${1:-}" == "--env-only" ]]; then
  ENV_ONLY=true
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${ROOT_DIR}"

echo "=== AAHORA Automated Setup & Deployment ==="

gen_secret() {
  local len="${1:-32}"
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex "$(( (len + 1) / 2 ))" | cut -c1-"${len}"
  else
    dd if=/dev/urandom bs=256 count=1 2>/dev/null | LC_ALL=C tr -dc 'A-Za-z0-9' | cut -c1-"${len}"
  fi
}

get_env_val() {
  local key="$1"
  awk -F= -v k="$key" '
    $1 == k {
      val = $0
      sub(/^[^=]*=/, "", val)
      gsub(/^[[:space:]"\x27]+|[[:space:]"\x27]+$/, "", val)
      print val
      exit
    }
  ' .env
}

set_env_val() {
  local key="$1"
  local val="$2"
  local tmp
  tmp="$(mktemp)"
  awk -v k="$key" -v v="$val" '
    BEGIN { found = 0 }
    $0 ~ ("^" k "=") {
      print k "=" v
      found = 1
      next
    }
    { print }
    END {
      if (!found) print k "=" v
    }
  ' .env > "${tmp}"
  mv "${tmp}" .env
}

ensure_env_secret() {
  local key="$1"
  local len="$2"
  local cur
  cur="$(get_env_val "${key}")"
  if [[ -z "${cur}" || "${cur}" == MY_* ]]; then
    set_env_val "${key}" "$(gen_secret "${len}")"
    return 0
  fi
  return 1
}

if [[ ! -f .env ]]; then
  cp .env.example .env
  echo "Created .env from .env.example."
fi

CREATED_PASSCODE=false
if ensure_env_secret "SESSION_SECRET" 48; then
  echo "Generated SESSION_SECRET in .env"
fi
if ensure_env_secret "POSTGRES_PASSWORD" 32; then
  echo "Generated POSTGRES_PASSWORD in .env"
fi
if ensure_env_secret "PAYMENT_WEBHOOK_SECRET" 48; then
  echo "Generated PAYMENT_WEBHOOK_SECRET in .env"
fi
if ensure_env_secret "ADMIN_PASSCODE" 20; then
  CREATED_PASSCODE=true
  echo "Generated initial ADMIN_PASSCODE in .env"
fi

for pair in "PORT=3000" "MAX_CONCURRENT_JOBS=2" "MAX_UPLOAD_MB=25" "DATA_DIR=./data" "APP_URL=https://aahora.ahsanali.bond" "RESEND_FROM_EMAIL=\"AAHORA <aahora@ahsanali.bond>\""; do
  k="${pair%%=*}"
  v="${pair#*=}"
  if [[ -z "$(get_env_val "${k}")" ]]; then
    set_env_val "${k}" "${v}"
  fi
done

# Ensure RESEND_FROM_EMAIL is properly quoted for bash sourcing and uses verified root domain ahsanali.bond
CUR_FROM="$(get_env_val "RESEND_FROM_EMAIL")"
if [[ -n "${CUR_FROM}" ]]; then
  CLEAN_FROM="${CUR_FROM//@aahora.ahsanali.bond/@ahsanali.bond}"
  CLEAN_FROM="${CLEAN_FROM//noreply@ahsanali.bond/aahora@ahsanali.bond}"
  set_env_val "RESEND_FROM_EMAIL" "\"${CLEAN_FROM}\""
  if [[ "${CLEAN_FROM}" != "${CUR_FROM}" ]]; then
    echo "Updated RESEND_FROM_EMAIL to verified domain: ${CLEAN_FROM}"
  fi
fi

chmod 600 .env

if [[ "${ENV_ONLY}" == true ]]; then
  echo ".env setup complete. Update ADMIN_EMAIL and ADMIN_PASSCODE in .env anytime."
  exit 0
fi

SUDO=""
if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  if command -v sudo >/dev/null 2>&1; then
    SUDO="sudo"
  else
    echo "Error: Run as root or install sudo to configure Docker."
    exit 1
  fi
fi

ARCH="$(uname -m)"
RAM_MB="$(free -m | awk '/^Mem:/{print $2}')"
DISK_GB="$(df -BG / | awk 'NR==2 {gsub(/G/,""); print $4}')"

echo "Architecture: ${ARCH}"
echo "Total RAM:    ${RAM_MB} MB"
echo "Free Disk:    ${DISK_GB} GB"

if [[ "${RAM_MB}" -lt 2048 ]]; then
  echo "Warning: Less than 2 GB RAM detected. Recommended: 4+ GB RAM."
fi
if [[ "${DISK_GB}" -lt 10 ]]; then
  echo "Error: At least 10 GB free disk space required."
  exit 1
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "Installing Docker Engine..."
  curl -fsSL https://get.docker.com | ${SUDO} sh
fi

if command -v systemctl >/dev/null 2>&1; then
  ${SUDO} systemctl enable --now docker >/dev/null 2>&1 || true
fi

if [[ -d "${HOME}/.docker" && ! -w "${HOME}/.docker" ]] || [[ -e "${HOME}/.docker/buildx/.lock" && ! -w "${HOME}/.docker/buildx/.lock" ]]; then
  if [[ -n "${SUDO}" ]]; then
    ${SUDO} chown -R "$(id -u):$(id -g)" "${HOME}/.docker" >/dev/null 2>&1 || true
  fi
fi

DOCKER="docker"
if ! docker info >/dev/null 2>&1; then
  if [[ -n "${SUDO}" ]] && ${SUDO} -H docker info >/dev/null 2>&1; then
    DOCKER="${SUDO} -H docker"
    if [[ -n "${USER:-}" ]]; then
      ${SUDO} usermod -aG docker "${USER}" >/dev/null 2>&1 || true
    fi
  else
    echo "Error: Docker daemon is not accessible."
    exit 1
  fi
fi

if ! ${DOCKER} compose version >/dev/null 2>&1; then
  echo "Installing Docker Compose v2 plugin..."
  if command -v apt-get >/dev/null 2>&1; then
    ${SUDO} apt-get update -y
    ${SUDO} DEBIAN_FRONTEND=noninteractive apt-get install -y docker-compose-plugin >/dev/null 2>&1 \
      || ${SUDO} DEBIAN_FRONTEND=noninteractive apt-get install -y docker-compose-v2 >/dev/null 2>&1 \
      || true
  fi
fi

if ! ${DOCKER} compose version >/dev/null 2>&1; then
  echo "Installing Docker Compose v2 binary directly for ${ARCH}..."
  COMPOSE_VER="v2.32.4"
  COMPOSE_ARCH="${ARCH}"
  case "${ARCH}" in
    aarch64|arm64) COMPOSE_ARCH="aarch64" ;;
    x86_64|amd64) COMPOSE_ARCH="x86_64" ;;
  esac
  ${SUDO} mkdir -p /usr/local/lib/docker/cli-plugins
  ${SUDO} curl -fsSL "https://github.com/docker/compose/releases/download/${COMPOSE_VER}/docker-compose-linux-${COMPOSE_ARCH}" \
    -o /usr/local/lib/docker/cli-plugins/docker-compose
  ${SUDO} chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
fi

if ! ${DOCKER} compose version >/dev/null 2>&1; then
  echo "Error: Failed to install Docker Compose v2."
  exit 1
fi

set -a
# shellcheck disable=SC1091
. ./.env
set +a

echo "Building and starting AAHORA stack..."
${DOCKER} compose --env-file .env -f deploy/docker-compose.yml up -d --build

echo "Waiting for AAHORA health endpoint..."
READY=false
for _ in $(seq 1 40); do
  if curl -fsS http://127.0.0.1/api/health >/dev/null 2>&1; then
    READY=true
    break
  fi
  sleep 2
done

if [[ "${READY}" != true ]]; then
  echo "Error: AAHORA did not pass health check within 80s. Check logs:"
  ${DOCKER} compose --env-file .env -f deploy/docker-compose.yml logs --tail=60 aahora
  exit 1
fi

echo ""
echo "=== AAHORA Deployment Complete ==="
echo "Live URL: http://127.0.0.1/ (and your server public IP / domain)"
echo "Secrets & config saved in: ${ROOT_DIR}/.env"
if [[ "${CREATED_PASSCODE}" == true ]]; then
  echo "Note: An initial ADMIN_PASSCODE was generated in .env."
fi
echo ""
echo "To customize ADMIN_EMAIL & ADMIN_PASSCODE anytime:"
echo "  nano .env"
echo "  ${DOCKER} compose --env-file .env -f deploy/docker-compose.yml up -d --force-recreate aahora"
