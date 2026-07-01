"""Apify provider — runs a LinkedIn jobs actor and normalizes its dataset items.

Uses the async Apify client so the actor run (which can take tens of seconds) never
blocks the worker event loop. The actor returns rich job objects (incl. full
descriptions), which makes the downstream LLM extraction/scoring far more accurate
than search snippets. Output field names vary, so we probe common aliases and keep
the full item in `raw`.
"""
from __future__ import annotations

import logging

from ..config import settings
from ..llm.schemas import SearchParams
from .base import JobProvider, RawListing

log = logging.getLogger(__name__)


def _first(item: dict, *keys):
    for k in keys:
        v = item.get(k)
        if v:
            return v
    return None


class ApifyProvider(JobProvider):
    name = "apify"

    def _build_input(self, params: SearchParams, limit: int) -> dict:
        # The actor rejects null-typed optional fields (e.g. `cities must be array`),
        # so send only the fields we set and let the actor default the rest.
        #   job_post_time: custom seconds prefixed with 'r' (r86400 = last 24h).
        #   jobs_entries : actor minimum is 10.
        raw = {
            "job_title": params.role,
            "location": params.location or settings.apify_default_location,  # "Worldwide"
            "jobs_entries": max(limit, 10),
            "easy_apply": False,
            "job_post_time": f"r{settings.apify_job_post_time * 3600}",
        }
        if params.remote:
            raw["work_arrangement"] = "Remote"
        return {k: v for k, v in raw.items() if v is not None}

    async def search(self, params: SearchParams, limit: int) -> list[RawListing]:
        if not settings.apify_api_key:
            log.warning("apify: no API token configured; skipping")
            return []

        from apify_client import ApifyClientAsync

        client = ApifyClientAsync(settings.apify_api_key)
        run = await client.actor(settings.apify_actor_id).call(
            run_input=self._build_input(params, limit)
        )
        dataset_id = (run or {}).get("defaultDatasetId")
        if not dataset_id:
            log.warning("apify: run returned no dataset")
            return []

        listings: list[RawListing] = []
        async for item in client.dataset(dataset_id).iterate_items():
            desc = _first(item, "description", "descriptionText", "description_text",
                          "job_description", "text", "snippet")
            listings.append(
                RawListing(
                    title=_first(item, "title", "job_title", "jobTitle", "position") or "Untitled role",
                    company=_first(item, "company", "companyName", "company_name", "organization"),
                    location=_first(item, "location", "job_location", "city"),
                    url=_first(item, "url", "jobUrl", "job_url", "link", "applyUrl", "applicationUrl"),
                    snippet=desc[:2000] if isinstance(desc, str) else None,
                    source=self.name,
                    external_id=str(_first(item, "id", "jobId", "job_id", "jobPostingId") or ""),
                    raw=item,
                )
            )
            if len(listings) >= limit:
                break
        log.info("apify: %s jobs for '%s'", len(listings), params.role)
        return listings
