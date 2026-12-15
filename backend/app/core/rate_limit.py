"""Minimal in-process sliding-window rate limiter.

Good enough for a single API instance. For horizontal scaling replace the storage with
Redis (same interface) — see README "Known limitations".
"""

from __future__ import annotations

import threading
import time
from collections import OrderedDict, deque

from fastapi import HTTPException, Request, status

from app.core.config import get_settings

MAX_KEYS = 50_000


class SlidingWindowLimiter:
    def __init__(self, max_keys: int = MAX_KEYS) -> None:
        # LRU-ordered so memory stays bounded even if an attacker rotates keys (e.g. spoofed IPs).
        self._hits: OrderedDict[str, deque[float]] = OrderedDict()
        self._lock = threading.Lock()
        self._max_keys = max_keys

    def hit(self, key: str, limit: int, window_seconds: float) -> tuple[bool, float]:
        """Register a hit. Returns (allowed, retry_after_seconds)."""
        now = time.monotonic()
        with self._lock:
            bucket = self._hits.get(key)
            if bucket is None:
                bucket = self._hits[key] = deque()
                if len(self._hits) > self._max_keys:
                    self._hits.popitem(last=False)  # evict least recently used key, O(1)
            else:
                self._hits.move_to_end(key)
            while bucket and bucket[0] <= now - window_seconds:
                bucket.popleft()
            if len(bucket) >= limit:
                return False, max(0.0, bucket[0] + window_seconds - now)
            bucket.append(now)
            return True, 0.0

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


limiter = SlidingWindowLimiter()


def client_ip(request: Request) -> str:
    if get_settings().trust_proxy:
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def enforce(key: str, limit: int, window_seconds: float = 60.0) -> None:
    allowed, retry_after = limiter.hit(key, limit, window_seconds)
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Слишком много запросов. Попробуйте позже.",
            headers={"Retry-After": str(int(retry_after) + 1)},
        )


def limit_by_ip(scope: str, limit: int, window_seconds: float = 60.0):  # type: ignore[no-untyped-def]
    """FastAPI dependency factory: rate limit a route per client IP."""

    def _dependency(request: Request) -> None:
        enforce(f"{scope}:{client_ip(request)}", limit, window_seconds)

    return _dependency
