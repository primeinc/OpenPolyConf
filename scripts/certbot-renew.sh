#!/bin/bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(dirname "$SCRIPT_DIR")"

set -a; source "$ROOT_DIR/.env"; set +a

# Container engine — docker when available, podman otherwise (override with CONTAINER_ENGINE)
if [ -z "${CONTAINER_ENGINE:-}" ]; then
    if command -v docker >/dev/null 2>&1; then
        CONTAINER_ENGINE=docker
    else
        CONTAINER_ENGINE=podman
    fi
fi

echo "Renewing certificate for $DOMAIN at $(date)..."

$CONTAINER_ENGINE run --rm \
    -v "$ROOT_DIR/nginx/ssl:/etc/letsencrypt" \
    -v "$ROOT_DIR/data/certbot/www:/var/www/certbot" \
    certbot/certbot renew \
    --webroot --webroot-path=/var/www/certbot \
    --non-interactive --agree-tos --quiet

cd "$ROOT_DIR"
$CONTAINER_ENGINE compose exec nginx nginx -s reload
echo "Certificate renewal complete at $(date)."
