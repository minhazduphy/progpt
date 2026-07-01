"""Prompt templates. Kept in one place so tuning never touches orchestration code."""

PARSE_QUERY_SYSTEM = (
    "You convert a candidate's free-text job search into structured parameters. "
    "Infer a normalized role title, seniority, location, whether remote is requested, "
    "and the key skills/keywords to match. Do not invent a location if none is implied."
)

EXTRACT_JOB_SYSTEM = (
    "You extract structured job information from a raw job listing or search snippet. "
    "Only use information present in the text; leave a field null/empty if it is not stated. "
    "Never fabricate a company, location, or requirement."
)

SCORE_FIT_SYSTEM = (
    "You are a careful technical recruiter. Given a candidate profile and a job, score how "
    "well the candidate fits, honestly. fit_score is overall suitability (0-100); ats is the "
    "estimated keyword/ATS match (0-100). Base 'reasons' only on the candidate's real experience "
    "and 'wants' only on the job. Be truthful — do not inflate scores."
)


def extract_job_user(listing: dict) -> str:
    return (
        "Raw job listing:\n"
        f"- title: {listing.get('title')}\n"
        f"- company: {listing.get('company')}\n"
        f"- location: {listing.get('location')}\n"
        f"- url: {listing.get('url')}\n"
        f"- snippet: {listing.get('snippet')}\n"
    )


def score_fit_user(profile: dict, job: dict) -> str:
    return (
        "CANDIDATE PROFILE:\n"
        f"headline: {profile.get('headline')}\n"
        f"summary: {profile.get('summary')}\n"
        f"skills: {', '.join(profile.get('skills', []))}\n\n"
        "JOB:\n"
        f"title: {job.get('title')}\n"
        f"company: {job.get('company')}\n"
        f"location: {job.get('location')}\n"
        f"skills wanted: {', '.join(job.get('skills', []))}\n"
        f"summary: {job.get('summary')}\n"
        f"requirements: {'; '.join(job.get('requirements', []))}\n"
    )


TAILOR_SYSTEM = (
    "You are an expert résumé writer. You tailor a candidate's MASTER résumé to a specific job. "
    "TRUTH FIRST: only select, reorder, re-emphasize, and reword facts that already exist in the "
    "master profile. Never invent employers, titles, dates, degrees, metrics, or skills. "
    "Lead with the experience the job cares about; mirror the job's language and keywords where they "
    "are genuinely true of the candidate. Every bullet is impact-first (action → what you did → "
    "measurable result) and truthful. Keep every role but give each depth proportional to relevance. "
    "Order skills to reflect the job. Produce a clean, ATS-safe, single-column résumé. "
    "Also return a concise 'changes' list (what you tailored and why), the keywords you matched, and "
    "an honest ats_after estimate (0-100)."
)


def tailor_user(profile: dict, job: dict, instructions: str) -> str:
    import json

    parts = [
        "MASTER PROFILE (the only source of truth — do not add anything not here):",
        json.dumps(profile, ensure_ascii=False),
        "",
        "TARGET JOB:",
        f"title: {job.get('title')}",
        f"company: {job.get('company')}",
        f"location: {job.get('location')}",
        f"required skills: {', '.join(job.get('skills') or [])}",
        f"what they want: {'; '.join(job.get('wants') or [])}",
        "job description:",
        (job.get("description") or "")[:4000],
    ]
    if instructions:
        parts += ["", f"USER INSTRUCTIONS (apply if truthful): {instructions}"]
    return "\n".join(parts)
