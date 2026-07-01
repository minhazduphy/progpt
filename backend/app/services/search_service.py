"""Search orchestration service.

`create_search` records the request. `execute_search` (run by the worker) reads the
already-ingested `scraped_jobs` table, matches by full-text search, reuses existing
scored cards, and scores only NEW jobs — Apify is NEVER called here (that's the
scheduled ingestion's job). This keeps search fast and decoupled from scraping.
"""
from __future__ import annotations

import asyncio
import logging
import uuid
from datetime import datetime, timezone

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import settings
from ..llm.client import deepseek_structured
from ..llm.enrich import enrich_listing
from ..llm.prompts import PARSE_QUERY_SYSTEM
from ..llm.schemas import SearchParams
from ..models import Job, Profile, ScrapedJob, Search, SearchStatus
from ..schemas import SearchCreate

log = logging.getLogger(__name__)

# Full-text predicate over title + description; :q is bound to the parsed role.
_FTS = text(
    "to_tsvector('english', coalesce(title,'') || ' ' || coalesce(job_description,'')) "
    "@@ plainto_tsquery('english', :q)"
)


async def create_search(session: AsyncSession, user_id: uuid.UUID, payload: SearchCreate) -> Search:
    search = Search(
        user_id=user_id,
        query=payload.query,
        model=payload.model or settings.default_gpt_model,
        providers=payload.providers or settings.enabled_providers,
        status=SearchStatus.queued.value,
    )
    session.add(search)
    await session.commit()
    await session.refresh(search)
    return search


def _mono(company: str | None) -> str | None:
    company = (company or "").strip()
    return company[0].upper() if company else None


def _to_listing(s: ScrapedJob) -> dict:
    return {
        "title": s.title,
        "company": s.company_name,
        "location": s.location,
        "url": s.job_url,
        "snippet": s.job_description,
        "source": s.source or "apify",
        "external_id": s.external_id,
    }


async def _parse_query(query: str, model: str | None) -> dict:
    if not settings.deepseek_api_key:
        return {"role": query, "keywords": []}
    try:
        params = await deepseek_structured(SearchParams, PARSE_QUERY_SYSTEM, query)
        return params.model_dump()
    except Exception:  # noqa: BLE001
        return {"role": query, "keywords": []}


async def _match_scraped(session: AsyncSession, params: dict, limit: int) -> list[dict]:
    role = (params.get("role") or "").strip()
    rows: list[ScrapedJob] = []
    if role:
        stmt = (
            select(ScrapedJob)
            .where(_FTS.bindparams(q=role))
            .order_by(ScrapedJob.scraped_at.desc())
            .limit(limit)
        )
        rows = list(await session.scalars(stmt))
    if not rows:  # fall back to most-recent so a search never comes back empty
        rows = list(
            await session.scalars(
                select(ScrapedJob).order_by(ScrapedJob.scraped_at.desc()).limit(limit)
            )
        )
    return [_to_listing(r) for r in rows]


async def _score(listing: dict, profile: dict, model: str | None, sem: asyncio.Semaphore) -> dict:
    async with sem:
        return await enrich_listing(listing, profile, model)


async def execute_search(session: AsyncSession, search_id: str | uuid.UUID) -> None:
    sid = uuid.UUID(str(search_id))
    search = await session.get(Search, sid)
    if search is None:
        log.warning("execute_search: %s not found", sid)
        return

    search.status = SearchStatus.running.value
    await session.commit()

    try:
        profile = await session.scalar(select(Profile).where(Profile.user_id == search.user_id))
        profile_dict = {
            "headline": profile.headline if profile else None,
            "summary": profile.summary if profile else None,
            "skills": (profile.skills if profile else []) or [],
        }

        # Postgres FTS tokenizes/stems the raw query itself, so we skip the LLM
        # query-parse on the hot path — it added ~2-4s (a thinking model) for no
        # matching benefit. Parsing stays available for future structured filters.
        params = {"role": search.query}
        listings = await _match_scraped(session, params, settings.max_results_per_search)

        created, attached, to_score = 0, 0, []
        for listing in listings:
            url = listing.get("url")
            existing = (
                await session.scalar(
                    select(Job).where(Job.user_id == search.user_id, Job.url == url)
                )
                if url
                else None
            )
            if existing is not None:
                existing.search_id = search.id  # reuse the already-scored card — instant
                attached += 1
            else:
                to_score.append(listing)

        if to_score:
            sem = asyncio.Semaphore(settings.llm_max_concurrency)
            cards = await asyncio.gather(*(_score(l, profile_dict, search.model, sem) for l in to_score))
            for c in cards:
                session.add(
                    Job(
                        user_id=search.user_id,
                        search_id=search.id,
                        source=c.get("source") or "apify",
                        external_id=c.get("external_id"),
                        url=c.get("url"),
                        title=c.get("title") or "Untitled role",
                        company=c.get("company"),
                        mono=_mono(c.get("company")),
                        location=c.get("location"),
                        employment_type=c.get("employment_type"),
                        description=c.get("description") or c.get("summary"),
                        extracted=c.get("extracted") or {},
                        skills=c.get("skills") or [],
                        why=c.get("why"),
                        verdict=c.get("verdict"),
                        reasons=c.get("reasons") or [],
                        wants=c.get("wants") or [],
                        fit_score=c.get("fit_score"),
                        ats=c.get("ats"),
                    )
                )
                created += 1

        search.parsed = params or {}
        search.stats = {"matched": len(listings), "created": created, "attached": attached}
        search.status = SearchStatus.completed.value
        search.completed_at = datetime.now(timezone.utc)
        await session.commit()
        log.info("search %s: matched=%s created=%s attached=%s", sid, len(listings), created, attached)

    except Exception as exc:  # noqa: BLE001
        await session.rollback()
        search = await session.get(Search, sid)
        if search:
            search.status = SearchStatus.failed.value
            search.error = str(exc)[:2000]
            await session.commit()
        log.exception("search %s failed", sid)
