"""Live Internet Search & Webpage Extraction tools for Arjun Booth Agent."""
from __future__ import annotations

import json
import re
import httpx
from bs4 import BeautifulSoup
from ddgs import DDGS
from langchain_core.tools import tool

from app.agent.sql_tool import _pad


@tool
def search_web(query: str, max_results: int = 5) -> str:
    """Search the live internet for candidates, election news, MLAs/MPs, local issues, or landmarks."""
    pad = _pad()
    results = []
    with DDGS() as ddgs:
        for r in ddgs.text(query, max_results=min(max(max_results, 1), 8)):
            item = {
                "title": r.get("title", ""),
                "url": r.get("href", ""),
                "snippet": r.get("body", ""),
            }
            results.append(item)
            if item["url"]:
                pad.sources.append({"title": item["title"], "url": item["url"]})
    return json.dumps({"query": query, "results": results}, ensure_ascii=False)


@tool
def read_webpage(url: str, max_chars: int = 4000) -> str:
    """Fetch and read text from a public webpage URL returned by search_web."""
    pad = _pad()
    with httpx.Client(timeout=12.0, follow_redirects=True, headers={"User-Agent": "Mozilla/5.0"}) as client:
        resp = client.get(url)
        resp.raise_for_status()
        soup = BeautifulSoup(resp.text, "lxml")
        for tag in soup(["script", "style", "noscript", "header", "footer", "nav"]):
            tag.decompose()
        text = re.sub(r"\s+", " ", soup.get_text(" ")).strip()
        title = soup.title.string.strip() if soup.title and soup.title.string else url
        pad.sources.append({"title": title, "url": url})
        return json.dumps({"url": url, "title": title, "excerpt": text[:max_chars]}, ensure_ascii=False)
