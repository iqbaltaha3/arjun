"""Application configuration for Arjun Booth Agent FastAPI backend."""
from __future__ import annotations

import os
from pathlib import Path
from pydantic_settings import BaseSettings

PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent


class Settings(BaseSettings):
    app_title: str = "Arjun Booth Agent API"
    core_db_path: str = str(PROJECT_ROOT / "data" / "electoral_core.db")
    voters_db_path: str = str(PROJECT_ROOT / "data" / "voters.db")
    gcs_bucket: str = ""
    gcp_project_id: str = os.getenv("GCP_PROJECT_ID", "my-booth-agent")
    gcp_location: str = os.getenv("GCP_LOCATION", "us-central1")
    gemini_model: str = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
    gemini_pro_model: str = os.getenv("GEMINI_PRO_MODEL", "gemini-2.5-pro")
    max_agent_steps: int = 10
    cors_origins: str = "*"

    class Config:
        env_prefix = "ARJUN_"


settings = Settings()
