from __future__ import annotations

from functools import lru_cache
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # Database
    database_url: str

    # Auth / JWT
    secret_key: str
    access_token_expire_minutes: int = 60
    refresh_token_expire_days: int = 7

    # Encryption
    fernet_key: str

    # Storage paths
    firmware_dir: str = "/app/data/firmware"
    backup_dir: str = "/app/data/backups"

    # GenieACS
    genieacs_nbi_url: str = "http://genieacs-nbi:7557"
    genieacs_fs_url: str = "http://genieacs-fs:7567"
    genieacs_cwmp_url: str = "http://localhost:7548"
    genieacs_username: str = "admin"
    genieacs_password: str = "changeme_acs"

    # NGINX / TLS
    domain: str = "localhost"

    # Application
    environment: str = "production"
    log_level: str = "info"
    allowed_origins: List[str] = ["http://localhost:5173"]

    # Rate limiting
    rate_limit_default: str = "100/minute"
    rate_limit_provision: str = "1000/minute"
    rate_limit_auth: str = "10/minute"

    # Business rules
    max_revisions_per_phone: int = 50

    # Seed / bootstrap
    initial_admin_email: str = "admin@example.com"
    initial_admin_password: str = "changeme_admin"

    model_config = SettingsConfigDict(env_file=".env", case_sensitive=False)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()


settings: Settings = get_settings()
