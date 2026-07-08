"""
Dialect-portable column types.

PostgreSQL keeps the exact types the Alembic migrations created (JSONB,
ARRAY); every other dialect — SQLite carries the test suite — falls back
to the generic JSON type, which stores dicts and lists alike.
"""
from __future__ import annotations

from sqlalchemy import JSON, String
from sqlalchemy.dialects.postgresql import ARRAY, JSONB

PortableJSONB = JSON().with_variant(JSONB(), "postgresql")
PortableStringArray = JSON().with_variant(ARRAY(String()), "postgresql")
