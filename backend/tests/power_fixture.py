"""Deterministic NASA POWER-shaped climatology for tests only (never used by the app)."""

from __future__ import annotations

import math

from app.nasa_power import MONTH_KEYS


def synthetic_climatology(lat: float) -> dict[str, dict[str, float]]:
    """Latitude-based fake climatology shaped like the real API payload."""
    abs_lat = abs(lat)
    hemisphere_sign = 1.0 if lat >= 0 else -1.0
    base_temp = max(4.0, 28.0 - 0.42 * abs_lat)
    amp = min(14.0, 2.0 + 0.22 * abs_lat)
    params = ("T2M", "T2M_RANGE", "PRECTOTCORR", "RH2M", "WS2M", "PS", "ALLSKY_SFC_SW_DWN", "CLRSKY_SFC_SW_DWN",
              "GWETTOP", "GWETROOT")
    result: dict[str, dict[str, float]] = {p: {} for p in params}
    for idx, key in enumerate(MONTH_KEYS):
        phase = ((idx + 1) - (7 if hemisphere_sign > 0 else 1)) * (2 * math.pi / 12.0)
        t_mean = base_temp + amp * math.cos(phase)
        precip_day = max(0.3, 3.2 + 2.4 * math.cos(phase - 0.5))
        wetness = max(0.2, min(0.85, 0.45 + 0.2 * math.cos(phase - 0.5)))
        result["T2M"][key] = round(t_mean, 2)
        result["T2M_RANGE"][key] = 11.5
        result["PRECTOTCORR"][key] = round(precip_day, 2)
        result["RH2M"][key] = round(max(35.0, min(85.0, 62.0 + 12.0 * math.cos(phase - 0.5))), 1)
        # MJ/m²/day, like the AG community payload
        result["ALLSKY_SFC_SW_DWN"][key] = round(3.6 * max(2.0, 5.2 + 1.5 * math.cos(phase)), 2)
        result["CLRSKY_SFC_SW_DWN"][key] = round(result["ALLSKY_SFC_SW_DWN"][key] * 1.3, 2)
        result["WS2M"][key] = 2.0
        result["PS"][key] = 70.0 if abs(lat) < 20 else 98.0
        result["GWETTOP"][key] = round(wetness, 2)
        result["GWETROOT"][key] = round(min(0.9, wetness + 0.05), 2)
    return result
