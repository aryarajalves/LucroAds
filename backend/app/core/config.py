import os
from functools import lru_cache
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_env: str = "development"
    app_timezone: str = "America/Sao_Paulo"
    cors_origins: str = "http://localhost:5242,http://127.0.0.1:5242"

    database_url: str = "sqlite:///./utmfy_local.db"

    jwt_secret_key: str = "dev_utmfy_secret_key_change_in_production_9f8e7d6c5b4a3210"
    jwt_expire_minutes: int = 1440

    initial_superadmin_name: str = "Super Admin"
    initial_superadmin_email: str = "admin@utmfy.local"
    initial_superadmin_password: str = "Admin@123456"

    meta_app_id: str = ""
    meta_app_secret: str = ""
    meta_access_token: str = ""
    meta_api_version: str = "v21.0"
    meta_ad_account_ids: str = ""
    meta_sync_interval_minutes: int = 15

    hotmart_hottok: str = ""
    zapjords_webhook_secret: str = ""

    b2_endpoint_url: str = ""
    b2_region: str = "us-west-004"
    b2_key_id: str = ""
    b2_application_key: str = ""
    b2_bucket_name: str = ""
    b2_backup_prefix: str = "utmfy/backups/"
    backup_local_dir: str = "/app/backups_local"

    openai_api_key: str = ""

    model_config = SettingsConfigDict(
        env_file=os.getenv("ENV_FILE", ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def meta_ad_account_id_list(self) -> List[str]:
        return [a.strip() for a in self.meta_ad_account_ids.split(",") if a.strip()]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()
