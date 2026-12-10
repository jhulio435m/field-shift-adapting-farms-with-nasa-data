from app import analysis_store, auth, onboarding
from tests.power_fixture import synthetic_climatology


def seed(monkeypatch, tmp_path):
    monkeypatch.setenv('FIELD_SHIFT_DB', str(tmp_path/'farmers.sqlite3'))
    token, _ = auth.register('Store test', 'store@example.com', 'correct horse 42')
    owner = onboarding.farmer(token)
    parcel = onboarding.add_parcel(owner['id'],dict(name='Persistence test',lat=0,lon=0,current_crop='maize_continuous',irrigation='rainfed',priority='water',soil_texture='unknown',has_livestock=False))
    return owner, parcel


def test_persisted_snapshot_roundtrip_and_invalidation(monkeypatch,tmp_path):
    _, parcel=seed(monkeypatch,tmp_path)
    scenario={'rain_delta_pct':0,'temp_delta_c':0,'language':'en'}
    response={'diagnosis':{'live_nasa_data':True},'strategies':[]}
    captured=analysis_store.save(parcel,scenario,response)
    stored=analysis_store.latest(parcel,scenario)
    assert stored['persisted_at']==captured
    assert stored['from_storage'] is True
    assert stored['diagnosis']==response['diagnosis']
    assert analysis_store.latest(parcel,{**scenario,'language':'es'}) is None
    assert analysis_store.latest(parcel,{**scenario,'rain_delta_pct':20}) is None
    assert analysis_store.latest({**parcel,'current_crop':'potato_continuous'},scenario) is None


def test_newest_snapshot_and_parcel_deletion(monkeypatch,tmp_path):
    owner, parcel=seed(monkeypatch,tmp_path)
    scenario={'language':'es'}
    analysis_store.save(parcel,scenario,{'revision':1})
    analysis_store.save(parcel,scenario,{'revision':2})
    assert analysis_store.latest(parcel,scenario)['revision']==2
    onboarding.delete_parcel(owner['id'],parcel['id'])
    assert analysis_store.latest(parcel,scenario) is None


def test_wal_and_foreign_keys(monkeypatch,tmp_path):
    seed(monkeypatch,tmp_path)
    with onboarding.connect() as db:
        assert db.execute('PRAGMA journal_mode').fetchone()[0]=='wal'
        assert db.execute('PRAGMA foreign_keys').fetchone()[0]==1


def test_registered_analysis_recovers_from_disk_when_nasa_fails(monkeypatch,tmp_path):
    import asyncio
    from fastapi import HTTPException
    from app import main, nasa_power
    from app.schemas import ScenarioRequest, RotationCompareResponse, TerrainInfo
    owner, parcel=seed(monkeypatch,tmp_path)
    monkeypatch.setattr(onboarding,'farmer',lambda token:owner)
    monkeypatch.setattr(onboarding,'require_csrf',lambda *args:None)
    terrain=TerrainInfo(elevation_m=None,slope_pct=None,erosion_risk='unknown',terrain_source='test',live_terrain_data=False)
    diag=nasa_power.build_diagnosis(0,0,synthetic_climatology(0),True,'test fixture',terrain)
    async def successful(req):
        return RotationCompareResponse(diagnosis=diag,strategies=main.compare_rotations(diag,'maize_continuous','rainfed','water','unknown',False),human_judgment_reminder='test')
    monkeypatch.setattr(main,'compare_parcel_rotations',successful)
    scenario=ScenarioRequest()
    first=asyncio.run(main.analyze_registered_parcel(parcel['id'],scenario,None,None))
    assert first.persisted_at and not first.from_storage
    async def unavailable(req):
        raise HTTPException(status_code=503,detail='NASA unavailable in test')
    monkeypatch.setattr(main,'compare_parcel_rotations',unavailable)
    recovered=asyncio.run(main.analyze_registered_parcel(parcel['id'],scenario,None,None))
    assert recovered.from_storage and recovered.persisted_at==first.persisted_at
    assert recovered.diagnosis==first.diagnosis
