# =============================================================================
# OpenPolyConf Makefile
# =============================================================================

.PHONY: help install up dev down build logs migrate seed init-genieacs init backup restore \
        shell-backend shell-postgres test certbot clean erase setup _require-env

# Container engine — docker when available, podman otherwise.
# Override explicitly: make CONTAINER_ENGINE=podman <target>
# `podman compose` delegates to an external compose provider
# (docker-compose or podman-compose); see podman-compose(1).
CONTAINER_ENGINE ?= $(if $(shell command -v docker),docker,podman)
COMPOSE        = $(CONTAINER_ENGINE) compose -f docker-compose.yml
COMPOSE_DEV    = $(CONTAINER_ENGINE) compose
BACKEND_SVC    = backend
BACKUP_DIR     = ./data/backups
ENV_FILE       = .env

# Default target
help:
	@echo ""
	@echo "OpenPolyConf — Available targets:"
	@echo ""
	@echo "  First-time install:"
	@echo "    make install        Full install: setup + build + start + migrate + seed"
	@echo ""
	@echo "  Individual steps:"
	@echo "    make setup          Interactive setup — generates .env with APP_HOST + all secrets"
	@echo "    make build          Build all Docker images (no cache)"
	@echo "    make up             Start all services in production mode"
	@echo "    make dev            Start all services in dev mode (hot-reload, debug ports)"
	@echo "    make down           Stop all services"
	@echo "    make migrate        Run Alembic migrations (alembic upgrade head)"
	@echo "    make seed           Seed the database (create GlobalAdmin user)"
	@echo "    make init-genieacs  Re-seed GenieACS provisions + JWT secret (after data wipe)"
	@echo "    make init           migrate + seed + init-genieacs (re-run without rebuilding)"
	@echo ""
	@echo "  Operations:"
	@echo "    make logs           Tail all service logs"
	@echo "    make logs SVC=name  Tail logs for a specific service"
	@echo "    make backup         Trigger a full backup"
	@echo "    make restore FILE=  Restore from a backup archive"
	@echo "    make test           Run the backend test suite"
	@echo "    make certbot        Obtain/renew Let's Encrypt certificates"
	@echo ""
	@echo "  Shells:"
	@echo "    make shell-backend  Open bash in the backend container"
	@echo "    make shell-postgres Open psql in the postgres container"
	@echo ""
	@echo "  Maintenance:"
	@echo "    make clean          Remove stopped containers and dangling images"
	@echo "    make erase          Full reset — delete all data, .env, images, and SSL certs"
	@echo ""

# ---------------------------------------------------------------------------
# Setup
# ---------------------------------------------------------------------------

setup:
	@bash scripts/setup.sh

_require-env:
	@if [ ! -f "$(ENV_FILE)" ]; then \
		echo "No .env file found — running setup first..."; \
		echo ""; \
		bash scripts/setup.sh; \
	fi

# ---------------------------------------------------------------------------
# First-time install (single command)
# ---------------------------------------------------------------------------

install:
	@if [ ! -f "$(ENV_FILE)" ]; then bash scripts/setup.sh; fi
	@echo ""
	@echo "==> Building images..."
	@$(COMPOSE) build
	@echo ""
	@echo "==> Starting services..."
	@mkdir -p data/postgres data/mongo data/firmware data/backups data/genieacs/logs data/certbot/www
	@$(COMPOSE) up -d
	@echo ""
	@echo "==> Waiting for database..."
	@until $(COMPOSE) exec -T $(BACKEND_SVC) alembic upgrade head 2>&1; do \
		echo "    not ready yet, retrying in 3s..."; sleep 3; \
	done
	@echo ""
	@echo "==> Seeding database..."
	@$(COMPOSE) exec -T $(BACKEND_SVC) python -m app.db.init_db
	@$(MAKE) --no-print-directory init-genieacs
	@echo ""
	@echo "==> Reloading nginx..."
	@$(COMPOSE) exec -T nginx nginx -s reload 2>/dev/null || true
	@echo ""
	@echo "================================================================"
	@echo "  OpenPolyConf is ready."
	@echo ""
	@APP=$$(grep ^APP_HOST $(ENV_FILE) | cut -d= -f2); \
	 echo "  App:        http://$$APP"; \
	 echo "  ACS CWMP:   http://$$APP/cwmp"; \
	 echo "  GenieACS:   http://$$APP/acs-ui/"; \
	 echo "  Login:      $$(grep ^INITIAL_ADMIN_EMAIL $(ENV_FILE) | cut -d= -f2)"
	@echo "================================================================"
	@echo ""

# ---------------------------------------------------------------------------
# Start / stop
# ---------------------------------------------------------------------------

build:
	$(COMPOSE) build --no-cache

up: _require-env
	@mkdir -p data/postgres data/mongo data/firmware data/backups data/genieacs/logs data/certbot/www
	$(COMPOSE) up -d

dev: _require-env
	@mkdir -p data/postgres data/mongo data/firmware data/backups data/genieacs/logs data/certbot/www
	$(COMPOSE_DEV) up -d

down:
	$(COMPOSE) down

# ---------------------------------------------------------------------------
# Initialisation (requires containers already running)
# ---------------------------------------------------------------------------

migrate:
	$(COMPOSE) exec $(BACKEND_SVC) alembic upgrade head

seed:
	$(COMPOSE) exec $(BACKEND_SVC) python -m app.db.init_db

init-genieacs:
	@echo "==> Waiting for GenieACS NBI..."
	@until $(COMPOSE) exec -T genieacs-nbi wget -qO- http://localhost:7557/devices?limit=1 > /dev/null 2>&1; do sleep 2; done
	@echo "==> Seeding GenieACS provisions + admin user..."
	@$(COMPOSE) exec -T backend python /tmp/seed_genieacs.py 2>/dev/null || \
		($(CONTAINER_ENGINE) cp scripts/seed_genieacs.py $$($(COMPOSE) ps -q backend):/tmp/seed_genieacs.py && \
		 $(COMPOSE) exec -T backend python /tmp/seed_genieacs.py)
	@$(COMPOSE) restart genieacs-cwmp
	@echo "==> Setting GenieACS UI JWT secret..."
	@JWT_SECRET=$$(grep UI_JWT_SECRET $(ENV_FILE) | cut -d= -f2); \
	$(COMPOSE) exec -T mongo mongosh genieacs --quiet --eval \
		"db.config.updateOne({_id:'ui.jwt-secret'},{'\$$set':{value:'$$JWT_SECRET'}},{upsert:true})"
	@$(COMPOSE) restart genieacs-ui
	@echo "==> GenieACS initialised."

init: migrate seed init-genieacs
	@echo "==> Reloading nginx to pick up final container IPs..."
	@$(COMPOSE) exec -T nginx nginx -s reload 2>/dev/null || true
	@echo ""
	@echo "OpenPolyConf is ready."
	@APP=$$(grep ^APP_HOST $(ENV_FILE) | cut -d= -f2); \
	 echo "  App:        http://$$APP"; \
	 echo "  ACS CWMP:   http://$$APP/cwmp"; \
	 echo "  GenieACS:   http://$$APP/acs-ui/"; \
	 echo "  Login:      $$(grep ^INITIAL_ADMIN_EMAIL $(ENV_FILE) | cut -d= -f2)"

# ---------------------------------------------------------------------------
# Operations
# ---------------------------------------------------------------------------

SVC ?=
logs:
ifdef SVC
	$(COMPOSE) logs -f --tail=200 $(SVC)
else
	$(COMPOSE) logs -f --tail=100
endif

backup:
	@echo "Triggering full backup..."
	@TOKEN=$$($(COMPOSE) exec -T $(BACKEND_SVC) python -c \
		"from app.core.security import create_access_token; \
		 from app.core.config import get_settings; \
		 s=get_settings(); \
		 print(create_access_token({'sub':'system','role':'GlobalAdmin','tenant_id':None}))") && \
	curl -s -X POST http://localhost:8000/api/v1/backups \
		-H "Authorization: Bearer $$TOKEN" \
		-H "Content-Type: application/json" \
		-d '{"backup_type":"full","destination":"local"}' | python3 -m json.tool

FILE ?=
restore:
ifndef FILE
	$(error FILE is required. Usage: make restore FILE=./data/backups/openpolyconf_2024-01-01.tar.gz)
endif
	@echo "Restoring from $(FILE)..."
	$(COMPOSE) exec $(BACKEND_SVC) python -m app.services.backup restore $(FILE)

test:
	$(COMPOSE) exec $(BACKEND_SVC) pytest -v --tb=short

certbot:
	@echo "Obtaining Let's Encrypt certificate for domain $$DOMAIN..."
	$(CONTAINER_ENGINE) run --rm \
		-v ./nginx/ssl:/etc/letsencrypt \
		-v ./data/certbot/www:/var/www/certbot \
		certbot/certbot certonly \
		--webroot --webroot-path=/var/www/certbot \
		--email $$(grep CERTBOT_EMAIL $(ENV_FILE) | cut -d= -f2) \
		--agree-tos --no-eff-email \
		-d $$(grep ^DOMAIN $(ENV_FILE) | cut -d= -f2)

# ---------------------------------------------------------------------------
# Shells
# ---------------------------------------------------------------------------

shell-backend:
	$(COMPOSE) exec $(BACKEND_SVC) bash

shell-postgres:
	$(COMPOSE) exec postgres psql -U $$(grep POSTGRES_USER $(ENV_FILE) | cut -d= -f2) \
		-d $$(grep POSTGRES_DB $(ENV_FILE) | cut -d= -f2)

# ---------------------------------------------------------------------------
# Maintenance
# ---------------------------------------------------------------------------

clean:
	$(COMPOSE) down --remove-orphans
	$(CONTAINER_ENGINE) image prune -f

erase:
	@echo ""
	@echo "  WARNING: This will permanently delete:"
	@echo "    - All running containers for this project"
	@echo "    - All built Docker images (backend, frontend)"
	@echo "    - All data in data/  (postgres, mongo, firmware, backups)"
	@echo "    - The .env file and all generated SSL certs"
	@echo ""
	@read -rp "  Type 'yes' to confirm: " confirm; \
	if [ "$$confirm" != "yes" ]; then echo "Aborted."; exit 0; fi; \
	echo ""; \
	echo "Stopping containers..."; \
	$(COMPOSE_DEV) down --remove-orphans 2>/dev/null || true; \
	echo "Removing project images..."; \
	$(CONTAINER_ENGINE) rmi openpolyconf-backend openpolyconf-frontend openpolyconf_frontend_dev 2>/dev/null || true; \
	echo "Removing data directories..."; \
	rm -rf data/; \
	echo "Removing .env..."; \
	rm -f .env; \
	echo "Removing generated SSL certs..."; \
	rm -rf nginx/ssl/live nginx/ssl/archive nginx/ssl/renewal; \
	echo ""; \
	echo "Done. Project is back to a clean state."; \
	echo "Run 'make install' to start fresh."
