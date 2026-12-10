"""Mid-century projection: delta method on NASA POWER, same engine for present and future."""
from tests.conftest import sign_in

from unittest.mock import patch

from fastapi.testclient import TestClient

from app import projections
from app.main import app
from app.schemas import TerrainInfo
from tests.power_fixture import synthetic_climatology

TERRAIN = TerrainInfo(elevation_m=3200, slope_pct=5.0, erosion_risk='moderate', terrain_source='test', live_terrain_data=True)


def _deltas(dtx=2.0, dtn=1.0, ratio=0.8) -> projections.ProjectionDeltas:
    months = [projections.MonthDelta(month=m, d_tmax=dtx, d_tmin=dtn, precip_ratio=ratio, d_tmean_min=1.0,
                                     d_tmean_max=2.0, precip_ratio_min=0.7, precip_ratio_max=0.9) for m in range(1, 13)]
    return projections.ProjectionDeltas(grid_lat=-11.875, grid_lon=-75.375, months=months)


def test_cell_key_snaps_to_nex_grid_centres() -> None:
    assert projections.cell_key(-11.9658, -75.2744) == (-11.875, -75.375)
    assert projections.cell_key(38.4968, -98.01) == (38.375, -98.125)


def test_delta_method_shifts_temperatures_and_scales_rain() -> None:
    raw = synthetic_climatology(-12.0)
    fut = projections.apply_deltas(raw, _deltas())
    for k in ('JAN', 'JUL'):
        assert abs(fut['T2M'][k] - (raw['T2M'][k] + 1.5)) < 1e-9  # mean of ΔTmax and ΔTmin
        assert abs(fut['T2M_RANGE'][k] - (raw['T2M_RANGE'][k] + 1.0)) < 1e-9  # ΔTmax − ΔTmin
        assert abs(fut['PRECTOTCORR'][k] - raw['PRECTOTCORR'][k] * 0.8) < 1e-9
    assert raw['T2M']['JAN'] != fut['T2M']['JAN']  # input not mutated


def test_projection_endpoint_compares_present_and_future_with_same_engine(tmp_path, monkeypatch) -> None:
    monkeypatch.setenv('FIELD_SHIFT_DB', str(tmp_path / 'f.sqlite3'))
    env = (synthetic_climatology(-12.0), True, 'NASA POWER test', TERRAIN)
    client = TestClient(app)
    sign_in(client)
    client.post('/v1/onboarding/demo', json={'region': 'andes'})
    pid = client.get('/v1/me').json()['parcels'][0]['id']
    with patch('app.main.fetch_parcel_environment', return_value=env), \
         patch('app.projections.cached', return_value=_deltas(dtx=3.0, dtn=3.0, ratio=0.6)):
        body = client.get(f'/v1/parcels/{pid}/projection').json()
    assert body['status'] == 'ready'
    assert body['future']['annual_temp_mean_c'] > body['present']['annual_temp_mean_c'] + 2.5
    assert body['future']['annual_precip_mm'] < body['present']['annual_precip_mm']
    assert body['future']['annual_et0_mm'] > body['present']['annual_et0_mm']  # warmer air → higher demand
    assert 'NEX-GDDP-CMIP6' in body['future_comparison']['diagnosis']['data_source']
    assert len(body['future_comparison']['strategies']) == len(body['present_comparison']['strategies']) == 4
