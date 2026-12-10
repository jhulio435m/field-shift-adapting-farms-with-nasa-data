"""Account authentication: email + password (scrypt) and Google OpenID Connect.

Accounts live in the `farmers` table (see onboarding.connect) so parcels, bot
settings, session cookie and CSRF keep working unchanged.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import time
from collections import defaultdict, deque
from urllib.parse import urlencode
from uuid import uuid4

import httpx
from fastapi import HTTPException

from . import onboarding, ratelimit
from .onboarding import connect

SESSION_TTL = 7 * 86400
EMAIL = re.compile(r"^[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}$")
BAD_LOGIN = "Email o contraseña incorrectos"
_SCRYPT = (2**14, 8, 1)
_MAX_FAILURES, _WINDOW = 10, 15 * 60
_failures: dict[str, deque[float]] = defaultdict(deque)

GOOGLE_AUTH = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO = "https://openidconnect.googleapis.com/v1/userinfo"


# ── passwords ────────────────────────────────────────────────────────────────
def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def hash_password(password: str) -> str:
    n, r, p = _SCRYPT
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, n=n, r=r, p=p, dklen=32)
    return f"scrypt${n}${r}${p}${_b64(salt)}${_b64(digest)}"


def verify_password(password: str, stored: str | None) -> bool:
    try:
        algo, n, r, p, salt, digest = (stored or "").split("$")
        if algo != "scrypt":
            return False
        expected = _unb64(digest)
        got = hashlib.scrypt(password.encode(), salt=_unb64(salt), n=int(n), r=int(r), p=int(p),
                             dklen=len(expected))
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(got, expected)


_DUMMY_HASH = hash_password(secrets.token_urlsafe(16))


# ── sessions ─────────────────────────────────────────────────────────────────
def _issue_session(db: sqlite3.Connection, farmer_id: str) -> tuple[str, str]:
    return onboarding.issue_session(db, farmer_id, SESSION_TTL)


def _create_account(db: sqlite3.Connection, name: str, email: str,
                    password_hash: str | None, google_sub: str | None, language: str) -> str:
    farmer_id = str(uuid4())
    now = int(time.time())
    # Sign-up requires accepting the privacy policy (checkbox, or the notice under the Google button).
    db.execute(
        """INSERT INTO farmers(id, name, phone_digest, phone_last4, verified_at,
                               email, password_hash, google_sub, bot_language, privacy_accepted_at)
           VALUES(?,?,?,?,?,?,?,?,?,?)""",
        (farmer_id, name, "", "", now, email, password_hash, google_sub, language, now),
    )
    return farmer_id


def _clean_email(email: str) -> str:
    value = email.strip().lower()
    if len(value) > 254 or not EMAIL.fullmatch(value):
        raise HTTPException(status_code=422, detail="Email inválido")
    return value


def _clean_name(name: str) -> str:
    value = " ".join(name.split())
    if not 2 <= len(value) <= 100:
        raise HTTPException(status_code=422, detail="Nombre inválido")
    return value


def _check_password(password: str) -> str:
    if not 8 <= len(password) <= 128:
        raise HTTPException(status_code=422, detail="La contraseña debe tener entre 8 y 128 caracteres")
    return hash_password(password)


def register(name: str, email: str, password: str, language: str = "es",
             accept_privacy: bool = True) -> tuple[str, str]:
    if not accept_privacy:
        raise HTTPException(status_code=422, detail="Debes aceptar la política de privacidad")
    name, email = _clean_name(name), _clean_email(email)
    hashed = _check_password(password)
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        if db.execute("SELECT 1 FROM farmers WHERE email=?", (email,)).fetchone():
            raise HTTPException(status_code=409, detail="Ya existe una cuenta con ese email")
        farmer_id = _create_account(db, name, email, hashed, None, language)
        return _issue_session(db, farmer_id)


def _too_many(email: str) -> bool:
    attempts = _failures[email]
    cutoff = time.monotonic() - _WINDOW
    while attempts and attempts[0] < cutoff:
        attempts.popleft()
    return len(attempts) >= _MAX_FAILURES


def login(email: str, password: str) -> tuple[str, str]:
    email = email.strip().lower()
    if _too_many(email):
        raise HTTPException(status_code=429, detail="Demasiados intentos; espera quince minutos")
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT id, password_hash FROM farmers WHERE email=?", (email,)).fetchone()
        # Hash even for unknown emails so response time does not reveal which accounts exist.
        ok = verify_password(password, row["password_hash"] if row and row["password_hash"] else _DUMMY_HASH)
        if not row or not ok:
            _failures[email].append(time.monotonic())
            raise HTTPException(status_code=401, detail=BAD_LOGIN)
        _failures.pop(email, None)
        return _issue_session(db, row["id"])


def auth_methods(row) -> list[str]:
    methods = []
    if row["password_hash"]:
        methods.append("password")
    if row["google_sub"]:
        methods.append("google")
    return methods


# ── Google OpenID Connect (authorization code + PKCE) ───────────────────────
def google_enabled() -> bool:
    return bool(os.environ.get("GOOGLE_CLIENT_ID", "").strip() and os.environ.get("GOOGLE_CLIENT_SECRET", "").strip())


def google_authorize_url(redirect_uri: str) -> tuple[str, str, str]:
    """Return (url, state, code_verifier); the caller keeps state + verifier in a short cookie."""
    state = secrets.token_urlsafe(24)
    verifier = secrets.token_urlsafe(48)
    challenge = _b64(hashlib.sha256(verifier.encode()).digest())
    query = urlencode({
        "client_id": os.environ["GOOGLE_CLIENT_ID"].strip(),
        "redirect_uri": redirect_uri,
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
        "prompt": "select_account",
    })
    return f"{GOOGLE_AUTH}?{query}", state, verifier


async def google_userinfo(code: str, verifier: str, redirect_uri: str) -> dict:
    async with httpx.AsyncClient(timeout=10) as client:
        token = await client.post(GOOGLE_TOKEN, data={
            "code": code,
            "client_id": os.environ["GOOGLE_CLIENT_ID"].strip(),
            "client_secret": os.environ["GOOGLE_CLIENT_SECRET"].strip(),
            "redirect_uri": redirect_uri,
            "grant_type": "authorization_code",
            "code_verifier": verifier,
        })
        token.raise_for_status()
        info = await client.get(GOOGLE_USERINFO,
                                headers={"Authorization": f"Bearer {token.json()['access_token']}"})
        info.raise_for_status()
        return info.json()


def login_google(info: dict, language: str = "es") -> tuple[str, str]:
    sub = str(info.get("sub") or "")
    email = str(info.get("email") or "").strip().lower()
    if not sub or not email or info.get("email_verified") is not True:
        raise HTTPException(status_code=403, detail="Google no confirmó el email")
    name = " ".join(str(info.get("name") or email.split("@")[0]).split())[:100]
    if len(name) < 2:
        name = email.split("@")[0][:100].ljust(2, "_")
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT id FROM farmers WHERE google_sub=?", (sub,)).fetchone()
        if row is None:
            row = db.execute("SELECT id FROM farmers WHERE email=?", (email,)).fetchone()
            if row is not None:
                db.execute("UPDATE farmers SET google_sub=? WHERE id=?", (sub, row["id"]))
        farmer_id = row["id"] if row else _create_account(db, name, email, None, sub, language)
        return _issue_session(db, farmer_id)


# ── password reset (spec 003) ────────────────────────────────────────────────
RESET_TTL = 30 * 60


def forgot_password(email: str) -> tuple[str, str, str] | None:
    """Return (email, reset token, language) for an existing account, else None. Max 3 per email per hour."""
    email = email.strip().lower()
    try:
        ratelimit.check("forgot", email, 3, 3600)
    except HTTPException:
        return None
    token = secrets.token_urlsafe(32)
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT id, bot_language FROM farmers WHERE email=?", (email,)).fetchone()
        if row is None:
            return None
        db.execute("UPDATE farmers SET reset_digest=?, reset_expires=? WHERE id=?",
                   (hashlib.sha256(token.encode()).hexdigest(), int(time.time()) + RESET_TTL, row["id"]))
    return email, token, row["bot_language"] or "es"


def reset_password(token: str, password: str) -> tuple[str, str]:
    hashed = _check_password(password)
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT id, email FROM farmers WHERE reset_digest=? AND reset_expires>=?",
                         (hashlib.sha256(token.encode()).hexdigest(), int(time.time()))).fetchone()
        if row is None:
            raise HTTPException(status_code=400, detail="Enlace vencido o ya utilizado")
        db.execute("UPDATE farmers SET password_hash=?, reset_digest=NULL, reset_expires=NULL WHERE id=?",
                   (hashed, row["id"]))
        onboarding.end_sessions(db, row["id"])
        _failures.pop(row["email"], None)
        return _issue_session(db, row["id"])


# ── account self-service (spec 003) ─────────────────────────────────────────
def change_password(account: dict, current: str | None, new: str) -> None:
    if account["password_hash"] and not verify_password(current or "", account["password_hash"]):
        raise HTTPException(status_code=403, detail="La contraseña actual no es correcta")
    hashed = _check_password(new)
    with connect() as db:
        db.execute("UPDATE farmers SET password_hash=? WHERE id=?", (hashed, account["id"]))
        # Other devices must sign in again; the current session stays.
        db.execute("DELETE FROM sessions WHERE farmer_id=? AND csrf<>?", (account["id"], account["csrf"]))


def update_name(account: dict, name: str) -> str:
    name = _clean_name(name)
    with connect() as db:
        db.execute("UPDATE farmers SET name=? WHERE id=?", (name, account["id"]))
    return name


def export_account(account: dict) -> dict:
    with connect() as db:
        analyses = [
            {"parcel_id": r["parcel_id"], "captured_at": r["captured_at"], "result": json.loads(r["response_json"])}
            for r in db.execute(
                """SELECT a.parcel_id, a.captured_at, a.response_json FROM parcel_analyses a
                   JOIN parcels p ON p.id = a.parcel_id WHERE p.farmer_id=? ORDER BY a.id""",
                (account["id"],),
            )
        ] if db.execute("SELECT 1 FROM sqlite_master WHERE name='parcel_analyses'").fetchone() else []
    return {
        "exported_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "account": {
            "name": account["name"],
            "email": account["email"],
            "auth_methods": auth_methods(account),
            "created_at": account["verified_at"],
            "privacy_accepted_at": account["privacy_accepted_at"],
        },
        "bot_config": onboarding.bot_config(account),
        "parcels": onboarding.list_parcels(account["id"]),
        "analyses": analyses,
    }


def delete_account(account: dict, confirm_email: str) -> None:
    if (account["email"] or "") != confirm_email.strip().lower():
        raise HTTPException(status_code=422, detail="Escribe el email de tu cuenta para confirmar")
    with connect() as db:
        db.execute("BEGIN IMMEDIATE")
        if db.execute("SELECT 1 FROM sqlite_master WHERE name='parcel_analyses'").fetchone():
            db.execute("DELETE FROM parcel_analyses WHERE parcel_id IN (SELECT id FROM parcels WHERE farmer_id=?)",
                       (account["id"],))
        db.execute("DELETE FROM parcels WHERE farmer_id=?", (account["id"],))
        onboarding.end_sessions(db, account["id"])
        db.execute("DELETE FROM farmers WHERE id=?", (account["id"],))
