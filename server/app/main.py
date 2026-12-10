"""Portfólio TEDSP: static site + personal agent API + admin panel (path from ADMIN_PATH)."""
from __future__ import annotations

import json
import re
import time
import uuid
from collections import defaultdict, deque
from typing import Any

import httpx
from fastapi import Depends, FastAPI, File, HTTPException, Request, Response, UploadFile
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from . import agent, auth, config, rag, seed, store

seed.run()
app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)


# ---------------------------------------------------------------- utils ----
class Limiter:
    def __init__(self) -> None:
        self.hits: dict[str, deque[float]] = defaultdict(deque)

    def allow(self, key: str, limit: int, window: float) -> bool:
        now, q = time.time(), self.hits[key]
        while q and q[0] < now - window:
            q.popleft()
        if len(q) >= limit:
            return False
        q.append(now)
        return True


limiter = Limiter()
daily = {"day": "", "count": 0}


def client_ip(req: Request) -> str:
    if config.TRUST_PROXY > 0:
        parts = [p.strip() for p in req.headers.get("x-forwarded-for", "").split(",") if p.strip()]
        if parts:
            return parts[-config.TRUST_PROXY] if len(parts) >= config.TRUST_PROXY else parts[0]
    return req.client.host if req.client else "?"


@app.middleware("http")
async def security_headers(request: Request, call_next):
    resp = await call_next(request)
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    if request.url.path.startswith((config.ADMIN_PATH, "/api/admin", "/admin-assets")):
        resp.headers["X-Robots-Tag"] = "noindex, nofollow"
        resp.headers["Cache-Control"] = "no-store"
        resp.headers["Content-Security-Policy"] = "default-src 'self'; img-src 'self' data:; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; frame-ancestors 'none'"
        resp.headers["X-Frame-Options"] = "DENY"
    return resp


def is_admin(req: Request) -> bool:
    return auth.valid_session(req.cookies.get(auth.COOKIE))


def require_admin(req: Request) -> None:
    if not is_admin(req):
        raise HTTPException(401, "login necessário")
    if req.method not in ("GET", "HEAD") and req.headers.get("x-admin") != "1":
        raise HTTPException(403, "cabeçalho ausente")   # CSRF guard on top of SameSite=Strict


# ------------------------------------------------------------ public API ----
@app.get("/api/projects")
def public_projects() -> dict[str, Any]:
    s = store.get_settings()
    available = bool(s.get("agent_enabled", True) and agent.provider_key(s))
    return {
        "projects": store.list_projects(include_hidden=False),
        "agent": {
            "available": available,
            "welcome_pt": s["welcome_pt"], "welcome_en": s["welcome_en"],
            "suggestions_pt": s["suggestions_pt"], "suggestions_en": s["suggestions_en"],
        },
    }


class Msg(BaseModel):
    role: str
    content: str = Field(max_length=1500)


class ChatIn(BaseModel):
    messages: list[Msg] = Field(max_length=24)
    lang: str = "pt"
    page: str = Field(default="", max_length=80)   # what the visitor is looking at, e.g. "trabalhos:<id>"


@app.post("/api/agent/chat")
async def chat(body: ChatIn, request: Request):
    msgs = [{"role": m.role, "content": m.content.strip()} for m in body.messages
            if m.role in ("user", "assistant") and m.content.strip()][-12:]
    if not msgs or msgs[-1]["role"] != "user":
        raise HTTPException(400, "mensagem inválida")
    if len(msgs[-1]["content"]) > 800 or sum(len(m["content"]) for m in msgs) > 8000:
        raise HTTPException(413, "mensagem longa demais")

    s = store.get_settings()
    if not is_admin(request):
        ip = client_ip(request)
        if not limiter.allow("chat:" + ip, int(s["rate_per_10min"]), 600):
            raise HTTPException(429, "muitas mensagens; tente de novo em alguns minutos")
        today = time.strftime("%Y-%m-%d")
        if daily["day"] != today:
            daily.update(day=today, count=0)
        if daily["count"] >= int(s["daily_cap"]):
            raise HTTPException(429, "limite diário do agente atingido")
        daily["count"] += 1

    lang = "en" if body.lang == "en" else "pt"

    async def stream():
        try:
            async for ev in agent.answer(msgs, lang, body.page):
                yield "data: " + json.dumps(ev, ensure_ascii=False) + "\n\n"
        except agent.AgentUnavailable as e:
            print("agent unavailable:", e)
            yield "data: " + json.dumps({"error": "unavailable"}) + "\n\n"
        except Exception as e:  # never leak provider details to visitors
            print("agent error:", type(e).__name__, e)
            yield "data: " + json.dumps({"error": "failed"}) + "\n\n"

    return StreamingResponse(stream(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


# ----------------------------------------------------------------- admin ----
def admin_page():
    return FileResponse(config.ADMIN_DIR / "admin.html")


for _p in (config.ADMIN_PATH, config.ADMIN_PATH + "/"):
    app.add_api_route(_p, admin_page, methods=["GET"], include_in_schema=False)


app.mount("/admin-assets", StaticFiles(directory=config.ADMIN_DIR), name="admin-assets")


class LoginIn(BaseModel):
    email: str = Field(max_length=200)
    password: str = Field(max_length=200)


@app.post("/api/admin/login")
def login(body: LoginIn, request: Request, response: Response):
    if request.headers.get("x-admin") != "1":
        raise HTTPException(403, "cabeçalho ausente")
    if not limiter.allow("login:" + client_ip(request), 8, 900):
        raise HTTPException(429, "muitas tentativas; aguarde 15 minutos")
    if not auth.check_login(body.email, body.password):
        time.sleep(0.6)
        raise HTTPException(401, "e-mail ou senha incorretos")
    response.set_cookie(auth.COOKIE, auth.make_session(), max_age=auth.TTL, httponly=True,
                        secure=config.COOKIE_SECURE, samesite="strict", path="/")
    return {"ok": True}


@app.post("/api/admin/logout")
def logout(response: Response):
    response.delete_cookie(auth.COOKIE, path="/")
    return {"ok": True}


@app.get("/api/admin/me")
def me(request: Request):
    return {"admin": is_admin(request)}


@app.get("/api/admin/settings", dependencies=[Depends(require_admin)])
def get_settings():
    return store.public_settings(store.get_settings())


@app.put("/api/admin/settings", dependencies=[Depends(require_admin)])
def put_settings(values: dict[str, Any]):
    clean: dict[str, Any] = {}
    for k, v in values.items():
        if k not in store.DEFAULT_SETTINGS:
            continue
        if k in store.SECRET_KEYS:
            if v == "__clear__":
                clean[k] = ""
            elif isinstance(v, str) and v.strip():
                clean[k] = v.strip()
            continue
        default = store.DEFAULT_SETTINGS[k]
        try:
            if isinstance(default, bool):
                clean[k] = bool(v)
            elif isinstance(default, int):
                clean[k] = max(0, int(v))
            elif isinstance(default, float):
                clean[k] = min(2.0, max(0.0, float(v)))
            elif isinstance(default, list):
                clean[k] = [str(x)[:120] for x in v][:6]
            else:
                clean[k] = str(v)[:8000]
        except (TypeError, ValueError):
            raise HTTPException(400, f"valor inválido em {k}")
    allowed = {"llm_provider": ("openrouter", "anthropic"), "anthropic_effort": agent.ANTHROPIC_EFFORTS,
               "embed_model": rag.INTEGRATED_MODELS}
    for k, ok in allowed.items():
        if k in clean and clean[k] not in ok:
            raise HTTPException(400, f"valor inválido em {k}: use {', '.join(ok)}")
    if "pinecone_index" in clean:
        clean["pinecone_index"] = clean["pinecone_index"].strip().lower()
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,44}", clean["pinecone_index"]):
            raise HTTPException(400, "nome de índice inválido: use letras minúsculas, números e hífen")
    store.set_settings(clean)
    return store.public_settings(store.get_settings())


@app.get("/api/admin/status", dependencies=[Depends(require_admin)])
async def status():
    return {"pinecone": await run_in_threadpool(rag.status),
            "provider": agent.provider(),
            "openrouter_key": bool(store.secret("openrouter_api_key")),
            "anthropic_key": bool(store.secret("anthropic_api_key")),
            "docs": len(store.list_docs())}


@app.get("/api/admin/models", dependencies=[Depends(require_admin)])
async def models():
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.get("https://openrouter.ai/api/v1/models")
    if r.status_code != 200:
        raise HTTPException(502, "não foi possível listar os modelos")
    data = r.json().get("data", [])
    return sorted(({"id": m["id"], "name": m.get("name", m["id"])} for m in data), key=lambda m: m["id"])


# projects
@app.get("/api/admin/projects", dependencies=[Depends(require_admin)])
def admin_projects():
    return store.list_projects(include_hidden=True)


@app.post("/api/admin/projects", dependencies=[Depends(require_admin)])
def create_project(p: dict[str, Any]):
    p.pop("id", None)
    return {"id": store.save_project(p)}


@app.put("/api/admin/projects/{pid}", dependencies=[Depends(require_admin)])
def update_project(pid: str, p: dict[str, Any]):
    p["id"] = pid
    return {"id": store.save_project(p)}


@app.delete("/api/admin/projects/{pid}", dependencies=[Depends(require_admin)])
def remove_project(pid: str):
    store.delete_project(pid)
    return {"ok": True}


@app.post("/api/admin/projects/order", dependencies=[Depends(require_admin)])
def order_projects(ids: list[str]):
    store.reorder_projects(ids)
    return {"ok": True}


SIGS = {b"\xff\xd8\xff": ".jpg", b"\x89PNG\r\n\x1a\n": ".png", b"RIFF": ".webp"}


@app.post("/api/admin/upload", dependencies=[Depends(require_admin)])
async def upload(file: UploadFile = File(...)):
    data = await file.read(3_000_001)
    if len(data) > 3_000_000:
        raise HTTPException(413, "imagem acima de 3 MB")
    ext = next((e for sig, e in SIGS.items() if data.startswith(sig)), None)
    if ext == ".webp" and data[8:12] != b"WEBP":
        ext = None
    if not ext:
        raise HTTPException(415, "use JPG, PNG ou WebP")
    name = uuid.uuid4().hex[:16] + ext
    (config.UPLOADS / name).write_bytes(data)
    return {"path": "/uploads/" + name}


# knowledge base
@app.get("/api/admin/docs", dependencies=[Depends(require_admin)])
def docs():
    return store.list_docs()


@app.post("/api/admin/docs", dependencies=[Depends(require_admin)])
def create_doc(d: dict[str, Any]):
    d.pop("id", None)
    return {"id": store.save_doc(d)}


@app.put("/api/admin/docs/{did}", dependencies=[Depends(require_admin)])
def update_doc(did: str, d: dict[str, Any]):
    d["id"] = did
    return {"id": store.save_doc(d)}


@app.delete("/api/admin/docs/{did}", dependencies=[Depends(require_admin)])
def remove_doc(did: str):
    store.delete_doc(did)
    return {"ok": True}


@app.post("/api/admin/reindex", dependencies=[Depends(require_admin)])
async def reindex():
    try:
        return await run_in_threadpool(rag.reindex_all)
    except rag.RagIndexIncompatible as e:
        raise HTTPException(400, f"Pinecone: {e}")
    except rag.RagNotConfigured as e:
        raise HTTPException(400, str(e))
    except Exception as e:
        raise HTTPException(502, f"Pinecone: {type(e).__name__}: {str(e)[:300]}")


@app.exception_handler(HTTPException)
async def http_error(_: Request, exc: HTTPException):
    return JSONResponse({"error": exc.detail}, status_code=exc.status_code)


# ---------------------------------------------------------------- static ----
app.mount("/uploads", StaticFiles(directory=config.UPLOADS), name="uploads")
app.mount("/", StaticFiles(directory=config.SITE_DIR, html=True), name="site")
