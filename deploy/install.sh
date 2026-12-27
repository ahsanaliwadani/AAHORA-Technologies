#!/usr/bin/env bash
set -euo pipefail

echo "=== AAHORA Preflight & Installer ==="
ARCH="$(uname -m)"
RAM_MB="$(free -m | awk '/^Mem:/{print $2}')"
DISK_GB="$(df -BG / | awk 'NR==2 {gsub(/G/,""); print $4}')"

echo "Architecture: ${ARCH}"
echo "Total RAM:    ${RAM_MB} MB"
echo "Free Disk:    ${DISK_GB} GB"

if [[ "${RAM_MB}" -lt 2048 ]]; then
  echo "Warning: Less than 2 GB RAM detected. Recommended: 6 GB RAM (Ubuntu 24.04 ARM64)."
fi
if [[ "${DISK_GB}" -lt 10 ]]; then
  echo "Error: At least 10 GB free disk space required."
  exit 1
fi

command -v docker >/dev/null 2>&1 || {
  echo "Installing Docker Engine..."
  curl -fsSL https://get.docker.com | sh
}

if [[ ! -f .env ]]; then
  cp .env.example .env
  echo "Created .env from .env.example. Set POSTGRES_PASSWORD, SESSION_SECRET, and ADMIN_PASSCODE before deploying."
  exit 0
fi

docker compose --env-file .env -f deploy/docker-compose.yml up -d --build
echo "AAHORA started. Run ./deploy/health-check.sh to verify."
