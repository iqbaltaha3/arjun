"""Arjun Booth Agent REST & SSE Streaming API endpoints."""
from __future__ import annotations

import asyncio
import json
import queue
import threading
import uuid
from typing import Any

from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from app.agent.graph import run_arjun_query
from app.config import settings

router = APIRouter(prefix="/api/agent", tags=["agent"])


class AgentChatRequest(BaseModel):
    query: str
    thread_id: str | None = None
    scope_context: str = "All 23 Constituencies"
    model_mode: str = "fast"  # 'fast' (gemini-2.5-flash) | 'deep' (gemini-2.5-pro)


@router.post("/chat")
def chat_sync(req: AgentChatRequest) -> dict[str, Any]:
    tid = req.thread_id or str(uuid.uuid4())
    model = settings.gemini_pro_model if req.model_mode == "deep" else settings.gemini_model
    result = run_arjun_query(
        query=req.query,
        thread_id=tid,
        scope_context=req.scope_context,
        model_name=model,
    )
    return {"thread_id": tid, **result}


@router.post("/stream")
async def chat_stream(req: AgentChatRequest) -> StreamingResponse:
    """Server-Sent Events endpoint streaming clean user-friendly status updates & final structured bundle."""
    tid = req.thread_id or str(uuid.uuid4())
    model = settings.gemini_pro_model if req.model_mode == "deep" else settings.gemini_model
    q: queue.Queue[tuple[str, Any]] = queue.Queue()

    def _worker() -> None:
        try:
            res = run_arjun_query(
                query=req.query,
                thread_id=tid,
                scope_context=req.scope_context,
                model_name=model,
                on_status=lambda msg: q.put(("status", {"message": msg})),
            )
            q.put(("result", {"thread_id": tid, **res}))
        except Exception as exc:
            q.put(("error", {"message": str(exc)}))
        finally:
            q.put(("done", {}))

    threading.Thread(target=_worker, daemon=True).start()

    async def _event_gen():
        while True:
            try:
                ev_type, payload = q.get_nowait()
            except queue.Empty:
                await asyncio.sleep(0.08)
                continue
            yield f"event: {ev_type}\ndata: {json.dumps(payload, ensure_ascii=False, default=str)}\n\n"
            if ev_type == "done":
                break

    return StreamingResponse(_event_gen(), media_type="text/event-stream")
