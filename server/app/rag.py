"""RAG on Pinecone with integrated embeddings (the index embeds text itself, so no extra embedding provider)."""
from __future__ import annotations

import re
from typing import Any

from . import store

_client_cache: dict[str, Any] = {}


class RagNotConfigured(RuntimeError):
    pass


class RagIndexIncompatible(RuntimeError):
    pass


# Models Pinecone can run inside the index (integrated inference). OpenAI models such as
# text-embedding-3-large are NOT among them: an index tagged with one only stores vectors.
INTEGRATED_MODELS = ("multilingual-e5-large", "llama-text-embed-v2")


def _pc():
    key = store.secret("pinecone_api_key")
    if not key:
        raise RagNotConfigured("Pinecone API key não configurada")
    if _client_cache.get("key") != key:
        from pinecone import Pinecone
        _client_cache.clear()
        _client_cache.update(key=key, pc=Pinecone(api_key=key))
    return _client_cache["pc"]


def _index(create: bool = False):
    s = store.get_settings()
    pc, name = _pc(), s["pinecone_index"]
    if not pc.has_index(name):
        if not create:
            raise RagNotConfigured(f"o índice {name} ainda não existe: clique em Reindexar")
        if s["embed_model"] not in INTEGRATED_MODELS:
            raise RagIndexIncompatible(
                f"o modelo {s['embed_model']} não roda dentro da Pinecone. Use {' ou '.join(INTEGRATED_MODELS)}.")
        pc.create_index_for_model(
            name=name, cloud=s["pinecone_cloud"], region=s["pinecone_region"],
            embed={"model": s["embed_model"], "field_map": {"text": "chunk_text"}},
        )
    else:
        _check_integrated(pc, name)
    return pc.Index(name=name), s


def _check_integrated(pc, name: str) -> None:
    key = "checked:" + name
    if _client_cache.get(key):
        return
    if not getattr(pc.describe_index(name), "embed", None):
        raise RagIndexIncompatible(
            f"o índice {name} foi criado sem modelo de embedding integrado (só guarda vetores prontos), "
            "e este agente manda texto para a Pinecone transformar. Troque o campo Índice por um nome "
            "que ainda não existe (ex.: portfolio-agente), deixe o modelo em multilingual-e5-large e "
            "clique em Reindexar: o sistema cria o índice certo sozinho.")
    _client_cache[key] = True


def chunk(text: str, size: int = 900, overlap: int = 150) -> list[str]:
    """Split on paragraphs, then pack paragraphs into ~size-char chunks with a small overlap."""
    paras = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
    chunks: list[str] = []
    cur = ""
    for p in paras:
        if len(cur) + len(p) + 2 <= size:
            cur = (cur + "\n\n" + p).strip()
            continue
        if cur:
            chunks.append(cur)
        while len(p) > size:
            chunks.append(p[:size])
            p = p[size - overlap:]
        cur = (chunks[-1][-overlap:] + "\n\n" + p).strip() if chunks and overlap else p
    if cur:
        chunks.append(cur)
    return chunks


def reindex_all() -> dict[str, Any]:
    """Rebuild the namespace from the documents stored in the admin."""
    idx, s = _index(create=True)
    ns = s["pinecone_namespace"]
    try:
        idx.delete(delete_all=True, namespace=ns)
    except Exception:
        pass  # namespace may not exist yet
    docs = store.list_docs()
    records = []
    for d in docs:
        for i, c in enumerate(chunk(d["body"])):
            records.append({"_id": f"{d['id']}-{i}", "chunk_text": f"{d['title']}\n\n{c}", "title": d["title"], "doc_id": d["id"]})
    for i in range(0, len(records), 90):                       # integrated-embedding upserts are capped per request
        idx.upsert_records(namespace=ns, records=records[i:i + 90])
    store.mark_indexed([d["id"] for d in docs])
    return {"docs": len(docs), "chunks": len(records), "namespace": ns, "index": s["pinecone_index"]}


def search(query: str) -> list[dict[str, Any]]:
    idx, s = _index()
    res = idx.search(namespace=s["pinecone_namespace"],
                     query={"inputs": {"text": query[:1000]}, "top_k": int(s["top_k"])},
                     fields=["chunk_text", "title"])
    out = []
    for h in res.result.hits:
        f = h.fields or {}
        out.append({"title": f.get("title", ""), "text": f.get("chunk_text", ""), "score": float(h.score)})
    return out


def status() -> dict[str, Any]:
    try:
        pc = _pc()
        s = store.get_settings()
        if not pc.has_index(s["pinecone_index"]):
            return {"ok": True, "index_exists": False}
        _check_integrated(pc, s["pinecone_index"])
        stats = pc.Index(name=s["pinecone_index"]).describe_index_stats()
        ns = (stats.namespaces or {}).get(s["pinecone_namespace"])
        return {"ok": True, "index_exists": True, "vectors": getattr(ns, "vector_count", 0) if ns else 0}
    except (RagNotConfigured, RagIndexIncompatible) as e:
        return {"ok": False, "error": str(e)}
    except Exception as e:  # surface the provider message to the admin only
        return {"ok": False, "error": f"{type(e).__name__}: {str(e)[:300]}"}
