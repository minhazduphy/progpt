"""Background worker (arq over Redis).

The API enqueues `run_search`; one or more worker containers consume the queue and
run the (slow) scrape + LLM pipeline. Scale throughput by scaling worker replicas —
the web tier stays fast and stateless. Run with: `arq app.worker.WorkerSettings`.
"""
from __future__ import annotations

import logging

from arq.connections import RedisSettings

from .config import settings
from .db import SessionLocal
from .services.ingest_service import ingest_jobs
from .services.search_service import execute_search
from .services.tailor_service import execute_tailor_run

logging.basicConfig(level=logging.INFO)


async def run_search(ctx: dict, search_id: str) -> None:
    async with SessionLocal() as session:
        await execute_search(session, search_id)


async def run_tailor(ctx: dict, run_id: str) -> None:
    async with SessionLocal() as session:
        await execute_tailor_run(session, run_id)


async def run_ingest(ctx: dict, query: str, location: str | None = None, limit: int | None = None) -> None:
    async with SessionLocal() as session:
        await ingest_jobs(session, query, location, limit)


class WorkerSettings:
    functions = [run_search, run_tailor, run_ingest]
    redis_settings = RedisSettings.from_dsn(settings.redis_url)
    max_jobs = 20
    job_timeout = 300  # seconds; a full search (scrape + LLM fan-out) fits comfortably
    poll_delay = 0.1   # pick jobs off the queue faster (default 0.5s) — snappier search
