"""Speech-to-text for farmer voice notes via any OpenAI-compatible /audio/transcriptions API (Groq Whisper by default).

YachaBot never answers with audio: voice notes are transcribed and answered in text.
"""

from __future__ import annotations

import logging
import os

import httpx

log = logging.getLogger(__name__)

MAX_AUDIO_BYTES = 8 * 1024 * 1024  # ~ several minutes of opus; Whisper providers cap around 25 MB
DEFAULT_MODEL = "whisper-large-v3-turbo"

_EXT = {
    "audio/webm": "webm", "audio/ogg": "ogg", "audio/opus": "ogg", "audio/mp4": "m4a", "audio/m4a": "m4a",
    "audio/x-m4a": "m4a", "audio/aac": "m4a", "audio/mpeg": "mp3", "audio/mp3": "mp3", "audio/wav": "wav",
    "audio/x-wav": "wav", "audio/amr": "amr",
}


class TranscriptionUnavailable(RuntimeError):
    """No key configured, unsupported audio, or the provider failed."""


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, "").strip() or default


def is_configured() -> bool:
    return bool(_env("STT_API_KEY") or _env("LLM_API_KEY"))


def filename_for(content_type: str) -> str:
    base = (content_type or "").split(";")[0].strip().lower()
    return f"voice.{_EXT.get(base, 'webm')}"


async def transcribe(audio: bytes, content_type: str, language: str | None = None) -> str:
    """Return the transcript text. `language` is a hint ("es"/"en"); None lets the model detect it."""
    if language == "qu":
        raise TranscriptionUnavailable("Quechua speech recognition is not supported; use text")
    api_key = _env("STT_API_KEY") or _env("LLM_API_KEY")
    if not api_key:
        raise TranscriptionUnavailable("STT_API_KEY/LLM_API_KEY not set")
    if not audio or len(audio) > MAX_AUDIO_BYTES:
        raise TranscriptionUnavailable("empty or too large audio")
    base = _env("STT_BASE_URL") or _env("LLM_BASE_URL", "https://api.groq.com/openai/v1")
    data = {"model": _env("STT_MODEL", DEFAULT_MODEL), "response_format": "json", "temperature": "0"}
    if language in {"es", "en", "pt", "fr", "hi", "sw"}:
        data["language"] = language
    files = {"file": (filename_for(content_type), audio, (content_type or "audio/webm").split(";")[0])}
    try:
        async with httpx.AsyncClient(timeout=45) as client:
            r = await client.post(base.rstrip("/") + "/audio/transcriptions", data=data, files=files,
                                  headers={"Authorization": f"Bearer {api_key}"})
    except httpx.HTTPError as exc:
        raise TranscriptionUnavailable(str(exc)) from exc
    if r.status_code >= 400:
        log.warning("transcription failed %s: %s", r.status_code, r.text[:300])
        raise TranscriptionUnavailable(f"HTTP {r.status_code}")
    text = str((r.json() or {}).get("text", "")).strip()
    if not text:
        raise TranscriptionUnavailable("empty transcript")
    return text[:1000]
