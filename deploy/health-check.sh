#!/usr/bin/env bash
set -euo pipefail
curl -fsS http://127.0.0.1/api/health || curl -fsS http://127.0.0.1:3000/api/health
echo ""
echo "Health check passed."
