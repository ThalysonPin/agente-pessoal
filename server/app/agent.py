"""The personal agent: retrieve from Pinecone, then stream an answer from OpenRouter."""
from __future__ import annotations

import json
from collections.abc import AsyncIterator
from typing import Any

import httpx
from starlette.concurrency import run_in_threadpool

from . import config, rag, store

OPENROUTER_URL = config.env("OPENROUTER_URL", "https://openrouter.ai/api/v1/chat/completions")


# Parts of the page the agent may open. The site runs window.TedspSite.go(<alvo>) when an answer ends with
# [[abrir:<alvo>]]. Kept in code (not in the editable prompt) so it always matches the page.
SECTIONS = [
    ("inicio", "início do site: apresentação, cargo e botão do currículo"),
    ("trabalhos", "lista de trabalhos e projetos"),
    ("caderno", "caderno: como Thalyson pensa um projeto, do problema ao fluxo desenhado"),
    ("pasta", "pasta: experiência profissional, empregos e formação"),
    ("cartao", "cartão: contato (WhatsApp, LinkedIn, GitHub) e download do currículo"),
    ("projetos", "página com todos os projetos, o GitHub e o LinkedIn (abre outra página)"),
]


def _actions_block(page: str) -> str:
    lines = [f"- {k}: {d}" for k, d in SECTIONS]
    names = {}
    for p in store.list_projects(include_hidden=False):
        status = f" ({p['status_pt']})" if p.get("status_pt") else ""
        tech = f" — tecnologias: {p['tech']}" if p.get("tech") else ""
        lines.append(f"- projeto:{p['id']}: {p['name_pt']}{status}{tech}")
        names[p["id"]] = p["name_pt"]
    where = ""
    if page:
        sec, _, pid = page.partition(":")
        label = dict(SECTIONS).get(sec, "")
        if label:
            where = f"\nO visitante está vendo agora: {label}" + (f", projeto {names[pid]}" if pid in names else "") + "."
    return (
        "AÇÕES NO SITE: você pode abrir uma parte da página para o visitante. Quando isso ajudar de verdade "
        "(ele pergunta de um projeto, da experiência, de como entrar em contato, ou pede para ver algo), termine a "
        "resposta com exatamente uma marcação [[abrir:ALVO]], usando um ALVO da lista. No máximo uma por resposta. "
        "Não explique a marcação e não a use se o visitante já estiver vendo aquela parte. Alvos:\n"
        + "\n".join(lines) + where
    )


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


async def answer(messages: list[dict[str, str]], lang: str, page: str = "") -> AsyncIterator[dict[str, Any]]:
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
            {"role": "system", "content": s["system_prompt"] + "\n\n" + lang_line + "\n\n" + _actions_block(page) + "\n\n" + _context_block(hits)},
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
