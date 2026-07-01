"""LangGraph pipeline for the external-jobs search.

    START -> parse_query -> fetch_listings -> enrich -> END

Each node is small and independently testable. Adding a feature (e.g. a dedup node,
a JD-scrape node, a re-rank node) is a matter of inserting a node/edge — the reason
we use a graph instead of a hard-coded function. Per-listing extraction + scoring
fan out with bounded concurrency so a single search scales without hammering OpenAI.
"""
from __future__ import annotations

import asyncio
import logging
from typing import TypedDict

from langgraph.graph import END, START, StateGraph

from ..config import settings
from ..llm.client import deepseek_structured
from ..llm.enrich import enrich_listing
from ..llm.prompts import PARSE_QUERY_SYSTEM
from ..llm.schemas import SearchParams
from ..providers import get_providers

log = logging.getLogger(__name__)


class SearchState(TypedDict, total=False):
    query: str
    model: str | None
    profile: dict
    providers: list[str]
    limit: int
    params: dict          # SearchParams
    listings: list[dict]  # RawListing dicts
    cards: list[dict]     # enriched job dicts


# --------------------------------------------------------------------------- nodes
async def parse_query(state: SearchState) -> dict:
    """NL query -> structured SearchParams (LLM, with a safe heuristic fallback)."""
    query = state["query"]
    if not settings.deepseek_api_key:
        return {"params": SearchParams(role=query).model_dump()}
    try:
        params: SearchParams = await deepseek_structured(SearchParams, PARSE_QUERY_SYSTEM, query)
        return {"params": params.model_dump()}
    except Exception:  # noqa: BLE001 — never fail the whole search on parsing
        log.exception("parse_query failed; using raw query")
        return {"params": SearchParams(role=query).model_dump()}


async def fetch_listings(state: SearchState) -> dict:
    """Run enabled providers concurrently and merge/dedup their listings by url."""
    params = SearchParams(**state["params"])
    limit = state.get("limit", settings.max_results_per_search)
    providers = get_providers(state.get("providers") or settings.enabled_providers)

    results = await asyncio.gather(
        *(p.search(params, limit) for p in providers), return_exceptions=True
    )

    listings: list[dict] = []
    seen: set[str] = set()
    for res in results:
        if isinstance(res, Exception):
            log.warning("provider failed: %s", res)
            continue
        for listing in res:
            key = listing.url or listing.external_id or listing.title
            if key in seen:
                continue
            seen.add(key)
            listings.append(listing.model_dump())
    return {"listings": listings[:limit]}


async def _enrich_one(listing: dict, profile: dict, model: str | None, sem: asyncio.Semaphore) -> dict:
    """Extract + fit-score one listing, bounded by the concurrency semaphore."""
    async with sem:
        return await enrich_listing(listing, profile, model)


async def enrich(state: SearchState) -> dict:
    """Fan out extraction + scoring across listings with bounded concurrency."""
    listings = state.get("listings", [])
    profile = state.get("profile", {})
    model = state.get("model")
    sem = asyncio.Semaphore(settings.llm_max_concurrency)
    cards = await asyncio.gather(
        *(_enrich_one(l, profile, model, sem) for l in listings)
    )
    # Best fit first (None scores sink to the bottom).
    cards.sort(key=lambda c: (c.get("fit_score") is not None, c.get("fit_score") or 0), reverse=True)
    return {"cards": cards}


# --------------------------------------------------------------------------- graph
def build_search_graph():
    g = StateGraph(SearchState)
    g.add_node("parse_query", parse_query)
    g.add_node("fetch_listings", fetch_listings)
    g.add_node("enrich", enrich)
    g.add_edge(START, "parse_query")
    g.add_edge("parse_query", "fetch_listings")
    g.add_edge("fetch_listings", "enrich")
    g.add_edge("enrich", END)
    return g.compile()


# Compiled once, reused across invocations (stateless, safe to share).
SEARCH_GRAPH = build_search_graph()


async def run_search_graph(
    *, query: str, model: str | None, profile: dict, providers: list[str], limit: int
) -> tuple[dict, list[dict]]:
    """Run the pipeline; return (parsed_params, cards)."""
    state: SearchState = {
        "query": query,
        "model": model,
        "profile": profile,
        "providers": providers,
        "limit": limit,
    }
    result = await SEARCH_GRAPH.ainvoke(state)
    return result.get("params", {}), result.get("cards", [])
