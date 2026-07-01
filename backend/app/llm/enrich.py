"""Reusable extract + fit-score for a single listing.

Used by both the search pipeline (fan-out over scraped listings) and the paste-a-JD
flow (a single pasted description). Keeping it here avoids duplicating the LLM logic.
"""
from __future__ import annotations

import logging

from ..config import settings
from .client import deepseek_structured
from .prompts import (
    EXTRACT_JOB_SYSTEM,
    SCORE_FIT_SYSTEM,
    extract_job_user,
    score_fit_user,
)
from .schemas import ExtractedJob, FitResult

log = logging.getLogger(__name__)


async def enrich_listing(listing: dict, profile: dict, model: str | None) -> dict:
    """Extract structured job info, then score fit against the profile → one card dict."""
    card = {
        "title": listing.get("title"),
        "company": listing.get("company"),
        "location": listing.get("location"),
        "url": listing.get("url"),
        "source": listing.get("source"),
        "external_id": listing.get("external_id"),
        "description": listing.get("snippet"),  # full JD, preserved for tailoring
        "skills": [],
        "extracted": {},
    }
    if not settings.deepseek_api_key:
        return card

    try:
        extracted: ExtractedJob = await deepseek_structured(
            ExtractedJob, EXTRACT_JOB_SYSTEM, extract_job_user(listing)
        )
        card.update(
            title=extracted.title or card["title"],
            company=extracted.company or card["company"],
            location=extracted.location or card["location"],
            employment_type=extracted.employment_type,
            skills=extracted.skills,
            summary=extracted.summary,
            requirements=extracted.requirements,
            extracted=extracted.model_dump(),
        )
    except Exception:  # noqa: BLE001
        log.exception("extract failed for %s", listing.get("url"))

    try:
        fit: FitResult = await deepseek_structured(
            FitResult, SCORE_FIT_SYSTEM, score_fit_user(profile, card)
        )
        card.update(
            fit_score=fit.fit_score, ats=fit.ats, verdict=fit.verdict,
            why=fit.why, reasons=fit.reasons, wants=fit.wants,
        )
    except Exception:  # noqa: BLE001
        log.exception("scoring failed for %s", listing.get("url"))

    return card
