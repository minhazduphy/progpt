"""Versioned API routes (/api/v1). This is the contract the Atlas UI binds to."""
from __future__ import annotations

import re
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import settings
from ..db import get_session
from ..llm.client import list_gpt_models
from sqlalchemy import func

from ..models import Job, ScrapedJob, Search, TailorRun, User
from ..schemas import (
    IngestIn,
    JobOut,
    ModelsOut,
    PasteJDIn,
    SearchCreate,
    SearchOut,
    TailorCreate,
    TailorRunOut,
)
from ..services.job_service import create_pasted_job
from ..services.search_service import create_search
from ..services.tailor_service import create_tailor_run
from .deps import get_current_user

router = APIRouter()


@router.get("/health")
async def health() -> dict:
    return {"status": "ok"}


# ---- Ingestion (Apify → scraped_jobs; manual now, scheduled later) ----------
@router.post("/ingest", status_code=202)
async def ingest(payload: IngestIn, request: Request) -> dict:
    """Kick off an Apify scrape that fills `scraped_jobs`. Runs on the worker."""
    await request.app.state.redis.enqueue_job(
        "run_ingest", payload.query, payload.location, payload.limit
    )
    return {"status": "queued", "query": payload.query}


@router.get("/scraped-jobs/count")
async def scraped_count(session: AsyncSession = Depends(get_session)) -> dict:
    total = await session.scalar(select(func.count(ScrapedJob.id)))
    return {"count": total or 0}


@router.get("/models", response_model=ModelsOut)
async def get_models() -> ModelsOut:
    """GPT models for the UI picker (latest N, default first)."""
    models = await list_gpt_models()
    return ModelsOut(models=models, default=settings.default_gpt_model)


@router.post("/searches", response_model=SearchOut, status_code=202)
async def start_search(
    payload: SearchCreate,
    request: Request,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
) -> SearchOut:
    """Submit a job search. Returns immediately (status=queued) and processes async."""
    search = await create_search(session, user.id, payload)
    await request.app.state.redis.enqueue_job("run_search", str(search.id))
    return SearchOut.model_validate(search)


@router.get("/searches/{search_id}", response_model=SearchOut)
async def get_search(
    search_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
) -> SearchOut:
    search = await session.get(Search, search_id)
    if search is None or search.user_id != user.id:
        raise HTTPException(status_code=404, detail="Search not found")
    return SearchOut.model_validate(search)


@router.get("/searches/{search_id}/jobs", response_model=list[JobOut])
async def get_search_jobs(
    search_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
) -> list[JobOut]:
    rows = await session.scalars(
        select(Job)
        .where(Job.search_id == search_id, Job.user_id == user.id)
        .order_by(Job.fit_score.desc().nulls_last())
    )
    return [JobOut.from_model(j) for j in rows]


@router.get("/jobs", response_model=list[JobOut])
async def list_jobs(
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
    source: str | None = Query(None),
    limit: int = Query(50, le=200),
) -> list[JobOut]:
    stmt = select(Job).where(Job.user_id == user.id)
    if source:
        stmt = stmt.where(Job.source == source)
    stmt = stmt.order_by(Job.fit_score.desc().nulls_last()).limit(limit)
    rows = await session.scalars(stmt)
    return [JobOut.from_model(j) for j in rows]


@router.get("/jobs/{job_id}", response_model=JobOut)
async def get_job(
    job_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
) -> JobOut:
    job = await session.get(Job, job_id)
    if job is None or job.user_id != user.id:
        raise HTTPException(status_code=404, detail="Job not found")
    return JobOut.from_model(job)


# ---- Paste a JD -------------------------------------------------------------
@router.post("/jobs/paste", response_model=JobOut, status_code=201)
async def paste_jd(
    payload: PasteJDIn,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
) -> JobOut:
    """Extract a pasted JD into a fit-scored card and save it (source=pasted)."""
    job = await create_pasted_job(session, user.id, payload.text, payload.model)
    return JobOut.from_model(job)


# ---- Tailoring --------------------------------------------------------------
@router.post("/jobs/{job_id}/tailor", response_model=TailorRunOut, status_code=202)
async def start_tailor(
    job_id: uuid.UUID,
    payload: TailorCreate,
    request: Request,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
) -> TailorRunOut:
    run = await create_tailor_run(session, user.id, job_id, payload)
    if run is None:
        raise HTTPException(status_code=404, detail="Job not found")
    await request.app.state.redis.enqueue_job("run_tailor", str(run.id))
    return TailorRunOut.model_validate(run)


@router.get("/tailor/{run_id}", response_model=TailorRunOut)
async def get_tailor(
    run_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
) -> TailorRunOut:
    run = await session.get(TailorRun, run_id)
    if run is None or run.user_id != user.id:
        raise HTTPException(status_code=404, detail="Tailor run not found")
    return TailorRunOut.model_validate(run)


@router.get("/tailor/{run_id}/resume.pdf")
async def download_resume(
    run_id: uuid.UUID,
    session: AsyncSession = Depends(get_session),
    user: User = Depends(get_current_user),
) -> Response:
    run = await session.get(TailorRun, run_id)
    if run is None or run.user_id != user.id or not run.pdf:
        raise HTTPException(status_code=404, detail="PDF not ready")
    resume = run.result.get("resume", {}) if run.result else {}
    name = re.sub(r"[^A-Za-z0-9]+", "_", (resume.get("name") or "Resume")).strip("_")
    return Response(
        content=run.pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{name}_Resume.pdf"'},
    )
