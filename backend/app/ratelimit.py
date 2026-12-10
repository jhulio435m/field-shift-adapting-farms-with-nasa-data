"""Per-IP sliding-window limits for public and auth routes (spec 004 RF-H02).

In memory, per process: enough for the single-worker deployment. The client IP comes
from uvicorn's proxy-header handling (FORWARDED_ALLOW_IPS), so it is the real caller.
"""

from __future__ import annotations

import ipaddress
import math
import os
import time
from collections import defaultdict, deque

from fastapi import HTTPException, Request

_hits: dict[tuple[str, str], deque[float]] = defaultdict(deque)


def check(bucket: str, key: str, limit: int, window: float) -> None:
    now = time.monotonic()
    hits = _hits[(bucket, key)]
    while hits and hits[0] <= now - window:
        hits.popleft()
    if len(hits) >= limit:
        retry = max(1, math.ceil(hits[0] + window - now))
        raise HTTPException(status_code=429, detail="Demasiadas solicitudes; espera un momento",
                            headers={"Retry-After": str(retry)})
    hits.append(now)


def _internal(host: str) -> bool:
    """Loopback / private callers are our own services (YachaBot/Kusi on the Docker network)."""
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        return False
    return ip.is_loopback or ip.is_private


def per_ip(bucket: str, limit: int, window: float = 60, env: str | None = None):
    """FastAPI dependency: at most `limit` calls per `window` seconds per public client IP."""
    def dependency(request: Request) -> None:
        host = request.client.host if request.client else "unknown"
        if _internal(host):
            return
        check(bucket, host, int(os.environ.get(env, limit)) if env else limit, window)
    return dependency


def reset() -> None:
    _hits.clear()
