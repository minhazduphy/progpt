"""BrightData provider — placeholder implementing the JobProvider contract.

Wired for extension: BrightData's residential proxies / dataset API can scrape
job boards (LinkedIn, Indeed) at scale. Left as a no-op until its collector is
configured, so enabling it is a one-line config change, not a code change.
"""
from __future__ import annotations

from ..config import settings
from ..llm.schemas import SearchParams
from .base import JobProvider, RawListing


class BrightDataProvider(JobProvider):
    name = "brightdata"

    async def search(self, params: SearchParams, limit: int) -> list[RawListing]:
        if not settings.brightdata_api_key:
            return []
        # TODO: call BrightData collector/dataset API and normalize results.
        return []
