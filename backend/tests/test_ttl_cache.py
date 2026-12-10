"""Tests for the in-memory async TTL cache and its wiring into the NASA data fetchers."""

import asyncio
import time

import pytest

from app import nasa_power
from app.ttl_cache import async_ttl_cache


def _counting(fn_result):
    """Return (func, calls) where func is an async fn returning fn_result(lat, lon) and counts calls."""
    calls = []

    async def func(lat, lon, timeout_seconds=6.0):
        calls.append((lat, lon, timeout_seconds))
        await asyncio.sleep(0)
        return fn_result(lat, lon)

    return func, calls


def test_hit_and_miss():
    func, calls = _counting(lambda lat, lon: (lat, lon))
    cached = async_ttl_cache(ttl_seconds=60)(func)

    async def run():
        a = await cached(10.5, -20.25)
        b = await cached(10.5, -20.25)
        c = await cached(11.5, -20.25)
        return a, b, c

    a, b, c = asyncio.run(run())
    assert a == b == (10.5, -20.25)
    assert c == (11.5, -20.25)
    assert len(calls) == 2


def test_key_rounds_to_three_decimals():
    func, calls = _counting(lambda lat, lon: "ok")
    cached = async_ttl_cache(ttl_seconds=60)(func)

    async def run():
        await cached(10.00012, -20.00049)
        await cached(10.00004, -19.99951)  # rounds to the same (10.0, -20.0)
        await cached(10.0006, -20.0)       # rounds to 10.001: different key

    asyncio.run(run())
    assert len(calls) == 2


def test_timeout_kwargs_ignored_and_lat_lon_kwargs_supported():
    func, calls = _counting(lambda lat, lon: "ok")
    cached = async_ttl_cache(ttl_seconds=60)(func)

    async def run():
        await cached(1.0, 2.0, timeout_seconds=1.0)
        await cached(1.0, 2.0, timeout_seconds=9.0)
        await cached(lat=1.0, lon=2.0)
        await cached(1.0, lon=2.0)

    asyncio.run(run())
    assert len(calls) == 1


def test_missing_lat_lon_raises_type_error():
    func, _ = _counting(lambda lat, lon: "ok")
    cached = async_ttl_cache(ttl_seconds=60)(func)
    with pytest.raises(TypeError):
        asyncio.run(cached(1.0))


def test_expiry_uses_monotonic_clock(monkeypatch):
    clock = {"now": 1000.0}
    monkeypatch.setattr(time, "monotonic", lambda: clock["now"])

    func, calls = _counting(lambda lat, lon: len(calls))
    cached = async_ttl_cache(ttl_seconds=10)(func)

    async def run():
        await cached(1.0, 1.0)            # miss, stored until 1010
        clock["now"] = 1009.9
        await cached(1.0, 1.0)            # still fresh
        clock["now"] = 1010.0
        await cached(1.0, 1.0)            # expired at exactly ttl -> refetch
        return len(calls)

    assert asyncio.run(run()) == 2


def test_should_cache_false_is_not_stored(monkeypatch):
    results = iter([("fallback", False), ("live", True)])

    async def func(lat, lon):
        return next(results)

    cached = async_ttl_cache(ttl_seconds=60, should_cache=lambda r: r[1])(func)

    async def run():
        first = await cached(3.0, 4.0)
        second = await cached(3.0, 4.0)   # fallback was not stored -> fetched again
        third = await cached(3.0, 4.0)    # live result stored
        fourth = await cached(3.0, 4.0)   # served from cache
        return first, second, third, fourth

    first, second, third, fourth = asyncio.run(run())
    assert first == ("fallback", False)
    assert second == ("live", True)
    assert third is second and fourth is second


def test_concurrent_calls_share_one_inflight_task():
    calls = []

    async def slow(lat, lon):
        calls.append(1)
        await asyncio.sleep(0.05)
        return {"v": lat + lon}

    cached = async_ttl_cache(ttl_seconds=60)(slow)

    async def run():
        return await asyncio.gather(*(cached(5.0, 6.0) for _ in range(5)))

    results = asyncio.run(run())
    assert len(calls) == 1
    assert all(r == {"v": 11.0} for r in results)


def test_concurrent_failure_propagates_and_is_not_cached():
    attempts = []

    async def flaky(lat, lon):
        attempts.append(1)
        await asyncio.sleep(0.01)
        if len(attempts) == 1:
            raise RuntimeError("boom")
        return "ok"

    cached = async_ttl_cache(ttl_seconds=60)(flaky)

    async def run():
        outcomes = await asyncio.gather(cached(1.0, 1.0), cached(1.0, 1.0), return_exceptions=True)
        retry = await cached(1.0, 1.0)
        return outcomes, retry

    outcomes, retry = asyncio.run(run())
    assert all(isinstance(o, RuntimeError) for o in outcomes)
    assert retry == "ok"
    assert len(attempts) == 2


def test_cancelled_waiter_does_not_cancel_shared_call():
    calls = []

    async def slow(lat, lon):
        calls.append(1)
        await asyncio.sleep(0.05)
        return "done"

    cached = async_ttl_cache(ttl_seconds=60)(slow)

    async def run():
        waiter = asyncio.ensure_future(cached(2.0, 2.0))
        await asyncio.sleep(0)
        survivor = asyncio.ensure_future(cached(2.0, 2.0))
        await asyncio.sleep(0)
        waiter.cancel()
        return await survivor

    assert asyncio.run(run()) == "done"
    assert len(calls) == 1


def test_maxsize_evicts_least_recently_used():
    func, calls = _counting(lambda lat, lon: "ok")
    cached = async_ttl_cache(ttl_seconds=60, maxsize=2)(func)

    async def run():
        await cached(1.0, 1.0)
        await cached(2.0, 2.0)
        await cached(1.0, 1.0)   # touch key 1 so key 2 is LRU
        await cached(3.0, 3.0)   # evicts key 2
        await cached(1.0, 1.0)   # hit
        await cached(2.0, 2.0)   # miss

    asyncio.run(run())
    assert len(calls) == 4


def test_rejects_sync_functions():
    def sync_fn(lat, lon):
        return 1

    with pytest.raises(TypeError):
        async_ttl_cache(ttl_seconds=60)(sync_fn)


def test_terrain_fallback_is_not_cached(monkeypatch):
    gets = []

    class FailingClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *exc):
            return False

        async def get(self, *args, **kwargs):
            gets.append(1)
            raise RuntimeError("network down")

    monkeypatch.setattr(nasa_power.httpx, "AsyncClient", FailingClient)
    nasa_power.fetch_terrain_info.cache_clear()

    async def run():
        first = await nasa_power.fetch_terrain_info(-12.0, -75.0)
        second = await nasa_power.fetch_terrain_info(-12.0, -75.0)
        return first, second

    first, second = asyncio.run(run())
    assert first.live_terrain_data is False and second.live_terrain_data is False
    assert len(gets) == 2
    nasa_power.fetch_terrain_info.cache_clear()
