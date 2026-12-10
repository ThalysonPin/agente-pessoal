"""First-run content: the project list and the knowledge base documents.

The real lists live outside the code (server/seed_projects.json and server/knowledge/*.md, both gitignored);
without them the panel starts with just the agent item and an example document."""
from __future__ import annotations

import json

from . import config, store

DEFAULT_PROJECTS = [
    {'kind': 'agent', 'name_pt': 'Meu agente pessoal', 'name_en': 'My personal agent', 'status_pt': 'Converse agora · Python, RAG e Pinecone', 'status_en': 'Talk to it now · Python, RAG and Pinecone', 'desc_pt': 'Um agente de IA que responde sobre a minha experiência, meus projetos e como eu trabalho. Python, RAG com Pinecone e LLM via OpenRouter.', 'desc_en': 'An AI agent that answers questions about my experience, projects and how I work. Python, RAG with Pinecone and an LLM through OpenRouter.', 'url': '', 'link_kind': 'none', 'docs_url': 'https://github.com/ThalysonPin/agente-pessoal', 'shot_d': '', 'shot_m': ''},
]


def run() -> None:
    store.init()
    if store.count_projects() == 0:
        projects = json.loads(config.SEED_PROJECTS.read_text(encoding="utf-8")) if config.SEED_PROJECTS.exists() else DEFAULT_PROJECTS
        for p in projects:
            store.save_project({"visible": True, **p})
    if store.count_docs() == 0:
        files = sorted(f for f in config.KNOWLEDGE_DIR.glob("*.md") if not f.name.startswith("_"))
        files = files or sorted(config.KNOWLEDGE_DIR.glob("_*.md"))
        for f in files:
            text = f.read_text(encoding="utf-8")
            title = text.splitlines()[0].lstrip("# ").strip() if text.startswith("#") else f.stem
            store.save_doc({"id": f.stem, "title": title, "body": text})
