# Atlas — AI Résumé Optimizer & Job‑Search Copilot

Atlas finds real jobs, scores how well you fit each one, and tailors your résumé to
the ones you pick — truthfully, from a single master profile — then exports a clean,
ATS‑safe PDF. It's a chat‑style workspace backed by a scalable, containerized service.

> **Status:** working end‑to‑end. Job search, paste‑a‑JD, fit‑scoring, résumé
> tailoring, and PDF export are all live. Auth (Phase 0) and scheduled ingestion are
> the next steps.

---

## What it does

- **Job search** — search a role (e.g. *"AI engineer, remote"*) and get **fit‑ranked
  cards** with a why‑you‑fit / what‑they‑want breakdown. Reads from a pre‑ingested
  jobs table, so it's fast (~200 ms).
- **Paste a JD** — paste any job description → it's extracted into a fit‑scored card
  and saved.
- **Tailor → PDF** — one‑click tailor your résumé to a role (optional instructions),
  with live progress, a "what we changed" audit, an ATS estimate, and a downloadable
  **PDF** (real selectable text, single column).
- **Truth‑first** — tailoring only ever selects, reorders, and re‑emphasizes facts
  from your master profile. It never fabricates.

## Architecture

```
                     ┌─────────────────────────────────────────────┐
   Next.js UI  ─────► │  FastAPI  (stateless API)                   │
   (Atlas, :3001)     │    /searches  /jobs  /tailor  /ingest ...   │
                      └───────┬──────────────────────┬──────────────┘
                              │ enqueue              │ read/write
                        ┌─────▼─────┐          ┌──────▼───────┐
                        │  Redis    │          │  Postgres     │
                        │  (arq)    │          │  users,       │
                        └─────┬─────┘          │  profiles,    │
                              │ consume        │  searches,    │
                        ┌─────▼─────┐          │  jobs,        │
                        │  Worker   │─────────►│  tailor_runs, │
                        │  (arq)    │          │  scraped_jobs │
                        └─────┬─────┘          └──────────────┘
             ┌────────────────┼─────────────────┐
      [scheduled]         [on tailor]        [on search]
        Apify actor         GPT + WeasyPrint    DeepSeek scoring
        → scraped_jobs      → tailored PDF      (reads scraped_jobs)
```

**Key design choices**

- **Apify runs only during ingestion**, not on every search. A (soon‑to‑be‑scheduled)
  scrape fills the `scraped_jobs` table; **searches read/match against Postgres**
  (full‑text search) and reuse already‑scored cards. Fast and decoupled.
- **Two LLMs, by job:** **DeepSeek `deepseek-v4-flash`** for the high‑volume search
  parsing / JD extraction / fit‑scoring (cheap, fast), and **OpenAI GPT** (`gpt-5.5`)
  for the résumé writer (tailoring quality). Both via `langchain-openai`.
- **LangGraph** orchestrates the pipelines; slow work runs on the **arq worker** so the
  API stays fast and horizontally scalable. UUID PKs + `JSONB` columns keep the schema
  extensible.

## Tech stack

| Layer | Tech |
| --- | --- |
| Frontend | Next.js 14 (App Router), React 18, plain JS |
| API | FastAPI (async), Pydantic |
| Data | PostgreSQL 16 (async SQLAlchemy 2.0 + asyncpg) |
| Queue / workers | Redis + arq |
| AI orchestration | LangGraph, `langchain-openai` |
| Models | DeepSeek v4‑flash (search/scoring) · OpenAI GPT (tailoring) |
| Job source | Apify LinkedIn actor |
| PDF | WeasyPrint (HTML/CSS → PDF) |
| Infra | Docker Compose |

## Getting started

### 1. Backend (Docker)

```bash
cd backend
cp .env.example .env          # add OPENAI_API_KEY, DEEPSEEK_API_KEY, APIFY_API_KEY
docker compose up --build
```

- API → http://localhost:8001  (interactive docs at `/docs`)
- Postgres → `localhost:5433`, Redis → `localhost:6380`
- Scale workers: `docker compose up --scale worker=4`

Ingest some jobs, then search:

```bash
# 1) scrape (this is the only Apify call — scheduled in future)
curl -X POST localhost:8001/api/v1/ingest -H 'content-type: application/json' \
     -d '{"query":"ai engineer","limit":10}'

# 2) search (reads scraped_jobs — no Apify)
curl -X POST localhost:8001/api/v1/searches -H 'content-type: application/json' \
     -d '{"query":"ai engineer"}'
```

### 2. Frontend

```bash
cd ui
npm install
npm run build && npm run start -- -p 3001   # or `npm run dev -- -p 3001`
```

Open **http://localhost:3001**. (The UI reads `NEXT_PUBLIC_API_BASE`, default
`http://localhost:8001/api/v1`.)

## API (v1)

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/ingest` | Run the Apify scrape → fill `scraped_jobs` (scheduled later) |
| GET | `/scraped-jobs/count` | How many jobs are ingested |
| POST | `/searches` | Start a search (matches `scraped_jobs`, scores new) |
| GET | `/searches/{id}` · `/searches/{id}/jobs` | Search status · its fit‑ranked cards |
| GET | `/jobs` · `/jobs/{id}` | List / read job cards |
| POST | `/jobs/paste` | Paste a JD → extract + score → saved card |
| POST | `/jobs/{id}/tailor` | Start tailoring a résumé for a job |
| GET | `/tailor/{id}` · `/tailor/{id}/resume.pdf` | Tailor status/result · download PDF |
| GET | `/models` | GPT models for the tailoring picker |

## Project structure

```
progpt/
├─ ui/                      # Next.js "Atlas" frontend
│  ├─ app/                  #   layout, page, globals.css
│  ├─ components/           #   ResumeOptimizer.jsx, FitRing.jsx
│  └─ lib/                  #   api.js (backend client), css.js, data.js
└─ backend/                 # FastAPI service
   ├─ app/
   │  ├─ main.py            #   app + lifespan (redis pool, dev create_all)
   │  ├─ config.py          #   typed settings from env
   │  ├─ models.py          #   User, Profile, Search, Job, TailorRun, ScrapedJob
   │  ├─ api/               #   routes.py, deps.py (auth stub)
   │  ├─ providers/         #   Apify (+ serper/brightdata/scrapingbee stubs)
   │  ├─ llm/               #   DeepSeek/GPT clients, prompts, schemas, enrich
   │  ├─ graphs/            #   LangGraph search + tailor pipelines
   │  ├─ services/          #   ingest / search / job / tailor services
   │  ├─ pdf.py             #   WeasyPrint résumé renderer
   │  ├─ seed_profile.py    #   master profile (source of truth for tailoring)
   │  └─ worker.py          #   arq worker (search / tailor / ingest tasks)
   └─ docker-compose.yml    # db + redis + api + worker
```

## Configuration

Secrets live in `.env` files (git‑ignored). Backend keys:

| Var | Used for |
| --- | --- |
| `OPENAI_API_KEY` | GPT tailoring |
| `DEEPSEEK_API_KEY` | Search parsing / extraction / fit‑scoring |
| `APIFY_API_KEY` | LinkedIn job ingestion |
| `S3_DATA_BUCKET` / `S3_DATA_PREFIX` | Artifact storage (future) |

## Roadmap

- **Phase 0 — Auth:** Google OAuth + sessions (the API's `get_current_user` stub is
  the only thing that changes; routes already depend on it).
- **Scheduled ingestion:** periodic Apify scrapes across roles (the `/ingest` endpoint
  is the trigger).
- **Persistence & tracking:** saved roles, shortlist, applications; PDFs → S3.
- **Production migrations:** Alembic (dev auto‑creates tables today).
