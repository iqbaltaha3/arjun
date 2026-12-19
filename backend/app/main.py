"""FastAPI Application Entrypoint for Arjun Booth Agent."""
from __future__ import annotations

import logging
import threading
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import settings
from app.db import voters_ready_event
from app.routers import agent, elections, maps, overview, voters

logger = logging.getLogger("arjun.api")


def _download_blob_atomic(bucket: Any, blob_name: str, local_path: Path) -> None:
    if local_path.exists():
        return
    local_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = local_path.with_suffix(local_path.suffix + ".part")
    blob = bucket.blob(blob_name)
    if blob.exists():
        logger.info("Downloading %s from gs://%s/%s...", local_path.name, settings.gcs_bucket, blob_name)
        blob.download_to_filename(str(tmp_path))
        tmp_path.replace(local_path)
        logger.info("Ready: %s (%d bytes)", local_path.name, local_path.stat().st_size)


def _ensure_gcs_databases() -> None:
    """Download core DB synchronously (<2s) and voters DB asynchronously so Cloud Run binds $PORT immediately."""
    if not settings.gcs_bucket:
        voters_ready_event.set()
        return
    from google.cloud import storage

    client = storage.Client(project=settings.gcp_project_id)
    bucket = client.bucket(settings.gcs_bucket)
    _download_blob_atomic(bucket, "electoral_core.db", Path(settings.core_db_path))

    voters_path = Path(settings.voters_db_path)
    if voters_path.exists():
        voters_ready_event.set()
        return

    def _bg_voters() -> None:
        try:
            _download_blob_atomic(bucket, "voters.db", voters_path)
        finally:
            voters_ready_event.set()

    threading.Thread(target=_bg_voters, daemon=True).start()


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
app.include_router(maps.router)
app.include_router(agent.router)


@app.get("/health")
def health() -> dict[str, object]:
    return {
        "status": "ok",
        "core_db_exists": Path(settings.core_db_path).exists(),
        "voters_db_exists": Path(settings.voters_db_path).exists(),
    }
