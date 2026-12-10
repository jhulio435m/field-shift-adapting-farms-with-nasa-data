"""Kusi Kusi chat replies via any OpenAI-compatible API (Groq, OpenRouter…), grounded only on NASA evidence."""

from __future__ import annotations

import json
import asyncio
import logging
import os
import re
import unicodedata
from datetime import datetime, timezone

import httpx

from .languages import LANGUAGES, normalize_language, translate_text
from .crop_reference import crop_reference
from .parcel_location import parcel_location
from .seasonal_planning import seasonal_planning_reply

DEFAULT_BASE_URL = "https://api.groq.com/openai/v1"
DEFAULT_MODEL = "openai/gpt-oss-120b"

_PARCEL_KEYS = ("lat", "lon", "name", "current_crop", "irrigation", "priority", "soil_texture", "has_livestock", "area_ha", "planting_month")
_DIAG_KEYS = (
    "lat", "lon", "data_source", "live_nasa_data", "annual_precip_mm", "annual_et_mm", "annual_water_balance_mm",
    "annual_temp_mean_c", "avg_soil_moisture_top", "avg_soil_moisture_root", "dry_months",
    "frost_risk_months", "heat_stress_months", "bare_soil_risk_months",
)
_STRATEGY_KEYS = ("name", "is_current", "sequence", "sequence_roles", "fit_score", "water_demand_level", "why_suggested_farmer", "benefits", "information_gaps", "local_review_needed")


def _pick(obj: object, keys: tuple[str, ...]) -> dict:
    return {k: obj[k] for k in keys if isinstance(obj, dict) and k in obj}


def compact_context(context: dict, language: str = "es") -> dict:
    """Keep only the evidence the assistant needs, so a turn fits small free-tier token budgets."""
    diag = context.get("diagnosis") or {}
    provenance = context.get("provenance") or {}
    cached = bool(provenance.get("cached"))
    compact = {
        "provenance": _pick(provenance, ("cached", "captured_at")),
        "location": parcel_location(context.get("parcel") or {}, diag, language),
        "planning": {"current_date_utc": datetime.now(timezone.utc).date().isoformat(),
                     "seasonal_basis": "historical monthly climatology, not next-year forecast",
                     "next_year_forecast_available": False},
        "seasonal_months": [_pick(row, ("month", "temp_mean_c", "precip_mm_month", "water_balance_mm", "frost_risk", "heat_stress", "dry_stress")) for row in (diag.get("monthly") or [])[:12]],
        "crop_reference": crop_reference(diag, language, context.get("strategies")),
        "parcel": _pick(context.get("parcel"), _PARCEL_KEYS),
        "scenario": context.get("scenario") or {},
        "diagnosis": _pick(diag, _DIAG_KEYS),
        "strategies": [_pick(s, _STRATEGY_KEYS) for s in (context.get("strategies") or [])[:4]],
    }
    if cached:
        compact["diagnosis"]["live_nasa_data"] = False
    if isinstance(diag, dict):
        if isinstance(diag.get("terrain"), dict):
            compact["terrain"] = _pick(diag["terrain"], ("elevation_m", "slope_pct", "erosion_risk", "terrain_source"))
        alerts = diag.get("weekly_alerts")
        if isinstance(alerts, dict) and not cached:
            compact["weekly_forecast"] = {
                **_pick(alerts, ("source", "live_forecast", "alert_level", "rain_expected", "storm_expected", "frost_expected", "farmer_alert_message")),
                "days": [
                    _pick(d, ("date", "temp_min_c", "temp_max_c", "precip_mm", "condition_label"))
                    for d in (alerts.get("days") or [])[:7]
                ],
            }
    return compact

log = logging.getLogger(__name__)


class LLMUnavailable(RuntimeError):
    """No API key configured or the provider failed; the caller should fall back."""


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, "").strip() or default


def is_configured() -> bool:
    return bool(_providers())


def _providers() -> list[dict]:
    """Primary OpenAI-compatible provider, then an optional fallback (e.g. OpenRouter) used on rate limits or errors."""
    out = []
    if _env("LLM_API_KEY"):
        out.append({"name": "primary", "key": _env("LLM_API_KEY"), "model": _env("LLM_MODEL", DEFAULT_MODEL),
                    "url": _env("LLM_BASE_URL", DEFAULT_BASE_URL).rstrip("/") + "/chat/completions"})
    if _env("LLM_FALLBACK_API_KEY"):
        out.append({"name": "fallback", "key": _env("LLM_FALLBACK_API_KEY"), "model": _env("LLM_FALLBACK_MODEL", DEFAULT_MODEL),
                    "url": _env("LLM_FALLBACK_BASE_URL", "https://openrouter.ai/api/v1").rstrip("/") + "/chat/completions"})
    return out


def _reasoning_params(provider: dict) -> dict:
    # gpt-oss reasons before answering; keep that short to save tokens and latency.
    if "gpt-oss" not in provider["model"]:
        return {}
    return {"reasoning": {"effort": "low"}} if "openrouter.ai" in provider["url"] else {"reasoning_effort": "low"}


async def _complete(client: httpx.AsyncClient, provider: dict, messages: list[dict], wait_on_429: bool) -> str:
    for attempt in range(2):
        resp = await client.post(
            provider["url"],
            headers={"Authorization": f"Bearer {provider['key']}"},
            json={"model": provider["model"], "messages": messages, "temperature": 0.3, "max_tokens": 800, **_reasoning_params(provider)},
        )
        if resp.status_code != 429 or attempt == 1 or not wait_on_429:
            break
        try:
            delay = float(resp.headers.get("retry-after", "8"))
        except ValueError:
            delay = 8.0
        if delay > 15:
            break
        await asyncio.sleep(max(0.5, delay))
    if resp.status_code >= 400:
        log.warning("LLM provider %s returned HTTP %s", provider["name"], resp.status_code)
    resp.raise_for_status()
    content = resp.json()["choices"][0]["message"]["content"]
    if not isinstance(content, str) or not content.strip():
        raise LLMUnavailable("missing text reply")
    return content.strip()


def _system_prompt(language: str, audience: str) -> str:
    if language not in {'es','en'}:
        target=LANGUAGES[normalize_language(language)]['modelName']
        return _system_prompt('en',audience)+f" Respond entirely in {target}, using everyday words. Do not infer the field's country from the response language. If you cannot express a technical term reliably, keep its original name and explain it simply."
    if language == "en":
        tone = ("Use everyday English: short sentences, one idea at a time, no nitrogen, legumes, NDVI or thermal groups. Explain practical benefits using fertilizer and crop leftovers. "
                if audience == "farmer" else "Use concise technical English with relevant figures. ")
        return (
            "You are YachaBot, a global farming assistant. Answer the user's actual question using only current field evidence. "
            "Do not assume country or season from language; location.country is the approximate mapped country. "
            "The active field evidence overrides any previous field in the history. "
            "For next-year planning, name food-crop examples ONLY from crop_reference when available and name historical risky months. "
            "Do not start annual planning with today's soil moisture. Do not suggest cover/forage plants when asked for food. "
            "Examples are not verified suitability or a local crop inventory; confirm variety, soil and available water. "
            "Historical monthly risk flags are not daily events or next-year forecasts. No harvest or planting-date guarantees. "
            "Only use weekly_forecast for near-term weather; if absent, say no current forecast is available. "
            "If provenance.cached is true, say you are using saved data. NASA supplies environmental evidence, not the crop catalogue. "
            "Never invent missing climate data. Never promise fertilizer can be entirely replaced. "
            f"{tone}Maximum 90 words, plain paragraphs, no Markdown, headings, arrows or lists."
        )
    tone = ("Usa español cotidiano: frases cortas, una idea por vez. No uses nitrógeno, leguminosas, NDVI ni grupos térmicos; explica el beneficio con abono y restos de cosecha. "
            if audience == "farmer" else "Usa español técnico conciso con cifras relevantes. ")
    return (
        "Eres YachaBot, asistente agrícola global. Contesta la pregunta real del usuario solo con la evidencia de la parcela actual. "
        "No supongas país ni estación por el idioma; location.country es el país aproximado del mapa. "
        "La evidencia actual tiene prioridad sobre parcelas anteriores del historial. "
        "Para el próximo año, nombra ejemplos de ALIMENTOS solo de crop_reference si existen y los meses de riesgo históricos. "
        "No empieces un plan anual por la humedad de hoy. No propongas pastos ni cobertura cuando pide alimentos. "
        "Los ejemplos no confirman adaptación ni producción local; hay que comprobar variedad, suelo y agua disponible. "
        "Los indicadores mensuales históricos no aseguran eventos diarios ni predicen el próximo año. No garantices cosechas ni fechas. "
        "Solo usa weekly_forecast para el tiempo inmediato; si falta, di que no tienes un pronóstico actualizado. "
        "Si provenance.cached es true, di que usas datos guardados. NASA aporta datos ambientales, no el catálogo de cultivos. "
        "No inventes clima faltante ni prometas reemplazar todo el abono. "
        f"{tone}Máximo 90 palabras, párrafos simples, sin Markdown, títulos, flechas ni listas."
    )


def conversational_reply(message: str, language: str) -> str | None:
    """Do not turn a greeting into unsolicited agronomic advice."""
    normalized = unicodedata.normalize("NFC", message.lower())
    normalized = " ".join("".join(ch if ch.isalnum() or ch.isspace() or unicodedata.category(ch).startswith("M") else " " for ch in normalized).split())
    if normalized in {"hola", "hola kusi", "hola yachabot", "hi yachabot", "hello yachabot", "buenos dias", "buenos días", "buenas tardes", "buenas noches", "hi", "hello", "hey", "hello kusi", "olá", "ola", "bonjour", "salut", "नमस्ते", "namaste", "habari", "jambo", "rimaykullayki", "allin punchaw", "allin punchay", "allin p unchay"}:
        return ("Hi! I'm YachaBot. What would you like to know about your field?" if language == "en"
                else "¡Hola! Soy YachaBot. ¿Qué te gustaría saber de tu parcela?")
    if normalized in {"que", "qué", "como", "cómo", "no entiendo", "no entendi", "no entendí", "what", "i don t understand", "quoi", "comment", "não entendi", "nao entendi", "समझ नहीं आया", "sielewi", "imatataq"}:
        return ("Let's take it step by step. What would you like me to explain: the rain, what to plant, or how to care for the soil?" if language == "en"
                else "Vamos paso a paso. ¿Qué quieres que te explique: la lluvia, qué sembrar o cómo cuidar la tierra?")
    return None


def conversation_instruction(language: str) -> str:
    if language == "en":
        return "For a greeting or thanks, reply briefly without farming advice. If the user asks for simpler words, clarify the previous reply in at most 40 everyday words, even in expert mode; no new recommendations or crop sequences."
    return "Ante saludos o agradecimientos, responde brevemente sin consejos. Si pide palabras sencillas, aclara la respuesta anterior en máximo 40 palabras cotidianas, incluso en modo experto; sin recomendaciones nuevas ni secuencias de cultivos."


def plain_chat_text(text: str) -> str:
    """Remove list and emphasis syntax when a provider ignores plain-text instructions."""
    text = re.sub(r"(?m)^\s*(?:#{1,6}\s+|[-*•]\s+|\d+[.)]\s+)", "", text)
    text = re.sub(r"\*\*(.+?)\*\*|__(.+?)__", lambda m: m.group(1) or m.group(2), text)
    return text.strip()


async def _chat_reply(
    message: str,
    context: dict,
    history: list[dict],
    language: str = "es",
    audience: str = "farmer",
    target_language: str | None = None,
    extra_instruction: str = "",
) -> tuple[str, str]:
    """Return (reply, model). Raises LLMUnavailable when the LLM cannot answer."""
    greeting = conversational_reply(message, language)
    if greeting:
        return greeting, "conversation"
    if re.search(r"(?:\b(?:pa[ií]s|country|pays|nchi|suyu)\b|देश)", message, re.IGNORECASE) and not re.search(r"cultiv|plant|siembr|grow|season|temporad|mes|month|clim|riesg|risk|rain|lluv|agua|water|saison|mois|miezi|mazao|महीन|फसल|wata|killa", message, re.IGNORECASE):
        location = parcel_location(context.get("parcel") or {}, context.get("diagnosis") or {}, language)
        if location.get("country"):
            reply = (f"According to your field's coordinates, it is in {location['country']}. This is an approximate map reference."
                     if language == "en" else f"Según las coordenadas de tu parcela, está en {location['country']}. Es una referencia aproximada del mapa.")
            return reply, "location"
        return ("I could not identify the country from the available coordinates. Please confirm where the field is located." if language == "en"
                else "No pude identificar el país con las coordenadas disponibles. ¿Dónde está ubicada la parcela?"), "location"
    diagnosis = context.get("diagnosis") or {}
    has_climate = any(diagnosis.get(key) is not None for key in ("annual_precip_mm", "annual_temp_mean_c")) or bool(diagnosis.get("monthly"))
    if not has_climate and re.search(r"plant|grow|crop|rain|weather|season|clim|siembr|cultiv|lluv|temporad|calor|helad|saison|mois|panda|mazao|mvua|misimu|फसल|मौसम|बारिश|tarp|para", message, re.IGNORECASE):
        return ("I have no climate analysis for this field yet. Run the analysis before choosing crops or identifying risky months; the country alone is not enough." if language == "en"
                else "Todavía no tengo el análisis climático de esta parcela. Hay que cargarlo para comparar cultivos o señalar meses de riesgo; saber el país no basta."), "insufficient-evidence"
    if (audience == "farmer" and re.search(r"guano|abono|fertiliz|manure", message, re.IGNORECASE)
            and re.search(r"ya no|necesit|need|reemplaz|replace|without|sin ", message, re.IGNORECASE)):
        return ("Crop leftovers help protect the soil, but do not necessarily replace fertilizer or manure. How much you need depends on the soil and crop; this climate analysis cannot calculate it." if language == "en"
                else "Los restos de la cosecha ayudan a cuidar la tierra, pero no reemplazan necesariamente todo el guano o fertilizante. La cantidad que hace falta depende de la tierra y del cultivo; este análisis del clima no puede calcularla."), "fertilizer-limits"
    previous_bot = next((str(turn.get("text", "")) for turn in reversed(history) if turn.get("sender") == "bot"), "")
    if (re.search(r"sencill|simpl|no enti|no entend|plain words", message, re.IGNORECASE)
            and re.search(r"según el historial|historical patterns", previous_bot, re.IGNORECASE)):
        return ("The flagged months need extra care; they do not mean bad weather every day. Choosing a crop still requires checking the variety, available water and soil." if language == "en"
                else "Los meses señalados necesitan más cuidado; no quiere decir que todos los días haga mal tiempo. Para escoger un cultivo, todavía hay que comprobar la variedad, el agua disponible y la tierra."), "planning-explanation"
    plan = seasonal_planning_reply(message, context, target_language or language)
    if plan:
        return plan, "historical-planning"
    providers = _providers()
    if not providers:
        raise LLMUnavailable("LLM_API_KEY not set")

    compact = compact_context(context, language)
    if not re.search(r"rotaci|rotac|rotation|cover|cobertura|abono|guano|fertiliz|nitrog|nitr[oó]geno", message, re.IGNORECASE):
        compact.pop("strategies", None)
    evidence = json.dumps(compact, ensure_ascii=False, default=str, separators=(",", ":"))
    no_echo = (
        "Never output JSON or repeat the evidence; answer the user's question in natural language."
        if language == "en"
        else "Nunca devuelvas JSON ni repitas la evidencia; responde la pregunta del usuario en lenguaje natural."
    )
    messages: list[dict] = [
        {"role": "system", "content": f"{_system_prompt(target_language or language, audience)} {no_echo} {conversation_instruction(language)} {extra_instruction}\n\n<evidence>\n{evidence}\n</evidence>"},
    ]
    for turn in history[-8:]:
        role = "assistant" if turn.get("sender") == "bot" else "user"
        text = str(turn.get("text", ""))[:1000]
        if text:
            messages.append({"role": role, "content": text})
    messages.append({"role": "user", "content": message})

    reply, model, last_error = "", "", None
    async with httpx.AsyncClient(timeout=30.0) as client:
        for i, provider in enumerate(providers):
            try:
                # With a fallback available, don't wait out the primary's rate limit: switch provider instead.
                reply = await _complete(client, provider, messages, wait_on_429=(i == len(providers) - 1))
                model = provider["model"]
                break
            except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError, LLMUnavailable) as exc:
                last_error = exc
                log.warning("LLM provider %s failed: %s", provider["name"], type(exc).__name__)
    if not reply:
        raise LLMUnavailable(str(last_error or "empty reply"))
    return plain_chat_text(reply), model


async def chat_reply(message: str, context: dict, history: list[dict], language: str = 'es', audience: str = 'farmer', extra_instruction: str = '') -> tuple[str,str]:
    target=normalize_language(language)
    base='es' if target=='es' else 'en'
    if target == 'qu':
        # A real smoke test produced incoherent low-resource-language output. Do not ship unbounded
        # agricultural advice in this variant until a speaker validates the model and terminology.
        greeting=conversational_reply(message,'en')
        if greeting:
            return translate_text(greeting,'qu'),'conversation'
        return ('Quechua sureño (Cusco-Collao) · beta. La conversación necesita revisión por hablantes. Puedes consultar los datos y el calendario, o cambiar a Español para hacer otras preguntas.'),'translation-review'
    reply,model=await _chat_reply(message,context,history,base,audience,target_language=target,extra_instruction=extra_instruction)
    # Free-form model replies are already in the requested language. Grounded facts use the offline catalog.
    if model in {'conversation','location','insufficient-evidence','fertilizer-limits','planning-explanation'}:
        reply=translate_text(reply,target)
    return reply,model
