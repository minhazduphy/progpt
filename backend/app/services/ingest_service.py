"""Apify ingestion — the ONLY place Apify is called.

Runs the actor once for a query, and upserts each scraped job into `scraped_jobs`
(by external_id). Triggered manually now via POST /ingest; a scheduled worker will
call it periodically later. User searches never touch Apify — they read this table.
"""
from __future__ import annotations

import logging

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import settings
from ..llm.schemas import SearchParams
from ..models import ScrapedJob
from ..providers.apify import ApifyProvider

log = logging.getLogger(__name__)

# Actor output field -> our column (raw item also stored wholesale in `raw`).
_FIELDS = (
    "job_url", "apply_url", "company_url", "company_logo_url", "location",
    "time_posted", "num_applicants", "salary_range", "job_description",
    "job_description_raw_html", "job_function", "seniority_level", "employment_type",
)


async def ingest_jobs(
    session: AsyncSession, query: str, location: str | None = None, limit: int | None = None
) -> dict:
    limit = limit or settings.max_results_per_search
    provider = ApifyProvider()
    params = SearchParams(role=query, location=location or settings.apify_default_location)
    listings = await provider.search(params, limit)

    saved, updated = 0, 0
    for listing in listings:
        item = listing.raw or {}
        external_id = str(item.get("job_id") or listing.external_id or listing.url or "").strip()
        if not external_id:
            continue

        data = {
            "source": "apify",
            "external_id": external_id,
            "query": query,
            "title": item.get("job_title") or listing.title,
            "company_name": item.get("company_name") or listing.company,
            "industries": item.get("industries") or [],
            "easy_apply": bool(item.get("easy_apply")),
            "raw": item,
        }
        for f in _FIELDS:
            v = item.get(f)
            data[f] = str(v) if f == "num_applicants" and v is not None else v
        if not data.get("job_url"):
            data["job_url"] = listing.url

        existing = await session.scalar(
            select(ScrapedJob).where(ScrapedJob.external_id == external_id)
        )
        if existing is not None:
            for k, v in data.items():
                setattr(existing, k, v)
            updated += 1
        else:
            session.add(ScrapedJob(**data))
            saved += 1

    await session.commit()
    result = {"query": query, "fetched": len(listings), "saved": saved, "updated": updated}
    log.info("ingest: %s", result)
    return result
