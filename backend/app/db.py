"""Read-only SQLite connection helpers and SQL authorizer guardrails."""
from __future__ import annotations

import sqlite3
import threading
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Iterator

from app.config import settings

voters_ready_event = threading.Event()
if Path(settings.voters_db_path).exists() or not settings.gcs_bucket:
    voters_ready_event.set()


def _readonly_authorizer(action: int, arg1: Any, arg2: Any, db_name: Any, trigger: Any) -> int:
    """Permit ONLY read-only SELECT queries; block writes, DDL, ATTACH, and PRAGMA changes."""
    allowed = {
        sqlite3.SQLITE_SELECT,
        sqlite3.SQLITE_READ,
        sqlite3.SQLITE_FUNCTION,
    }
    return sqlite3.SQLITE_OK if action in allowed else sqlite3.SQLITE_DENY


@contextmanager
def get_core_conn(strict_readonly: bool = False) -> Iterator[sqlite3.Connection]:
    p = Path(settings.core_db_path)
    if not p.exists():
        raise FileNotFoundError(f"electoral_core.db not found at {p}")
    conn = sqlite3.connect(f"file:{p}?mode=ro", uri=True, check_same_thread=False, timeout=10.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA query_only = ON;")
    if strict_readonly:
        conn.set_authorizer(_readonly_authorizer)
    try:
        yield conn
    finally:
        conn.close()


@contextmanager
def get_voters_conn(strict_readonly: bool = False) -> Iterator[sqlite3.Connection]:
    p = Path(settings.voters_db_path)
    if not p.exists():
        voters_ready_event.wait(timeout=120.0)
    if not p.exists():
        raise FileNotFoundError(f"voters.db not found at {p}")
    conn = sqlite3.connect(f"file:{p}?mode=ro", uri=True, check_same_thread=False, timeout=10.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA query_only = ON;")
    if strict_readonly:
        conn.set_authorizer(_readonly_authorizer)
    try:
        yield conn
    finally:
        conn.close()


@contextmanager
def get_agent_unified_conn() -> Iterator[sqlite3.Connection]:
    """
    Open electoral_core.db (main) with voters.db attached (schema `vdb`) in strict read-only mode
    so Arjun can execute cross-database analytical JOINs safely.
    """
    core_p = Path(settings.core_db_path)
    voters_p = Path(settings.voters_db_path)
    if not core_p.exists():
        raise FileNotFoundError(f"electoral_core.db not found at {core_p}")
    if not voters_p.exists() and settings.gcs_bucket:
        voters_ready_event.wait(timeout=120.0)

    conn = sqlite3.connect(f"file:{core_p}?mode=ro", uri=True, check_same_thread=False, timeout=10.0)
    conn.row_factory = sqlite3.Row
    if voters_p.exists():
        conn.execute("ATTACH DATABASE ? AS vdb;", (f"file:{voters_p}?mode=ro",))
    conn.execute("PRAGMA query_only = ON;")
    conn.set_authorizer(_readonly_authorizer)
    try:
        yield conn
    finally:
        conn.close()


def rows_to_dicts(rows: list[sqlite3.Row]) -> list[dict[str, Any]]:
    return [dict(r) for r in rows]
