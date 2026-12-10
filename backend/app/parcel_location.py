"""Offline approximate country lookup. Natural Earth 1:110m; no external geocoding."""
from .languages import translate_text
from functools import lru_cache
import json
import math
from pathlib import Path

SOURCE = "Natural Earth admin-0 countries, 1:110m"


@lru_cache(maxsize=1)
def _countries():
    return json.loads((Path(__file__).parent / 'data' / 'countries.json').read_text())


def _inside_ring(x, y, ring):
    inside = False
    for (ax, ay), (bx, by) in zip(ring, ring[1:] + ring[:1]):
        if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax:
            inside = not inside
    return inside


def parcel_location(parcel: dict, diagnosis: dict, language: str = 'es') -> dict:
    # Select a whole coordinate pair; never mix coordinates from different objects.
    coords = next((obj for obj in (parcel, diagnosis)
                   if isinstance(obj, dict) and obj.get('lat') is not None and obj.get('lon') is not None), {})
    lat, lon = coords.get('lat'), coords.get('lon')
    result = {'status': 'unresolved', 'source': SOURCE, 'precision': 'approximate country only; not locality or legal boundaries'}
    if (not all(isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v) for v in (lat, lon))
            or not -90 <= lat <= 90 or not -180 <= lon <= 180):
        return result
    for country in _countries():
        for polygon in country['polygons']:
            outer = polygon[0]
            if (min(p[0] for p in outer) <= lon <= max(p[0] for p in outer)
                    and min(p[1] for p in outer) <= lat <= max(p[1] for p in outer)
                    and _inside_ring(lon, lat, outer)
                    and not any(_inside_ring(lon, lat, hole) for hole in polygon[1:])):
                return {**result, 'status': 'resolved_approximate', 'country': (country['es'] if language == 'es' else translate_text(country['en'], language)), 'country_code': country['code']}
    return result
