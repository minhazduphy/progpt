"""ORM models.

Schema is intentionally small but future-proof:
  - UUID primary keys (shard/replicate friendly, no id-guessing).
  - Every high-volume row is owned by a `user_id` and indexed for per-user queries.
  - Flexible `JSONB` columns (`extracted`, `parsed`, `stats`, `data`) let us add
    fields without migrations as features grow.
  - `source` on Job means search-scraped and (later) pasted-JD jobs coexist.
"""
import enum
import uuid
from datetime import datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    String,
    Text,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


class SearchStatus(str, enum.Enum):
    queued = "queued"
    running = "running"
    completed = "completed"
    failed = "failed"


class JobSource(str, enum.Enum):
    serper = "serper"
    brightdata = "brightdata"
    scrapingbee = "scrapingbee"
    apify = "apify"
    pasted = "pasted"  # the paste-a-JD flow


class TailorStatus(str, enum.Enum):
    queued = "queued"
    running = "running"
    completed = "completed"
    failed = "failed"


def _uuid_pk() -> Mapped[uuid.UUID]:
    return mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class User(Base, TimestampMixin):
    __tablename__ = "users"

    id: Mapped[uuid.UUID] = _uuid_pk()
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    name: Mapped[str | None] = mapped_column(String(200))

    profile: Mapped["Profile"] = relationship(
        back_populates="user", uselist=False, cascade="all, delete-orphan"
    )


class Profile(Base, TimestampMixin):
    """The candidate's master profile — the source of truth for fit-scoring."""

    __tablename__ = "profiles"

    id: Mapped[uuid.UUID] = _uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), unique=True, index=True
    )
    headline: Mapped[str | None] = mapped_column(String(300))
    summary: Mapped[str | None] = mapped_column(Text)
    skills: Mapped[list] = mapped_column(JSONB, default=list)
    data: Mapped[dict] = mapped_column(JSONB, default=dict)  # full master profile

    user: Mapped["User"] = relationship(back_populates="profile")


class Search(Base, TimestampMixin):
    """One user-initiated job search. Processed asynchronously by a worker."""

    __tablename__ = "searches"

    id: Mapped[uuid.UUID] = _uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    query: Mapped[str] = mapped_column(Text)
    parsed: Mapped[dict] = mapped_column(JSONB, default=dict)     # structured params
    providers: Mapped[list] = mapped_column(JSONB, default=list)  # providers used
    model: Mapped[str | None] = mapped_column(String(100))        # gpt model chosen
    status: Mapped[str] = mapped_column(String(20), default=SearchStatus.queued.value, index=True)
    stats: Mapped[dict] = mapped_column(JSONB, default=dict)      # {found, created}
    error: Mapped[str | None] = mapped_column(Text)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    jobs: Mapped[list["Job"]] = relationship(back_populates="search")


class Job(Base, TimestampMixin):
    """A job card. Rendered directly by the Atlas UI's match cards + role detail."""

    __tablename__ = "jobs"
    __table_args__ = (
        Index("ix_jobs_user_url", "user_id", "url"),
        Index("ix_jobs_user_fit", "user_id", "fit_score"),
    )

    id: Mapped[uuid.UUID] = _uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    search_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("searches.id", ondelete="SET NULL"), index=True
    )

    source: Mapped[str] = mapped_column(String(20), default=JobSource.serper.value, index=True)
    external_id: Mapped[str | None] = mapped_column(String(200))
    url: Mapped[str | None] = mapped_column(Text)

    # ---- card fields (mirror the UI) ---------------------------------------
    title: Mapped[str] = mapped_column(String(300))
    company: Mapped[str | None] = mapped_column(String(200))
    mono: Mapped[str | None] = mapped_column(String(2))
    location: Mapped[str | None] = mapped_column(String(200))
    employment_type: Mapped[str | None] = mapped_column(String(80))
    description: Mapped[str | None] = mapped_column(Text)

    extracted: Mapped[dict] = mapped_column(JSONB, default=dict)
    skills: Mapped[list] = mapped_column(JSONB, default=list)
    why: Mapped[str | None] = mapped_column(Text)
    verdict: Mapped[str | None] = mapped_column(String(80))
    reasons: Mapped[list] = mapped_column(JSONB, default=list)
    wants: Mapped[list] = mapped_column(JSONB, default=list)

    fit_score: Mapped[int | None] = mapped_column(Integer)
    ats: Mapped[int | None] = mapped_column(Integer)

    status: Mapped[str] = mapped_column(String(20), default="new")

    search: Mapped["Search | None"] = relationship(back_populates="jobs")


class TailorRun(Base, TimestampMixin):
    """One résumé-tailoring job for a given Job. Processed async; holds the PDF."""

    __tablename__ = "tailor_runs"
    __table_args__ = (Index("ix_tailor_user_job", "user_id", "job_id"),)

    id: Mapped[uuid.UUID] = _uuid_pk()
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    job_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("jobs.id", ondelete="CASCADE"), index=True
    )

    model: Mapped[str | None] = mapped_column(String(100))
    instructions: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(20), default=TailorStatus.queued.value, index=True)
    progress: Mapped[int] = mapped_column(Integer, default=0)
    step: Mapped[str | None] = mapped_column(String(120))

    result: Mapped[dict] = mapped_column(JSONB, default=dict)  # TailorResult (resume + changes)
    ats_before: Mapped[int | None] = mapped_column(Integer)
    ats_after: Mapped[int | None] = mapped_column(Integer)
    change_count: Mapped[int | None] = mapped_column(Integer)

    pdf: Mapped[bytes | None] = mapped_column(LargeBinary)  # rendered résumé PDF
    error: Mapped[str | None] = mapped_column(Text)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    job: Mapped["Job"] = relationship()


class ScrapedJob(Base, TimestampMixin):
    """Raw job rows ingested from Apify (LinkedIn). Populated by a scheduled scrape,
    NOT by user searches — searches read/match against this table. Fields mirror the
    actor's output so nothing is lost; `raw` keeps the full item."""

    __tablename__ = "scraped_jobs"

    id: Mapped[uuid.UUID] = _uuid_pk()
    source: Mapped[str] = mapped_column(String(20), default="apify")
    external_id: Mapped[str] = mapped_column(String(200), unique=True, index=True)  # job_id
    query: Mapped[str | None] = mapped_column(String(300))  # ingestion query that surfaced it

    job_url: Mapped[str | None] = mapped_column(Text)
    apply_url: Mapped[str | None] = mapped_column(Text)
    title: Mapped[str | None] = mapped_column(String(400))
    company_name: Mapped[str | None] = mapped_column(String(300))
    company_url: Mapped[str | None] = mapped_column(Text)
    company_logo_url: Mapped[str | None] = mapped_column(Text)
    location: Mapped[str | None] = mapped_column(String(300))
    time_posted: Mapped[str | None] = mapped_column(String(100))
    num_applicants: Mapped[str | None] = mapped_column(String(100))
    salary_range: Mapped[str | None] = mapped_column(String(200))
    job_description: Mapped[str | None] = mapped_column(Text)
    job_description_raw_html: Mapped[str | None] = mapped_column(Text)
    job_function: Mapped[str | None] = mapped_column(String(200))
    seniority_level: Mapped[str | None] = mapped_column(String(100))
    employment_type: Mapped[str | None] = mapped_column(String(100))
    industries: Mapped[list] = mapped_column(JSONB, default=list)
    easy_apply: Mapped[bool] = mapped_column(Boolean, default=False)

    raw: Mapped[dict] = mapped_column(JSONB, default=dict)  # full actor item
    scraped_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )
