"""Verified number and parcel ownership through the actual HTTP routes."""

import hashlib
import hmac
import sqlite3
import stat
import time
from unittest.mock import patch

from fastapi.testclient import TestClient
import pytest

from app import onboarding
from app.main import app
from tests.conftest import sign_in


def sign(challenge: str, phone: str, when: int, event: str, key: str) -> str:
    message = f"{challenge}\n{phone}\n{when}\n{event}".encode()
    return hmac.new(key.encode(), message, hashlib.sha256).hexdigest()


def verified_client(phone: str, key: str) -> tuple[TestClient, str]:
    client = TestClient(app)
    started = client.post('/v1/onboarding/start', json={'name': 'Agricultora prueba', 'phone': phone})
    assert started.status_code == 200
    challenge = started.json()['challenge']
    when = int(time.time())
    proof = {'challenge': challenge, 'phone': phone, 'verified_at': when,
             'event_id': 'wa-test-1', 'signature': sign(challenge, phone, when, 'wa-test-1', key)}
    assert client.post('/v1/onboarding/confirm', json={**proof, 'signature': 'bad'}).status_code == 403
    confirmed = client.post('/v1/onboarding/confirm', json=proof)
    assert confirmed.status_code == 200
    assert client.post('/v1/onboarding/confirm', json=proof).status_code == 403
    code = confirmed.json()['claim_code']
    assert client.post('/v1/onboarding/claim', json={'code': code}).status_code == 200
    assert client.post('/v1/onboarding/claim', json={'code': code}).status_code == 403
    return client, client.get('/v1/me').json()['csrf']


def test_verified_profile_multiple_parcels_and_isolation(tmp_path, monkeypatch) -> None:
    key = 'synthetic-verifier-key-at-least-thirty-two-characters'
    monkeypatch.setenv('FIELD_SHIFT_DB', str(tmp_path / 'farmers.sqlite3'))
    monkeypatch.setenv('FIELD_SHIFT_KUSI_VERIFY_KEY', key)
    first, csrf = verified_client('+51911111111', key)
    parcel = {'name': 'Lote A', 'lat': -12.065, 'lon': -75.205,
              'current_crop': 'potato_continuous', 'irrigation': 'rainfed',
              'priority': 'soil_health', 'soil_texture': 'unknown', 'has_livestock': False}
    assert first.post('/v1/parcels', json=parcel).status_code == 403
    a = first.post('/v1/parcels', json=parcel, headers={'X-CSRF-Token': csrf})
    b = first.post('/v1/parcels', json={**parcel, 'name': 'Lote B', 'lat': -13.0},
                   headers={'X-CSRF-Token': csrf})
    assert a.status_code == b.status_code == 200
    assert len(first.get('/v1/me').json()['parcels']) == 2
    assert stat.S_IMODE((tmp_path / 'farmers.sqlite3').stat().st_mode) == 0o600
    returning, new_csrf = verified_client('+51911111111', key)
    assert len(returning.get('/v1/me').json()['parcels']) == 2
    assert first.get('/v1/me').status_code == 200  # one session per device (spec 003)
    second, second_csrf = verified_client('+51922222222', key)
    denied = second.post(f"/v1/parcels/{a.json()['id']}/analyze", json={},
                         headers={'X-CSRF-Token': second_csrf})
    assert denied.status_code == 404
    with patch('app.main.compare_parcel_rotations') as compare:
        compare.side_effect = RuntimeError('engine reached')
        # The route reaches the engine with the stored parcel, not user-supplied coordinates.
        with pytest.raises(RuntimeError, match='engine reached'):
            returning.post(f"/v1/parcels/{a.json()['id']}/analyze", json={'rain_delta_pct': -20},
                           headers={'X-CSRF-Token': new_csrf})
        assert compare.await_args.args[0].lat == parcel['lat']
        assert compare.await_args.args[0].rain_delta_pct == -20


def test_unconfigured_verification_stays_closed(tmp_path, monkeypatch) -> None:
    monkeypatch.setenv('FIELD_SHIFT_DB', str(tmp_path / 'farmers.sqlite3'))
    monkeypatch.delenv('FIELD_SHIFT_KUSI_VERIFY_KEY', raising=False)
    client = TestClient(app)
    assert client.post('/v1/onboarding/start', json={
        'name': 'Prueba', 'phone': '+51933333333'}).status_code == 503


def test_telegram_only_demo_mode_and_parcel_metadata(tmp_path, monkeypatch) -> None:
    key = 'synthetic-verifier-key-at-least-thirty-two-characters'
    monkeypatch.setenv('FIELD_SHIFT_DB', str(tmp_path / 'farmers.sqlite3'))
    monkeypatch.setenv('FIELD_SHIFT_KUSI_VERIFY_KEY', key)
    monkeypatch.setenv('FIELD_SHIFT_DEMO_MODE', '1')
    client = TestClient(app)

    started = client.post('/v1/onboarding/start', json={
        'name': 'Productora Telegram',
        'phone': '',
        'preferred_channel': 'telegram',
        'telegram_handle': '@agro_mantaro',
        'bot_audience': 'agronomist',
        'alert_frequency': 'weekly',
    })
    assert started.status_code == 200
    body = started.json()
    assert body['demo_mode'] is True
    assert client.post('/v1/onboarding/claim', json={'code': body['claim_code']}).status_code == 200

    me = client.get('/v1/me').json()
    assert me['bot_config']['preferred_channel'] == 'telegram'
    assert me['bot_config']['telegram_handle'] == '@agro_mantaro'
    assert me['bot_config']['bot_audience'] == 'agronomist'

    saved_poly = [[-12.0644, -75.2057], [-12.0643, -75.2041], [-12.0656, -75.204], [-12.0657, -75.2056]]
    saved = client.post('/v1/parcels', json={
        'name': 'Lote con hectareas',
        'lat': -12.065,
        'lon': -75.205,
        'current_crop': 'potato_continuous',
        'irrigation': 'rainfed',
        'priority': 'soil_health',
        'soil_texture': 'loam',
        'has_livestock': False,
        'area_ha': 2.5,
        'planting_month': 10,
        'polygon': saved_poly,
    }, headers={'X-CSRF-Token': me['csrf']})
    assert saved.status_code == 200
    assert saved.json()['area_ha'] == 2.5
    assert saved.json()['planting_month'] == 10
    assert saved.json()['polygon'] == saved_poly

    me_after = client.get('/v1/me').json()
    assert me_after['parcels'][0]['polygon'] == saved_poly


def test_demo_onboarding_seeds_parcels_and_supports_crud_and_logout(tmp_path, monkeypatch) -> None:
    monkeypatch.setenv('FIELD_SHIFT_DB', str(tmp_path / 'farmers.sqlite3'))
    monkeypatch.delenv('FIELD_SHIFT_KUSI_VERIFY_KEY', raising=False)
    client = TestClient(app)

    assert client.post('/v1/onboarding/demo', json={'region': 'andes'}).status_code == 401
    csrf = sign_in(client)
    demo_resp = client.post('/v1/onboarding/demo', json={'seed_parcels': True, 'bot_language': 'es'})
    assert demo_resp.status_code == 200
    assert demo_resp.json()['demo_mode'] is True

    me_resp = client.get('/v1/me')
    assert me_resp.status_code == 200
    parcels = me_resp.json()['parcels']
    assert len(parcels) == 2
    assert parcels[0]['polygon'] is not None and len(parcels[0]['polygon']) == 4

    target_id = parcels[0]['id']
    updated_poly = [[-12.069, -75.211], [-12.069, -75.209], [-12.071, -75.209], [-12.071, -75.211]]
    update_resp = client.put(
        f'/v1/parcels/{target_id}',
        json={
            'name': 'Lote Mantaro Actualizado',
            'lat': -12.07,
            'lon': -75.21,
            'current_crop': 'maize_continuous',
            'irrigation': 'limited',
            'priority': 'water',
            'soil_texture': 'loam',
            'has_livestock': False,
            'area_ha': 3.2,
            'planting_month': 9,
            'polygon': updated_poly,
        },
        headers={'X-CSRF-Token': csrf},
    )
    assert update_resp.status_code == 200
    assert update_resp.json()['name'] == 'Lote Mantaro Actualizado'
    assert update_resp.json()['current_crop'] == 'maize_continuous'
    assert update_resp.json()['polygon'] == updated_poly

    delete_resp = client.delete(f'/v1/parcels/{target_id}', headers={'X-CSRF-Token': csrf})
    assert delete_resp.status_code == 200
    assert delete_resp.json() == {'status': 'deleted', 'id': target_id}
    assert len(client.get('/v1/me').json()['parcels']) == 1

    logout_resp = client.post('/v1/onboarding/logout')
    assert logout_resp.status_code == 200
    assert client.get('/v1/me').status_code == 401


def test_accounts_are_isolated_and_guest_sessions_are_gone(tmp_path, monkeypatch) -> None:
    monkeypatch.setenv('FIELD_SHIFT_DB', str(tmp_path / 'farmers.sqlite3'))
    monkeypatch.delenv('FIELD_SHIFT_KUSI_VERIFY_KEY', raising=False)

    guest_a = TestClient(app)
    assert guest_a.post('/v1/onboarding/guest', json={'bot_language': 'es'}).status_code == 410
    sign_in(guest_a, 'Agricultora A')

    me_a = guest_a.get('/v1/me').json()
    assert me_a['name'] == 'Agricultora A'
    assert me_a['parcels'] == []

    csrf_a = me_a['csrf']
    created = guest_a.post(
        '/v1/parcels',
        json={
            'name': 'Parcela 1',
            'lat': -12.065,
            'lon': -75.205,
            'current_crop': 'maize_continuous',
            'irrigation': 'irrigated',
            'priority': 'water',
            'soil_texture': 'unknown',
            'has_livestock': False,
            'area_ha': 1.5,
            'planting_date': '2026-10-15',
            'polygon': [[-12.064, -75.206], [-12.064, -75.204], [-12.066, -75.204], [-12.066, -75.206]],
        },
        headers={'X-CSRF-Token': csrf_a},
    )
    assert created.status_code == 200
    created_body = created.json()
    assert created_body['planting_date'] == '2026-10-15'
    assert created_body['planting_month'] == 10

    listed = guest_a.get('/v1/me').json()['parcels']
    assert len(listed) == 1
    assert listed[0]['planting_date'] == '2026-10-15'
    assert listed[0]['planting_month'] == 10

    updated = guest_a.put(
        f"/v1/parcels/{created_body['id']}",
        json={
            'name': 'Parcela 1 Editada',
            'lat': -12.065,
            'lon': -75.205,
            'current_crop': 'potato_continuous',
            'irrigation': 'rainfed',
            'priority': 'soil_health',
            'soil_texture': 'loam',
            'has_livestock': False,
            'area_ha': 1.5,
            'planting_date': '2026-11-20',
            'polygon': [[-12.064, -75.206], [-12.064, -75.204], [-12.066, -75.204], [-12.066, -75.206]],
        },
        headers={'X-CSRF-Token': csrf_a},
    )
    assert updated.status_code == 200
    assert updated.json()['planting_date'] == '2026-11-20'
    assert updated.json()['planting_month'] == 11

    stored_parcel = onboarding.get_parcel(
        onboarding.farmer(guest_a.cookies.get('field_shift_session'))['id'],
        created_body['id'],
    )
    assert stored_parcel['planting_date'] == '2026-11-20'
    assert stored_parcel['planting_month'] == 11

    guest_b = TestClient(app)
    sign_in(guest_b, 'Agricultor B')
    me_b = guest_b.get('/v1/me').json()
    assert me_b['parcels'] == []
    denied = guest_b.put(
        f"/v1/parcels/{created_body['id']}",
        json={'name': 'Hijack', 'lat': -12.0, 'lon': -75.0},
        headers={'X-CSRF-Token': me_b['csrf']},
    )
    assert denied.status_code == 404


def test_sqlite_migration_adds_planting_date_to_existing_table(tmp_path, monkeypatch) -> None:
    db_path = tmp_path / 'legacy.sqlite3'
    monkeypatch.setenv('FIELD_SHIFT_DB', str(db_path))

    conn = sqlite3.connect(db_path)
    conn.executescript("""
        CREATE TABLE farmers (
            id TEXT PRIMARY KEY, name TEXT NOT NULL, phone_digest TEXT NOT NULL,
            phone_last4 TEXT NOT NULL, verified_at INTEGER, session_digest TEXT,
            csrf TEXT, session_expires INTEGER, challenge TEXT UNIQUE, challenge_expires INTEGER,
            claim_digest TEXT, claim_expires INTEGER
        );
        CREATE TABLE parcels (
            id TEXT PRIMARY KEY, farmer_id TEXT NOT NULL REFERENCES farmers(id),
            name TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL,
            current_crop TEXT NOT NULL, irrigation TEXT NOT NULL,
            priority TEXT NOT NULL, soil_texture TEXT NOT NULL,
            has_livestock INTEGER NOT NULL DEFAULT 0,
            area_ha REAL,
            planting_month INTEGER,
            polygon_json TEXT
        );
        INSERT INTO farmers (id, name, phone_digest, phone_last4, verified_at)
        VALUES ('f1', 'Legacy Farmer', 'd1', '1234', 1700000000);
        INSERT INTO parcels (id, farmer_id, name, lat, lon, current_crop, irrigation, priority, soil_texture, has_livestock, area_ha, planting_month)
        VALUES ('p1', 'f1', 'Legacy Parcel', -12.0, -75.2, 'potato_continuous', 'rainfed', 'water', 'loam', 0, 2.0, 9);
    """)
    conn.commit()
    conn.close()

    with onboarding.connect() as migrated:
        cols = {r[1] for r in migrated.execute('PRAGMA table_info(parcels)').fetchall()}
        assert 'planting_date' in cols

    parcels = onboarding.list_parcels('f1')
    assert len(parcels) == 1
    assert parcels[0]['planting_month'] == 9
    assert parcels[0]['planting_date'] is None
