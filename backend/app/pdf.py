"""Render a tailored résumé (TailoredResume dict) to an ATS-safe PDF.

Single column, standard section headings, real selectable text, no tables/columns —
so an Applicant Tracking System parses it cleanly. Uses WeasyPrint (HTML/CSS → PDF).
"""
from __future__ import annotations

import html as _html


def _esc(s) -> str:
    return _html.escape(str(s if s is not None else ""))


def _section(title: str, body: str) -> str:
    if not body:
        return ""
    return f'<h2>{_esc(title)}</h2>{body}'


def _resume_html(r: dict) -> str:
    experience = "".join(
        (
            "<div class='xp'>"
            f"<div class='xh'><span class='role'>{_esc(x.get('role'))} — {_esc(x.get('company'))}</span>"
            f"<span class='period'>{_esc(x.get('period'))}</span></div>"
            "<ul>" + "".join(f"<li>{_esc(b)}</li>" for b in (x.get("bullets") or [])) + "</ul>"
            "</div>"
        )
        for x in (r.get("experience") or [])
    )
    skills = ""
    if r.get("skills"):
        skills = "<p class='skills'>" + " · ".join(_esc(s) for s in r["skills"]) + "</p>"
    projects = "".join(
        f"<p class='proj'><strong>{_esc(p.get('name'))}.</strong> {_esc(p.get('desc'))}</p>"
        for p in (r.get("projects") or [])
    )
    education = "".join(f"<p class='edu'>{_esc(e)}</p>" for e in (r.get("education") or []))
    certs = f"<p class='certs'>{_esc(r.get('certifications'))}</p>" if r.get("certifications") else ""

    return f"""<!DOCTYPE html><html><head><meta charset="utf-8"><style>
@page {{ size: Letter; margin: 0.6in 0.7in; }}
* {{ box-sizing: border-box; }}
body {{ font-family: 'Helvetica Neue', Arial, sans-serif; color: #111; font-size: 10.5pt; line-height: 1.4; }}
h1 {{ font-size: 20pt; margin: 0; letter-spacing: 0.2px; }}
.headline {{ font-size: 11pt; color: #1F4D3F; font-weight: 700; margin: 2px 0 2px; }}
.contact {{ font-size: 9.5pt; color: #444; margin: 0 0 10px; }}
h2 {{ font-size: 10.5pt; letter-spacing: 1.2px; color: #1F4D3F; border-bottom: 1.2px solid #1F4D3F;
      padding-bottom: 2px; margin: 14px 0 6px; text-transform: uppercase; }}
.summary {{ margin: 0 0 4px; }}
.xp {{ margin: 0 0 9px; }}
.xh {{ display: flex; justify-content: space-between; }}
.role {{ font-weight: 700; }}
.period {{ color: #555; font-size: 9.5pt; white-space: nowrap; }}
ul {{ margin: 4px 0 0; padding-left: 16px; }}
li {{ margin: 0 0 3px; }}
.skills, .proj, .edu, .certs {{ margin: 0 0 4px; }}
</style></head><body>
<h1>{_esc(r.get('name'))}</h1>
<div class="headline">{_esc(r.get('headline'))}</div>
<div class="contact">{_esc(r.get('contact'))}</div>
{_section('Summary', f"<p class='summary'>{_esc(r.get('summary'))}</p>")}
{_section('Experience', experience)}
{_section('Skills', skills)}
{_section('Projects', projects)}
{_section('Education', education)}
{_section('Certifications', certs)}
</body></html>"""


def render_resume_pdf(resume: dict) -> bytes:
    from weasyprint import HTML  # imported lazily so app import doesn't require it

    return HTML(string=_resume_html(resume)).write_pdf()
