"""FAO-56 Penman-Monteith reference evapotranspiration (ET0) from NASA POWER monthly climatology.

Allen, R.G., Pereira, L.S., Raes, D., Smith, M. (1998). Crop evapotranspiration — Guidelines for computing
crop water requirements. FAO Irrigation and Drainage Paper 56. Equations cited by number below.

ET0 is the water demand of a reference grass surface; a crop's demand is Kc × ET0 (Kc from FAO-56 Table 12).
NASA POWER's own EVPTRNS is not used: its declared unit (MJ/m²/day) and its values are physically
inconsistent at contrasting sites (see README "Water balance").
"""

from __future__ import annotations

import math

SIGMA = 4.903e-9  # Stefan-Boltzmann, MJ K-4 m-2 day-1
ALBEDO = 0.23  # reference grass


def sat_vapour_pressure(t_c: float) -> float:
    """e°(T) in kPa (eq. 11)."""
    return 0.6108 * math.exp(17.27 * t_c / (t_c + 237.3))


def et0_penman_monteith(
    tmax_c: float,
    tmin_c: float,
    ea_kpa: float,
    rs_mj: float,
    rso_mj: float,
    u2_ms: float,
    pressure_kpa: float,
    g_mj: float = 0.0,
) -> float:
    """Daily ET0 (mm/day) for a month's mean conditions (eq. 6, monthly form)."""
    tmean = (tmax_c + tmin_c) / 2.0
    es = (sat_vapour_pressure(tmax_c) + sat_vapour_pressure(tmin_c)) / 2.0  # eq. 12
    delta = 4098.0 * sat_vapour_pressure(tmean) / (tmean + 237.3) ** 2  # eq. 13
    gamma = 0.000665 * pressure_kpa  # eq. 8
    rns = (1.0 - ALBEDO) * rs_mj  # eq. 38
    ratio = min(1.0, rs_mj / rso_mj) if rso_mj > 0 else 0.7
    rnl = (
        SIGMA
        * (((tmax_c + 273.16) ** 4 + (tmin_c + 273.16) ** 4) / 2.0)
        * (0.34 - 0.14 * math.sqrt(max(0.0, ea_kpa)))
        * (1.35 * ratio - 0.35)
    )  # eq. 39
    rn = rns - rnl  # eq. 40
    num = 0.408 * delta * (rn - g_mj) + gamma * (900.0 / (tmean + 273.0)) * u2_ms * max(0.0, es - ea_kpa)
    den = delta + gamma * (1.0 + 0.34 * u2_ms)
    return max(0.0, num / den)


def ea_from_rh_mean(rh_mean_pct: float, tmax_c: float, tmin_c: float) -> float:
    """Actual vapour pressure from mean relative humidity (eq. 19)."""
    return rh_mean_pct / 100.0 * (sat_vapour_pressure(tmax_c) + sat_vapour_pressure(tmin_c)) / 2.0


def monthly_soil_heat_flux(t_prev_c: float, t_next_c: float) -> float:
    """G for monthly periods (eq. 43), MJ m-2 day-1."""
    return 0.07 * (t_next_c - t_prev_c)
