#!/usr/bin/env bash
set -euo pipefail
TS="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_DIR="./backups/${TS}"
mkdir -p "${OUT_DIR}"
docker exec aahora-postgres pg_dump -U aahora aahora | gzip > "${OUT_DIR}/postgres.sql.gz"
docker run --rm -v aahora_aahora_data:/data:ro -v "$(pwd)/${OUT_DIR}:/backup" alpine tar czf /backup/app-data.tar.gz -C /data .
echo "Backup saved to ${OUT_DIR}"
