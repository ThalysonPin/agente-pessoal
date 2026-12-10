"""Runtime configuration. Values come from the environment (or a local .env file)."""
from __future__ import annotations

import os
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]          # portfolio-pessoal/
SERVER = ROOT / "server"


def _load_dotenv() -> None:
    for p in (ROOT / ".env", SERVER / ".env"):
        if not p.exists():
            continue
        for line in p.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


_load_dotenv()


def env(name: str, default: str = "") -> str:
    return os.environ.get(name, default)


SITE_DIR = Path(env("SITE_DIR", str(ROOT / "dist")))  # ONLY the built site; never the project root (it holds .env and data)
DATA_DIR = Path(env("DATA_DIR", str(ROOT / "data")))  # sqlite + uploads (a Docker volume in prod)
UPLOADS = DATA_DIR / "uploads"
DB_PATH = DATA_DIR / "agent.db"
KNOWLEDGE_DIR = Path(env("KNOWLEDGE_DIR", str(SERVER / "knowledge")))   # first-run documents (*.md; files starting with _ are skipped)
SEED_PROJECTS = Path(env("SEED_PROJECTS", str(SERVER / "seed_projects.json")))  # optional first-run project list
ADMIN_DIR = SERVER / "admin"

# Panel URL path. Keep the real value in .env so it is not published with the code.
ADMIN_PATH = "/" + (env("ADMIN_PATH", "admin").strip().strip("/") or "admin")
ADMIN_EMAIL = env("ADMIN_EMAIL").strip().lower()
ADMIN_PASSWORD_HASH = env("ADMIN_PASSWORD_HASH")
SESSION_SECRET = env("SESSION_SECRET")
COOKIE_SECURE = env("COOKIE_SECURE", "0") == "1"
# Number of reverse proxies in front of the app (0 = none). Each proxy appends to X-Forwarded-For, so the
# visitor IP is the N-th entry from the right; the leftmost entries can be forged by the visitor.
TRUST_PROXY = int(env("TRUST_PROXY", "0") or 0)
PUBLIC_URL = env("PUBLIC_URL", "https://tedsptech.com")

# Keys may come from the environment; if empty, the admin panel can store them.
OPENROUTER_API_KEY = env("OPENROUTER_API_KEY")
ANTHROPIC_API_KEY = env("ANTHROPIC_API_KEY")
PINECONE_API_KEY = env("PINECONE_API_KEY")

DATA_DIR.mkdir(parents=True, exist_ok=True)
UPLOADS.mkdir(parents=True, exist_ok=True)
