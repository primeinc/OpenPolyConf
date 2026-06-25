"""OpenPolyConf — FastAPI application entry point."""
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app.core.config import get_settings
from app.core.middleware import RequestIDMiddleware, SecurityHeadersMiddleware
from app.core.rate_limit import limiter
from app.api.v1.routers import (
    auth, tenants, users, phones, blf, speed_dials,
    templates, config, audit, backup, genieacs, provisioning,
    model_templates, firmware_packages,
)
from app.api.v1.routers.soft_keys import router as soft_keys_router

settings = get_settings()
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup
    import os
    os.makedirs(settings.firmware_dir, exist_ok=True)
    os.makedirs(settings.backup_dir, exist_ok=True)

    from app.db.init_db import init_db
    await init_db()

    # Start ACS sync scheduler (every 5 minutes)
    from apscheduler.schedulers.asyncio import AsyncIOScheduler
    from app.services.acs_sync import sync_acs_devices
    scheduler = AsyncIOScheduler()
    scheduler.add_job(
        sync_acs_devices,
        trigger="interval",
        minutes=5,
        id="acs_sync",
        replace_existing=True,
        max_instances=1,
    )
    scheduler.start()
    app.state.scheduler = scheduler

    logger.info("OpenPolyConf backend started (env=%s)", settings.environment)
    yield

    # Shutdown
    scheduler.shutdown(wait=False)
    from app.services.genieacs_client import get_genieacs_client
    await get_genieacs_client().close()
    logger.info("OpenPolyConf backend stopped")


app = FastAPI(
    title="OpenPolyConf",
    description="Multi-tenant Polycom VVX provisioning platform",
    version="1.0.0",
    docs_url="/api/docs" if settings.environment != "production" else None,
    redoc_url="/api/redoc" if settings.environment != "production" else None,
    lifespan=lifespan,
)

# --- State ---
app.state.limiter = limiter

# --- Middleware (outermost first) ---
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["*"])
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(RequestIDMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(GZipMiddleware, minimum_size=1000)

# --- Exception handlers ---
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# --- API v1 Routers ---
API_V1 = "/api/v1"
app.include_router(auth.router, prefix=f"{API_V1}/auth")
app.include_router(tenants.router, prefix=f"{API_V1}/tenants")
app.include_router(users.router, prefix=f"{API_V1}/users")
app.include_router(phones.router, prefix=f"{API_V1}/phones")
app.include_router(blf.router, prefix=f"{API_V1}")
app.include_router(speed_dials.router, prefix=f"{API_V1}")
app.include_router(templates.router, prefix=f"{API_V1}/templates")
app.include_router(firmware_packages.router, prefix=f"{API_V1}/firmware-packages")
app.include_router(config.router, prefix=f"{API_V1}")
app.include_router(audit.router, prefix=f"{API_V1}/audit")
app.include_router(backup.router, prefix=f"{API_V1}/backups")
app.include_router(genieacs.router, prefix=f"{API_V1}/acs")
app.include_router(model_templates.router, prefix=f"{API_V1}/model-templates")
app.include_router(soft_keys_router, prefix=f"{API_V1}")

# --- Provisioning routes (no /api prefix — phones hit these directly) ---
app.include_router(provisioning.router, prefix="/polycom")


@app.get("/health")
async def health():
    return {"status": "ok", "version": "1.0.0"}
