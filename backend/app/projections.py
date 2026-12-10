"""Mid-century climate projection from NASA NEX-GDDP-CMIP6 (0.25°, daily, bias-corrected and downscaled).

Delta (change-factor) method, standard for impact studies:
  * per model and calendar month, mean daily Tmax / Tmin / precipitation in a historical period (1995–2014)
    and in 2041–2060 under SSP2-4.5;
  * ΔTmax, ΔTmin (additive) and precipitation ratio (multiplicative), averaged over 3 models with different
    climate sensitivity; the min–max across models is reported as the spread;
  * the deltas are applied to the parcel's NASA POWER climatology and the SAME diagnosis + rotation engine runs.

Sampling: 5 years per period (every 4th year) per model to keep the point extraction tractable (90 NCSS
requests per grid cell). Results are cached per 0.25° cell; a background job fills the cache.
Soil wetness is scaled with the rain ratio like the scenario sliders; it is not projected by the models.
"""

from __future__ import annotations

import asyncio
import csv
import io
import json
import re
from pathlib import Path

import httpx
from pydantic import BaseModel

from .onboarding import database_path
from .schemas import ParcelDiagnoseResponse, RotationCompareResponse

THREDDS = "https://ds.nccs.nasa.gov/thredds"
ROOT = "AMES/NEX/GDDP-CMIP6"
MODELS = ("GFDL-ESM4", "MRI-ESM2-0", "IPSL-CM6A-LR")
MEMBER = "r1i1p1f1"
SCENARIO = "ssp245"
HIST_YEARS = (1995, 1999, 2003, 2007, 2011)
FUT_YEARS = (2041, 2045, 2049, 2053, 2057)
VARIABLES = ("tasmax", "tasmin", "pr")
CONCURRENCY = 8


class MonthDelta(BaseModel):
    month: int
    d_tmax: float  # °C, ensemble mean
    d_tmin: float
    precip_ratio: float  # future / historical, ensemble mean
    d_tmean_min: float  # spread across models
    d_tmean_max: float
    precip_ratio_min: float
    precip_ratio_max: float


class ProjectionDeltas(BaseModel):
    source: str = "NASA NEX-GDDP-CMIP6 (NCCS THREDDS)"
    scenario: str = "SSP2-4.5"
    period: str = f"{FUT_YEARS[0]}–{FUT_YEARS[-1] + 3}"
    baseline_period: str = f"{HIST_YEARS[0]}–{HIST_YEARS[-1] + 3}"
    models: list[str] = list(MODELS)
    sampled_years: str = "5 years per period and model (every 4th year)"
    grid_lat: float
    grid_lon: float
    months: list[MonthDelta]


def cell_key(lat: float, lon: float) -> tuple[float, float]:
    """NEX-GDDP-CMIP6 cell centre (0.25° grid at .125 offsets)."""
    snap = lambda v: round(round((v - 0.125) / 0.25) * 0.25 + 0.125, 3)  # noqa: E731
    return snap(lat), snap(lon)


def _cache_file(lat: float, lon: float) -> Path:
    clat, clon = cell_key(lat, lon)
    folder = database_path().parent / "projections"
    folder.mkdir(parents=True, exist_ok=True)
    return folder / f"nexgddp_{SCENARIO}_{clat:+.3f}_{clon:+.3f}.json"


# Pre-computed deltas shipped with the app for the demo sites (same format; regenerate with
# scripts/warm_projections.py). The demo keeps working if the NASA THREDDS server is slow or down.
SEED_DIR = Path(__file__).parent / "data" / "projections"


def cached(lat: float, lon: float) -> ProjectionDeltas | None:
    name = _cache_file(lat, lon).name
    for path in (_cache_file(lat, lon), SEED_DIR / name):
        if path.is_file():
            try:
                return ProjectionDeltas.model_validate_json(path.read_text())
            except Exception:
                continue
    return None


_file_index: dict[tuple[str, str, str], dict[int, str]] = {}


async def _files(client: httpx.AsyncClient, model: str, scenario: str, var: str) -> dict[int, str]:
    """year → dataset path, read from the THREDDS catalog (file names differ per model / version)."""
    key = (model, scenario, var)
    if key not in _file_index:
        url = f"{THREDDS}/catalog/{ROOT}/{model}/{scenario}/{MEMBER}/{var}/catalog.xml"
        text = (await client.get(url)).text
        index: dict[int, str] = {}
        for path in re.findall(r'urlPath="([^"]+\.nc)"', text):
            m = re.search(r"_(\d{4})(?:_v(\d+\.\d+))?\.nc$", path)
            if not m:
                continue
            year, ver = int(m.group(1)), float(m.group(2) or 0)
            prev = index.get(year)
            prev_ver = float(re.search(r"_v(\d+\.\d+)\.nc$", prev).group(1)) if prev and re.search(r"_v(\d+\.\d+)\.nc$", prev) else -1
            if prev is None or ver > prev_ver:
                index[year] = path
        _file_index[key] = index
    return _file_index[key]


async def _monthly_means(client: httpx.AsyncClient, sem: asyncio.Semaphore, path: str, var: str,
                         lat: float, lon: float, year: int) -> list[float] | None:
    """Daily point series from NCSS → 12 monthly means (°C or mm/day)."""
    params = {
        "var": var, "latitude": f"{lat:.4f}", "longitude": f"{lon % 360:.4f}",
        "time_start": f"{year}-01-01T00:00:00Z", "time_end": f"{year}-12-31T23:59:59Z", "accept": "csv",
    }
    async with sem:
        for attempt in range(2):
            try:
                resp = await client.get(f"{THREDDS}/ncss/grid/{path}", params=params, timeout=90.0)
                resp.raise_for_status()
                break
            except Exception:
                if attempt:
                    return None
    sums = [0.0] * 12
    counts = [0] * 12
    for row in csv.reader(io.StringIO(resp.text)):
        if not row or not row[0][:4].isdigit():
            continue
        month = int(row[0][5:7])
        value = float(row[-1])
        value = value - 273.15 if var.startswith("tas") else value * 86400.0  # K → °C, kg m-2 s-1 → mm/day
        sums[month - 1] += value
        counts[month - 1] += 1
    if min(counts) < 20:
        return None
    return [s / c for s, c in zip(sums, counts)]


async def compute_deltas(lat: float, lon: float, out_dir: Path | None = None) -> ProjectionDeltas:
    """90 point extractions (3 models × 2 periods × 5 years × 3 variables) → ensemble monthly deltas."""
    sem = asyncio.Semaphore(CONCURRENCY)
    async with httpx.AsyncClient(timeout=60.0) as client:
        per_model: dict[str, dict[str, list[float]]] = {}
        for model in MODELS:
            jobs = {}
            for period, scen, years in (("hist", "historical", HIST_YEARS), ("fut", SCENARIO, FUT_YEARS)):
                for var in VARIABLES:
                    index = await _files(client, model, scen, var)
                    for y in years:
                        if y in index:
                            jobs[(period, var, y)] = _monthly_means(client, sem, index[y], var, lat, lon, y)
            results = dict(zip(jobs, await asyncio.gather(*jobs.values())))
            clim: dict[str, list[float]] = {}
            for period in ("hist", "fut"):
                for var in VARIABLES:
                    rows = [r for (p, v, _), r in results.items() if p == period and v == var and r]
                    if len(rows) < 3:
                        raise RuntimeError(f"{model}: not enough {var} years for {period}")
                    clim[f"{period}_{var}"] = [sum(r[m] for r in rows) / len(rows) for m in range(12)]
            per_model[model] = clim

    months = []
    for m in range(12):
        dtx = [c["fut_tasmax"][m] - c["hist_tasmax"][m] for c in per_model.values()]
        dtn = [c["fut_tasmin"][m] - c["hist_tasmin"][m] for c in per_model.values()]
        ratio = [max(0.3, min(3.0, c["fut_pr"][m] / c["hist_pr"][m])) if c["hist_pr"][m] > 0.05 else 1.0
                 for c in per_model.values()]
        dmean = [(a + b) / 2 for a, b in zip(dtx, dtn)]
        months.append(MonthDelta(
            month=m + 1,
            d_tmax=round(sum(dtx) / len(dtx), 2), d_tmin=round(sum(dtn) / len(dtn), 2),
            precip_ratio=round(sum(ratio) / len(ratio), 3),
            d_tmean_min=round(min(dmean), 2), d_tmean_max=round(max(dmean), 2),
            precip_ratio_min=round(min(ratio), 3), precip_ratio_max=round(max(ratio), 3),
        ))
    clat, clon = cell_key(lat, lon)
    result = ProjectionDeltas(grid_lat=clat, grid_lon=clon, months=months)
    target = (out_dir / _cache_file(lat, lon).name) if out_dir else _cache_file(lat, lon)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(result.model_dump_json(indent=1))
    return result


_running: dict[tuple[float, float], asyncio.Task] = {}


def status(lat: float, lon: float) -> tuple[str, ProjectionDeltas | None]:
    """'ready' with deltas, 'pending' (job running), 'failed' (last job failed) or 'idle'."""
    hit = cached(lat, lon)
    if hit:
        return "ready", hit
    task = _running.get(cell_key(lat, lon))
    if task is None:
        return "idle", None
    if not task.done():
        return "pending", None
    return ("failed" if task.exception() else "ready"), cached(lat, lon)


def start(lat: float, lon: float) -> None:
    """Start the background extraction for this cell unless it is cached or already running."""
    key = cell_key(lat, lon)
    task = _running.get(key)
    if cached(lat, lon) or (task and not task.done()):
        return
    _running[key] = asyncio.get_running_loop().create_task(compute_deltas(lat, lon))


def apply_deltas(raw: dict[str, dict[str, float]], deltas: ProjectionDeltas) -> dict[str, dict[str, float]]:
    """NASA POWER climatology shifted by the ensemble deltas (temperatures additive, rain multiplicative)."""
    keys = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]
    out = json.loads(json.dumps(raw))
    for d in deltas.months:
        k = keys[d.month - 1]
        out["T2M"][k] = raw["T2M"][k] + (d.d_tmax + d.d_tmin) / 2
        out["T2M_RANGE"][k] = max(0.5, raw["T2M_RANGE"][k] + d.d_tmax - d.d_tmin)
        out["PRECTOTCORR"][k] = raw["PRECTOTCORR"][k] * d.precip_ratio
        out["GWETTOP"][k] = min(1.0, raw["GWETTOP"][k] * d.precip_ratio ** 0.4)
        out["GWETROOT"][k] = min(1.0, raw["GWETROOT"][k] * d.precip_ratio ** 0.3)
    return out


class ClimateSnapshot(BaseModel):
    """Annual picture of one climate (present or projected), from the same diagnosis engine."""
    annual_temp_mean_c: float
    annual_precip_mm: float
    annual_et0_mm: float
    annual_water_balance_mm: float
    frost_risk_months: list[str]
    heat_stress_months: list[str]
    dry_months: list[str]


def snapshot(d: ParcelDiagnoseResponse) -> ClimateSnapshot:
    return ClimateSnapshot(
        annual_temp_mean_c=d.annual_temp_mean_c, annual_precip_mm=d.annual_precip_mm,
        annual_et0_mm=d.annual_et_mm, annual_water_balance_mm=d.annual_water_balance_mm,
        frost_risk_months=d.frost_risk_months, heat_stress_months=d.heat_stress_months, dry_months=d.dry_months,
    )


class ProjectionResponse(BaseModel):
    status: str  # ready | pending | failed
    message: str | None = None
    deltas: ProjectionDeltas | None = None
    present: ClimateSnapshot | None = None
    future: ClimateSnapshot | None = None
    # Present and 2041–2060 compared with the same engine and inputs (only the climate differs).
    present_comparison: RotationCompareResponse | None = None
    future_comparison: RotationCompareResponse | None = None
