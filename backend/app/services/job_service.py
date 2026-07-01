"""Paste-a-JD: turn a raw pasted job description into a saved, fit-scored card.

Synchronous (two LLM calls, ~5-10s) because it's a single item and the user is
waiting on it — no need for the queue. Reuses the same enrichment as search.
"""
from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..llm.enrich import enrich_listing
from ..models import Job, JobSource, Profile


def _mono(company: str | None) -> str | None:
    company = (company or "").strip()
    return company[0].upper() if company else None


async def _profile_dict(session: AsyncSession, user_id: uuid.UUID) -> dict:
    profile = await session.scalar(select(Profile).where(Profile.user_id == user_id))
    return {
        "headline": profile.headline if profile else None,
        "summary": profile.summary if profile else None,
        "skills": (profile.skills if profile else []) or [],
    }


async def create_pasted_job(
    session: AsyncSession, user_id: uuid.UUID, text: str, model: str | None
) -> Job:
    listing = {
        "title": None, "company": None, "location": None, "url": None,
        "snippet": text, "source": JobSource.pasted.value, "external_id": None,
    }
    card = await enrich_listing(listing, await _profile_dict(session, user_id), model)

    job = Job(
        user_id=user_id,
        source=JobSource.pasted.value,
        url=None,
        title=card.get("title") or "Pasted role",
        company=card.get("company"),
        mono=_mono(card.get("company")),
        location=card.get("location"),
        employment_type=card.get("employment_type"),
        description=card.get("description") or card.get("summary"),
        extracted=card.get("extracted") or {},
        skills=card.get("skills") or [],
        why=card.get("why"),
        verdict=card.get("verdict"),
        reasons=card.get("reasons") or [],
        wants=card.get("wants") or [],
        fit_score=card.get("fit_score"),
        ats=card.get("ats"),
    )
    session.add(job)
    await session.commit()
    await session.refresh(job)
    return job
