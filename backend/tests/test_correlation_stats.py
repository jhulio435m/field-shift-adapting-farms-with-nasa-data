import math

from app.correlation import _pearson, _trend_per_decade


def test_trend_reports_slope_ci_and_p_value():
    years = list(range(2005, 2025))
    temps = [14.0 + 0.03 * (y - 2005) + (0.05 if y % 2 else -0.05) for y in years]
    slope, p, ci = _trend_per_decade(years, temps)
    assert abs(slope - 0.3) < 0.05
    assert p is not None and p < 0.001
    assert ci is not None and ci[0] < slope < ci[1]


def test_flat_or_short_series_are_undefined_not_fabricated():
    assert _trend_per_decade([2020, 2021], [1.0, 2.0]) == (0.0, None, None)
    assert _pearson([1.0, 1.0, 1.0], [1.0, 2.0, 3.0]) == (0.0, None)


def test_pearson_returns_r_and_significance():
    xs = [float(i) for i in range(30)]
    ys = [2 * x + (1 if i % 3 else -1) for i, x in enumerate(xs)]
    r, p = _pearson(xs, ys)
    assert r > 0.99 and p is not None and p < 1e-10 and not math.isnan(r)
