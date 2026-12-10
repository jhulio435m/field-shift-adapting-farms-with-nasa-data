"""FastAPI entrypoint for the YACHA NASA Geo-Agro Decision-Support Engine."""

from __future__ import annotations
from .languages import translate_model, normalize_language, choose_text

from . import analysis_store

import asyncio
from contextlib import asynccontextmanager
import hashlib
import hmac
import json
import os
from pathlib import Path
import time
from uuid import uuid4

import httpx

from fastapi import BackgroundTasks, Cookie, Depends, FastAPI, Header, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, PlainTextResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from .correlation import fetch_historical_correlation
from .extremes import fetch_climate_extremes
from .forecast_alerts import WeeklyAlertSummary, fetch_weekly_alerts
from .nasa_power import build_diagnosis, fetch_parcel_environment
from .localization import alert_en, comparison_en, diagnosis_en
from . import auth, kusi_llm, mailer, ratelimit, messaging, onboarding, projections, speech
from .parcel_location import parcel_location
from .rotation_engine import compare_rotations
from .schemas import (
    AlertCheckRequest,
    Language,
    BotConfigRequest,
    KusiCapabilityRequest,
    KusiCapabilityResponse,
    KusiChatRequest,
    KusiChatResponse,
    ParcelDiagnoseRequest,
    ParcelDiagnoseResponse,
    RotationCompareRequest,
    RotationCompareResponse,
    FarmerStartRequest,
    KusiVerifyProof,
    ClaimRequest,
    ParcelCreateRequest,
    ScenarioRequest,
    DemoStartRequest,
    AuthRegisterRequest,
    AuthLoginRequest,
    PasswordForgotRequest,
    PasswordResetRequest,
    PasswordChangeRequest,
    AccountUpdateRequest,
    AccountDeleteRequest,
)

FRONTEND_DIST_DIR = Path(__file__).resolve().parents[2] / "frontend" / "dist"

@asynccontextmanager
async def lifespan(_: FastAPI):
    with onboarding.connect() as db:
        analysis_store.initialize(db)
    messaging.set_diagnoser(_diagnose_for_chat)
    poller = asyncio.create_task(messaging.telegram_poll_forever()) if os.environ.get("TELEGRAM_BOT_TOKEN", "").strip() else None
    try:
        yield
    finally:
        if poller:
            poller.cancel()


app = FastAPI(
    title="YACHA — Sistema Adaptador al Cambio Climatico (NASA)",
    version="1.1.0",
    lifespan=lifespan,
    description=(
        "Motor Geo-Agro de apoyo a la decision para rotacion de cultivos basado en "
        "NASA POWER (clima, humedad de suelo, evapotranspiracion), DEM/SRTM (pendiente/erosion) "
        "y alertas de lluvia/tormenta/helada a 7 dias. Integrable via OpenAPI con Kusi Kusi y Telegram."
    ),
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Alias hosts (e.g. www.yacha.soryntel.com, which has no edge TLS cert) → permanent redirect to the canonical HTTPS URL.
_REDIRECT_HOSTS = {h.strip().lower() for h in os.environ.get("REDIRECT_HOSTS", "").split(",") if h.strip()}
_CANONICAL_URL = os.environ.get("CANONICAL_URL", "").strip().rstrip("/")


@app.middleware("http")
async def redirect_alias_hosts(request: Request, call_next):
    host = request.headers.get("host", "").split(":")[0].lower()
    if _CANONICAL_URL and host in _REDIRECT_HOSTS:
        target = _CANONICAL_URL + request.url.path + (f"?{request.url.query}" if request.url.query else "")
        return RedirectResponse(target, status_code=301)
    return await call_next(request)


# Spec 004: public NASA contract routes and auth routes are limited per client IP.
PUBLIC_LIMIT = Depends(ratelimit.per_ip("public", 30, env="PUBLIC_RATE_LIMIT_PER_MIN"))
AUTH_LIMIT = Depends(ratelimit.per_ip("auth", 20))

_SECURITY_HEADERS = {
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",  # OSM tiles require the origin; path/query never leave
    "Permissions-Policy": "geolocation=(self), microphone=(self), camera=()",
}


@app.middleware("http")
async def security_headers(request: Request, call_next):
    response = await call_next(request)
    for name, value in _SECURITY_HEADERS.items():
        response.headers.setdefault(name, value)
    return response


if (FRONTEND_DIST_DIR / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=FRONTEND_DIST_DIR / "assets"), name="frontend-assets")
# 3D crop/fauna models copied from frontend/public (Vite serves them in dev; FastAPI must in Docker).
# Landing-page product screenshots (frontend/public/landing).
if (FRONTEND_DIST_DIR / "landing").is_dir():
    app.mount("/landing", StaticFiles(directory=FRONTEND_DIST_DIR / "landing"), name="frontend-landing")
if (FRONTEND_DIST_DIR / "models").is_dir():
    app.mount("/models", StaticFiles(directory=FRONTEND_DIST_DIR / "models"), name="frontend-models")


@app.get("/", include_in_schema=False)
async def serve_ui() -> FileResponse:
    dist_index = FRONTEND_DIST_DIR / "index.html"
    if not dist_index.is_file():
        raise HTTPException(status_code=503, detail="Frontend no compilado: ejecuta `npm run build` en frontend/")
    return FileResponse(dist_index)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "service": "field-shift-nasa", "version": "1.1.0"}


@app.post("/v1/alerts/check", response_model=WeeklyAlertSummary, dependencies=[PUBLIC_LIMIT])
async def check_weekly_alerts(req: AlertCheckRequest) -> WeeklyAlertSummary:
    alerts = (await fetch_weekly_alerts(req.lat, req.lon)).model_copy(deep=True)
    if req.language != "es":
        alert_en(alerts)
    return translate_model(alerts, req.language)


@app.post("/v1/parcel/diagnose", response_model=ParcelDiagnoseResponse, dependencies=[PUBLIC_LIMIT])
async def diagnose_parcel(req: ParcelDiagnoseRequest) -> ParcelDiagnoseResponse:
    (raw, live, source, terrain), alerts, corr, extremes = await asyncio.gather(
        fetch_parcel_environment(req.lat, req.lon),
        fetch_weekly_alerts(req.lat, req.lon),
        fetch_historical_correlation(req.lat, req.lon),
        fetch_climate_extremes(req.lat, req.lon),
    )
    if not live:
        raise HTTPException(status_code=503, detail="NASA POWER no disponible; no se genera un diagnostico con datos sinteticos")
    diag = build_diagnosis(
        lat=req.lat,
        lon=req.lon,
        raw_params=raw,
        live_nasa_data=live,
        data_source=source,
        terrain=terrain,
        soil_texture=req.soil_texture,
        rain_delta_pct=req.rain_delta_pct,
        temp_delta_c=req.temp_delta_c,
    )
    diag.weekly_alerts = alerts.model_copy(deep=True)
    diag.historical_correlation = corr.model_copy(deep=True)
    diag.climate_extremes = extremes.model_copy(deep=True)
    if req.language != "es":
        diagnosis_en(diag, req.rain_delta_pct, req.temp_delta_c)
    return translate_model(diag, req.language)


@app.post("/v1/rotations/compare", response_model=RotationCompareResponse, dependencies=[PUBLIC_LIMIT])
async def compare_parcel_rotations(req: RotationCompareRequest) -> RotationCompareResponse:
    (raw, live, source, terrain), alerts, corr, extremes = await asyncio.gather(
        fetch_parcel_environment(req.lat, req.lon),
        fetch_weekly_alerts(req.lat, req.lon),
        fetch_historical_correlation(req.lat, req.lon),
        fetch_climate_extremes(req.lat, req.lon),
    )
    if not live:
        raise HTTPException(status_code=503, detail="NASA POWER no disponible; no se generan recomendaciones con datos sinteticos")
    diagnosis = build_diagnosis(
        lat=req.lat,
        lon=req.lon,
        raw_params=raw,
        live_nasa_data=live,
        data_source=source,
        terrain=terrain,
        soil_texture=req.soil_texture,
        rain_delta_pct=req.rain_delta_pct,
        temp_delta_c=req.temp_delta_c,
    )
    diagnosis.weekly_alerts = alerts.model_copy(deep=True)
    diagnosis.historical_correlation = corr.model_copy(deep=True)
    diagnosis.climate_extremes = extremes.model_copy(deep=True)
    strategies = compare_rotations(
        diagnosis=diagnosis,
        current_crop=req.current_crop,
        irrigation=req.irrigation,
        priority=req.priority,
        soil_texture=req.soil_texture,
        has_livestock=req.has_livestock,
    )
    comparison = RotationCompareResponse(
        diagnosis=diagnosis,
        strategies=strategies,
        human_judgment_reminder=(
            "Indice y calendario orientativos basados en reglas; faltan fechas de siembra, datos de suelo y validacion local. "
            "La herramienta no reemplaza la experiencia del agricultor ni la revision del agronomo local."
        ),
    )
    if req.language != "es":
        comparison_en(comparison, req.current_crop, req.soil_texture,
                      req.rain_delta_pct, req.temp_delta_c)
    return translate_model(comparison, req.language)


@app.post("/v1/scenarios/simulate", response_model=RotationCompareResponse, dependencies=[PUBLIC_LIMIT])
async def simulate_climate_scenario(req: RotationCompareRequest) -> RotationCompareResponse:
    """Simula cambios de lluvia (%) y temperatura (C) en tiempo real."""
    return await compare_parcel_rotations(req)


@app.post("/v1/kusi/capability", response_model=KusiCapabilityResponse, dependencies=[PUBLIC_LIMIT])
async def execute_for_kusi_kusi(req: KusiCapabilityRequest) -> KusiCapabilityResponse:
    """Structured evidence for Kusi Kusi; the AI layer writes the user-facing answer."""
    comparison = await compare_parcel_rotations(
        RotationCompareRequest(
            lat=req.lat,
            lon=req.lon,
            current_crop=req.current_crop,
            irrigation=req.irrigation,
            priority=req.priority,
            soil_texture=req.soil_texture,
            has_livestock=req.has_livestock,
            language=req.language,
        )
    )
    diag = comparison.diagnosis
    return KusiCapabilityResponse(
        strategies_count=len(comparison.strategies),
        live_nasa_data=diag.live_nasa_data,
        live_terrain_data=diag.terrain.live_terrain_data,
        raw_comparison=comparison,
    )


@app.post("/v1/kusi/chat", response_model=KusiChatResponse)
async def kusi_chat(
    req: KusiChatRequest,
    field_shift_session: str | None = Cookie(default=None),
    x_csrf_token: str | None = Header(default=None),
) -> KusiChatResponse:
    """LLM reply for the phone simulator (OpenAI-compatible API). 503 when unavailable so the UI falls back to rules."""
    farmer = onboarding.farmer(field_shift_session)
    onboarding.require_csrf(farmer, x_csrf_token)
    try:
        reply, model = await kusi_llm.chat_reply(
            req.message,
            req.context,
            [t.model_dump() for t in req.history],
            language=req.language,
            audience=req.audience,
        )
    except kusi_llm.LLMUnavailable as exc:
        raise HTTPException(status_code=503, detail="LLM no disponible") from exc
    return KusiChatResponse(reply=reply, model=model)


@app.post("/v1/kusi/transcribe")
async def kusi_transcribe(
    request: Request,
    language: Language | None = None,
    field_shift_session: str | None = Cookie(default=None),
    x_csrf_token: str | None = Header(default=None),
) -> dict[str, str]:
    """Transcribe a simulator voice note (raw audio body). The bot then answers in text, never audio."""
    farmer = onboarding.farmer(field_shift_session)
    onboarding.require_csrf(farmer, x_csrf_token)
    content_type = request.headers.get("content-type", "")
    if not content_type.startswith("audio/"):
        raise HTTPException(status_code=415, detail="Formato de audio no soportado")
    body = bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body) > speech.MAX_AUDIO_BYTES:
            raise HTTPException(status_code=413, detail="Audio demasiado largo")
    try:
        text = await speech.transcribe(bytes(body), content_type, language)
    except speech.TranscriptionUnavailable as exc:
        raise HTTPException(status_code=503, detail="Transcripcion no disponible") from exc
    return {"text": text}


async def _diagnose_for_chat(lat: float, lon: float, language: str) -> dict | None:
    """Same NASA diagnosis as the map, for a location shared in WhatsApp/Telegram. None when NASA is down."""
    try:
        diag = await diagnose_parcel(ParcelDiagnoseRequest(lat=lat, lon=lon, language=normalize_language(language)))
    except HTTPException:
        return None
    return diag.model_dump(mode="json")


@app.get("/v1/whatsapp/webhook", include_in_schema=False)
async def whatsapp_verify(
    mode: str | None = Query(default=None, alias="hub.mode"),
    token: str | None = Query(default=None, alias="hub.verify_token"),
    challenge: str = Query(default="", alias="hub.challenge"),
) -> PlainTextResponse:
    """Meta webhook verification handshake."""
    if mode != "subscribe" or not messaging.whatsapp_verify_token_ok(token):
        raise HTTPException(status_code=403, detail="Verificacion invalida")
    return PlainTextResponse(challenge)


@app.post("/v1/whatsapp/webhook", include_in_schema=False)
async def whatsapp_receive(request: Request, background: BackgroundTasks) -> dict[str, str]:
    """Incoming WhatsApp Cloud API messages: anyone who writes to the number gets a YachaBot reply."""
    if not messaging.whatsapp_configured():
        raise HTTPException(status_code=503, detail="WhatsApp no configurado")
    body = await request.body()
    if not messaging.whatsapp_signature_ok(body, request.headers.get("x-hub-signature-256")):
        raise HTTPException(status_code=401, detail="Firma invalida")
    try:
        payload = await request.json()
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="JSON invalido") from exc
    background.add_task(messaging.whatsapp_process, payload)
    return {"status": "ok"}


@app.post("/v1/telegram/webhook", deprecated=True)
async def telegram_webhook() -> None:
    """Legacy route disabled: messaging and AI interpretation belong to Kusi Kusi."""
    raise HTTPException(status_code=410, detail="Usa el canal Telegram verificado en Kusi Kusi")


@app.post("/v1/onboarding/start")
async def start_onboarding(req: FarmerStartRequest) -> dict:
    result = onboarding.start(
        req.name,
        req.phone,
        req.model_dump(exclude={"name", "phone"}),
    )
    if os.environ.get("FIELD_SHIFT_DEMO_MODE") == "1":
        key = onboarding.verifier_key()
        when = int(time.time())
        event_id = f"demo-{uuid4()}"
        identity = req.phone or f"tg:{req.telegram_handle.strip().lower()}"
        msg = f"{result['challenge']}\n{identity}\n{when}\n{event_id}".encode()
        sig = hmac.new(key, msg, hashlib.sha256).hexdigest()
        result["claim_code"] = onboarding.confirm(
            result["challenge"], identity, when, event_id, sig
        )
        result["demo_mode"] = True
    return result


@app.post("/v1/onboarding/confirm")
async def confirm_from_kusi(req: KusiVerifyProof) -> dict:
    """Trusted Kusi service only: return a one-use code for the verified sender."""
    code = onboarding.confirm(req.challenge, req.phone, req.verified_at,
                              req.event_id, req.signature)
    return {"claim_code": code, "expires_in_seconds": 600}


@app.post("/v1/onboarding/claim")
async def claim_session(req: ClaimRequest, response: Response, request: Request) -> dict:
    token, csrf = onboarding.claim(req.code)
    response.set_cookie("field_shift_session", token, httponly=True, samesite="lax",
                        secure=request.url.scheme == "https", max_age=86400)
    return {"status": "verified", "csrf": csrf}


SESSION_COOKIE = "field_shift_session"
OAUTH_COOKIE = "fs_oauth"


def _set_session(response: Response, request: Request, token: str) -> None:
    response.set_cookie(SESSION_COOKIE, token, httponly=True, samesite="lax",
                        secure=request.url.scheme == "https", max_age=auth.SESSION_TTL, path="/")


@app.get("/v1/auth/providers")
async def auth_providers() -> dict:
    return {"password": True, "google": auth.google_enabled()}


@app.post("/v1/auth/register", status_code=201, dependencies=[AUTH_LIMIT])
async def auth_register(req: AuthRegisterRequest, response: Response, request: Request) -> dict:
    token, csrf = auth.register(req.name, req.email, req.password, req.language, req.accept_privacy)
    _set_session(response, request, token)
    return {"status": "authenticated", "csrf": csrf}


@app.post("/v1/auth/login", dependencies=[AUTH_LIMIT])
async def auth_login(req: AuthLoginRequest, response: Response, request: Request) -> dict:
    token, csrf = auth.login(req.email, req.password)
    _set_session(response, request, token)
    return {"status": "authenticated", "csrf": csrf}


def _public_base(request: Request) -> str:
    return os.environ.get("PUBLIC_BASE_URL", "").strip().rstrip("/") or str(request.base_url).rstrip("/")


@app.post("/v1/auth/password/forgot", dependencies=[AUTH_LIMIT])
async def auth_password_forgot(req: PasswordForgotRequest, request: Request, background: BackgroundTasks) -> dict:
    """Always 200: the answer never reveals whether the email has an account."""
    found = auth.forgot_password(req.email)
    if found:
        email, token, language = found
        link = f"{_public_base(request)}/?reset={token}"
        if language == "es":
            subject = "YACHA: restablece tu contraseña"
            body = (f"Hola,\n\nPara crear una nueva contraseña abre este enlace (vale 30 minutos y un solo uso):\n{link}\n\n"
                    "Si no lo pediste, ignora este correo; tu contraseña no cambia.\n\nYACHA")
        else:
            subject = "YACHA: reset your password"
            body = (f"Hi,\n\nTo choose a new password open this link (valid for 30 minutes, single use):\n{link}\n\n"
                    "If you did not ask for this, ignore this email; your password stays the same.\n\nYACHA")
        background.add_task(mailer.send, email, subject, body)
    return {"status": "sent"}


@app.post("/v1/auth/password/reset", dependencies=[AUTH_LIMIT])
async def auth_password_reset(req: PasswordResetRequest, response: Response, request: Request) -> dict:
    token, csrf = auth.reset_password(req.token, req.password)
    _set_session(response, request, token)
    return {"status": "authenticated", "csrf": csrf}


def _signed_in(session: str | None, csrf: str | None) -> dict:
    account = onboarding.farmer(session)
    onboarding.require_csrf(account, csrf)
    return account


@app.put("/v1/account")
async def account_update(
    req: AccountUpdateRequest,
    field_shift_session: str | None = Cookie(default=None),
    x_csrf_token: str | None = Header(default=None),
) -> dict:
    return {"name": auth.update_name(_signed_in(field_shift_session, x_csrf_token), req.name)}


@app.post("/v1/account/password")
async def account_password(
    req: PasswordChangeRequest,
    field_shift_session: str | None = Cookie(default=None),
    x_csrf_token: str | None = Header(default=None),
) -> dict:
    auth.change_password(_signed_in(field_shift_session, x_csrf_token), req.current, req.new)
    return {"status": "updated"}


@app.get("/v1/account/export")
async def account_export(field_shift_session: str | None = Cookie(default=None)) -> Response:
    data = auth.export_account(onboarding.farmer(field_shift_session))
    return Response(
        json.dumps(data, ensure_ascii=False, indent=2),
        media_type="application/json",
        headers={"Content-Disposition": 'attachment; filename="yacha-mis-datos.json"', "Cache-Control": "no-store"},
    )


@app.delete("/v1/account")
async def account_delete(
    req: AccountDeleteRequest,
    response: Response,
    field_shift_session: str | None = Cookie(default=None),
    x_csrf_token: str | None = Header(default=None),
) -> dict:
    auth.delete_account(_signed_in(field_shift_session, x_csrf_token), req.email)
    response.delete_cookie(SESSION_COOKIE, path="/")
    return {"status": "deleted"}


def _google_redirect_uri(request: Request) -> str:
    explicit = os.environ.get("GOOGLE_REDIRECT_URI", "").strip()
    if explicit:
        return explicit
    return f"{_public_base(request)}/v1/auth/google/callback"


@app.get("/v1/auth/google/start", include_in_schema=False)
async def auth_google_start(request: Request) -> RedirectResponse:
    if not auth.google_enabled():
        return RedirectResponse("/entrar?auth_error=google_disabled", status_code=302)
    url, state, verifier = auth.google_authorize_url(_google_redirect_uri(request))
    response = RedirectResponse(url, status_code=302)
    response.set_cookie(OAUTH_COOKIE, f"{state}.{verifier}", httponly=True, samesite="lax",
                        secure=request.url.scheme == "https", max_age=600, path="/v1/auth/google")
    return response


@app.get("/v1/auth/google/callback", include_in_schema=False)
async def auth_google_callback(
    request: Request,
    code: str | None = None,
    state: str | None = None,
    fs_oauth: str | None = Cookie(default=None),
) -> RedirectResponse:
    fail = RedirectResponse("/entrar?auth_error=google", status_code=302)
    fail.delete_cookie(OAUTH_COOKIE, path="/v1/auth/google")
    saved_state, _, verifier = (fs_oauth or "").partition(".")
    if not (auth.google_enabled() and code and state and verifier
            and hmac.compare_digest(saved_state, state)):
        return fail
    try:
        info = await auth.google_userinfo(code, verifier, _google_redirect_uri(request))
        token, _ = auth.login_google(info)
    except (httpx.HTTPError, KeyError, ValueError, HTTPException):
        return fail
    response = RedirectResponse("/", status_code=302)
    response.delete_cookie(OAUTH_COOKIE, path="/v1/auth/google")
    _set_session(response, request, token)
    return response


@app.post("/v1/onboarding/demo")
async def demo_onboarding(
    req: DemoStartRequest,
    field_shift_session: str | None = Cookie(default=None),
    x_csrf_token: str | None = Header(default=None),
) -> dict:
    """Seed a demo region's parcels into the signed-in account."""
    farmer = onboarding.farmer(field_shift_session)
    onboarding.require_csrf(farmer, x_csrf_token)
    onboarding.seed_demo(farmer["id"], req.region)
    return {"status": "seeded", "demo_mode": True,
            "region": req.region, "focus_parcel": onboarding.demo_focus_name(req.region)}


@app.post("/v1/onboarding/guest", include_in_schema=False)
async def guest_onboarding() -> dict:
    raise HTTPException(status_code=410, detail="Inicia sesión o crea una cuenta")


@app.post("/v1/auth/logout")
@app.post("/v1/onboarding/logout")
async def logout_session(
    response: Response,
    field_shift_session: str | None = Cookie(default=None),
) -> dict:
    onboarding.logout(field_shift_session)
    response.delete_cookie(SESSION_COOKIE, path="/")
    return {"status": "logged_out"}


@app.get("/v1/me")
async def me(field_shift_session: str | None = Cookie(default=None)) -> dict:
    farmer = onboarding.farmer(field_shift_session)
    return {
        "name": farmer["name"],
        "email": farmer["email"],
        "auth_methods": auth.auth_methods(farmer),
        "phone_last4": farmer["phone_last4"],
        "csrf": farmer["csrf"],
        "bot_config": onboarding.bot_config(farmer),
        "parcels": onboarding.list_parcels(farmer["id"]),
    }


@app.put("/v1/bot/config")
async def update_bot_config(
    req: BotConfigRequest,
    field_shift_session: str | None = Cookie(default=None),
    x_csrf_token: str | None = Header(default=None),
) -> dict:
    farmer = onboarding.farmer(field_shift_session)
    onboarding.require_csrf(farmer, x_csrf_token)
    return onboarding.update_bot_config(farmer["id"], req.model_dump())


@app.get("/v1/bot/kusi-source")
async def get_kusi_source_config(
    parcel_id: str | None = None,
    field_shift_session: str | None = Cookie(default=None),
) -> dict:
    farmer = onboarding.farmer(field_shift_session)
    cfg = onboarding.bot_config(farmer)
    parcels = onboarding.list_parcels(farmer["id"])
    target = (
        next((p for p in parcels if p["id"] == parcel_id), None)
        if parcel_id
        else (parcels[0] if parcels else None)
    )
    return {
        "protocol": "field_shift_loopback",
        "enabled": cfg["alerts_enabled"],
        "channel": cfg["preferred_channel"],
        "telegram_handle": cfg["telegram_handle"],
        "alert_frequency": cfg["alert_frequency"],
        "label": target["name"] if target else farmer["name"],
        "endpoint": "http://127.0.0.1:8000/v1/kusi/capability",
        "parcel": {
            "lat": target["lat"] if target else -12.065,
            "lon": target["lon"] if target else -75.2049,
            "current_crop": target["current_crop"] if target else "maize_continuous",
            "irrigation": target["irrigation"] if target else "rainfed",
            "priority": target["priority"] if target else "water",
            "soil_texture": target["soil_texture"] if target else "unknown",
            "has_livestock": bool(target["has_livestock"]) if target else False,
            "audience": cfg["bot_audience"],
            "language": cfg["bot_language"],
        },
    }


@app.get("/v1/parcels/{parcel_id}/location")
async def get_parcel_location(
    parcel_id: str,
    language: str = "es",
    field_shift_session: str | None = Cookie(default=None),
) -> dict:
    farmer = onboarding.farmer(field_shift_session)
    parcel = next((p for p in onboarding.list_parcels(farmer["id"]) if p["id"] == parcel_id), None)
    if parcel is None:
        raise HTTPException(status_code=404, detail="Parcela no encontrada")
    return parcel_location(parcel, {}, normalize_language(language))


@app.post("/v1/parcels")
async def create_parcel(req: ParcelCreateRequest,
                        field_shift_session: str | None = Cookie(default=None),
                        x_csrf_token: str | None = Header(default=None)) -> dict:
    farmer = onboarding.farmer(field_shift_session)
    onboarding.require_csrf(farmer, x_csrf_token)
    return onboarding.add_parcel(farmer["id"], req.model_dump(exclude={"rain_delta_pct", "temp_delta_c"}))


@app.put("/v1/parcels/{parcel_id}")
async def update_registered_parcel(
    parcel_id: str,
    req: ParcelCreateRequest,
    field_shift_session: str | None = Cookie(default=None),
    x_csrf_token: str | None = Header(default=None),
) -> dict:
    farmer = onboarding.farmer(field_shift_session)
    onboarding.require_csrf(farmer, x_csrf_token)
    return onboarding.update_parcel(
        farmer["id"],
        parcel_id,
        req.model_dump(exclude={"rain_delta_pct", "temp_delta_c"}),
    )


@app.delete("/v1/parcels/{parcel_id}")
async def delete_registered_parcel(
    parcel_id: str,
    field_shift_session: str | None = Cookie(default=None),
    x_csrf_token: str | None = Header(default=None),
) -> dict:
    farmer = onboarding.farmer(field_shift_session)
    onboarding.require_csrf(farmer, x_csrf_token)
    onboarding.delete_parcel(farmer["id"], parcel_id)
    return {"status": "deleted", "id": parcel_id}


@app.get("/v1/parcels/{parcel_id}/projection", response_model=projections.ProjectionResponse)
async def parcel_projection(parcel_id: str, language: Language = "es",
                            field_shift_session: str | None = Cookie(default=None)) -> projections.ProjectionResponse:
    """2041–2060 (SSP2-4.5) vs present for a registered parcel: NASA NEX-GDDP-CMIP6 deltas on NASA POWER."""
    farmer = onboarding.farmer(field_shift_session)
    parcel = onboarding.get_parcel(farmer["id"], parcel_id)
    lat, lon = parcel["lat"], parcel["lon"]
    state, deltas = projections.status(lat, lon)
    if deltas is None:
        if state == "failed":
            projections.start(lat, lon)
            return projections.ProjectionResponse(status="pending", message=choose_text(language,"Reintentando la extracción NASA NEX-GDDP-CMIP6","Retrying NASA NEX-GDDP-CMIP6 extraction"))
        projections.start(lat, lon)
        return projections.ProjectionResponse(status="pending", message=choose_text(language,"Extrayendo NASA NEX-GDDP-CMIP6 (≈3 min la primera vez)","Extracting NASA NEX-GDDP-CMIP6 (about 3 minutes on first use)"))
    raw, live, source, terrain = await fetch_parcel_environment(lat, lon)
    if not live:
        raise HTTPException(status_code=503, detail="NASA POWER no disponible; no se calcula la proyección")
    raw_future = projections.apply_deltas(raw, deltas)
    future_source = f"{source} + {deltas.source} {deltas.scenario} {deltas.period} (método delta)"

    def compare(raw_params: dict, data_source: str) -> RotationCompareResponse:
        diag = build_diagnosis(lat=lat, lon=lon, raw_params=raw_params, live_nasa_data=True, data_source=data_source,
                               terrain=terrain, soil_texture=parcel["soil_texture"])
        result = RotationCompareResponse(
            diagnosis=diag,
            strategies=compare_rotations(diagnosis=diag, current_crop=parcel["current_crop"], irrigation=parcel["irrigation"],
                                         priority=parcel["priority"], soil_texture=parcel["soil_texture"],
                                         has_livestock=bool(parcel["has_livestock"])),
            human_judgment_reminder=("Proyección climática a mitad de siglo (promedio de 3 modelos, un escenario): describe una tendencia "
                                     "posible, no un pronóstico de un año concreto. Revisa con tu agrónomo."),
        )
        if language != "es":
            comparison_en(result, parcel["current_crop"], parcel["soil_texture"], 0, 0)
        return translate_model(result, language)

    present = compare(raw, source)
    future = compare(raw_future, future_source)
    return projections.ProjectionResponse(
        status="ready", deltas=deltas,
        present=projections.snapshot(present.diagnosis), future=projections.snapshot(future.diagnosis),
        present_comparison=present, future_comparison=future,
    )


@app.post("/v1/parcels/{parcel_id}/analyze", response_model=RotationCompareResponse)
async def analyze_registered_parcel(parcel_id: str,
                                    scenario: ScenarioRequest,
                                    field_shift_session: str | None = Cookie(default=None),
                                    x_csrf_token: str | None = Header(default=None)) -> RotationCompareResponse:
    farmer = onboarding.farmer(field_shift_session)
    onboarding.require_csrf(farmer, x_csrf_token)
    parcel = onboarding.get_parcel(farmer["id"], parcel_id)
    scenario_data = scenario.model_dump()
    try:
        result = await compare_parcel_rotations(RotationCompareRequest(
            **{**parcel, **scenario_data}))
    except HTTPException as exc:
        if exc.status_code != 503:
            raise
        stored = analysis_store.latest(parcel, scenario_data)
        if stored is None:
            raise
        return RotationCompareResponse.model_validate(stored)
    result.persisted_at = analysis_store.save(parcel, scenario_data, result.model_dump(mode="json"))
    return result


# Client-side routes of the SPA (see frontend useWorkspace): reloading /twin or /fit must return the app.
SPA_VIEWS = {"field", "fit", "yield", "whatif", "twin", "kusi", "privacidad", "entrar", "registro"}


@app.get("/{view}", include_in_schema=False)
async def serve_spa_view(view: str) -> FileResponse:
    if view in SPA_VIEWS:
        return await serve_ui()
    # Root-level build files copied from frontend/public (favicon, app icons).
    candidate = (FRONTEND_DIST_DIR / view).resolve()
    if view != "index.html" and candidate.parent == FRONTEND_DIST_DIR.resolve() and candidate.is_file():
        return FileResponse(candidate)
    raise HTTPException(status_code=404, detail="Not Found")
