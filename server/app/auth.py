"""Admin login: scrypt password hash (stdlib) + HMAC-signed session cookie."""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import time

from . import config

COOKIE = "tedsp_admin"
TTL = 12 * 3600


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.scrypt(password.encode(), salt=salt, n=2**14, r=8, p=1, dklen=32)
    return "scrypt$16384$8$1$" + base64.b64encode(salt).decode() + "$" + base64.b64encode(dk).decode()


def verify_password(password: str, stored: str) -> bool:
    try:
        algo, n, r, p, salt_b64, dk_b64 = stored.split("$")
        if algo != "scrypt":
            return False
        dk = hashlib.scrypt(password.encode(), salt=base64.b64decode(salt_b64), n=int(n), r=int(r), p=int(p), dklen=32)
        return hmac.compare_digest(dk, base64.b64decode(dk_b64))
    except Exception:
        return False


def check_login(email: str, password: str) -> bool:
    if not (config.ADMIN_EMAIL and config.ADMIN_PASSWORD_HASH):
        return False
    ok_email = hmac.compare_digest(email.strip().lower().encode(), config.ADMIN_EMAIL.encode())
    ok_pass = verify_password(password, config.ADMIN_PASSWORD_HASH)   # always run, constant-ish time
    return ok_email and ok_pass


def _sign(payload: bytes) -> str:
    return base64.urlsafe_b64encode(hmac.new(config.SESSION_SECRET.encode(), payload, hashlib.sha256).digest()).decode().rstrip("=")


def make_session() -> str:
    payload = base64.urlsafe_b64encode(json.dumps({"sub": "admin", "exp": int(time.time()) + TTL}).encode()).decode().rstrip("=")
    return payload + "." + _sign(payload.encode())


def valid_session(token: str | None) -> bool:
    if not token or "." not in token or not config.SESSION_SECRET:
        return False
    payload, sig = token.rsplit(".", 1)
    if not hmac.compare_digest(sig, _sign(payload.encode())):
        return False
    try:
        data = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        return data.get("sub") == "admin" and int(data.get("exp", 0)) > time.time()
    except Exception:
        return False
