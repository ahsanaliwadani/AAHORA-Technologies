#!/usr/bin/env bash
set -euo pipefail

NO_PULL=false
INSTALL_ARGS=()
for arg in "$@"; do
  if [[ "${arg}" == "--no-pull" ]]; then
    NO_PULL=true
  else
    INSTALL_ARGS+=("${arg}")
  fi
done

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${ROOT_DIR}"

if [[ "${NO_PULL}" != true ]]; then
  echo "=== Fetching latest AAHORA changes ==="
  git fetch --prune
  if ! git pull --ff-only; then
    echo "Error: git pull --ff-only failed. Resolve local changes or diverged branches first, or run ./deploy/deploy.sh --no-pull."
    exit 1
  fi
fi

chmod +x "${SCRIPT_DIR}"/*.sh
exec "${SCRIPT_DIR}/install.sh" "${INSTALL_ARGS[@]}"
