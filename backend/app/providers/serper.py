"""Serper.dev provider — Google Search results for job listings.

This is the reference implementation of a JobProvider. It performs a Google job
search and normalizes organic results into RawListing objects; the LLM extraction
step downstream fills in company/skills/etc. from each snippet.
"""
from __future__ import annotations

import httpx

from ..config import settings
from ..llm.schemas import SearchParams
from .base import JobProvider, RawListing

SERPER_URL = "https://google.serper.dev/search"


class SerperProvider(JobProvider):
    name = "serper"

    def _build_query(self, params: SearchParams) -> str:
        parts = [params.role or "", "jobs"]
        if params.seniority:
            parts.insert(0, params.seniority)
        if params.remote:
            parts.append("remote")
        if params.location:
            parts.append(params.location)
        return " ".join(p for p in parts if p).strip()

    async def search(self, params: SearchParams, limit: int) -> list[RawListing]:
        if not settings.serper_api_key:
            return []

        payload = {"q": self._build_query(params), "num": min(limit, 20)}
        headers = {"X-API-KEY": settings.serper_api_key, "Content-Type": "application/json"}

        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.post(SERPER_URL, json=payload, headers=headers)
            resp.raise_for_status()
            data = resp.json()

        listings: list[RawListing] = []
        for item in data.get("organic", [])[:limit]:
            listings.append(
                RawListing(
                    title=item.get("title", "Untitled role"),
                    url=item.get("link"),
                    snippet=item.get("snippet"),
                    source=self.name,
                    external_id=item.get("link"),
                    raw=item,
                )
            )
        return listings
