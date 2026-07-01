"""Pydantic schemas the LLM is forced to emit via `.with_structured_output(...)`.

Using structured output means extraction/scoring are schema-validated, not
string-parsed — the model either returns a valid object or LangChain retries.
"""
from pydantic import BaseModel, Field


class SearchParams(BaseModel):
    """Structured form of a natural-language job search."""

    role: str = Field(..., description="Normalized target role, e.g. 'Machine Learning Engineer'")
    seniority: str | None = Field(None, description="e.g. junior / mid / senior / staff")
    location: str | None = Field(None, description="City/region, or null if unspecified")
    remote: bool = Field(False, description="True if the user asked for remote")
    keywords: list[str] = Field(default_factory=list, description="Skills/terms to match")


class ExtractedJob(BaseModel):
    """Structured job info extracted from a raw listing / snippet."""

    title: str
    company: str | None = None
    location: str | None = None
    employment_type: str | None = Field(None, description="Full-time, Contract, etc.")
    skills: list[str] = Field(default_factory=list, description="Key skills the role wants")
    summary: str | None = Field(None, description="1-2 sentence role summary")
    requirements: list[str] = Field(default_factory=list, description="What they want")


class FitResult(BaseModel):
    """How well the candidate fits a given job, scored against their profile."""

    fit_score: int = Field(..., ge=0, le=100, description="Overall fit 0-100")
    ats: int = Field(..., ge=0, le=100, description="Estimated ATS keyword match 0-100")
    verdict: str = Field(..., description="Short label: Strong match / Good match / Stretch match")
    why: str = Field(..., description="One sentence on why this role fits the candidate")
    reasons: list[str] = Field(default_factory=list, description="Concrete why-you-fit bullets")
    wants: list[str] = Field(default_factory=list, description="What the employer wants")


# --- Tailoring -------------------------------------------------------------
class TailoredExperience(BaseModel):
    role: str
    company: str
    period: str
    bullets: list[str] = Field(..., description="Selected/reworded bullets, impact-first, truthful")


class TailoredProject(BaseModel):
    name: str
    desc: str


class TailoredResume(BaseModel):
    name: str
    headline: str = Field(..., description="Target role headline for this job")
    contact: str = Field(..., description="Single line: email · location · phone")
    summary: str = Field(..., description="3-4 lines, tailored to the role, truthful")
    experience: list[TailoredExperience]
    skills: list[str] = Field(..., description="Ordered to mirror the JD, truthful")
    projects: list[TailoredProject] = Field(default_factory=list)
    education: list[str] = Field(default_factory=list, description="One line per degree")
    certifications: str | None = None


class TailorResult(BaseModel):
    """A tailored résumé plus an audit of what changed and an ATS estimate."""

    resume: TailoredResume
    changes: list[str] = Field(..., description="'What we tailored' bullet list")
    keywords_matched: list[str] = Field(default_factory=list)
    ats_after: int = Field(..., ge=0, le=100, description="Estimated ATS score after tailoring")
