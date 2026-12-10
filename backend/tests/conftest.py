import pytest

from app import correlation, extremes, forecast_alerts, nasa_power, ratelimit


@pytest.fixture(autouse=True)
def _clear_fetch_caches():
    """Cached live responses must not leak between tests that mock httpx."""
    for fn in (
        nasa_power.fetch_nasa_power_climatology,
        nasa_power.fetch_terrain_info,
        correlation.fetch_historical_correlation,
        forecast_alerts.fetch_weekly_alerts,
        extremes.fetch_climate_extremes,
    ):
        fn.cache_clear()
    ratelimit.reset()
    yield


def sign_in(client, name: str = "Test Farmer") -> str:
    """Register a fresh account on `client`; its CSRF header is then sent on every request."""
    from uuid import uuid4

    resp = client.post("/v1/auth/register", json={
        "name": name, "email": f"{uuid4().hex[:10]}@example.com", "password": "correct horse 42", "accept_privacy": True,
    })
    assert resp.status_code == 201, resp.text
    csrf = resp.json()["csrf"]
    client.headers["X-CSRF-Token"] = csrf
    return csrf
