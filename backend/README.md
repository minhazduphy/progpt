# Atlas Jobs Backend — External Job Search

Backend for the Atlas UI's **external-jobs** flow: turn a natural-language search into
**fit-ranked job cards**, scraped from external providers and scored against the user's
profile with GPT. Async, containerized, and built to scale in users *and* features.

## Stack
- **FastAPI** (async) — stateless web tier
- **PostgreSQL** (async SQLAlchemy 2.0 + asyncpg) — own Docker container
- **Redis + arq** — background queue; workers run the slow scrape/LLM work
- **LangGraph** — the search pipeline (`parse → fetch → enrich`)
- **langchain-openai** — GPT only; extraction & fit-scoring via structured output

## UI workflow → API

| UI interaction | Endpoint |
| --- | --- |
| "New search" / "Refine…" → type a query | `POST /api/v1/searches` → `{id, status:"queued"}` |
| Poll while "found N roles" spinner runs | `GET /api/v1/searches/{id}` |
| Render the fit-ranked match cards | `GET /api/v1/searches/{id}/jobs` |
| Card list / a single role detail | `GET /api/v1/jobs`, `GET /api/v1/jobs/{id}` |
| Model picker (latest 5 GPT models) | `GET /api/v1/models` |

`POST /searches` returns immediately; a worker runs the LangGraph pipeline and writes
cards. The UI polls the search until `status:"completed"`, then loads its jobs. This
replaces the prototype's fake 430 ms timer with real async job status.

## The pipeline (`app/graphs/search_graph.py`)
```
START → parse_query → fetch_listings → enrich → END
        (NL→params)   (providers)      (GPT extract + fit-score, concurrent)
```
Each step is a graph node, so adding dedup / JD-scrape / re-rank later is an insert,
not a rewrite.

## Run it
```bash
cd backend
cp .env.example .env      # paste OPENAI_API_KEY and SERPER_API_KEY
docker compose up --build
```
- API → http://localhost:8000  (docs at `/docs`)
- Postgres → localhost:**5433**, Redis → localhost:**6380** (remapped to avoid clashes)

Smoke test:
```bash
curl -s localhost:8000/health
curl -s -X POST localhost:8000/api/v1/searches \
  -H 'content-type: application/json' \
  -d '{"query":"Senior GenAI / ML engineer, remote"}'
# take the returned id:
curl -s localhost:8000/api/v1/searches/<id>
curl -s localhost:8000/api/v1/searches/<id>/jobs
```
Without an `OPENAI_API_KEY`/`SERPER_API_KEY` the stack still boots — searches just
return few/empty cards (providers and LLM degrade gracefully), so you can verify the
plumbing before wiring keys.

## Scaling & extension seams
- **Scale throughput:** `docker compose up --scale worker=4` (workers pull from Redis).
- **Scale reads:** stateless API scales horizontally; Postgres pool is config-tuned.
- **New job source:** add a `JobProvider` subclass + one registry line (`app/providers/`).
- **New GPT model:** nothing to change — `/models` lists them live from your account.
- **New pipeline step:** add a node/edge in `search_graph.py`.
- **Auth (Phase 0):** swap the stub in `app/api/deps.py:get_current_user`; routes already depend on it.

## Migrations (production)
Dev auto-creates tables (`AUTO_CREATE_TABLES=true`). For prod, set it false and use Alembic:
```bash
alembic revision --autogenerate -m "initial"
alembic upgrade head
```

## Layout
```
app/
├─ main.py            # FastAPI app + lifespan (redis pool, dev table create)
├─ config.py          # typed settings from env/.env
├─ db.py              # async engine/session, Base
├─ models.py          # User, Profile, Search, Job
├─ schemas.py         # API contract (matches the UI's field names)
├─ api/
│  ├─ deps.py         # get_current_user (auth stub for now)
│  └─ routes.py       # /api/v1 endpoints
├─ providers/         # JobProvider registry (serper impl + brightdata/scrapingbee stubs)
├─ llm/               # ChatOpenAI factory, model listing, structured schemas, prompts
├─ graphs/            # LangGraph search pipeline
├─ services/          # create_search / execute_search (persist cards)
└─ worker.py          # arq worker (runs the pipeline off the request path)
```
