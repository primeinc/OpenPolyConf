#!/bin/bash
set -euo pipefail

ARCHIVE="${1:-}"
if [ -z "$ARCHIVE" ]; then
    echo "Usage: $0 <archive_path>"
    exit 1
fi
if [ ! -f "$ARCHIVE" ]; then
    echo "ERROR: Archive not found: $ARCHIVE"
    exit 1
fi

echo "WARNING: This will restore from: $ARCHIVE"
echo "This OVERWRITES existing data. Type 'yes' to confirm:"
read -r CONFIRM
if [ "$CONFIRM" != "yes" ]; then
    echo "Restore cancelled."
    exit 0
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(dirname "$SCRIPT_DIR")"

# Container engine — docker when available, podman otherwise (override with CONTAINER_ENGINE)
if [ -z "${CONTAINER_ENGINE:-}" ]; then
    if command -v docker >/dev/null 2>&1; then
        CONTAINER_ENGINE=docker
    else
        CONTAINER_ENGINE=podman
    fi
fi

cd "$ROOT_DIR"
$CONTAINER_ENGINE compose exec -T backend python -m app.services.backup restore "$ARCHIVE"
echo "Restore complete at $(date)."
