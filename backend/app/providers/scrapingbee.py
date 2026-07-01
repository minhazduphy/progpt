"""ScrapingBee provider — placeholder implementing the JobProvider contract.

ScrapingBee renders/scrapes individual job pages. Useful as an enrichment step
(fetch full JD text for a listing before extraction). No-op until configured.
"""
from __future__ import annotations

from ..config import settings
from ..llm.schemas import SearchParams
from .base import JobProvider, RawListing


class ScrapingBeeProvider(JobProvider):
    name = "scrapingbee"

    async def search(self, params: SearchParams, limit: int) -> list[RawListing]:
        if not settings.scraping_bee_api_key:
            return []
        # TODO: use ScrapingBee to fetch/parse job pages.
        return []
