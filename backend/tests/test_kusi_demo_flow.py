"""Actual HTTP flow, isolated demo account, no real farmer records or provider calls."""
import pytest
from fastapi.testclient import TestClient
from app.main import app
from app import kusi_llm
from tests.conftest import sign_in

@pytest.fixture
def demo(tmp_path, monkeypatch):
    monkeypatch.setenv('FIELD_SHIFT_DB', str(tmp_path/'demo.sqlite3'))
    with TestClient(app) as client:
        sign_in(client)
        assert client.post('/v1/onboarding/demo', json={'region': 'andes'}).status_code == 200
        del client.headers['X-CSRF-Token']
        profile = client.get('/v1/me').json()
        yield client, profile


def test_location_owned_field_and_country_switch(demo):
    client, profile = demo
    parcel = profile['parcels'][0]
    assert client.get(f"/v1/parcels/{parcel['id']}/location").json()['country'] == 'Perú'
    assert client.get('/v1/parcels/not-owned/location').status_code == 404
    with TestClient(app) as outsider:
        assert outsider.get(f"/v1/parcels/{parcel['id']}/location").status_code == 401
    client.post('/v1/onboarding/demo', json={'region':'great_plains'}, headers={'X-CSRF-Token': profile['csrf']})
    usa = next(p for p in client.get('/v1/me').json()['parcels'] if p['lat'] > 30)
    assert client.get(f"/v1/parcels/{usa['id']}/location?language=en").json()['country_code'] == 'USA'


def test_greeting_clarification_country_and_csrf(demo):
    client, profile = demo
    history = []
    for message, expected in [('hola','¡Hola!'), ('que?','Vamos paso a paso'), ('en que país está mi parcela?','Perú')]:
        payload = {'message':message, 'history':history[-8:], 'context':{'parcel':profile['parcels'][0]}}
        assert client.post('/v1/kusi/chat',json=payload).status_code == 403
        response = client.post('/v1/kusi/chat',json=payload,headers={'X-CSRF-Token':profile['csrf']})
        assert response.status_code == 200
        assert expected in response.json()['reply']
        history.extend([{'sender':'farmer','text':message},{'sender':'bot','text':response.json()['reply']}])


def test_provider_failure_is_explicit_not_invented_advice(demo, monkeypatch):
    client,profile=demo
    async def fail(*args, **kwargs):
        raise kusi_llm.LLMUnavailable('simulated outage')
    monkeypatch.setattr(kusi_llm,'chat_reply',fail)
    response=client.post('/v1/kusi/chat',json={'message':'¿Qué siembro?'},headers={'X-CSRF-Token':profile['csrf']})
    assert response.status_code == 503
    assert 'reply' not in response.json()
