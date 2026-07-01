"""API request/response schemas (the public contract the Next.js UI consumes).

Field names here match what the Atlas UI already expects (`score`, `type`, `mono`,
`why`, `reasons`, `wants`, …) so the front-end can bind with minimal changes.
"""
import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


# ---- Models picker ----------------------------------------------------------
class ModelsOut(BaseModel):
    models: list[str]
    default: str


# ---- Searches ---------------------------------------------------------------
class SearchCreate(BaseModel):
    query: str = Field(..., min_length=2, description="Natural-language job search")
    model: str | None = Field(None, description="GPT model id; defaults to server default")
    providers: list[str] | None = Field(None, description="Override enabled providers")


class SearchOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    query: str
    status: str
    parsed: dict = {}
    providers: list = []
    model: str | None = None
    stats: dict = {}
    error: str | None = None
    created_at: datetime
    completed_at: datetime | None = None


# ---- Jobs (cards) -----------------------------------------------------------
class JobOut(BaseModel):
    id: uuid.UUID
    source: str
    url: str | None = None
    title: str
    company: str | None = None
    mono: str | None = None
    location: str | None = None
    type: str | None = None          # <- employment_type
    description: str | None = None
    skills: list = []
    why: str | None = None
    verdict: str | None = None
    reasons: list = []
    wants: list = []
    score: int | None = None         # <- fit_score
    ats: int | None = None
    status: str
    created_at: datetime

    @classmethod
    def from_model(cls, job) -> "JobOut":
        return cls(
            id=job.id,
            source=job.source,
            url=job.url,
            title=job.title,
            company=job.company,
            mono=job.mono,
            location=job.location,
            type=job.employment_type,
            description=job.description,
            skills=job.skills or [],
            why=job.why,
            verdict=job.verdict,
            reasons=job.reasons or [],
            wants=job.wants or [],
            score=job.fit_score,
            ats=job.ats,
            status=job.status,
            created_at=job.created_at,
        )


# ---- Ingestion (scheduled Apify scrape) -------------------------------------
class IngestIn(BaseModel):
    query: str = Field(..., min_length=2, description="Role to scrape, e.g. 'ai engineer'")
    location: str | None = None
    limit: int | None = Field(None, description="How many jobs to scrape (actor min 10)")


# ---- Paste a JD -------------------------------------------------------------
class PasteJDIn(BaseModel):
    text: str = Field(..., min_length=20, description="Raw job description pasted by the user")
    model: str | None = None


# ---- Tailoring --------------------------------------------------------------
class TailorCreate(BaseModel):
    instructions: str | None = None
    model: str | None = None


class TailorRunOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    job_id: uuid.UUID
    status: str
    progress: int = 0
    step: str | None = None
    model: str | None = None
    instructions: str | None = None
    result: dict = {}
    ats_before: int | None = None
    ats_after: int | None = None
    change_count: int | None = None
    error: str | None = None
    created_at: datetime
    completed_at: datetime | None = None
