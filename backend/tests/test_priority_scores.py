"""The orientative index is explainable and recomputed for every farmer priority."""

from app import nasa_power
from app.rotation_engine import PRIORITIES, compare_rotations
from app.schemas import TerrainInfo
from tests.power_fixture import synthetic_climatology


def _strategies(priority: str):
    terrain = TerrainInfo(elevation_m=3200, slope_pct=6, erosion_risk='moderate', terrain_source='t', live_terrain_data=True)
    diag = nasa_power.build_diagnosis(-12.0, 0, synthetic_climatology(-12.0), True, 'fixture', terrain)
    return compare_rotations(diagnosis=diag, current_crop='potato_continuous', irrigation='rainfed',
                             priority=priority, soil_texture='loam', has_livestock=False)


def test_scores_for_every_priority_match_the_requested_one() -> None:
    for prio in PRIORITIES:
        for s in _strategies(prio):
            assert set(s.score_by_priority) == set(PRIORITIES)
            assert s.score_by_priority[prio] == s.fit_score


def test_factor_points_add_up_to_the_index() -> None:
    for s in _strategies('water'):
        for prio, factors in s.factors_by_priority.items():
            assert abs(sum(f.weight_pct for f in factors) - 100) < 0.5
            assert abs(sum(f.points for f in factors) - s.score_by_priority[prio]) <= 1.0


def test_changing_priority_changes_the_leader() -> None:
    leader = {p: max(_strategies(p), key=lambda s: s.fit_score).id for p in ('soil_health', 'forage_income')}
    assert leader['soil_health'] == 'soil_regenerative'
    assert leader['forage_income'] == 'forage_income'
