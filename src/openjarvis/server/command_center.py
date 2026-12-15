"""Loopback-only, read-only host metrics. No shell or action dispatch over HTTP."""

import platform
import time
from functools import lru_cache
from pathlib import Path
from threading import Lock
from urllib.parse import urlsplit

import psutil
from fastapi import APIRouter, Depends, HTTPException, Request, Response

_LOCAL = {"localhost", "127.0.0.1", "::1"}


def local(request: Request, response: Response):
    response.headers["Cache-Control"] = "no-store"
    origin = urlsplit(request.headers.get("origin", ""))
    if (
        not request.client
        or request.client.host not in _LOCAL
        or request.url.hostname not in _LOCAL
        or request.headers.get("x-vyron") != "1"
        or (origin.geturl() and origin.hostname not in _LOCAL | {"tauri.localhost"})
    ):
        raise HTTPException(403, "Local access required")


router = APIRouter(prefix="/v1/center", dependencies=[Depends(local)])
_lock = Lock()
_sample = None


@lru_cache(maxsize=1)
def host():
    return {
        "os": f"{platform.system()} {platform.release()}",
        "arch": platform.machine(),
        "cores": psutil.cpu_count(),
        "ram": round(psutil.virtual_memory().total / 2**30, 1),
    }


@router.get("/metrics")
def metrics():
    global _sample
    with _lock:
        now = time.monotonic()
        if _sample and now - _sample[0] < 1:
            return _sample[2]
        counters = psutil.net_io_counters()
        total = counters.bytes_sent + counters.bytes_recv if counters else None
        rate = None
        if _sample and total is not None and _sample[1] is not None:
            rate = round(max(0, total - _sample[1]) / (now - _sample[0]) / 1024, 1)
        result = {
            **host(),
            "cpu": psutil.cpu_percent(interval=0.1),
            "memory": psutil.virtual_memory().percent,
            "disk": psutil.disk_usage(Path.home()).percent,
            "network": rate,
            "interfaces": [k for k, v in psutil.net_if_stats().items() if v.isup],
        }
        _sample = now, total, result
        return result
