"""Climate extremes (ETCCDI-style indices) and current anomalies from the NASA POWER daily API.

Indices over the 2005–2024 base period (20 full years):
  * heavy-rain days: daily precipitation >= 20 mm (R20mm) — erosive rain;
  * heat-wave days: days inside runs of >= 3 consecutive days with Tmax above the local calendar-month P90;
  * frost days: Tmin < 0 °C (FD).
Recent change: 2015–2024 vs 2005–2014. Anomalies: last 90 days of rain and last 30 days of surface soil
wetness (GWETTOP) against the same calendar window in the base years.

No value is ever filled in: missing data (-999) is skipped and an index without enough data is None.
"""

from __future__ import annotations

from datetime import date, timedelta

import httpx
import numpy as np
from pydantic import BaseModel

from .ttl_cache import async_ttl_cache

POWER_DAILY_URL = "https://power.larc.nasa.gov/api/temporal/daily/point"
DAILY_PARAMS = "PRECTOTCORR,T2M_MAX,T2M_MIN,GWETTOP"
BASE_START, BASE_END = 2005, 2024
SPLIT_YEAR = 2015
HEAVY_RAIN_MM = 20.0
HEAT_RUN_DAYS = 3
FILL = -990.0
# A base year counts only if at least this share of its days is valid.
MIN_YEAR_COVERAGE = 0.9


class MonthlyExtremes(BaseModel):
    month: int
    heavy_rain_days: float
    heat_wave_days: float
    frost_days: float


class MonthlyRisk(BaseModel):
    """Empirical probability (share of base years) that the month had each event at least once."""
    month: int
    years: int
    p_frost: float | None  # ≥1 day with Tmin < 0 °C
    p_dry: float | None  # monthly rain < 45 mm (same threshold as the diagnosis "dry month")
    p_heavy_rain: float | None  # ≥1 day ≥ 20 mm
    p_heat_wave: float | None  # ≥1 heat-wave day


class MonthlyTerciles(BaseModel):
    """Distribution of each calendar month over the base years (used to read seasonal forecasts)."""
    month: int
    years: int
    precip_low: float  # mm/month, lower tercile (P33)
    precip_median: float
    precip_high: float  # upper tercile (P67)
    tmean_low: float  # °C, mean of daily (Tmax+Tmin)/2
    tmean_median: float
    tmean_high: float


class ClimateExtremesSummary(BaseModel):
    live: bool
    source: str
    base_period: str
    data_end: str | None = None
    heavy_rain_threshold_mm: float = HEAVY_RAIN_MM
    heavy_rain_days_per_year: float | None = None
    heavy_rain_change_pct: float | None = None
    heat_wave_days_per_year: float | None = None
    heat_wave_change_pct: float | None = None
    frost_days_per_year: float | None = None
    frost_change_pct: float | None = None
    monthly: list[MonthlyExtremes] = []
    rain_90d_mm: float | None = None
    rain_90d_normal_mm: float | None = None
    rain_90d_anomaly_pct: float | None = None
    soil_wetness_30d: float | None = None
    soil_wetness_30d_normal: float | None = None
    soil_wetness_30d_anomaly: float | None = None
    anomaly_window_end: str | None = None
    monthly_risk: list[MonthlyRisk] = []
    monthly_terciles: list[MonthlyTerciles] = []


def unavailable(reason: str = "NASA POWER diario no disponible") -> ClimateExtremesSummary:
    return ClimateExtremesSummary(live=False, source=reason, base_period=f"{BASE_START}–{BASE_END}")


def _series(raw: dict[str, dict[str, float]], param: str) -> dict[date, float]:
    out: dict[date, float] = {}
    for key, value in (raw.get(param) or {}).items():
        if value is None or float(value) <= FILL or len(key) != 8:
            continue
        out[date(int(key[:4]), int(key[4:6]), int(key[6:]))] = float(value)
    return out


def _percentile(values: list[float], q: float) -> float:
    """Linear-interpolated quantile (numpy.quantile, method="linear")."""
    if not values:
        return float("nan")
    return float(np.quantile(np.asarray(values, dtype=float), q))


# Below this many events per year in the early period, a % change is noise: report none.
MIN_EVENTS_FOR_CHANGE = 2.0


def _change_pct(recent: float, early: float) -> float | None:
    if early < MIN_EVENTS_FOR_CHANGE:
        return None
    return round((recent - early) / early * 100.0, 0)


def _same_window(day: date, year: int) -> date:
    try:
        return day.replace(year=year)
    except ValueError:  # 29 Feb
        return day.replace(year=year, day=28)


def _monthly_risk_and_terciles(
    prec: dict[date, float],
    tmax: dict[date, float],
    tmin: dict[date, float],
    heat_days: set[date],
    years: list[int],
) -> tuple[list[MonthlyRisk], list[MonthlyTerciles]]:
    """Per calendar month: share of base years with each event, and terciles of rain / mean temperature."""
    risks: list[MonthlyRisk] = []
    terciles: list[MonthlyTerciles] = []
    for m in range(1, 13):
        frost = dry = heavy = heat = 0
        n_ok = 0
        totals: list[float] = []
        means: list[float] = []
        for y in years:
            days = [d for d in prec if d.year == y and d.month == m]
            n_days = (date(y + (m == 12), m % 12 + 1, 1) - date(y, m, 1)).days
            if len(days) < 0.9 * n_days:
                continue  # incomplete month: excluded, never filled
            n_ok += 1
            total = sum(prec[d] for d in days)
            totals.append(total)
            dry += total < 45.0
            heavy += any(prec[d] >= HEAVY_RAIN_MM for d in days)
            frost += any(tmin.get(d, 99.0) < 0.0 for d in days)
            heat += any(d in heat_days for d in days)
            pairs = [(tmax[d] + tmin[d]) / 2 for d in days if d in tmax and d in tmin]
            if pairs:
                means.append(sum(pairs) / len(pairs))
        share = (lambda k: round(k / n_ok, 2)) if n_ok >= 10 else (lambda k: None)
        risks.append(MonthlyRisk(month=m, years=n_ok, p_frost=share(frost), p_dry=share(dry),
                                 p_heavy_rain=share(heavy), p_heat_wave=share(heat)))
        if len(totals) >= 10 and len(means) >= 10:
            terciles.append(MonthlyTerciles(
                month=m, years=len(totals),
                precip_low=round(_percentile(totals, 1 / 3), 1), precip_median=round(_percentile(totals, 0.5), 1),
                precip_high=round(_percentile(totals, 2 / 3), 1),
                tmean_low=round(_percentile(means, 1 / 3), 2), tmean_median=round(_percentile(means, 0.5), 2),
                tmean_high=round(_percentile(means, 2 / 3), 2),
            ))
    return risks, terciles


def compute_extremes(raw: dict[str, dict[str, float]], source: str) -> ClimateExtremesSummary:
    prec = _series(raw, "PRECTOTCORR")
    tmax = _series(raw, "T2M_MAX")
    tmin = _series(raw, "T2M_MIN")
    wet = _series(raw, "GWETTOP")
    years = list(range(BASE_START, BASE_END + 1))

    def year_ok(series: dict[date, float], y: int) -> bool:
        n_days = 366 if date(y, 12, 31).timetuple().tm_yday == 366 else 365
        return sum(1 for d in series if d.year == y) >= MIN_YEAR_COVERAGE * n_days

    # Calendar-month P90 of Tmax over the base period (local heat threshold).
    p90: dict[int, float] = {}
    for m in range(1, 13):
        vals = [v for d, v in tmax.items() if d.month == m and BASE_START <= d.year <= BASE_END]
        if len(vals) >= 100:
            p90[m] = _percentile(vals, 0.9)

    # Heat-wave days: inside runs of >= HEAT_RUN_DAYS consecutive hot days.
    heat_days: set[date] = set()
    run: list[date] = []
    for d in sorted(tmax):
        hot = d.month in p90 and tmax[d] > p90[d.month]
        if hot and run and (d - run[-1]).days == 1:
            run.append(d)
        elif hot:
            if len(run) >= HEAT_RUN_DAYS:
                heat_days.update(run)
            run = [d]
        else:
            if len(run) >= HEAT_RUN_DAYS:
                heat_days.update(run)
            run = []
    if len(run) >= HEAT_RUN_DAYS:
        heat_days.update(run)

    def per_year(series: dict[date, float], hit, yrs: list[int]) -> float | None:
        ok = [y for y in yrs if year_ok(series, y)]
        if len(ok) < max(3, len(yrs) // 2):
            return None
        return sum(1 for d, v in series.items() if d.year in ok and hit(d, v)) / len(ok)

    def per_month(series: dict[date, float], hit) -> list[float]:
        ok = [y for y in years if year_ok(series, y)]
        if not ok:
            return [0.0] * 12
        counts = [0] * 12
        for d, v in series.items():
            if d.year in ok and hit(d, v):
                counts[d.month - 1] += 1
        return [round(c / len(ok), 2) for c in counts]

    heavy = lambda d, v: v >= HEAVY_RAIN_MM  # noqa: E731
    heatw = lambda d, v: d in heat_days  # noqa: E731
    frost = lambda d, v: v < 0.0  # noqa: E731
    early = [y for y in years if y < SPLIT_YEAR]
    recent = [y for y in years if y >= SPLIT_YEAR]

    def index(series, hit) -> tuple[float | None, float | None]:
        total = per_year(series, hit, years)
        e, r = per_year(series, hit, early), per_year(series, hit, recent)
        change = _change_pct(r, e) if (e is not None and r is not None) else None
        return (round(total, 1) if total is not None else None), change

    heavy_y, heavy_c = index(prec, heavy)
    heat_y, heat_c = index(tmax, heatw) if p90 else (None, None)
    frost_y, frost_c = index(tmin, frost)
    hr_m, hw_m, fr_m = per_month(prec, heavy), per_month(tmax, heatw), per_month(tmin, frost)
    monthly = [
        MonthlyExtremes(month=i + 1, heavy_rain_days=hr_m[i], heat_wave_days=hw_m[i], frost_days=fr_m[i])
        for i in range(12)
    ]

    # Current anomalies, anchored on the last valid day.
    data_end = max(prec) if prec else None
    rain_90 = rain_norm = rain_anom = None
    wet_30 = wet_norm = wet_anom = None
    if data_end is not None:
        def window_sum(series: dict[date, float], end: date, days: int) -> float | None:
            vals = [series.get(end - timedelta(days=k)) for k in range(days)]
            valid = [v for v in vals if v is not None]
            return sum(valid) if len(valid) >= 0.9 * days else None

        def window_mean(series: dict[date, float], end: date, days: int) -> float | None:
            vals = [series.get(end - timedelta(days=k)) for k in range(days)]
            valid = [v for v in vals if v is not None]
            return sum(valid) / len(valid) if len(valid) >= 0.9 * days else None

        rain_90 = window_sum(prec, data_end, 90)
        normals = [window_sum(prec, _same_window(data_end, y), 90) for y in years]
        normals = [v for v in normals if v is not None]
        if rain_90 is not None and len(normals) >= 10:
            rain_norm = sum(normals) / len(normals)
            rain_anom = round((rain_90 - rain_norm) / rain_norm * 100.0, 0) if rain_norm > 1.0 else None
        wet_30 = window_mean(wet, data_end, 30)
        wnormals = [window_mean(wet, _same_window(data_end, y), 30) for y in years]
        wnormals = [v for v in wnormals if v is not None]
        if wet_30 is not None and len(wnormals) >= 10:
            wet_norm = sum(wnormals) / len(wnormals)
            wet_anom = round(wet_30 - wet_norm, 2)

    monthly_risk, monthly_terciles = _monthly_risk_and_terciles(prec, tmax, tmin, heat_days, years)

    return ClimateExtremesSummary(
        live=True,
        monthly_risk=monthly_risk,
        monthly_terciles=monthly_terciles,
        source=source,
        base_period=f"{BASE_START}–{BASE_END}",
        data_end=data_end.isoformat() if data_end else None,
        heavy_rain_days_per_year=heavy_y,
        heavy_rain_change_pct=heavy_c,
        heat_wave_days_per_year=heat_y,
        heat_wave_change_pct=heat_c,
        frost_days_per_year=frost_y,
        frost_change_pct=frost_c,
        monthly=monthly,
        rain_90d_mm=round(rain_90, 0) if rain_90 is not None else None,
        rain_90d_normal_mm=round(rain_norm, 0) if rain_norm is not None else None,
        rain_90d_anomaly_pct=rain_anom,
        soil_wetness_30d=round(wet_30, 2) if wet_30 is not None else None,
        soil_wetness_30d_normal=round(wet_norm, 2) if wet_norm is not None else None,
        soil_wetness_30d_anomaly=wet_anom,
        anomaly_window_end=data_end.isoformat() if data_end else None,
    )


@async_ttl_cache(ttl_seconds=24 * 3600, should_cache=lambda s: s.live)
async def fetch_climate_extremes(lat: float, lon: float, timeout_seconds: float = 20.0) -> ClimateExtremesSummary:
    """Daily NASA POWER 2005→(today−7 d): extremes + current anomalies. Never synthesises data."""
    end = date.today() - timedelta(days=7)
    params = {
        "parameters": DAILY_PARAMS,
        "community": "AG",
        "longitude": round(lon, 4),
        "latitude": round(lat, 4),
        "start": f"{BASE_START}0101",
        "end": end.strftime("%Y%m%d"),
        "format": "JSON",
    }
    try:
        async with httpx.AsyncClient(timeout=timeout_seconds) as client:
            resp = await client.get(POWER_DAILY_URL, params=params)
            resp.raise_for_status()
            raw = resp.json()["properties"]["parameter"]
    except Exception:
        return unavailable()
    return compute_extremes(raw, "NASA POWER Daily API (comunidad AG)")
