"""In-memory TTL cache for async functions keyed by (lat, lon).

Concurrent calls for the same key share a single in-flight asyncio Task.
Results are stored only when the optional ``should_cache`` predicate returns True,
so failure/fallback results are never cached.
"""

from __future__ import annotations

import asyncio
import functools
import inspect
import time
from collections import OrderedDict
from typing import Any, Awaitable, Callable, TypeVar

T = TypeVar("T")


def _make_key(args: tuple[Any, ...], kwargs: dict[str, Any]) -> tuple[float, float]:
    """Build the cache key from the first two positional args or lat/lon kwargs.

    Timeout and other kwargs are ignored on purpose.
    """
    try:
        lat = args[0] if len(args) > 0 else kwargs["lat"]
        lon = args[1] if len(args) > 1 else kwargs["lon"]
    except KeyError as exc:
        raise TypeError("async_ttl_cache requires lat and lon arguments") from exc
    return (round(float(lat), 3), round(float(lon), 3))


def async_ttl_cache(
    ttl_seconds: float,
    maxsize: int = 256,
    should_cache: Callable[[Any], bool] | None = None,
) -> Callable[[Callable[..., Awaitable[T]]], Callable[..., Awaitable[T]]]:
    """Decorator caching results of an async ``(lat, lon, ...)`` function for ``ttl_seconds``.

    Args:
        ttl_seconds: Lifetime of a cached result in seconds.
        maxsize: Maximum number of entries; least recently used entries are evicted first.
        should_cache: Optional predicate; the result is stored only if it returns True.
            Use it to skip failure/fallback results.
    """
    if ttl_seconds <= 0:
        raise ValueError("ttl_seconds must be positive")
    if maxsize < 1:
        raise ValueError("maxsize must be at least 1")

    def decorator(func: Callable[..., Awaitable[T]]) -> Callable[..., Awaitable[T]]:
        if not inspect.iscoroutinefunction(func):
            raise TypeError("async_ttl_cache can only decorate async functions")

        cache: OrderedDict[tuple[float, float], tuple[float, T]] = OrderedDict()
        inflight: dict[tuple[float, float], asyncio.Task[T]] = {}

        def _store(key: tuple[float, float], value: T) -> None:
            cache[key] = (time.monotonic() + ttl_seconds, value)
            cache.move_to_end(key)
            while len(cache) > maxsize:
                cache.popitem(last=False)

        async def _run(key: tuple[float, float], args: tuple[Any, ...], kwargs: dict[str, Any]) -> T:
            try:
                result = await func(*args, **kwargs)
                if should_cache is None or should_cache(result):
                    _store(key, result)
                return result
            finally:
                inflight.pop(key, None)

        @functools.wraps(func)
        async def wrapper(*args: Any, **kwargs: Any) -> T:
            key = _make_key(args, kwargs)

            entry = cache.get(key)
            if entry is not None:
                expires_at, value = entry
                if time.monotonic() < expires_at:
                    cache.move_to_end(key)
                    return value
                del cache[key]

            task = inflight.get(key)
            if task is None:
                task = asyncio.ensure_future(_run(key, args, kwargs))
                inflight[key] = task
            # shield: cancelling one waiter must not cancel the shared call for the others.
            return await asyncio.shield(task)

        def cache_clear() -> None:
            cache.clear()

        wrapper.cache_clear = cache_clear  # type: ignore[attr-defined]
        return wrapper

    return decorator
