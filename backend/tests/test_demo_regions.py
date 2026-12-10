"""Demo presets cover every continent and seed only the chosen region."""

import math

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.onboarding import DEMO_REGIONS
from tests.conftest import sign_in


@pytest.mark.parametrize("region", sorted(DEMO_REGIONS))
def test_demo_region_seeds_its_parcels(region, tmp_path, monkeypatch) -> None:
    monkeypatch.setenv('FIELD_SHIFT_DB', str(tmp_path / 'farmers.sqlite3'))
    monkeypatch.delenv('FIELD_SHIFT_KUSI_VERIFY_KEY', raising=False)
    client = TestClient(app)
    sign_in(client)
    resp = client.post('/v1/onboarding/demo', json={'seed_parcels': True, 'region': region})
    assert resp.status_code == 200
    body = resp.json()
    assert body['region'] == region and body['focus_parcel'] == DEMO_REGIONS[region][0]['name']
    parcels = client.get('/v1/me').json()['parcels']
    assert {p['name'] for p in parcels} == {p['name'] for p in DEMO_REGIONS[region]}
    for p in parcels:
        preset = next(x for x in DEMO_REGIONS[region] if x['name'] == p['name'])
        ring = p['polygon']
        assert len(ring) == 4
        # Square polygon centred on the checked point, with the preset area (±5 %).
        side_ns = (ring[0][0] - ring[3][0]) * 111132
        side_ew = (ring[1][1] - ring[0][1]) * 111320 * math.cos(math.radians(preset['lat']))
        assert abs(side_ns * side_ew / 10000 - preset['area_ha']) / preset['area_ha'] < 0.05


def test_unknown_region_is_rejected(tmp_path, monkeypatch) -> None:
    monkeypatch.setenv('FIELD_SHIFT_DB', str(tmp_path / 'farmers.sqlite3'))
    client = TestClient(app)
    sign_in(client)
    assert client.post('/v1/onboarding/demo', json={'region': 'atlantis'}).status_code == 422


def test_repeat_demo_moves_old_preset_parcels_to_farmland(tmp_path, monkeypatch) -> None:
    monkeypatch.setenv('FIELD_SHIFT_DB', str(tmp_path / 'farmers.sqlite3'))
    client = TestClient(app)
    sign_in(client)
    client.post('/v1/onboarding/demo', json={'region': 'andes'})
    from app import onboarding
    with onboarding.connect() as db:  # simulate a parcel seeded by the old demo (inside Huancayo)
        db.execute("UPDATE parcels SET lat=-12.065, lon=-75.2049 WHERE name='Lote Mantaro — Papa'")
    client.post('/v1/onboarding/demo', json={'region': 'andes'})
    mantaro = next(p for p in client.get('/v1/me').json()['parcels'] if p['name'] == 'Lote Mantaro — Papa')
    preset = DEMO_REGIONS['andes'][0]
    assert (mantaro['lat'], mantaro['lon']) == (preset['lat'], preset['lon'])
    assert len(client.get('/v1/me').json()['parcels']) == 2
