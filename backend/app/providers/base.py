"""Provider contract. Add a new job source by subclassing JobProvider and
registering it — nothing else in the pipeline changes. This is the main seam
for 'scalable feature addition'.
"""
from __future__ import annotations

from abc import ABC, abstractmethod

from pydantic import BaseModel

from ..llm.schemas import SearchParams


class RawListing(BaseModel):
    """Normalized listing every provider must return. LLM extraction enriches it."""

    title: str
    company: str | None = None
    location: str | None = None
    url: str | None = None
    snippet: str | None = None
    source: str
    external_id: str | None = None
    raw: dict = {}


class JobProvider(ABC):
    name: str

    @abstractmethod
    async def search(self, params: SearchParams, limit: int) -> list[RawListing]:
        """Return up to `limit` raw listings for the given search params."""
        raise NotImplementedError
