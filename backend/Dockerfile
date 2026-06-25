# =============================================================================
# OpenPolyConf Backend — Multi-stage Dockerfile
# =============================================================================

# ---------------------------------------------------------------------------
# Base stage — installs all Python deps from pyproject.toml
# ---------------------------------------------------------------------------
FROM python:3.12-slim AS base

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
        curl \
        libpq-dev \
        gcc \
    && rm -rf /var/lib/apt/lists/*

# Copy only the manifest so pip can resolve deps without the source tree.
# We create a minimal stub so setuptools can build the package metadata.
COPY pyproject.toml .
RUN mkdir -p app && touch app/__init__.py && \
    pip install ".[dev]"

# ---------------------------------------------------------------------------
# Development stage (used by docker-compose.override.yml)
# The backend source is bind-mounted at /app at runtime; uvicorn adds /app to
# sys.path so the real app/ package shadows the installed stub automatically.
# ---------------------------------------------------------------------------
FROM base AS development

COPY . .
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--reload"]

# ---------------------------------------------------------------------------
# Production stage
# ---------------------------------------------------------------------------
FROM base AS production

COPY . .

RUN mkdir -p /app/data/firmware /app/data/backups

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", \
     "--workers", "4", "--proxy-headers", "--forwarded-allow-ips", "*"]
