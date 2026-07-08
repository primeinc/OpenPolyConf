#!/bin/bash
# Manual backup trigger
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(dirname "$SCRIPT_DIR")"

if [ ! -f "$ROOT_DIR/.env" ]; then
    echo "ERROR: .env not found"
    exit 1
fi

set -a; source "$ROOT_DIR/.env"; set +a

# Container engine — docker when available, podman otherwise (override with CONTAINER_ENGINE)
if [ -z "${CONTAINER_ENGINE:-}" ]; then
    if command -v docker >/dev/null 2>&1; then
        CONTAINER_ENGINE=docker
    else
        CONTAINER_ENGINE=podman
    fi
fi

echo "Starting backup at $(date)..."
cd "$ROOT_DIR"

TOKEN=$($CONTAINER_ENGINE compose exec -T backend python -c "
from app.core.security import create_access_token, generate_jti
print(create_access_token({'sub':'system','role':'GlobalAdmin','tenant_id':None,'jti':generate_jti()}))
" 2>/dev/null)

RESPONSE=$(curl -sf -X POST "http://localhost:8000/api/v1/backups" \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    -d '{"backup_type":"full"}')

JOB_ID=$(echo "$RESPONSE" | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")
echo "Backup job: $JOB_ID"

for i in $(seq 1 60); do
    sleep 5
    RESULT=$(curl -sf "http://localhost:8000/api/v1/backups/$JOB_ID" \
        -H "Authorization: Bearer $TOKEN")
    STATUS=$(echo "$RESULT" | python3 -c "import sys,json; print(json.load(sys.stdin)['status'])")
    if [ "$STATUS" = "completed" ]; then
        ARCHIVE=$(echo "$RESULT" | python3 -c "import sys,json; print(json.load(sys.stdin).get('archive_path',''))")
        echo "Backup completed: $ARCHIVE"
        exit 0
    elif [ "$STATUS" = "failed" ]; then
        echo "ERROR: Backup failed"
        exit 1
    fi
    echo "Waiting... ($i/60)"
done

echo "ERROR: Backup timed out"
exit 1
