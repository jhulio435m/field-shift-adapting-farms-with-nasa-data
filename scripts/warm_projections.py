"""Pre-compute NEX-GDDP-CMIP6 deltas for the demo sites into backend/app/data/projections/ (shipped seed).

Usage (from backend/):  uv run python ../scripts/warm_projections.py
~2–3 minutes per site (90 NASA NCCS point extractions each).
"""
import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from app.onboarding import DEMO_REGIONS  # noqa: E402
from app.projections import SEED_DIR, _cache_file, compute_deltas  # noqa: E402


async def main() -> None:
    sites = [(p["name"], p["lat"], p["lon"]) for parcels in DEMO_REGIONS.values() for p in parcels]
    for name, lat, lon in sites:
        if (SEED_DIR / _cache_file(lat, lon).name).is_file():
            print(f"skip (cached) {name}")
            continue
        try:
            d = await compute_deltas(lat, lon, out_dir=SEED_DIR)
            dt = sum((m.d_tmax + m.d_tmin) / 2 for m in d.months) / 12
            print(f"ok   {name}: cell {d.grid_lat},{d.grid_lon} ΔTmean {dt:+.2f} °C")
        except Exception as exc:  # keep going with the other sites
            print(f"FAIL {name}: {exc}")


asyncio.run(main())
