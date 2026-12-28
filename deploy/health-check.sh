#!/usr/bin/env bash
set -euo pipefail

DOMAIN="${DOMAIN:-aahora.ahsanali.bond}"

if curl -fsS --resolve "${DOMAIN}:443:127.0.0.1" "https://${DOMAIN}/api/health"; then
  echo ""
  echo "HTTPS health check passed for ${DOMAIN}."
elif curl -fsS http://127.0.0.1/api/health || curl -fsS http://127.0.0.1:3000/api/health; then
  echo ""
  echo "HTTP health check passed."
else
  echo "Health check failed."
  exit 1
fi
