import asyncio
import hashlib
import hmac
import json

from fastapi.testclient import TestClient

from app import kusi_llm, messaging
from app.main import app

RAIN = [80, 90, 70, 20, 10, 5, 5, 5, 10, 30, 40, 85]
DIAG = {"lat": -12.06, "lon": -75.21, "annual_precip_mm": 450.0, "annual_temp_mean_c": 8.7,
        "dry_months": ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov"], "frost_risk_months": ["Jun", "Jul", "Aug"],
        "data_source": "NASA POWER climatology",
        "monthly": [{"month": m, "month_label": "", "temp_mean_c": 9.0, "precip_mm_month": RAIN[m - 1],
                     "frost_risk": m in (6, 7, 8), "heat_stress": False, "dry_stress": m in range(4, 12)} for m in range(1, 13)],
        "terrain": {"slope_pct": 12.0, "erosion_risk": "high"},
        "weekly_alerts": {"live_forecast": True, "days": [
            {"date": "2026-11-17", "temp_min_c": 1.0, "temp_max_c": 18.0, "is_rain": False, "is_storm": False, "is_frost": True},
            {"date": "2026-11-18", "temp_min_c": 6.0, "temp_max_c": 20.0, "is_rain": True, "is_storm": False, "is_frost": False}]}}


def _reset():
    messaging._sessions.clear()
    messaging._seen_ids.clear()


def test_coordinates_trigger_nasa_diagnosis():
    _reset()
    calls = []

    async def fake(lat, lon, lang):
        calls.append((lat, lon, lang))
        return DIAG

    messaging.set_diagnoser(fake)
    reply = asyncio.run(messaging.handle_text("wa:1", "-12.06, -75.21"))
    assert calls == [(-12.06, -75.21, "en")]
    # Farmer-readable: rainy season and frost months in words, this week's days, a menu and the data source.
    assert "December to March" in reply and "June to August" in reply
    assert "Tue 17" in reply and "1️⃣" in reply and "NASA POWER" in reply
    assert "-12.06" not in reply  # no raw coordinates


def test_menu_numbers_answer_from_data_without_llm(monkeypatch):
    _reset()
    monkeypatch.delenv("LLM_API_KEY", raising=False)

    async def fake(lat, lon, lang):
        return DIAG

    messaging.set_diagnoser(fake)
    messaging.initial_language("wa:51999")
    first = asyncio.run(messaging.handle_location("wa:51999", -12.06, -75.21))
    assert first.startswith("✅ Done")  # English by default, even for +51 numbers
    asyncio.run(messaging.handle_text("wa:51999", "hola"))  # writing in Spanish switches the chat
    plant = asyncio.run(messaging.handle_text("wa:51999", "1"))
    assert "abril a noviembre" in plant and "riego" in plant
    week = asyncio.run(messaging.handle_text("wa:51999", "2️⃣ Esta semana"))
    assert "helada" in week and "mar 17" in week
    soil = asyncio.run(messaging.handle_text("wa:51999", "3"))
    assert "curvas a nivel" in soil


def test_question_before_location_asks_for_it():
    _reset()
    reply = asyncio.run(messaging.handle_text("wa:15550001", "what should I plant?"))
    assert "where your field is" in reply and "📍" in reply


def test_nasa_down_does_not_fabricate():
    _reset()

    async def down(lat, lon, lang):
        return None

    messaging.set_diagnoser(down)
    reply = asyncio.run(messaging.handle_location("wa:2", -12.0, -75.0))
    assert "NASA POWER is not responding" in reply


def test_greeting_without_parcel_asks_for_location(monkeypatch):
    _reset()
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    reply = asyncio.run(messaging.handle_text("tg:3", "hola"))
    assert "ubicación" in reply


def test_english_is_default_and_bot_is_yachabot(monkeypatch):
    _reset()
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    reply = asyncio.run(messaging.handle_text("tg:5", "/start"))
    assert "YachaBot" in reply and "location" in reply


def test_llm_unavailable_falls_back_to_summary(monkeypatch):
    _reset()
    monkeypatch.delenv("LLM_API_KEY", raising=False)

    async def fake(lat, lon, lang):
        return DIAG

    messaging.set_diagnoser(fake)
    asyncio.run(messaging.handle_location("wa:4", -12.06, -75.21))
    reply = asyncio.run(messaging.handle_text("wa:4", "¿Qué siembro en mi chacra si llueve poco?"))
    assert reply  # rule-based or summary, never empty


def test_whatsapp_webhook_verify_and_signature(monkeypatch):
    _reset()
    for k, v in {"WHATSAPP_TOKEN": "t", "WHATSAPP_PHONE_NUMBER_ID": "123", "WHATSAPP_VERIFY_TOKEN": "verify-me",
                 "WHATSAPP_APP_SECRET": "app-secret"}.items():
        monkeypatch.setenv(k, v)
    sent = []

    async def fake_send(to, body):
        sent.append((to, body))

    monkeypatch.setattr(messaging, "whatsapp_send", fake_send)
    client = TestClient(app)
    ok = client.get("/v1/whatsapp/webhook", params={"hub.mode": "subscribe", "hub.verify_token": "verify-me", "hub.challenge": "42"})
    assert ok.status_code == 200 and ok.text == "42"
    assert client.get("/v1/whatsapp/webhook", params={"hub.mode": "subscribe", "hub.verify_token": "x", "hub.challenge": "1"}).status_code == 403

    payload = {"entry": [{"changes": [{"value": {"messages": [{"from": "51999", "id": "m1", "type": "image"}]}}]}]}
    body = json.dumps(payload).encode()
    assert client.post("/v1/whatsapp/webhook", content=body, headers={"x-hub-signature-256": "sha256=bad"}).status_code == 401
    sig = "sha256=" + hmac.new(b"app-secret", body, hashlib.sha256).hexdigest()
    r = client.post("/v1/whatsapp/webhook", content=body, headers={"x-hub-signature-256": sig, "content-type": "application/json"})
    assert r.status_code == 200
    # duplicate delivery is ignored
    client.post("/v1/whatsapp/webhook", content=body, headers={"x-hub-signature-256": sig, "content-type": "application/json"})
    assert len(sent) == 1 and sent[0][0] == "51999"


def test_bots_start_in_english_and_follow_the_user():
    _reset()
    messaging.initial_language("tg:77", "es")
    assert messaging._session("tg:77").language == "en"
    reply = asyncio.run(messaging.handle_text("tg:77", "hola, qué siembro?"))
    assert "parcela" in reply and messaging._session("tg:77").language == "es"
