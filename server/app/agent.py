"""The personal agent: retrieve from Pinecone, then stream an answer from OpenRouter."""
from __future__ import annotations

import json
from collections.abc import AsyncIterator
from typing import Any

import httpx
from starlette.concurrency import run_in_threadpool

from . import config, rag, store

OPENROUTER_URL = config.env("OPENROUTER_URL", "https://openrouter.ai/api/v1/chat/completions")


class AgentUnavailable(RuntimeError):
    pass


def _context_block(hits: list[dict[str, Any]]) -> str:
    if not hits:
        return "CONTEXTO: (nada relevante foi encontrado na base)"
    parts = [f"[{i + 1}] {h['text']}" for i, h in enumerate(hits)]
    return "CONTEXTO (trechos da base de conhecimento sobre Thalyson):\n\n" + "\n\n---\n\n".join(parts)


def _query_from(messages: list[dict[str, str]]) -> str:
    """Search with the latest question plus the previous user turn, so follow-ups keep their subject."""
    users = [m["content"] for m in messages if m["role"] == "user"]
    return " \n".join(users[-2:])


async def answer(messages: list[dict[str, str]], lang: str) -> AsyncIterator[dict[str, Any]]:
    s = store.get_settings()
    key = store.secret("openrouter_api_key")
    if not s.get("agent_enabled", True) or not key:
        raise AgentUnavailable("agent disabled or OpenRouter key missing")

    try:
        hits = await run_in_threadpool(rag.search, _query_from(messages))
    except rag.RagNotConfigured:
        hits = []
    except Exception:
        hits = []   # degrade to "I don't know" instead of failing the chat

    lang_line = "Responda em inglês." if lang == "en" else "Responda em português do Brasil, a menos que a pergunta esteja em outro idioma."
    payload = {
        "model": s["model"],
        "stream": True,
        "temperature": float(s["temperature"]),
        "max_tokens": int(s["max_tokens"]),
        "messages": [
            {"role": "system", "content": s["system_prompt"] + "\n\n" + lang_line + "\n\n" + _context_block(hits)},
            *messages,
        ],
    }
    headers = {
        "Authorization": f"Bearer {key}",
        "HTTP-Referer": config.PUBLIC_URL,
        "X-Title": "TEDSP - agente pessoal",
    }
    sources = sorted({h["title"] for h in hits if h.get("title") and h.get("score", 0) > 0})
    async with httpx.AsyncClient(timeout=httpx.Timeout(60, connect=10)) as client:
        async with client.stream("POST", OPENROUTER_URL, headers=headers, json=payload) as r:
            if r.status_code != 200:
                body = (await r.aread())[:300].decode(errors="ignore")
                raise AgentUnavailable(f"OpenRouter {r.status_code}: {body}")
            async for line in r.aiter_lines():
                if not line.startswith("data: "):
                    continue          # keep-alive comments
                data = line[6:].strip()
                if data == "[DONE]":
                    break
                try:
                    chunk = json.loads(data)
                except json.JSONDecodeError:
                    continue
                if chunk.get("error"):
                    raise AgentUnavailable(str(chunk["error"])[:300])
                delta = ((chunk.get("choices") or [{}])[0].get("delta") or {}).get("content")
                if delta:
                    yield {"t": delta}
    yield {"done": True, "sources": sources[:4]}
