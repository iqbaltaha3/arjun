"""FastAPI Application Entrypoint for Arjun Booth Agent."""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.routers import agent, elections, overview, voters

logger = logging.getLogger("arjun.api")


def _ensure_gcs_databases() -> None:
    """On Cloud Run (if ARJUN_GCS_BUCKET is set & DB not volume-mounted), download SQLite DBs once."""
    if not settings.gcs_bucket:
        return
    from google.cloud import storage

    client = storage.Client(project=settings.gcp_project_id)
    bucket = client.bucket(settings.gcs_bucket)
    for local_str, blob_name in (
        (settings.core_db_path, "electoral_core.db"),
        (settings.voters_db_path, "voters.db"),
    ):
        lp = Path(local_str)
        if not lp.exists():
            lp.parent.mkdir(parents=True, exist_ok=True)
            blob = bucket.blob(blob_name)
            if blob.exists():
                logger.info("Downloading %s from gs://%s/%s...", lp.name, settings.gcs_bucket, blob_name)
                blob.download_to_filename(str(lp))


@asynccontextmanager
async def lifespan(_app: FastAPI):
    _ensure_gcs_databases()
    yield


app = FastAPI(title=settings.app_title, version="1.0.0", lifespan=lifespan)

origins = [o.strip() for o in settings.cors_origins.split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins or ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(overview.router)
app.include_router(elections.router)
app.include_router(voters.router)
app.include_router(agent.router)


@app.get("/health")
def health() -> dict[str, object]:
    return {
        "status": "ok",
        "core_db_exists": Path(settings.core_db_path).exists(),
        "voters_db_exists": Path(settings.voters_db_path).exists(),
    }
