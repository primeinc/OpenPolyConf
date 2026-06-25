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

cd "$ROOT_DIR"
docker compose exec -T backend python -m app.services.backup restore "$ARCHIVE"
echo "Restore complete at $(date)."
