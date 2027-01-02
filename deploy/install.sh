#!/usr/bin/env bash
set -euo pipefail

ENV_ONLY=false
if [[ "${1:-}" == "--env-only" ]]; then
  ENV_ONLY=true
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
cd "${ROOT_DIR}"

DOMAIN="${DOMAIN:-aahora.ahsanali.bond}"
SSL_DIR="/etc/letsencrypt/live/${DOMAIN}"
FULLCHAIN="${SSL_DIR}/fullchain.pem"
PRIVKEY="${SSL_DIR}/privkey.pem"
NGINX_CONF="${SCRIPT_DIR}/nginx.conf"

echo "=== AAHORA Automated Setup & Deployment ==="

gen_secret() {
  local len="${1:-32}"
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex "$(( (len + 1) / 2 ))" | cut -c1-"${len}"
  else
    dd if=/dev/urandom bs=256 count=1 2>/dev/null | LC_ALL=C tr -dc 'A-Za-z0-9' | cut -c1-"${len}"
  fi
}

trim_ws() {
  local s="$1"
  s="${s#"${s%%[![:space:]]*}"}"
  s="${s%"${s##*[![:space:]]}"}"
  printf '%s' "${s}"
}

strip_outer_quotes() {
  local s="$1"
  local len="${#s}"
  if [[ "${len}" -ge 2 ]]; then
    local first="${s:0:1}"
    local last="${s: -1}"
    if [[ ( "${first}" == '"' && "${last}" == '"' ) || ( "${first}" == "'" && "${last}" == "'" ) ]]; then
      s="${s:1:len-2}"
    fi
  fi
  printf '%s' "${s}"
}

get_env_raw() {
  local key="$1"
  AA_KEY="${key}" awk '
    {
      line = $0
      sub(/\r$/, "", line)
      if (line ~ /^[[:space:]]*#/ || line ~ /^[[:space:]]*$/) next
      sub(/^[[:space:]]*export[[:space:]]+/, "", line)
      eq = index(line, "=")
      if (eq == 0) next
      k = substr(line, 1, eq - 1)
      gsub(/^[[:space:]]+|[[:space:]]+$/, "", k)
      if (k == ENVIRON["AA_KEY"]) {
        print substr(line, eq + 1)
        exit
      }
    }
  ' .env
}

get_env_val() {
  local raw
  raw="$(get_env_raw "$1")"
  raw="$(trim_ws "${raw}")"
  strip_outer_quotes "${raw}"
}

set_env_val() {
  local key="$1"
  local val="$2"
  local tmp
  tmp="$(mktemp)"
  AA_KEY="${key}" AA_VAL="${val}" awk '
    BEGIN { found = 0; k = ENVIRON["AA_KEY"]; v = ENVIRON["AA_VAL"] }
    {
      line = $0
      sub(/\r$/, "", line)
      check = line
      sub(/^[[:space:]]*export[[:space:]]+/, "", check)
      eq = index(check, "=")
      if (eq > 0) {
        ck = substr(check, 1, eq - 1)
        gsub(/^[[:space:]]+|[[:space:]]+$/, "", ck)
        if (ck == k) {
          print k "=" v
          found = 1
          next
        }
      }
      print line
    }
    END {
      if (!found) print k "=" v
    }
  ' .env > "${tmp}"
  mv "${tmp}" .env
}

load_env_safe() {
  local env_file="$1"
  local line key val
  while IFS= read -r line || [[ -n "${line}" ]]; do
    line="${line%$'\r'}"
    line="$(trim_ws "${line}")"
    [[ -z "${line}" || "${line}" == \#* ]] && continue
    if [[ "${line}" == export[[:space:]]* ]]; then
      line="$(trim_ws "${line#export}")"
    fi
    [[ "${line}" != *"="* ]] && continue
    key="$(trim_ws "${line%%=*}")"
    [[ ! "${key}" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] && continue
    val="$(trim_ws "${line#*=}")"
    val="$(strip_outer_quotes "${val}")"
    export "${key}=${val}"
  done < "${env_file}"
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

write_nginx_https_conf() {
  cat > "${NGINX_CONF}" <<EOF
map \$http_upgrade \$connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    listen 80;
    server_name ${DOMAIN};
    client_max_body_size 35m;

    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

    location / {
        return 301 https://\$host\$request_uri;
    }
}

server {
    listen 443 ssl;
    http2 on;
    server_name ${DOMAIN};
    client_max_body_size 35m;

    ssl_certificate     ${FULLCHAIN};
    ssl_certificate_key ${PRIVKEY};
    ssl_protocols       TLSv1.2 TLSv1.3;
    ssl_prefer_server_ciphers off;
    ssl_session_cache   shared:SSL:10m;
    ssl_session_timeout 1d;
    ssl_session_tickets off;

    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
    add_header X-Content-Type-Options nosniff always;
    add_header Referrer-Policy strict-origin-when-cross-origin always;

    gzip on;
    gzip_vary on;
    gzip_min_length 1024;
    gzip_types text/plain text/css application/json application/javascript application/xml image/svg+xml application/wasm;

    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

    location /assets/ {
        proxy_pass http://aahora:3000;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-Proto \$scheme;
        add_header Cache-Control "public, max-age=31536000, immutable" always;
        add_header X-Content-Type-Options nosniff always;
    }

    location /api/humanizer/ {
        proxy_pass http://aahora:3000;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_buffering off;
        proxy_cache off;
        proxy_read_timeout 120s;
    }

    location / {
        proxy_pass http://aahora:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection \$connection_upgrade;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 60s;
        add_header Cache-Control "no-cache, no-store, must-revalidate" always;
        add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
        add_header X-Content-Type-Options nosniff always;
        add_header Referrer-Policy strict-origin-when-cross-origin always;
    }
}
EOF
}

write_nginx_http_conf() {
  cat > "${NGINX_CONF}" <<EOF
map \$http_upgrade \$connection_upgrade {
    default upgrade;
    ''      close;
}

server {
    listen 80;
    server_name ${DOMAIN};
    client_max_body_size 35m;

    location /.well-known/acme-challenge/ {
        root /var/www/certbot;
    }

    location / {
        proxy_pass http://aahora:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection \$connection_upgrade;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 60s;
        add_header X-Content-Type-Options nosniff always;
        add_header Referrer-Policy strict-origin-when-cross-origin always;
    }
}
EOF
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
if ensure_env_secret "ADMIN_PANEL_PATH" 28; then
  echo "Generated secret ADMIN_PANEL_PATH in .env"
fi

for pair in \
  "ADMIN_EMAIL=aahora@ahsanali.bond" \
  "PORT=3000" \
  "MAX_CONCURRENT_JOBS=2" \
  "MAX_UPLOAD_MB=25" \
  "DATA_DIR=./data" \
  "APP_URL=https://${DOMAIN}" \
  'RESEND_FROM_EMAIL="AAHORA <aahora@ahsanali.bond>"'; do
  k="${pair%%=*}"
  v="${pair#*=}"
  if [[ -z "$(get_env_val "${k}")" ]]; then
    set_env_val "${k}" "${v}"
  fi
done

# Ensure RESEND_FROM_EMAIL is properly quoted and uses verified root domain ahsanali.bond
RAW_FROM="$(trim_ws "$(get_env_raw "RESEND_FROM_EMAIL")")"
CUR_FROM="$(strip_outer_quotes "${RAW_FROM}")"
if [[ -n "${CUR_FROM}" ]]; then
  CLEAN_FROM="${CUR_FROM//@aahora.ahsanali.bond/@ahsanali.bond}"
  CLEAN_FROM="${CLEAN_FROM//noreply@ahsanali.bond/aahora@ahsanali.bond}"
  EXPECTED_RAW="\"${CLEAN_FROM}\""
  if [[ "${RAW_FROM}" != "${EXPECTED_RAW}" ]]; then
    set_env_val "RESEND_FROM_EMAIL" "${EXPECTED_RAW}"
    if [[ "${CLEAN_FROM}" != "${CUR_FROM}" ]]; then
      echo "Updated RESEND_FROM_EMAIL to verified domain: ${CLEAN_FROM}"
    fi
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

has_ssl_certs() {
  if [[ -n "${SUDO}" ]]; then
    ${SUDO} test -s "${FULLCHAIN}" && ${SUDO} test -s "${PRIVKEY}"
  else
    test -s "${FULLCHAIN}" && test -s "${PRIVKEY}"
  fi
}

ARCH="$(uname -m)"
RAM_MB="$(free -m | awk '/^Mem:/{print $2}')"
SWAP_MB="$(free -m | awk '/^Swap:/{print $2}')"
DISK_GB="$(df -BG / | awk 'NR==2 {gsub(/G/,""); print $4}')"

echo "Architecture: ${ARCH}"
echo "Total RAM:    ${RAM_MB} MB"
echo "Active Swap:  ${SWAP_MB} MB"
echo "Free Disk:    ${DISK_GB} GB"

if [[ "${DISK_GB}" -lt 10 ]]; then
  echo "Error: At least 10 GB free disk space required."
  exit 1
fi

# Prevent Linux OOM killer from dropping SSH during Docker rebuilds on small VPS servers
if [[ "${RAM_MB}" -lt 4096 && "${SWAP_MB}" -lt 1024 ]]; then
  if [[ ! -f /swapfile ]] && command -v swapon >/dev/null 2>&1; then
    echo "Low RAM detected (${RAM_MB} MB RAM, ${SWAP_MB} MB swap). Creating 2 GB /swapfile to prevent build OOM disconnects..."
    if ${SUDO} fallocate -l 2G /swapfile 2>/dev/null || ${SUDO} dd if=/dev/zero of=/swapfile bs=1M count=2048 status=none; then
      ${SUDO} chmod 600 /swapfile
      ${SUDO} mkswap /swapfile >/dev/null
      ${SUDO} swapon /swapfile || true
      if ! grep -q '^/swapfile ' /etc/fstab 2>/dev/null; then
        echo '/swapfile none swap sw 0 0' | ${SUDO} tee -a /etc/fstab >/dev/null || true
      fi
      SWAP_MB="$(free -m | awk '/^Swap:/{print $2}')"
      echo "Swap enabled: ${SWAP_MB} MB"
    else
      echo "Warning: Could not create /swapfile automatically. Continuing anyway."
    fi
  elif [[ "${RAM_MB}" -lt 2048 ]]; then
    echo "Warning: Less than 2 GB RAM detected and /swapfile already exists without being active."
  fi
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

load_env_safe .env

HAS_SSL=false
if has_ssl_certs; then
  HAS_SSL=true
  echo "TLS certificate found at ${FULLCHAIN}"
  if [[ ! -f "${NGINX_CONF}" ]] || ! grep -q "ssl_certificate" "${NGINX_CONF}"; then
    echo "Writing HTTPS nginx configuration for ${DOMAIN}..."
    write_nginx_https_conf
  else
    echo "Preserving existing HTTPS nginx configuration at ${NGINX_CONF}."
  fi
else
  echo "No TLS certificate found at ${FULLCHAIN}; preparing HTTP bootstrap config."
  if [[ ! -f "${NGINX_CONF}" ]] || grep -q "ssl_certificate" "${NGINX_CONF}"; then
    write_nginx_http_conf
  fi
fi

echo "Building and starting AAHORA stack..."
COMPOSE_DOCKER_CLI_BUILD=1 DOCKER_BUILDKIT=1 ${DOCKER} compose --env-file .env -f deploy/docker-compose.yml build --pull=false
${DOCKER} compose --env-file .env -f deploy/docker-compose.yml up -d --remove-orphans

if [[ "${HAS_SSL}" == true ]]; then
  echo "Force-recreating nginx to mount latest TLS certs and configuration..."
  ${DOCKER} compose --env-file .env -f deploy/docker-compose.yml up -d --force-recreate nginx
fi

echo "Validating nginx configuration..."
if ! ${DOCKER} compose --env-file .env -f deploy/docker-compose.yml exec -T nginx nginx -t; then
  echo "Error: nginx configuration test failed. Recent logs:"
  ${DOCKER} compose --env-file .env -f deploy/docker-compose.yml logs --tail=60 nginx
  exit 1
fi

echo "Waiting for AAHORA health endpoint..."
READY=false
for _ in $(seq 1 40); do
  if [[ "${HAS_SSL}" == true ]]; then
    if curl -fsS --resolve "${DOMAIN}:443:127.0.0.1" "https://${DOMAIN}/api/health" >/dev/null 2>&1; then
      READY=true
      break
    fi
  else
    if curl -fsS http://127.0.0.1/api/health >/dev/null 2>&1; then
      READY=true
      break
    fi
  fi
  sleep 2
done

if [[ "${READY}" != true ]]; then
  echo "Error: AAHORA did not pass health check within 80s. Check logs:"
  ${DOCKER} compose --env-file .env -f deploy/docker-compose.yml logs --tail=60 aahora nginx
  exit 1
fi

echo ""
echo "=== AAHORA Deployment Complete ==="
if [[ "${HAS_SSL}" == true ]]; then
  echo "Live URL: https://${DOMAIN}/"
else
  echo "Live URL: http://127.0.0.1/ (HTTP bootstrap — issue Let's Encrypt cert for ${DOMAIN} to enable HTTPS)"
fi
echo "Secrets & config saved in: ${ROOT_DIR}/.env"
if [[ "${CREATED_PASSCODE}" == true ]]; then
  echo "Note: An initial ADMIN_PASSCODE was generated in .env."
fi
echo ""
echo "To update from Git anytime:"
echo "  ./deploy/deploy.sh"
echo ""
echo "To customize ADMIN_EMAIL & ADMIN_PASSCODE anytime:"
echo "  nano .env"
echo "  ${DOCKER} compose --env-file .env -f deploy/docker-compose.yml up -d --force-recreate aahora"
