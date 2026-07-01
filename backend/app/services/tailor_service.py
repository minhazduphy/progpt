"""Tailoring service: create a run (fast) and execute it (worker).

execute_tailor_run runs the tailoring graph, renders a PDF, and persists both —
updating progress at a few checkpoints so the UI's progress bar moves.
"""
from __future__ import annotations

import logging
import uuid
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import settings
from ..graphs.tailor_graph import run_tailor_graph
from ..models import Job, Profile, TailorRun, TailorStatus
from ..pdf import render_resume_pdf
from ..schemas import TailorCreate
from ..seed_profile import MASTER_PROFILE

log = logging.getLogger(__name__)


async def create_tailor_run(
    session: AsyncSession, user_id: uuid.UUID, job_id: uuid.UUID, payload: TailorCreate
) -> TailorRun | None:
    job = await session.get(Job, job_id)
    if job is None or job.user_id != user_id:
        return None
    run = TailorRun(
        user_id=user_id,
        job_id=job_id,
        model=payload.model or settings.default_gpt_model,
        instructions=payload.instructions,
        status=TailorStatus.queued.value,
        progress=0,
        ats_before=job.ats,
    )
    session.add(run)
    await session.commit()
    await session.refresh(run)
    return run


async def execute_tailor_run(session: AsyncSession, run_id: str | uuid.UUID) -> None:
    rid = uuid.UUID(str(run_id))
    run = await session.get(TailorRun, rid)
    if run is None:
        return

    async def _progress(pct: int, step: str) -> None:
        run.status = TailorStatus.running.value
        run.progress = pct
        run.step = step
        await session.commit()

    await _progress(15, "Analyzing job description")

    try:
        job = await session.get(Job, run.job_id)
        profile = await session.scalar(select(Profile).where(Profile.user_id == run.user_id))
        master = (profile.data if profile and profile.data else None) or MASTER_PROFILE

        job_dict = {
            "title": job.title,
            "company": job.company,
            "location": job.location,
            "skills": job.skills or [],
            "wants": job.wants or [],
            "description": job.description,
        }

        await _progress(40, "Selecting and rewriting bullets")
        result = await run_tailor_graph(
            profile=master, job=job_dict, instructions=run.instructions or "", model=run.model
        )

        await _progress(85, "Formatting & rendering PDF")
        resume = result.get("resume") or {}
        pdf_bytes = None
        try:
            pdf_bytes = render_resume_pdf(resume)
        except Exception:  # noqa: BLE001
            log.exception("pdf render failed for run %s", rid)

        run.result = result
        run.ats_after = result.get("ats_after")
        run.change_count = len(result.get("changes") or [])
        run.pdf = pdf_bytes
        run.status = TailorStatus.completed.value
        run.progress = 100
        run.step = "Ready"
        run.completed_at = datetime.now(timezone.utc)
        await session.commit()
        log.info("tailor run %s complete (ats %s→%s)", rid, run.ats_before, run.ats_after)

    except Exception as exc:  # noqa: BLE001
        await session.rollback()
        run = await session.get(TailorRun, rid)
        if run:
            run.status = TailorStatus.failed.value
            run.error = str(exc)[:2000]
            await session.commit()
        log.exception("tailor run %s failed", rid)
