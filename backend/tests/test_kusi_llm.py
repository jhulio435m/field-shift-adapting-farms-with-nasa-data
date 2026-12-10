import asyncio

import httpx
import pytest

from app import kusi_llm


def test_without_key_raises_unavailable(monkeypatch):
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    with pytest.raises(kusi_llm.LLMUnavailable):
        asyncio.run(kusi_llm.chat_reply("¿Cómo estará la lluvia?", {"diagnosis": {"annual_precip_mm": 640}}, []))


def test_reply_uses_openrouter(monkeypatch):
    monkeypatch.setenv("LLM_API_KEY", "test-key")
    monkeypatch.setenv("LLM_MODEL", "some/model")
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["auth"] = request.headers["authorization"]
        seen["body"] = request.read().decode()
        return httpx.Response(200, json={"choices": [{"message": {"content": " Siembra haba. "}}]})

    real_client = httpx.AsyncClient
    monkeypatch.setattr(
        kusi_llm.httpx, "AsyncClient", lambda **kw: real_client(transport=httpx.MockTransport(handler), **kw)
    )
    reply, model = asyncio.run(
        kusi_llm.chat_reply("¿qué siembro?", {"diagnosis": {"annual_precip_mm": 640}}, [{"sender": "bot", "text": "hola"}])
    )
    assert reply == "Siembra haba."
    assert model == "some/model"
    assert seen["auth"] == "Bearer test-key"
    assert "640" in seen["body"]


def test_provider_error_raises_unavailable(monkeypatch):
    monkeypatch.setenv("LLM_API_KEY", "test-key")
    real_client = httpx.AsyncClient
    monkeypatch.setattr(
        kusi_llm.httpx,
        "AsyncClient",
        lambda **kw: real_client(transport=httpx.MockTransport(lambda r: httpx.Response(401)), **kw),
    )
    with pytest.raises(kusi_llm.LLMUnavailable):
        asyncio.run(kusi_llm.chat_reply("¿Cómo estará la lluvia?", {"diagnosis": {"annual_precip_mm": 640}}, []))


def test_compact_context_drops_bulky_fields():
    ctx = {
        "parcel": {"name": "Lote", "polygon": [[1, 2]] * 50, "current_crop": "potato_continuous"},
        "diagnosis": {
            "annual_precip_mm": 390,
            "monthly": list(range(500)),
            "weekly_alerts": {"alert_level": "rain", "days": [{"date": "d", "precip_mm": 1, "weather_code": 55}] * 10},
        },
        "strategies": [{"name": "A", "fit_score": 70, "monthly_calendar": list(range(100))}] * 6,
    }
    out = kusi_llm.compact_context(ctx)
    assert "polygon" not in out["parcel"]
    assert out["diagnosis"] == {"annual_precip_mm": 390}
    assert len(out["weekly_forecast"]["days"]) == 7
    assert "weather_code" not in out["weekly_forecast"]["days"][0]
    assert len(out["strategies"]) == 4 and "monthly_calendar" not in out["strategies"][0]


def test_location_and_local_limits_reach_model():
    out = kusi_llm.compact_context({
        "parcel": {"lat": -12.1, "lon": -75.2},
        "diagnosis": {"lat": -12.1, "lon": -75.2, "terrain": {"elevation_m": 3200}},
        "strategies": [{"name": "Rotación", "local_review_needed": ["Confirmar variedad"]}],
    })
    assert out["parcel"] == {"lat": -12.1, "lon": -75.2}
    assert out["terrain"]["elevation_m"] == 3200
    assert out["strategies"][0]["local_review_needed"] == ["Confirmar variedad"]


def test_provider_markdown_becomes_chat_text():
    assert kusi_llm.plain_chat_text("**Recomendación**\n1. **Cuida la tierra**.\n- Deja rastrojo.\nLa fecha 21-11 y -2 °C.") == (
        "Recomendación\nCuida la tierra.\nDeja rastrojo.\nLa fecha 21-11 y -2 °C."
    )


@pytest.mark.parametrize('language', ['es', 'en'])
def test_seasonal_reference_does_not_assume_country(language):
    ctx = {'parcel': {'lat': 40, 'lon': -100}, 'diagnosis': {'monthly': [
        {'month': 1, 'temp_mean_c': -2, 'frost_risk': True},
        {'month': 6, 'temp_mean_c': 24, 'frost_risk': False},
    ]}}
    ref = kusi_llm.compact_context(ctx, language)['crop_reference']
    assert ref['status'] == 'illustrative_demo_screening'
    assert ref['options'][0]['months_to_review'] == [6]
    assert ref['options'][0]['food_crops'][0] == ('maize / corn' if language == 'en' else 'maíz')
    assert 'No local production inventory' in ref['limits']


def test_missing_monthly_data_does_not_invent_food_options():
    ref = kusi_llm.compact_context({'diagnosis': {'annual_temp_mean_c': 25}})['crop_reference']
    assert ref['options'] == []


@pytest.mark.parametrize('language,message', [('es', 'hola'), ('es', '¡Hola Kusi!'), ('en', 'hello')])
def test_greeting_never_recommends_rotations(monkeypatch, language, message):
    monkeypatch.delenv('LLM_API_KEY', raising=False)
    reply, model = asyncio.run(kusi_llm.chat_reply(message, {'strategies': [{'name': 'Crotalaria'}]}, [], language))
    assert model == 'conversation'
    assert 'Crotalaria' not in reply
    assert len(reply.split()) < 25


def test_greeting_with_question_is_not_swallowed():
    assert kusi_llm.conversational_reply('Hola, ¿qué puedo sembrar?', 'es') is None


def test_confusion_instruction_keeps_history(monkeypatch):
    import json
    monkeypatch.setenv('LLM_API_KEY', 'test-key')
    seen = {}
    def handler(request):
        seen.update(json.loads(request.read()))
        return httpx.Response(200, json={'choices': [{'message': {'content': 'Me expliqué mal. ¿Qué necesitas saber de tu parcela?'}}]})
    real_client = httpx.AsyncClient
    monkeypatch.setattr(kusi_llm.httpx, 'AsyncClient', lambda **kw: real_client(transport=httpx.MockTransport(handler), **kw))
    asyncio.run(kusi_llm.chat_reply('No entendí lo de la rotación', {}, [{'sender': 'bot', 'text': 'Crotalaria fija nitrógeno.'}], audience='agronomist'))
    assert 'máximo 40 palabras' in seen['messages'][0]['content']
    assert seen['messages'][-2]['content'] == 'Crotalaria fija nitrógeno.'
    assert seen['messages'][-1]['content'] == 'No entendí lo de la rotación'


@pytest.mark.parametrize('language,message', [('es', 'que?'), ('es', '¿Qué?'), ('en', 'what?')])
def test_short_confusion_never_repeats_technical_recommendation(language, message):
    reply, model = asyncio.run(kusi_llm.chat_reply(message, {}, [], language, 'agronomist'))
    assert model == 'conversation'
    assert not any(word in reply.lower() for word in ['crotalaria', 'nitrogen', 'nitrógeno', 'braquiaria'])


def test_monthly_planning_and_country_reach_model():
    out = kusi_llm.compact_context({'parcel': {'lat': -11.9658, 'lon': -75.2744}, 'diagnosis': {'monthly': [
        {'month': 7, 'precip_mm_month': 12, 'frost_risk': True, 'heat_stress': False, 'dry_stress': True},
    ]}})
    assert out['location']['country'] == 'Perú'
    assert out['seasonal_months'][0]['month'] == 7
    assert out['seasonal_months'][0]['dry_stress']
    assert out['planning']['next_year_forecast_available'] is False


@pytest.mark.parametrize('language,question,country', [('es', 'en que pais está mi parcela?', 'Perú'), ('en', 'Which country is my field in?', 'Peru')])
def test_country_answer_uses_coordinates_without_provider(language, question, country):
    reply, model = asyncio.run(kusi_llm.chat_reply(question, {'parcel': {'lat': -11.9658, 'lon': -75.2744}}, [], language))
    assert model == 'location'
    assert country in reply


def test_archived_forecast_never_looks_live_in_chat():
    out = kusi_llm.compact_context({'provenance': {'cached': True, 'captured_at': '2026-11-01'}, 'diagnosis': {
        'live_nasa_data': True, 'weekly_alerts': {'live_forecast': True, 'days': [{'date': '2026-11-02'}]},
    }})
    assert out['diagnosis']['live_nasa_data'] is False
    assert 'weekly_forecast' not in out
    assert out['provenance']['captured_at'] == '2026-11-01'


def test_no_climate_never_infers_crops_from_country():
    reply, model = asyncio.run(kusi_llm.chat_reply('What can I plant next year?', {'parcel': {'lat':38.5, 'lon':-98}, 'diagnosis':{}}, [], 'en'))
    assert model == 'insufficient-evidence'
    assert 'no climate analysis' in reply
    assert 'wheat' not in reply


def test_transient_rate_limit_retries_once(monkeypatch):
    monkeypatch.setenv('LLM_API_KEY','test-key')
    attempts=[]
    async def no_wait(seconds):
        assert seconds <= 15
    monkeypatch.setattr(kusi_llm.asyncio, 'sleep', no_wait)
    def handler(request):
        attempts.append(1)
        if len(attempts)==1:
            return httpx.Response(429,headers={'Retry-After':'1'})
        return httpx.Response(200,json={'choices':[{'message':{'content':'Revisa los meses secos.'}}]})
    real_client=httpx.AsyncClient
    monkeypatch.setattr(kusi_llm.httpx,'AsyncClient',lambda **kw:real_client(transport=httpx.MockTransport(handler),**kw))
    reply,_=asyncio.run(kusi_llm.chat_reply('¿Qué meses son secos?',{'diagnosis':{'annual_precip_mm':640}},[]))
    assert len(attempts)==2
    assert reply=='Revisa los meses secos.'


def test_planning_explanation_does_not_turn_frost_into_snow():
    history=[{'sender':'bot','text':'Según el historial: posibles heladas todo el año. Son indicadores, no eventos seguros.'}]
    reply,model=asyncio.run(kusi_llm.chat_reply('Explícamelo más sencillo',{},history))
    assert model=='planning-explanation'
    assert len(reply.split()) <= 40
    assert 'no quiere decir' in reply
    assert not any(word in reply for word in ['nieva','nieve','todos los días hay helada'])


def test_fertilizer_replacement_is_plain_and_not_a_dose_promise():
    reply,model=asyncio.run(kusi_llm.chat_reply('¿Entonces ya no necesito guano ni fertilizante?',{},[]))
    assert model=='fertilizer-limits'
    assert 'no reemplazan necesariamente' in reply
    assert 'no puede calcularla' in reply
    assert 'pH' not in reply


def test_chat_food_examples_come_from_the_rotation_engine():
    """Chat and comparator share one evaluation: highland strategies, not generic temperature bands."""
    strategies = [
        {'name': 'Actual', 'is_current': True, 'fit_score': 21, 'sequence': ['Papa continua', 'Papa continua', 'Descanso / suelo desnudo']},
        {'name': 'Suelo Vivo', 'is_current': False, 'fit_score': 76,
         'sequence': ['Papa continua', 'Habas o Tarwi (fijador de N)', 'Cobertura de avena + vicia']},
        {'name': 'Agua Segura', 'is_current': False, 'fit_score': 58,
         'sequence': ['Papa continua', 'Quinua (bajo consumo de agua)', 'Cebada o Tarwi resistente a heladas']},
        {'name': 'Forraje', 'is_current': False, 'fit_score': 40, 'sequence': ['Papa continua', 'Avena + Vicia forrajera']},
    ]
    ctx = {'diagnosis': {'monthly': [{'month': 7, 'temp_mean_c': 7.5, 'frost_risk': True}]}, 'strategies': strategies}
    ref = kusi_llm.compact_context(ctx, 'es')['crop_reference']
    assert ref['status'] == 'rotation_engine'
    assert [o['strategy'] for o in ref['options']] == ['Suelo Vivo', 'Agua Segura']
    assert ref['options'][0]['food_crops'] == ['Habas o Tarwi']
    assert ref['options'][1]['food_crops'] == ['Quinua', 'Cebada o Tarwi resistente a heladas']
    flat = [c for o in ref['options'] for c in o['food_crops']]
    assert not any('Cobertura' in c or 'forrajera' in c or 'Papa' in c for c in flat)


def test_rate_limited_primary_falls_back_to_openrouter(monkeypatch):
    monkeypatch.setenv("LLM_API_KEY", "groq-key")
    monkeypatch.setenv("LLM_MODEL", "openai/gpt-oss-120b")
    monkeypatch.setenv("LLM_FALLBACK_API_KEY", "or-key")
    monkeypatch.delenv("LLM_FALLBACK_BASE_URL", raising=False)
    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append((request.url.host, request.headers["authorization"], request.read()))
        if request.url.host == "api.groq.com":
            return httpx.Response(429, headers={"retry-after": "5"}, json={"error": "rate"})
        return httpx.Response(200, json={"choices": [{"message": {"content": "Plant beans after the rains."}}]})

    real_client = httpx.AsyncClient
    monkeypatch.setattr(kusi_llm.httpx, "AsyncClient", lambda **kw: real_client(transport=httpx.MockTransport(handler), **kw))
    reply, model = asyncio.run(kusi_llm._chat_reply("Is wheat a good idea?", {"diagnosis": {"annual_precip_mm": 640}}, [], "en"))
    assert reply == "Plant beans after the rains."
    assert [c[0] for c in calls] == ["api.groq.com", "openrouter.ai"]  # no waiting/retrying the rate-limited primary
    assert calls[1][1] == "Bearer or-key" and b'"reasoning":{"effort":"low"}' in calls[1][2].replace(b" ", b"")
