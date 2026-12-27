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
if ensure_env_secret "ADMIN_PASSCODE" 20; then
  CREATED_PASSCODE=true
  echo "Generated initial ADMIN_PASSCODE in .env"
fi

# Ensure runtime defaults exist if missing
for pair in "PORT=3000" "MAX_CONCURRENT_JOBS=2" "MAX_UPLOAD_MB=25" "DATA_DIR=./data"; do
  k="${pair%%=*}"
  v="${pair#*=}"
  if [[ -z "$(get_env_val "${k}")" ]]; then
    set_env_val "${k}" "${v}"
  fi
done

chmod 600 .env

if [[ "${ENV_ONLY}" == true ]]; then
  echo ".env setup complete. Update ADMIN_EMAIL and ADMIN_PASSCODE in .env anytime."
  exit 0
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
  curl -fsSL https://get.docker.com | sh
fi

if ! docker compose version >/dev/null 2>&1; then
  echo "Installing Docker Compose plugin..."
  apt-get update -y && apt-get install -y docker-compose-plugin
fi

echo "Building and starting AAHORA stack..."
docker compose --env-file .env -f deploy/docker-compose.yml up -d --build

echo "Waiting for AAHORA health endpoint..."
READY=false
for _ in $(seq 1 30); do
  if curl -fsS http://127.0.0.1/api/health >/dev/null 2>&1; then
    READY=true
    break
  fi
  sleep 2
done

if [[ "${READY}" != true ]]; then
  echo "Error: AAHORA did not pass health check within 60s. Check logs:"
  docker compose --env-file .env -f deploy/docker-compose.yml logs --tail=50 aahora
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
echo "  docker compose --env-file .env -f deploy/docker-compose.yml up -d --force-recreate aahora"
