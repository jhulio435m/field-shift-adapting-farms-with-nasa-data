"""Public YachaBot chat over WhatsApp Cloud API and Telegram, grounded on the same NASA evidence as the simulator.

Anyone can write to the bot. A conversation starts without a parcel; when the user shares a location pin
(or types "lat, lon") we run the regular NASA POWER diagnosis for that point and answer with it.
"""

from __future__ import annotations
from .languages import LANGUAGES, normalize_language, translate_text

import asyncio
import hashlib
import hmac
import logging
import os
import re
import time
from collections import OrderedDict
from dataclasses import dataclass, field
from typing import Awaitable, Callable

import httpx

from . import kusi_llm, speech
from .crop_reference import crop_reference
from .parcel_location import parcel_location

log = logging.getLogger(__name__)

Diagnoser = Callable[[float, float, str], Awaitable[dict | None]]
_diagnose: Diagnoser | None = None

SESSION_TTL_S = 6 * 3600
LLM_RETRY_DELAY_S = 12
MAX_SESSIONS = 1000
_COORDS = re.compile(r"(-?\d{1,2}\.\d+)\s*[,;]?\s+(-?\d{1,3}\.\d+)|(-?\d{1,2}\.\d+)\s*[,;]\s*(-?\d{1,3}\.\d+)")
_EN_HINT = re.compile(r"\b(hello|hi|hey|what|how|when|should|plant|rain|weather|field|crop|english|thanks)\b", re.I)
_ES_HINT = re.compile(r"\b(hola|qué|que|cómo|como|cuándo|siembr|sembr|conviene|puedo|tengo|lluvia|llover|helad|parcela|chacra|cultivo|tierra|gracias|español|buen)", re.I)


def set_diagnoser(fn: Diagnoser) -> None:
    global _diagnose
    _diagnose = fn


def _env(name: str, default: str = "") -> str:
    return os.environ.get(name, "").strip() or default


@dataclass
class Session:
    language: str = "en"
    language_set: bool = False  # True once inferred from the user's own words or explicit choice
    parcel: dict | None = None
    diagnosis: dict | None = None
    history: list[dict] = field(default_factory=list)
    touched: float = field(default_factory=time.monotonic)


_sessions: OrderedDict[str, Session] = OrderedDict()
_seen_ids: OrderedDict[str, None] = OrderedDict()


def _session(key: str) -> Session:
    now = time.monotonic()
    s = _sessions.pop(key, None)
    if s is None or now - s.touched > SESSION_TTL_S:
        s = Session()
    s.touched = now
    _sessions[key] = s
    while len(_sessions) > MAX_SESSIONS:
        _sessions.popitem(last=False)
    return s


def already_seen(message_id: str) -> bool:
    """Providers retry deliveries; answer each message once."""
    if message_id in _seen_ids:
        return True
    _seen_ids[message_id] = None
    while len(_seen_ids) > 5000:
        _seen_ids.popitem(last=False)
    return False


def _t(lang: str, es: str, en: str) -> str:
    return es if lang == "es" else translate_text(en,lang)


def initial_language(key: str, hint: str | None = None) -> None:
    """Both bots start in English (judges and most users read it); they switch only when the user writes in another language."""
    s = _session(key)
    if not s.language_set:
        s.language = "en"


def _guess_language(text: str, current: str) -> str:
    explicit=re.search(r'^(?:/language|/idioma|language|idioma)\s+(es|en|pt|fr|hi|sw|qu)\b',text.strip(),re.I)
    if explicit:
        return explicit[1].lower()
    for code,pattern in {'fr':r'\b(bonjour|salut|français)\b','pt':r'\b(olá|português|obrigado)\b','sw':r'\b(habari|jambo|kiswahili)\b','qu':r'\b(rimaykullayki|allin punchaw|runa simi)\b','hi':r'[\u0900-\u097F]'}.items():
        if re.search(pattern,text,re.I):return code
    en, es = len(_EN_HINT.findall(text)), len(_ES_HINT.findall(text))
    if en > es:
        return "en"
    if es > en:
        return "es"
    return current


MONTHS = {
    "en": ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
    "es": ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"],
}
WEEKDAYS = {"en": ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], "es": ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"]}
_GREETING = re.compile(r"^\W*(hola|hi|hello|hey|buen[oa]s?( d[ií]as| tardes| noches)?|good (morning|afternoon|evening)|bonjour|ol[aá]|habari|jambo|rimaykullayki)\b", re.I)
# Only open "what should I plant?" questions get the planting guide; "should I plant beans?" goes to the assistant.
_PLANT_Q = re.compile(r"\b(qu[eé]|cu[aá]l(es)?|what|which|quoi|quel(le)?s?|o que|nini)\b[^?]{0,40}(siembr|sembr|cultiv|plant|grow|crop|semer|cultiver|plantar|panda|mazao)", re.I)
_WEEK_Q = re.compile(r"esta semana|this week|pr[oó]ximos d[ií]as|next (few )?days|ma[nñ]ana|tomorrow|pron[oó]stico|forecast|va a (llover|helar)|will it (rain|freeze)|helad[ao]s? (hoy|ma[nñ]ana)|frost (tonight|tomorrow)|lluvia (hoy|ma[nñ]ana)", re.I)
_SOIL_Q = re.compile(r"suelo|tierra|soil|erosi|cobertura|cover crop|rastrojo|residu", re.I)


def location_hint(lang: str) -> str:
    return _t(
        lang,
        "📍 Envíame la ubicación de tu parcela:\ntoca 📎 → Ubicación → Enviar tu ubicación actual.\n(También puedes escribir las coordenadas, por ejemplo: -12.06, -75.21)",
        "📍 Send me your field's location:\ntap 📎 → Location → Send your current location.\n(You can also type its coordinates, e.g. 41.88, -93.10)",
    )


def welcome(lang: str) -> str:
    return _t(
        lang,
        "¡Hola! Soy YachaBot 🌱 Te ayudo a planificar tus cultivos con datos del clima de la NASA.\n\n",
        "Hi! I'm YachaBot 🌱 I help you plan your crops with NASA climate data.\n\n",
    ) + location_hint(lang)


def menu(lang: str) -> str:
    return _t(
        lang,
        "¿Qué quieres saber? Responde con un número:\n1️⃣ Qué sembrar y cuándo\n2️⃣ El clima de esta semana\n3️⃣ Cómo cuidar mi tierra\nO pregúntame lo que quieras, por texto o nota de voz 🎙️",
        "What would you like to know? Reply with a number:\n1️⃣ What to plant and when\n2️⃣ This week's weather\n3️⃣ How to protect my soil\nOr ask me anything, by text or voice note 🎙️",
    )


def _month_name(month: int, lang: str) -> str:
    return MONTHS["es" if lang == "es" else "en"][month - 1]


def _month_ranges(months: set[int], lang: str) -> str:
    """Circular month groups as words: {12,1,2,3} -> "December to March"."""
    if not months:
        return ""
    if len(months) == 12:
        return _t(lang, "todo el año", "all year")
    ordered = sorted(months)
    groups: list[list[int]] = []
    for m in ordered:
        if groups and m == groups[-1][-1] + 1:
            groups[-1].append(m)
        else:
            groups.append([m])
    if len(groups) > 1 and groups[0][0] == 1 and groups[-1][-1] == 12:  # wrap Dec -> Jan
        groups[0] = groups.pop() + groups[0]
    word, joiner = (" a ", " y ") if lang == "es" else (" to ", " and ")
    names = [_month_name(g[0], lang) if len(g) == 1 else _month_name(g[0], lang) + word + _month_name(g[-1], lang) for g in groups]
    text = names[0] if len(names) == 1 else ", ".join(names[:-1]) + joiner + names[-1]
    return text if lang in {"es", "en"} else translate_text(text, lang)


def _flag_months(diag: dict, flag: str) -> set[int]:
    return {int(r["month"]) for r in diag.get("monthly") or [] if isinstance(r, dict) and r.get(flag)}


def _rainy_months(diag: dict) -> tuple[set[int], int]:
    """Smallest set of months holding >= 60% of the yearly rain (where the rainy season is)."""
    rows = [(int(r["month"]), float(r.get("precip_mm_month") or 0)) for r in diag.get("monthly") or [] if isinstance(r, dict)]
    total = sum(v for _, v in rows)
    if total <= 0:
        return set(), 0
    picked, acc = set(), 0.0
    for m, v in sorted(rows, key=lambda x: -x[1]):
        picked.add(m)
        acc += v
        if acc >= 0.6 * total:
            break
    return picked, round(100 * acc / total)


def _temp_words(t: float, lang: str) -> str:
    if t < 10:
        return _t(lang, "frío", "cold")
    if t < 18:
        return _t(lang, "templado", "mild")
    if t < 26:
        return _t(lang, "cálido", "warm")
    return _t(lang, "caluroso", "hot")


def _day_label(iso: str, lang: str) -> str:
    from datetime import date as _date
    try:
        d = _date.fromisoformat(iso)
    except ValueError:
        return iso
    return f"{WEEKDAYS['es' if lang == 'es' else 'en'][d.weekday()]} {d.day}"


def _week_lines(diag: dict, lang: str, detailed: bool = False) -> list[str]:
    alerts = diag.get("weekly_alerts") or {}
    days = alerts.get("days") or []
    if not alerts.get("live_forecast") or not days:
        return [_t(lang, "📅 Esta semana: no pude obtener el pronóstico ahora.", "📅 This week: I couldn't get the forecast right now.")]
    storm = [d for d in days if d.get("is_storm")]
    frost = [d for d in days if d.get("is_frost")]
    rain = [d for d in days if d.get("is_rain") and not d.get("is_storm")]
    label = lambda group: ", ".join(_day_label(d["date"], lang) for d in group)
    out: list[str] = []
    if storm:
        out.append(_t(lang, f"⛈️ Tormenta o lluvia fuerte: {label(storm)}. Revisa los drenajes y no apliques abono antes de la lluvia.",
                      f"⛈️ Storm or heavy rain: {label(storm)}. Check drainage and don't apply fertilizer before the rain."))
    if frost:
        coldest = min(frost, key=lambda d: d.get("temp_min_c", 99))
        out.append(_t(lang, f"❄️ Posible helada: {label(frost)} (mínima {coldest['temp_min_c']:.0f} °C). Protege las plantas pequeñas y sensibles.",
                      f"❄️ Possible frost: {label(frost)} (low of {coldest['temp_min_c']:.0f} °C). Protect young and sensitive plants."))
    if rain:
        out.append(_t(lang, f"🌧️ Probable lluvia: {label(rain)}. Buena humedad si estás por sembrar.",
                      f"🌧️ Rain likely: {label(rain)}. Good moisture if you're about to plant."))
    if not out:
        out.append(_t(lang, "☀️ Semana sin heladas, tormentas ni lluvias importantes.", "☀️ No frost, storms or significant rain expected this week."))
    if detailed:
        tmin = min(d.get("temp_min_c", 0) for d in days)
        tmax = max(d.get("temp_max_c", 0) for d in days)
        out.append(_t(lang, f"🌡️ Temperaturas entre {tmin:.0f} °C y {tmax:.0f} °C.", f"🌡️ Temperatures between {tmin:.0f} °C and {tmax:.0f} °C."))
    return out


def _source_line(lang: str) -> str:
    return _t(lang, "Datos: NASA POWER (clima de 30 años) y pronóstico ECMWF de 7 días.",
              "Data: NASA POWER (30-year climate) and ECMWF 7-day forecast.")


def _diagnosis_summary(diag: dict, lang: str) -> str:
    place = parcel_location({"lat": diag.get("lat"), "lon": diag.get("lon")}, diag, lang).get("country")
    rainy, share = _rainy_months(diag)
    frost = _flag_months(diag, "frost_risk")
    heat = _flag_months(diag, "heat_stress")
    temp = float(diag.get("annual_temp_mean_c") or 0)
    lines = [_t(lang, f"✅ Listo, revisé el clima de tu parcela{' (' + place + ')' if place else ''}.",
                f"✅ Done! I checked the climate of your field{' (' + place + ')' if place else ''}.")]
    if rainy and len(rainy) < 12:
        lines.append(_t(lang, f"🌧️ La mayor parte de la lluvia ({share}%) cae de {_month_ranges(rainy, lang)}. El resto del año llueve poco.",
                        f"🌧️ Most of the rain ({share}%) falls {_month_ranges(rainy, lang)}. The rest of the year is drier."))
    else:
        lines.append(_t(lang, "🌧️ La lluvia se reparte durante todo el año.", "🌧️ Rain is spread across the whole year."))
    lines.append(_t(lang, f"❄️ Puede helar de {_month_ranges(frost, lang)}." if frost else "❄️ Sin meses con riesgo de helada.",
                    f"❄️ Frost can come {_month_ranges(frost, lang)}." if frost else "❄️ No months with frost risk."))
    if heat:
        lines.append(_t(lang, f"🔥 Calor fuerte de {_month_ranges(heat, lang)}.", f"🔥 Strong heat {_month_ranges(heat, lang)}."))
    lines.append(_t(lang, f"🌡️ Clima {_temp_words(temp, lang)}: {temp:.0f} °C de promedio.", f"🌡️ {_temp_words(temp, lang).capitalize()} climate: {temp:.0f} °C on average."))
    lines.append("")
    lines.append(_t(lang, "📅 Esta semana:", "📅 This week:"))
    lines.extend(_week_lines(diag, lang))
    lines += ["", menu(lang), "", _source_line(lang)]
    return "\n".join(lines)


def _planting_answer(diag: dict, lang: str) -> str:
    rainy, _ = _rainy_months(diag)
    frost = _flag_months(diag, "frost_risk")
    foods = list(dict.fromkeys(c for o in crop_reference(diag, "es" if lang == "es" else "en", None).get("options", [])[:2] for c in o.get("food_crops", [])))[:4]
    if lang not in {"es", "en"}:
        foods = [translate_text(f, lang) for f in foods]
    lines = []
    if foods:
        lines.append(_t(lang, f"🌱 Cultivos que van con este clima: {', '.join(foods)}.", f"🌱 Crops that suit this climate: {', '.join(foods)}."))
    else:
        lines.append(_t(lang, "🌱 Con estos datos no tengo ejemplos de cultivos; conviene revisar las variedades locales.",
                        "🌱 I don't have crop examples for these conditions; check local varieties."))
    if rainy and len(rainy) < 12:
        lines.append(_t(lang, f"📅 Las lluvias llegan de {_month_ranges(rainy, lang)}: sembrar cuando ya se establecen ayuda a que el cultivo crezca con agua.",
                        f"📅 The rains come {_month_ranges(rainy, lang)}: planting once they settle in helps the crop grow with water."))
        dry = set(range(1, 13)) - rainy
        lines.append(_t(lang, f"💧 De {_month_ranges(dry, lang)} llueve poco: si siembras en esos meses, necesitarás riego.",
                        f"💧 From {_month_ranges(dry, lang)} there's little rain: planting then will need irrigation."))
    if frost:
        lines.append(_t(lang, f"❄️ Evita que el cultivo esté tierno o en flor de {_month_ranges(frost, lang)}: las heladas lo pueden dañar.",
                        f"❄️ Avoid having young or flowering plants {_month_ranges(frost, lang)}: frost can damage them."))
    lines.append(_t(lang, "Son guías basadas en 30 años de clima, no una fecha exacta: confirma la variedad y el calendario con tu agrónomo o tus vecinos.",
                    "These are guides based on 30 years of climate, not an exact date: confirm the variety and timing with your local agronomist or neighbours."))
    return "\n".join(lines)


def _soil_answer(diag: dict, lang: str) -> str:
    bare = _flag_months(diag, "dry_stress") or {m for m in range(1, 13) if _month_name(m, "en")[:3] in (diag.get("bare_soil_risk_months") or [])}
    terrain = diag.get("terrain") or {}
    lines = []
    if bare and len(bare) < 12:
        lines.append(_t(lang, f"🟫 Tu tierra está más expuesta de {_month_ranges(bare, lang)}, cuando llueve poco y queda sin cubrir.",
                        f"🟫 Your soil is most exposed {_month_ranges(bare, lang)}, when there's little rain and it's left uncovered."))
    lines.append(_t(lang, "🌾 Deja los restos de la cosecha sobre el suelo: guardan humedad y protegen del viento y el sol.",
                    "🌾 Leave crop leftovers on the ground: they hold moisture and shield the soil from wind and sun."))
    lines.append(_t(lang, "🫘 Rotar con habas, arvejas u otras legumbres ayuda a que la tierra recupere fuerza.",
                    "🫘 Rotating with beans, peas or other legumes helps the soil recover."))
    if terrain.get("erosion_risk") in {"moderate", "high"}:
        slope = terrain.get("slope_pct")
        lines.append(_t(lang, f"⛰️ Tu terreno tiene pendiente{f' (~{slope:.0f}%)' if slope else ''}: siembra en curvas a nivel o con barreras vivas para que la lluvia no se lleve la tierra.",
                        f"⛰️ Your land is sloped{f' (~{slope:.0f}%)' if slope else ''}: plant along the contour or with living barriers so rain doesn't wash the soil away."))
    return "\n".join(lines)


async def handle_location(key: str, lat: float, lon: float) -> str:
    s = _session(key)
    if not (-90 <= lat <= 90 and -180 <= lon <= 180):
        return location_hint(s.language)
    if _diagnose is None:
        return _t(s.language, "El análisis no está disponible ahora.", "Analysis is not available right now.")
    try:
        diag = await _diagnose(lat, lon, s.language)
    except Exception:  # noqa: BLE001 - upstream NASA/network failure must not crash the bot
        log.exception("diagnosis failed for chat %s", key)
        diag = None
    if not diag:
        return _t(s.language, "NASA POWER no responde en este momento, así que no puedo analizar la parcela sin inventar datos. Inténtalo en unos minutos.",
                  "NASA POWER is not responding right now, so I can't analyze the field without making up data. Please try again in a few minutes.")
    s.parcel = {"lat": lat, "lon": lon, "name": _t(s.language, "Parcela del chat", "Chat field")}
    s.diagnosis = diag
    s.history.clear()
    return _diagnosis_summary(diag, s.language)


# "2", "2.", "2️⃣" or a keyboard button like "2️⃣ This week".
# Extra rules for free-form answers in WhatsApp/Telegram (the model otherwise over-reads the evidence).
CHAT_INSTRUCTION = (
    "You are replying in a WhatsApp/Telegram chat to a farmer, in the user's language. Use 2 to 4 short sentences, plain words, at most one emoji. "
    "crop_reference lists only a few illustrative examples: it is NOT the list of crops that can grow here, so a crop missing from it is not unsuitable. "
    "Never answer whether a crop or a date is suitable with a flat yes or no. Explain what the climate evidence means for that crop "
    "(when the rains come, frost or heat months, this week's forecast) and say what to check locally (variety, soil, water, local calendar). "
    "Do not mention whether a crop appears in crop_reference. months_to_review are months whose temperature fits that crop group, NOT planting months: "
    "never present them as a sowing calendar. Do not invent planting windows or dates that are not explicitly in the evidence. "
    "Today's date is in planning.current_date_utc."
)
_MENU_CHOICE = re.compile(r"^\s*([123])(?:\s*[.)]?\s*$|\ufe0f?\u20e3)")
_FOOTER = {"es": "\n\n↩️ 1 Sembrar · 2 Esta semana · 3 Mi tierra · 📍 otra ubicación",
           "en": "\n\n↩️ 1 Planting · 2 This week · 3 My soil · 📍 new location"}


def _footer(lang: str) -> str:
    return _FOOTER["es"] if lang == "es" else translate_text(_FOOTER["en"], lang)


async def handle_text(key: str, text: str) -> str:
    s = _session(key)
    text = text.strip()[:1000]
    guessed = _guess_language(text, s.language)
    if guessed != s.language or _EN_HINT.search(text) or _ES_HINT.search(text):
        s.language_set = True
    s.language = guessed
    lang = s.language
    if not text:
        return location_hint(lang)
    if text.lower() in {"/start", "start", "empezar", "inicio", "menu", "menú", "/menu", "ayuda", "help", "/help"}:
        return (menu(lang) if s.diagnosis else welcome(lang))
    m = _COORDS.search(text) if len(text) < 60 else None
    if m:
        lat, lon = (m.group(1), m.group(2)) if m.group(1) else (m.group(3), m.group(4))
        return await handle_location(key, float(lat), float(lon))

    if s.diagnosis is None:
        # Without a field there is nothing grounded to say: guide the user to share one.
        if _GREETING.search(text):
            return welcome(lang)
        return _t(lang, "Para responderte con datos reales primero necesito saber dónde está tu parcela.\n\n",
                  "To answer with real data, I first need to know where your field is.\n\n") + location_hint(lang)

    choice = _MENU_CHOICE.match(text)
    if (choice and choice[1] == "1") or (not choice and _PLANT_Q.search(text) and not _WEEK_Q.search(text)):
        reply = _planting_answer(s.diagnosis, lang)
    elif (choice and choice[1] == "2") or (not choice and _WEEK_Q.search(text)):
        reply = "\n".join([_t(lang, "📅 Los próximos 7 días en tu parcela:", "📅 The next 7 days on your field:"), *_week_lines(s.diagnosis, lang, detailed=True)])
    elif (choice and choice[1] == "3") or (not choice and _SOIL_Q.search(text) and len(text) < 80):
        reply = _soil_answer(s.diagnosis, lang)
    elif _GREETING.search(text) and len(text) < 25:
        reply = _t(lang, "¡Hola de nuevo! 🌱\n\n", "Hi again! 🌱\n\n") + menu(lang)
        return reply
    else:
        context = {"parcel": s.parcel or {}, "diagnosis": s.diagnosis or {}, "provenance": {"cached": False}}
        try:
            try:
                reply, _model = await kusi_llm.chat_reply(text, context, s.history, language=lang, audience="farmer", extra_instruction=CHAT_INSTRUCTION)
            except kusi_llm.LLMUnavailable:
                if not kusi_llm.is_configured():
                    raise
                # Free-tier per-minute token limits reset within seconds: wait once and retry.
                await asyncio.sleep(LLM_RETRY_DELAY_S)
                reply, _model = await kusi_llm.chat_reply(text, context, s.history, language=lang, audience="farmer", extra_instruction=CHAT_INSTRUCTION)
        except kusi_llm.LLMUnavailable:
            reply = _t(lang, "Ahora no puedo responder preguntas abiertas, pero sí estas:", "I can't answer open questions right now, but I can help with these:") + "\n\n" + menu(lang)
            return reply
    s.history.extend([{"sender": "farmer", "text": text}, {"sender": "bot", "text": reply}])
    del s.history[:-8]
    return reply + _footer(lang)


async def handle_voice(key: str, audio: bytes, content_type: str) -> str:
    """Voice notes are transcribed and answered in text (YachaBot never replies with audio)."""
    s = _session(key)
    if s.language == 'qu':
        return _t(s.language,'El reconocimiento de voz no está disponible en este idioma. Puedes escribir tu pregunta.','Speech recognition is not available for this language. You can type your question.')
    try:
        text = await speech.transcribe(audio, content_type, s.language)
    except speech.TranscriptionUnavailable:
        return _t(s.language, "No pude entender el audio. ¿Puedes escribirme tu pregunta?",
                  "I couldn't understand that voice note. Could you type your question?")
    reply = await handle_text(key, text)
    return f"🎙️ “{text}”\n\n{reply}"


def unsupported(key: str) -> str:
    lang = _session(key).language
    return _t(lang, "Por ahora entiendo texto, notas de voz y ubicaciones.\n\n", "For now I understand text, voice notes and locations.\n\n") + (menu(lang) if _session(key).diagnosis else location_hint(lang))


# ---------------------------------------------------------------- WhatsApp Cloud API

def whatsapp_configured() -> bool:
    return all(_env(n) for n in ("WHATSAPP_TOKEN", "WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_VERIFY_TOKEN", "WHATSAPP_APP_SECRET"))


def whatsapp_signature_ok(body: bytes, header: str | None) -> bool:
    secret = _env("WHATSAPP_APP_SECRET")
    if not secret or not header or not header.startswith("sha256="):
        return False
    expected = hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, header.removeprefix("sha256="))


def whatsapp_verify_token_ok(token: str | None) -> bool:
    expected = _env("WHATSAPP_VERIFY_TOKEN")
    return bool(expected and token and hmac.compare_digest(expected, token))


async def whatsapp_send(to: str, body: str) -> None:
    version = _env("WHATSAPP_GRAPH_VERSION", "v21.0")
    url = f"https://graph.facebook.com/{version}/{_env('WHATSAPP_PHONE_NUMBER_ID')}/messages"
    payload = {"messaging_product": "whatsapp", "to": to, "type": "text", "text": {"body": body[:4000]}}
    async with httpx.AsyncClient(timeout=15) as client:
        r = await client.post(url, json=payload, headers={"Authorization": f"Bearer {_env('WHATSAPP_TOKEN')}"})
    if r.status_code >= 400:
        log.warning("WhatsApp send failed %s: %s", r.status_code, r.text[:300])


async def whatsapp_download_media(media_id: str) -> tuple[bytes, str]:
    if not media_id:
        return b"", ""
    version = _env("WHATSAPP_GRAPH_VERSION", "v21.0")
    headers = {"Authorization": f"Bearer {_env('WHATSAPP_TOKEN')}"}
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            meta = (await client.get(f"https://graph.facebook.com/{version}/{media_id}", headers=headers)).json()
            url, ctype = meta.get("url"), meta.get("mime_type", "audio/ogg")
            if not url or int(meta.get("file_size") or 0) > speech.MAX_AUDIO_BYTES:
                return b"", ""
            r = await client.get(url, headers=headers)
            return (r.content, ctype) if r.status_code == 200 else (b"", "")
    except (httpx.HTTPError, ValueError):
        log.exception("WhatsApp media download failed")
        return b"", ""


async def whatsapp_process(payload: dict) -> None:
    for entry in payload.get("entry") or []:
        for change in entry.get("changes") or []:
            for msg in (change.get("value") or {}).get("messages") or []:
                sender, mid = msg.get("from"), msg.get("id")
                if not sender or not mid or already_seen(f"wa:{mid}"):
                    continue
                key = f"wa:{sender}"
                initial_language(key)
                try:
                    kind = msg.get("type")
                    if kind == "text":
                        reply = await handle_text(key, (msg.get("text") or {}).get("body", ""))
                    elif kind == "location":
                        loc = msg.get("location") or {}
                        reply = await handle_location(key, float(loc["latitude"]), float(loc["longitude"]))
                    elif kind == "audio":
                        audio, ctype = await whatsapp_download_media((msg.get("audio") or {}).get("id", ""))
                        reply = await handle_voice(key, audio, ctype) if audio else unsupported(key)
                    else:
                        reply = unsupported(key)
                    await whatsapp_send(sender, reply)
                except Exception:  # noqa: BLE001
                    log.exception("WhatsApp message handling failed")


# ---------------------------------------------------------------- Telegram (long polling, no public URL needed)

def _tg_url(method: str) -> str:
    return f"https://api.telegram.org/bot{_env('TELEGRAM_BOT_TOKEN')}/{method}"


async def telegram_send(client: httpx.AsyncClient, chat_id: int, text: str, lang: str) -> None:
    rows = [[{"text": _t(lang, "📍 Enviar ubicación de mi parcela", "📍 Send my field location"), "request_location": True}]]
    if _session(f"tg:{chat_id}").diagnosis:
        rows.insert(0, [{"text": _t(lang, "1️⃣ Sembrar", "1️⃣ Planting")}, {"text": _t(lang, "2️⃣ Esta semana", "2️⃣ This week")},
                        {"text": _t(lang, "3️⃣ Mi tierra", "3️⃣ My soil")}])
    keyboard = {"keyboard": rows, "resize_keyboard": True}
    r = await client.post(_tg_url("sendMessage"), json={"chat_id": chat_id, "text": text[:4000], "reply_markup": keyboard})
    if r.status_code >= 400:
        log.warning("Telegram send failed %s: %s", r.status_code, r.text[:300])


async def telegram_download(client: httpx.AsyncClient, media: dict) -> bytes:
    if int(media.get("file_size") or 0) > speech.MAX_AUDIO_BYTES:
        return b""
    try:
        info = (await client.get(_tg_url("getFile"), params={"file_id": media.get("file_id", "")})).json()
        path = (info.get("result") or {}).get("file_path")
        if not path:
            return b""
        r = await client.get(f"https://api.telegram.org/file/bot{_env('TELEGRAM_BOT_TOKEN')}/{path}")
        return r.content if r.status_code == 200 else b""
    except (httpx.HTTPError, ValueError):
        log.exception("Telegram file download failed")
        return b""


async def telegram_handle_update(client: httpx.AsyncClient, update: dict) -> None:
    msg = update.get("message") or {}
    chat_id = (msg.get("chat") or {}).get("id")
    if chat_id is None:
        return
    key = f"tg:{chat_id}"
    initial_language(key, (msg.get("from") or {}).get("language_code"))
    if msg.get("location"):
        reply = await handle_location(key, float(msg["location"]["latitude"]), float(msg["location"]["longitude"]))
    elif msg.get("voice") or msg.get("audio"):
        media = msg.get("voice") or msg.get("audio")
        audio = await telegram_download(client, media)
        reply = await handle_voice(key, audio, media.get("mime_type", "audio/ogg")) if audio else unsupported(key)
    elif msg.get("text"):
        if msg["text"].startswith("/start"):
            reply = welcome(_session(key).language)
        else:
            reply = await handle_text(key, msg["text"])
    else:
        reply = unsupported(key)
    await telegram_send(client, chat_id, reply, _session(key).language)


async def telegram_poll_forever() -> None:
    offset = 0
    async with httpx.AsyncClient(timeout=40) as client:
        try:
            await client.post(_tg_url("deleteWebhook"))
        except httpx.HTTPError:
            pass
        log.info("Telegram long polling started")
        while True:
            try:
                r = await client.get(_tg_url("getUpdates"), params={"timeout": 30, "offset": offset, "allowed_updates": '["message"]'})
                data = r.json()
                if not data.get("ok"):
                    log.warning("Telegram getUpdates error: %s", str(data)[:300])
                    await asyncio.sleep(5)
                    continue
                for update in data.get("result") or []:
                    offset = max(offset, int(update["update_id"]) + 1)
                    asyncio.create_task(_safe(telegram_handle_update(client, update)))
            except asyncio.CancelledError:
                raise
            except Exception:  # noqa: BLE001 - keep polling through transient network errors
                log.exception("Telegram polling error")
                await asyncio.sleep(5)


async def _safe(coro: Awaitable[None]) -> None:
    try:
        await coro
    except Exception:  # noqa: BLE001
        log.exception("Telegram update handling failed")
