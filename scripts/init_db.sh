#!/bin/bash
set -euo pipefail
echo "Running Alembic migrations..."
alembic upgrade head
echo "Seeding initial data..."
python -m app.db.init_db
echo "Database initialization complete."
