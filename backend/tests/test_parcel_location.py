import pytest
from app.parcel_location import parcel_location, _inside_ring
from app.onboarding import DEMO_REGIONS

@pytest.mark.parametrize('region,code', [('andes','PER'), ('great_plains','USA'), ('mediterranean','ESP'), ('east_africa','KEN'), ('south_asia','IND'), ('australia','AUS')])
def test_all_demo_coordinates_resolve_country(region, code):
    for parcel in DEMO_REGIONS[region]:
        assert parcel_location(parcel, {})['country_code'] == code

@pytest.mark.parametrize('parcel', [{}, {'lat': 0, 'lon': 0}, {'lat': float('nan'), 'lon': 0}, {'lat': -100, 'lon': 40}])
def test_unknown_invalid_and_ocean_are_not_guessed(parcel):
    assert parcel_location(parcel, {})['status'] == 'unresolved'

def test_diagnosis_coordinates_and_language():
    assert parcel_location({}, {'lat': 38.4968, 'lon': -98.01}, 'en')['country'] == 'United States of America'
    assert parcel_location({'lat': -11.96, 'lon': -75.27}, {})['country'] == 'Perú'

def test_polygon_hole_primitive():
    assert _inside_ring(1, 1, [[0,0],[2,0],[2,2],[0,2],[0,0]])
    assert not _inside_ring(3, 1, [[0,0],[2,0],[2,2],[0,2],[0,0]])
