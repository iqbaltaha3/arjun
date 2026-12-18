"""LangGraph Autonomous SQL + Web Agent for Arjun Booth Agent (clean UX, zero debug leaks)."""
from __future__ import annotations

import operator
from typing import Annotated, Any, Callable, TypedDict

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage
from langchain_google_genai import ChatGoogleGenerativeAI
from langgraph.checkpoint.memory import MemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.prebuilt import ToolNode

from app.agent.sql_tool import (
    SCHEMA_SUMMARY,
    AgentScratchpad,
    apply_dashboard_view,
    create_chart,
    reset_scratchpad,
    run_sql_query,
    set_scratchpad,
)
from app.agent.web_tool import read_webpage, search_web
from app.config import settings

AGENT_TOOLS = [run_sql_query, create_chart, apply_dashboard_view, search_web, read_webpage]
_CHECKPOINTER = MemorySaver()

SYSTEM_PROMPT = f"""You are **Arjun**, an expert political & electoral data strategist helping campaign teams understand Uttar Pradesh Assembly Constituencies.

{SCHEMA_SUMMARY}

INSTRUCTIONS:
1. Answer any question autonomously by writing clean SQLite SELECT queries with `run_sql_query`, searching the internet with `search_web` when external news/candidate context is needed, and generating visual charts via `create_chart`.
2. For booth/constituency/Form 20 questions, query `main` tables (`constituencies`, `booths`, `form20_elections`, `form20_booths`, `form20_candidates`, `booth_sections`). Remember `form20_booths` joins cleanly to `booths` on `(ac_no, part_no)`.
3. For individual voter or family questions, query `vdb.voters` — always filter by `ac_no`, `epic_id`, or `vdb.voters_fts` (`JOIN vdb.voters v ON v.id = vdb.voters_fts.rowid WHERE vdb.voters_fts MATCH '...'`).
4. If a SQL query errors, fix it silently and retry — never expose internal tool names, SQL syntax, or internal plans to the user.
5. Present clear, executive-ready answers using plain language, bold takeaways, exact counts + percentages, and cited web links (when internet tools were used). Never fabricate numbers or URLs.
6. Whenever the user asks for charts, comparisons, or trends, call `create_chart` alongside your written answer. Ensure your final response covers every part of the user's request completely.
"""

FRIENDLY_STATUS: dict[str, str] = {
    "run_sql_query": "Querying electoral & booth database...",
    "create_chart": "Preparing visual chart...",
    "apply_dashboard_view": "Preparing dashboard shortcut...",
    "search_web": "Checking live public sources...",
    "read_webpage": "Reading article details...",
}


class AgentState(TypedDict):
    messages: Annotated[list[BaseMessage], operator.add]
    scope_context: str
    step_count: int
    max_steps: int


def _extract_text(content: Any) -> str:
    if isinstance(content, str):
        return content.strip()
    if isinstance(content, list):
        parts = []
        for blk in content:
            if isinstance(blk, str):
                parts.append(blk)
            elif isinstance(blk, dict) and blk.get("type") == "text":
                parts.append(str(blk.get("text", "")))
        return "\n".join(p for p in parts if p).strip()
    return str(content or "").strip()


def _build_llm(model_name: str) -> ChatGoogleGenerativeAI:
    return ChatGoogleGenerativeAI(
        model=model_name,
        vertexai=True,
        project=settings.gcp_project_id,
        location=settings.gcp_location,
        temperature=0.1,
    )


def run_arjun_query(
    query: str,
    thread_id: str,
    scope_context: str = "All 23 Constituencies",
    model_name: str | None = None,
    on_status: Callable[[str], None] | None = None,
) -> dict[str, Any]:
    """Run Arjun autonomously over SQLite + Web and return clean UI-ready payload."""
    pad = AgentScratchpad()
    tok = set_scratchpad(pad)

    def _emit(text: str) -> None:
        if on_status:
            on_status(text)

    try:
        chosen_model = model_name or settings.gemini_model
        llm = _build_llm(chosen_model)
        llm_tools = llm.bind_tools(AGENT_TOOLS)
        tool_node = ToolNode(AGENT_TOOLS, handle_tool_errors=True)

        def reasoner(state: AgentState) -> dict:
            step = state.get("step_count", 0) + 1
            if step > state.get("max_steps", settings.max_agent_steps):
                _emit("Finalizing summary...")
                final = llm.invoke(
                    [
                        SystemMessage(content=SYSTEM_PROMPT),
                        *state["messages"],
                        HumanMessage(content="Summarize all findings clearly right now using the collected data."),
                    ]
                )
                return {"messages": [final], "step_count": step}

            if step == 1:
                _emit("Understanding your question...")
            sys_msg = SystemMessage(content=f"{SYSTEM_PROMPT}\n\nACTIVE USER FILTER CONTEXT: {state.get('scope_context', 'All Constituencies')}")
            resp = llm_tools.invoke([sys_msg, *state["messages"]])

            if not getattr(resp, "tool_calls", None) and step > 1 and len(_extract_text(resp.content)) < 220:
                _emit("Writing complete report...")
                resp = llm.invoke(
                    [
                        sys_msg,
                        *state["messages"],
                        resp,
                        HumanMessage(
                            content="Provide a complete, executive-ready answer covering every part of the user's request with exact numbers and cited web URLs."
                        ),
                    ]
                )
            return {"messages": [resp], "step_count": step}

        def tools_runner(state: AgentState) -> dict:
            last = state["messages"][-1]
            if isinstance(last, AIMessage) and last.tool_calls:
                seen_msg = set()
                for tc in last.tool_calls:
                    msg = FRIENDLY_STATUS.get(tc["name"], "Analyzing data...")
                    if msg not in seen_msg:
                        seen_msg.add(msg)
                        _emit(msg)
            return tool_node.invoke(state)

        def should_continue(state: AgentState) -> str:
            last = state["messages"][-1]
            if isinstance(last, AIMessage) and getattr(last, "tool_calls", None):
                if state.get("step_count", 0) <= state.get("max_steps", settings.max_agent_steps):
                    return "tools"
            return END

        g = StateGraph(AgentState)
        g.add_node("reasoner", reasoner)
        g.add_node("tools", tools_runner)
        g.add_edge(START, "reasoner")
        g.add_conditional_edges("reasoner", should_continue, {"tools": "tools", END: END})
        g.add_edge("tools", "reasoner")

        app = g.compile(checkpointer=_CHECKPOINTER)
        res = app.invoke(
            {
                "messages": [HumanMessage(content=query)],
                "scope_context": scope_context,
                "step_count": 0,
                "max_steps": settings.max_agent_steps,
            },
            config={"configurable": {"thread_id": thread_id}},
        )
        answer = _extract_text(res["messages"][-1].content)

        # Deduplicate web citations
        seen_urls: set[str] = set()
        sources = []
        for s in pad.sources:
            u = s.get("url", "")
            if u and u not in seen_urls:
                seen_urls.add(u)
                sources.append(s)

        return {
            "answer": answer,
            "tables": pad.tables,
            "charts": pad.charts,
            "exports": pad.exports,
            "sources": sources,
            "filters": pad.filters,
        }
    finally:
        reset_scratchpad(tok)
