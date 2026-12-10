"""Spec 002: email + password and Google accounts through the real HTTP routes."""

from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient

from app import auth
from app.main import app


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("FIELD_SHIFT_DB", str(tmp_path / "farmers.sqlite3"))
    monkeypatch.delenv("GOOGLE_CLIENT_ID", raising=False)
    monkeypatch.delenv("GOOGLE_CLIENT_SECRET", raising=False)
    auth._failures.clear()
    return TestClient(app)


def register(c, email="ana@example.com", password="correct horse 42", name="Ana Quispe"):
    return c.post("/v1/auth/register", json={"name": name, "email": email, "password": password, "accept_privacy": True})


def test_password_hash_roundtrip():
    stored = auth.hash_password("s3cret-pass")
    assert stored.startswith("scrypt$") and "s3cret-pass" not in stored
    assert auth.verify_password("s3cret-pass", stored)
    assert not auth.verify_password("wrong", stored)
    assert not auth.verify_password("x", None) and not auth.verify_password("x", "garbage")


def test_everything_user_facing_requires_login(client):
    assert client.get("/v1/me").status_code == 401
    assert client.post("/v1/onboarding/demo", json={}).status_code == 401
    assert client.post("/v1/onboarding/guest").status_code == 410
    assert client.get("/v1/auth/providers").json() == {"password": True, "google": False}


def test_register_login_logout_cycle(client):
    resp = register(client)
    assert resp.status_code == 201
    cookie = resp.headers["set-cookie"]
    assert "HttpOnly" in cookie and "SameSite=lax" in cookie and f"Max-Age={auth.SESSION_TTL}" in cookie
    me = client.get("/v1/me").json()
    assert me["name"] == "Ana Quispe" and me["email"] == "ana@example.com"
    assert me["auth_methods"] == ["password"] and me["parcels"] == []

    csrf = me["csrf"]
    assert client.post("/v1/onboarding/demo", json={"region": "andes"}).status_code == 403
    assert client.post("/v1/onboarding/demo", json={"region": "andes"},
                       headers={"X-CSRF-Token": csrf}).status_code == 200
    assert len(client.get("/v1/me").json()["parcels"]) == 2
    assert client.get("/v1/me").json()["name"] == "Ana Quispe"  # demo does not rename the account

    assert client.post("/v1/auth/logout").status_code == 200
    assert client.get("/v1/me").status_code == 401

    other = TestClient(app)
    assert other.post("/v1/auth/login", json={"email": " ANA@example.com ", "password": "correct horse 42"}).status_code == 200
    assert len(other.get("/v1/me").json()["parcels"]) == 2


def test_register_validation_and_duplicates(client):
    assert register(client).status_code == 201
    assert register(TestClient(app), email="Ana@Example.com").status_code == 409
    assert register(TestClient(app), email="not-an-email").status_code == 422
    assert register(TestClient(app), email="b@example.com", password="short").status_code == 422


def test_wrong_password_is_generic_and_rate_limited(client):
    register(client)
    fresh = TestClient(app)
    wrong = fresh.post("/v1/auth/login", json={"email": "ana@example.com", "password": "nope-nope"})
    unknown = fresh.post("/v1/auth/login", json={"email": "ghost@example.com", "password": "nope-nope"})
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()
    for _ in range(9):
        fresh.post("/v1/auth/login", json={"email": "ana@example.com", "password": "nope-nope"})
    blocked = fresh.post("/v1/auth/login", json={"email": "ana@example.com", "password": "correct horse 42"})
    assert blocked.status_code == 429


def _google_env(monkeypatch, info):
    monkeypatch.setenv("GOOGLE_CLIENT_ID", "cid.apps.googleusercontent.com")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "secret")
    monkeypatch.setenv("PUBLIC_BASE_URL", "http://127.0.0.1:8000")
    seen = {}

    async def fake_userinfo(code, verifier, redirect_uri):
        seen.update(code=code, verifier=verifier, redirect_uri=redirect_uri)
        return info

    monkeypatch.setattr(auth, "google_userinfo", fake_userinfo)
    return seen


def _google_round_trip(c):
    start = c.get("/v1/auth/google/start", follow_redirects=False)
    assert start.status_code == 302
    query = parse_qs(urlparse(start.headers["location"]).query)
    assert query["code_challenge_method"] == ["S256"]
    assert query["redirect_uri"] == ["http://127.0.0.1:8000/v1/auth/google/callback"]
    return c.get(f"/v1/auth/google/callback?code=abc&state={query['state'][0]}", follow_redirects=False)


def test_google_creates_account_then_links_by_verified_email(client, monkeypatch):
    seen = _google_env(monkeypatch, {"sub": "g-1", "email": "ana@example.com", "email_verified": True, "name": "Ana G"})
    assert client.get("/v1/auth/providers").json()["google"] is True

    register(client)  # password account with the same email
    client.post("/v1/auth/logout")
    done = _google_round_trip(client)
    assert done.status_code == 302 and done.headers["location"] == "/"
    assert seen["code"] == "abc" and seen["verifier"]
    me = client.get("/v1/me").json()
    assert me["email"] == "ana@example.com" and me["auth_methods"] == ["password", "google"]

    newcomer = TestClient(app)
    monkeypatch.setattr(auth, "google_userinfo", _const({"sub": "g-2", "email": "new@example.com", "email_verified": True, "name": "Nuevo"}))
    assert _google_round_trip(newcomer).headers["location"] == "/"
    assert newcomer.get("/v1/me").json()["auth_methods"] == ["google"]


def test_google_rejects_bad_state_and_unverified_email(client, monkeypatch):
    _google_env(monkeypatch, {"sub": "g-3", "email": "x@example.com", "email_verified": False})
    client.get("/v1/auth/google/start", follow_redirects=False)
    bad_state = client.get("/v1/auth/google/callback?code=abc&state=forged", follow_redirects=False)
    assert bad_state.headers["location"] == "/entrar?auth_error=google"
    assert _google_round_trip(client).headers["location"] == "/entrar?auth_error=google"
    assert client.get("/v1/me").status_code == 401


def _const(value):
    async def fake(*_args):
        return value
    return fake


# ── Spec 004: hardening ──────────────────────────────────────────────────────
def test_public_contract_routes_are_rate_limited_per_ip(client, monkeypatch):
    monkeypatch.setenv("PUBLIC_RATE_LIMIT_PER_MIN", "3")
    for _ in range(3):
        assert client.post("/v1/alerts/check", json={}).status_code == 422  # limit counts before validation
    blocked = client.post("/v1/alerts/check", json={})
    assert blocked.status_code == 429 and int(blocked.headers["Retry-After"]) >= 1


def test_internal_callers_are_not_limited():
    from app import ratelimit
    assert ratelimit._internal("127.0.0.1") and ratelimit._internal("172.18.0.5")
    assert not ratelimit._internal("181.65.10.2") and not ratelimit._internal("testclient")


def test_secure_cookie_and_security_headers_behind_https_proxy(client):
    https = TestClient(app, base_url="https://yacha.example")
    resp = register(https, email="sec@example.com")
    assert "Secure" in resp.headers["set-cookie"]
    for header in ("X-Frame-Options", "X-Content-Type-Options", "Referrer-Policy", "Permissions-Policy"):
        assert header in resp.headers


# ── Spec 003: account & personal data ───────────────────────────────────────
def test_sessions_on_two_devices_coexist(client):
    register(client)
    phone = TestClient(app)
    assert phone.post("/v1/auth/login", json={"email": "ana@example.com", "password": "correct horse 42"}).status_code == 200
    assert client.get("/v1/me").status_code == 200 and phone.get("/v1/me").status_code == 200
    phone.post("/v1/auth/logout")
    assert phone.get("/v1/me").status_code == 401 and client.get("/v1/me").status_code == 200


def test_privacy_consent_is_required(client):
    resp = client.post("/v1/auth/register", json={"name": "Ana", "email": "a@example.com", "password": "correct horse 42"})
    assert resp.status_code == 422 and client.get("/v1/me").status_code == 401


def test_forgot_and_reset_password(client, monkeypatch):
    sent = []
    monkeypatch.setattr("app.mailer.send", lambda to, subject, body: sent.append((to, body)))
    register(client)
    other_device = TestClient(app)
    other_device.post("/v1/auth/login", json={"email": "ana@example.com", "password": "correct horse 42"})

    assert client.post("/v1/auth/password/forgot", json={"email": "ghost@example.com"}).json() == {"status": "sent"}
    assert sent == []
    assert client.post("/v1/auth/password/forgot", json={"email": "ANA@example.com"}).json() == {"status": "sent"}
    (to, body), = sent
    token = body.split("?reset=")[1].split()[0]
    assert to == "ana@example.com"

    fresh = TestClient(app)
    assert fresh.post("/v1/auth/password/reset", json={"token": token, "password": "brand new pass 7"}).status_code == 200
    assert fresh.get("/v1/me").status_code == 200
    assert other_device.get("/v1/me").status_code == 401  # all old sessions closed
    assert fresh.post("/v1/auth/password/reset", json={"token": token, "password": "again again 8"}).status_code == 400
    assert TestClient(app).post("/v1/auth/login", json={"email": "ana@example.com", "password": "correct horse 42"}).status_code == 401
    assert TestClient(app).post("/v1/auth/login", json={"email": "ana@example.com", "password": "brand new pass 7"}).status_code == 200


def test_forgot_is_limited_to_three_per_hour(client, monkeypatch):
    sent = []
    monkeypatch.setattr("app.mailer.send", lambda *a: sent.append(a))
    register(client)
    for _ in range(5):
        assert client.post("/v1/auth/password/forgot", json={"email": "ana@example.com"}).status_code == 200
    assert len(sent) == 3


def test_change_password_name_export_and_delete(client):
    csrf = register(client).json()["csrf"]
    h = {"X-CSRF-Token": csrf}
    laptop = TestClient(app)
    laptop.post("/v1/auth/login", json={"email": "ana@example.com", "password": "correct horse 42"})

    assert client.post("/v1/account/password", json={"current": "wrong", "new": "next pass 123"}, headers=h).status_code == 403
    assert client.post("/v1/account/password", json={"current": "correct horse 42", "new": "next pass 123"}, headers=h).status_code == 200
    assert client.get("/v1/me").status_code == 200 and laptop.get("/v1/me").status_code == 401

    assert client.put("/v1/account", json={"name": "Ana María"}, headers=h).json() == {"name": "Ana María"}
    client.post("/v1/onboarding/demo", json={"region": "andes"}, headers=h)

    outsider = TestClient(app)
    register(outsider, email="otro@example.com")
    export = client.get("/v1/account/export")
    assert export.status_code == 200 and "attachment" in export.headers["content-disposition"]
    data = export.json()
    assert data["account"]["name"] == "Ana María" and data["account"]["privacy_accepted_at"]
    assert len(data["parcels"]) == 2 and "otro@example.com" not in export.text

    assert client.request("DELETE", "/v1/account", json={"email": "otro@example.com"}, headers=h).status_code == 422
    assert client.request("DELETE", "/v1/account", json={"email": "ANA@example.com"}, headers=h).status_code == 200
    assert client.get("/v1/me").status_code == 401
    assert register(TestClient(app)).status_code == 201  # the email is free again
    assert outsider.get("/v1/me").status_code == 200


def test_google_only_account_can_set_a_password(client, monkeypatch):
    _google_env(monkeypatch, {"sub": "g-9", "email": "g@example.com", "email_verified": True, "name": "Gina"})
    _google_round_trip(client)
    csrf = client.get("/v1/me").json()["csrf"]
    assert client.post("/v1/account/password", json={"new": "fresh pass 99"}, headers={"X-CSRF-Token": csrf}).status_code == 200
    assert client.get("/v1/me").json()["auth_methods"] == ["password", "google"]
