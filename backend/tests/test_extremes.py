"""Climate extremes: standard indices from daily data, no gap filling."""

from datetime import date, timedelta

from app.extremes import compute_extremes


def _daily(start: date, end: date, fn) -> dict[str, dict[str, float]]:
    out: dict[str, dict[str, float]] = {p: {} for p in ("PRECTOTCORR", "T2M_MAX", "T2M_MIN", "GWETTOP")}
    d = start
    while d <= end:
        key = d.strftime("%Y%m%d")
        for param, value in fn(d).items():
            out[param][key] = value
        d += timedelta(days=1)
    return out


def test_counts_heavy_rain_frost_and_heat_waves() -> None:
    def day(d: date) -> dict[str, float]:
        heavy = d.month == 2 and d.day <= 3  # 3 days ≥ 20 mm per year
        heatwave = d.month == 1 and 10 <= d.day <= 12  # 3-day run (<10 % of January) above the P90
        return {
            "PRECTOTCORR": 25.0 if heavy else 1.0,
            "T2M_MAX": 35.0 if heatwave else 20.0 + (d.day % 7) * 0.1,
            "T2M_MIN": -1.0 if d.month == 7 and d.day <= 4 else 5.0,
            "GWETTOP": 0.4,
        }

    s = compute_extremes(_daily(date(2005, 1, 1), date(2025, 6, 30), day), "test")
    assert s.live
    assert s.heavy_rain_days_per_year == 3.0
    assert s.frost_days_per_year == 4.0
    assert s.heat_wave_days_per_year == 3.0
    assert s.monthly[1].heavy_rain_days == 3.0
    assert s.heavy_rain_change_pct == 0.0  # same climate in both decades
    assert s.rain_90d_anomaly_pct == 0.0
    assert s.soil_wetness_30d_anomaly == 0.0
    feb, jul, jan = s.monthly_risk[1], s.monthly_risk[6], s.monthly_risk[0]
    assert feb.p_heavy_rain == 1.0 and jan.p_heavy_rain == 0.0
    assert jul.p_frost == 1.0 and feb.p_frost == 0.0
    assert jan.p_heat_wave == 1.0 and jul.p_heat_wave == 0.0
    assert jan.years == 20 and len(s.monthly_terciles) == 12


def test_missing_values_are_skipped_not_filled() -> None:
    def day(d: date) -> dict[str, float]:
        return {"PRECTOTCORR": -999.0, "T2M_MAX": -999.0, "T2M_MIN": -999.0, "GWETTOP": -999.0}

    s = compute_extremes(_daily(date(2005, 1, 1), date(2024, 12, 31), day), "test")
    assert s.heavy_rain_days_per_year is None
    assert s.frost_days_per_year is None
    assert s.rain_90d_mm is None
    assert s.soil_wetness_30d is None


def test_percentile_matches_linear_interpolation():
    from app.extremes import _percentile
    assert _percentile([1.0, 2.0, 3.0, 4.0], 0.5) == 2.5
    assert abs(_percentile([0.0, 10.0, 20.0], 1 / 3) - 6.6667) < 1e-3
