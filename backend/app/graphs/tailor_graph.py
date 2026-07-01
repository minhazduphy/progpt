"""LangGraph tailoring pipeline.

    START -> write_resume -> END

One structured LLM call turns the master profile + target job (+ optional user
instructions) into a truthful, ATS-safe tailored résumé plus a 'what we changed'
audit and an ATS estimate. Kept as a graph so a 'critique/polish' node can be
inserted later without touching callers.
"""
from __future__ import annotations

import logging
from typing import TypedDict

from langgraph.graph import END, START, StateGraph

from ..llm.client import get_chat
from ..llm.prompts import TAILOR_SYSTEM, tailor_user
from ..llm.schemas import TailorResult

log = logging.getLogger(__name__)


class TailorState(TypedDict, total=False):
    profile: dict
    job: dict
    instructions: str
    model: str | None
    result: dict


async def write_resume(state: TailorState) -> dict:
    llm = get_chat(state.get("model")).with_structured_output(TailorResult)
    result: TailorResult = await llm.ainvoke(
        [
            ("system", TAILOR_SYSTEM),
            ("human", tailor_user(state["profile"], state["job"], state.get("instructions", ""))),
        ]
    )
    return {"result": result.model_dump()}


def build_tailor_graph():
    g = StateGraph(TailorState)
    g.add_node("write_resume", write_resume)
    g.add_edge(START, "write_resume")
    g.add_edge("write_resume", END)
    return g.compile()


TAILOR_GRAPH = build_tailor_graph()


async def run_tailor_graph(*, profile: dict, job: dict, instructions: str, model: str | None) -> dict:
    state: TailorState = {"profile": profile, "job": job, "instructions": instructions, "model": model}
    out = await TAILOR_GRAPH.ainvoke(state)
    return out.get("result", {})
