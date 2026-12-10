"""Demo shortlist, not a local production inventory or validated suitability model."""
from __future__ import annotations

import math
from .languages import translate_text
import re

SOURCE = "https://www.fao.org/4/s2022e/s2022e07.htm"
# Broad thermal groups: illustrative screening rules, not FAO suitability thresholds.
GROUPS = (
    ("cool", 5, 20, (("papa", "potato"), ("trigo", "wheat"), ("cebada", "barley"))),
    ("warm", 20, 35, (("maíz", "maize / corn"), ("sorgo", "sorghum"), ("mijo", "millet"))),
)


# Not food when the farmer asks what to eat/sell: cover, forage and fallow steps of a rotation.
_NOT_FOOD = re.compile(r"cobertura|cover|forraj|forage|pasto|grass|abono verde|green manure|barbecho|fallow|descanso|alfalfa|ra[iy]gr", re.I)


def _engine_options(strategies: list) -> list[dict]:
    """Food crops of the rotation engine's top alternatives — the same evaluation the comparator shows."""
    alts = sorted((s for s in strategies if isinstance(s, dict) and not s.get("is_current")),
                  key=lambda s: s.get("fit_score") or 0, reverse=True)[:2]
    options = []
    for s in alts:
        seq = [str(x) for x in (s.get("sequence") or [])]
        current = seq[0].strip().lower() if seq else ""
        crops = []
        roles=s.get('sequence_roles') or []
        for index,step in enumerate(seq[1:],start=1):
            if len(roles)==len(seq) and roles[index] != 'food':
                continue
            if not roles and s.get('id') in {'forage_income','soil_regenerative'}:
                continue  # Old translated snapshots have no semantic roles: do not guess food from labels.
            label = step.split("(")[0].strip()
            if label and label.lower() != current and (roles or not _NOT_FOOD.search(step)) and label not in crops:
                crops.append(label)
        if crops:
            options.append({"strategy": s.get("name"), "fit_score": s.get("fit_score"), "food_crops": crops})
    return options


def crop_reference(diagnosis: dict, language: str = "es", strategies: list | None = None) -> dict:
    """Food-crop examples. With the rotation engine's strategies (normal case) the chat names the SAME
    alternatives as the comparator; without them, broad monthly temperature bands are a labeled fallback."""
    engine = _engine_options(strategies or [])
    if engine:
        return {
            "status": "rotation_engine",
            "options": engine,
            "source": "YACHA rotation engine (same orientative index as the comparator; NASA POWER climate + terrain slope + farmer priority)",
            "method": "Food crops from the two highest-index alternatives, excluding cover/forage steps and the current crop.",
            "limits": "Orientative index, not a probability of success or a local suitability study. Confirm variety, sowing date, soil and available water with a local agronomist. No local production inventory connected.",
        }
    # Fallback: monthly temperatures (not country/language or annual mean) screen broad examples.
    monthly = diagnosis.get("monthly") or []
    options = []
    for group, low, high, crops in GROUPS:
        months = []
        for row in monthly:
            if not isinstance(row, dict):
                continue
            temp = row.get("temp_mean_c")
            month = row.get("month")
            if (isinstance(temp, (int, float)) and not isinstance(temp, bool)
                    and math.isfinite(temp) and isinstance(month, int) and 1 <= month <= 12
                    and low <= temp < high and not row.get("frost_risk")):
                months.append(month)
        if months:
            options.append({"thermal_group": group, "food_crops": [translate_text(c[0] if language == "es" else c[1], language) for c in crops],
                            "months_to_review": sorted(set(months))})
    return {
        "status": "illustrative_demo_screening" if options else "insufficient_seasonal_evidence",
        "options": options,
        "source": SOURCE,
        "method": "Developer-defined broad monthly temperature bands (5–20 and 20–35 C), excluding frost-risk months. FAO source provides general crop/water context, not validation of these thresholds.",
        "limits": "Not confirmed local crops, planting dates, ranking, or yield prediction. Check consecutive growing-season length, variety, soil, water, heat and frost. No local production inventory connected. NASA supplies environmental evidence, not crop recommendations.",
    }
