"""FAO-56 Penman-Monteith checked against the paper's worked examples."""

import pytest

from app.et0 import ea_from_rh_mean, et0_penman_monteith, sat_vapour_pressure


def test_saturation_vapour_pressure_table() -> None:
    # FAO-56 Annex 2, Table 2.3
    assert sat_vapour_pressure(25.0) == pytest.approx(3.168, abs=0.002)
    assert sat_vapour_pressure(10.0) == pytest.approx(1.228, abs=0.002)


def test_fao56_example17_bangkok_april_monthly() -> None:
    # FAO-56 Example 17: Bangkok (13°44'N, 2 m), April. Tmax 34.8, Tmin 25.6 °C, ea 2.85 kPa, u2 2 m/s,
    # Rs 22.65 and Rso 28.54 MJ/m²/day (from n = 8.5 h), G = 0.14 MJ/m²/day → ET0 = 5.72 mm/day.
    et0 = et0_penman_monteith(34.8, 25.6, 2.85, 22.65, 28.54, 2.0, 101.3, g_mj=0.14)
    assert et0 == pytest.approx(5.72, abs=0.05)


def test_ea_from_mean_rh() -> None:
    # eq. 19 with RHmean 68.5 %, Tmax 25, Tmin 18 (FAO-56 Example 5 inputs) ≈ 1.78 kPa
    assert ea_from_rh_mean(68.5, 25.0, 18.0) == pytest.approx(1.78, abs=0.02)
