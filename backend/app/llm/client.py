"""LLM access — GPT only, via langchain-openai.

`get_chat()` builds a `ChatOpenAI` bound to whichever gpt model the request chose.
`list_gpt_models()` enumerates the account's real models (no hard-coded ids) so the
UI picker always shows valid, current options.
"""
from __future__ import annotations

import json
import re

from langchain_openai import ChatOpenAI

from ..config import settings

# Variants to exclude from the picker — the user wants the flagship chat line only.
_SPECIAL = (
    "codex", "mini", "nano", "pro", "realtime", "audio", "search", "tts",
    "transcribe", "whisper", "translate", "instruct", "embedding",
    "moderation", "image", "16k", "turbo",
)
_DATED = re.compile(r"-\d{4}(-\d{2}-\d{2})?$")   # dated snapshots, e.g. -2025-08-07
_VERSION = re.compile(r"^gpt-(\d+)(?:\.(\d+))?")


def _is_flagship(mid: str) -> bool:
    if any(s in mid for s in _SPECIAL) or _DATED.search(mid):
        return False
    return _VERSION.match(mid) is not None


def _version_key(mid: str) -> tuple[int, int]:
    m = _VERSION.match(mid)
    return (int(m.group(1)), int(m.group(2) or 0)) if m else (-1, -1)


def get_chat(model: str | None = None, temperature: float | None = None) -> ChatOpenAI:
    """A ChatOpenAI bound to a specific gpt model (falls back to the server default).

    Used for tailoring (the résumé writer).
    """
    return ChatOpenAI(
        model=model or settings.default_gpt_model,
        api_key=settings.openai_api_key,
        temperature=settings.llm_temperature if temperature is None else temperature,
        timeout=60,
        max_retries=2,
    )


def get_search_chat(temperature: float | None = None) -> ChatOpenAI:
    """A ChatOpenAI pointed at DeepSeek (deepseek-v4-flash) for search + scoring.

    DeepSeek exposes an OpenAI-compatible API, so we reuse ChatOpenAI with a custom
    base_url + key. Used for query parsing, JD extraction, and fit-scoring.
    """
    return ChatOpenAI(
        model=settings.deepseek_model,
        api_key=settings.deepseek_api_key,
        base_url=settings.deepseek_base_url,
        temperature=settings.llm_temperature if temperature is None else temperature,
        timeout=90,
        max_retries=2,
    )


def _extract_json(text: str) -> dict:
    """Pull the first JSON object out of an LLM response (strips fences/prose)."""
    t = (text or "").strip()
    if t.startswith("```"):
        t = t[3:]
        if t[:4].lower() == "json":
            t = t[4:]
        if t.endswith("```"):
            t = t[:-3]
    i, j = t.find("{"), t.rfind("}")
    if i >= 0 and j > i:
        t = t[i:j + 1]
    return json.loads(t)


async def deepseek_structured(schema, system: str, human: str):
    """Structured output on DeepSeek.

    deepseek-v4-flash is a thinking model that rejects both `json_schema`
    response_format and forced `tool_choice`, so instead of LangChain's
    with_structured_output we instruct the JSON schema in the prompt and parse the
    reply. The model's reasoning stays in reasoning_content; `content` is the JSON.
    """
    llm = get_search_chat()
    instruction = (
        "\n\nReturn ONLY a single JSON object matching this JSON schema — no markdown "
        "fences, no commentary:\n" + json.dumps(schema.model_json_schema())
    )
    resp = await llm.ainvoke([("system", system + instruction), ("human", human)])
    return schema.model_validate(_extract_json(resp.content))


async def list_gpt_models(limit: int | None = None) -> list[str]:
    """Latest N flagship gpt chat models from the OpenAI account, newest first.

    Filters out specialized variants (codex/mini/nano/realtime/tts/...) and dated
    snapshots, dedupes by major.minor version (preferring the plain id over a
    '-chat-latest' alias), and sorts by version. Degrades to the configured
    default if the account is unreachable / unconfigured.
    """
    limit = limit or settings.model_list_size
    if not settings.openai_api_key:
        return [settings.default_gpt_model]

    from openai import AsyncOpenAI

    client = AsyncOpenAI(api_key=settings.openai_api_key)
    resp = await client.models.list()
    flagship = [m.id for m in resp.data if _is_flagship(m.id)]

    # Dedupe by version, preferring the shorter (plain) id, e.g. gpt-5.2 over gpt-5.2-chat-latest.
    best: dict[tuple[int, int], str] = {}
    for mid in flagship:
        key = _version_key(mid)
        if key not in best or len(mid) < len(best[key]):
            best[key] = mid

    ids = [best[k] for k in sorted(best, reverse=True)]

    # Guarantee the configured default is present and first (it may be too new to be listed).
    if settings.default_gpt_model in ids:
        ids.remove(settings.default_gpt_model)
    ids.insert(0, settings.default_gpt_model)
    return ids[:limit]
