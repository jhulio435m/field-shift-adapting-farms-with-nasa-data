import asyncio

import httpx
import pytest
from fastapi.testclient import TestClient

from tests.conftest import sign_in
from app import messaging, speech
from app.main import app


def _mock_httpx(monkeypatch, handler):
    real = httpx.AsyncClient
    monkeypatch.setattr(speech.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handler), **kw))


def test_transcribe_posts_audio_to_whisper(monkeypatch):
    monkeypatch.setenv("LLM_API_KEY", "k")
    monkeypatch.delenv("STT_API_KEY", raising=False)
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["url"] = str(request.url)
        seen["body"] = request.read()
        return httpx.Response(200, json={"text": " What should I plant? "})

    _mock_httpx(monkeypatch, handler)
    text = asyncio.run(speech.transcribe(b"OggS-fake", "audio/webm;codecs=opus", "en"))
    assert text == "What should I plant?"
    assert seen["url"].endswith("/audio/transcriptions")
    assert b"whisper-large-v3-turbo" in seen["body"] and b'filename="voice.webm"' in seen["body"]


def test_transcribe_without_key_is_unavailable(monkeypatch):
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    monkeypatch.delenv("STT_API_KEY", raising=False)
    with pytest.raises(speech.TranscriptionUnavailable):
        asyncio.run(speech.transcribe(b"x", "audio/ogg"))


def test_bot_voice_note_is_answered_in_text(monkeypatch):
    messaging._sessions.clear()

    async def fake_transcribe(audio, ctype, language=None):
        return "hello"

    monkeypatch.setattr(messaging.speech, "transcribe", fake_transcribe)
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    reply = asyncio.run(messaging.handle_voice("tg:9", b"OggS", "audio/ogg"))
    assert reply.startswith("🎙️ “hello”") and "YachaBot" in reply


def test_transcribe_endpoint_requires_session_and_audio(tmp_path, monkeypatch):
    monkeypatch.setenv("FIELD_SHIFT_DB", str(tmp_path / "t.sqlite3"))

    async def fake_transcribe(audio, ctype, language=None):
        assert audio == b"voice-bytes" and language == "en"
        return "Will it rain?"

    monkeypatch.setattr(speech, "transcribe", fake_transcribe)
    with TestClient(app) as client:
        assert client.post("/v1/kusi/transcribe", content=b"x", headers={"content-type": "audio/webm"}).status_code == 401
        csrf = sign_in(client)
        client.post("/v1/onboarding/demo", json={"region": "andes"})
        bad = client.post("/v1/kusi/transcribe", content=b"x", headers={"content-type": "text/plain", "X-CSRF-Token": csrf})
        assert bad.status_code == 415
        ok = client.post("/v1/kusi/transcribe?language=en", content=b"voice-bytes",
                         headers={"content-type": "audio/webm;codecs=opus", "X-CSRF-Token": csrf})
        assert ok.status_code == 200 and ok.json() == {"text": "Will it rain?"}
