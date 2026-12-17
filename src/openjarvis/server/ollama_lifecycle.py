"""Explicit memory controls for installed, local Ollama models. Never generate text."""

from __future__ import annotations

import asyncio
import re
from threading import Lock
from typing import Literal

import httpx
from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field

_WARM_SECONDS = 90
_BUSY = Lock()
_MODEL_NAME = re.compile(r"[a-zA-Z0-9._:/-]{1,150}")


class LifecycleRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    model: str = Field(min_length=1, max_length=150)
    action: Literal["warm", "unload"]


def _remote(metadata: dict) -> bool:
    return bool(metadata.get("remote_host") or metadata.get("remote_model"))


def _rows(response: httpx.Response) -> list[dict]:
    rows = response.raise_for_status().json()["models"]
    if not isinstance(rows, list) or any(
        not isinstance(item, dict) or not isinstance(item.get("name"), str)
        for item in rows
    ):
        raise ValueError("Invalid local model inventory")
    return rows


def _number(value: object) -> int | None:
    return value if type(value) is int and value >= 0 else None


async def _apply(request: LifecycleRequest):
    model, action = request.model, request.action
    async with httpx.AsyncClient(
        base_url="http://127.0.0.1:11434",
        trust_env=False,
        follow_redirects=False,
        timeout=5,
    ) as client:
        installed = _rows(await client.get("/api/tags"))
        matching = [row for row in installed if row["name"] == model]
        if not matching:
            raise HTTPException(404, "Local model is not installed.")
        if len(matching) != 1 or _remote(matching[0]):
            raise HTTPException(422, "Requires a verified local Ollama model.")
        details = (
            (await client.post("/api/show", json={"model": model}))
            .raise_for_status()
            .json()
        )
        if (
            not isinstance(details, dict)
            or _remote(details)
            or not isinstance(details.get("model_info"), dict)
        ):
            raise HTTPException(422, "Requires a verified local Ollama model.")
        running = _rows(await client.get("/api/ps"))
        current = next((row for row in running if row["name"] == model), None)
        want_loaded = action == "warm"
        if bool(current) == want_loaded:
            # Do not extend a timer on an already-running model. It might be
            # owned by another client and already serving a request.
            return _result(model, current, "already", None)
        if want_loaded and running:
            raise HTTPException(
                409,
                "Another Ollama model is loaded. Wait for it to expire or unload "
                "it explicitly before warming this model.",
            )

        response = await client.post(
            "/api/generate",
            json={
                "model": model,
                "prompt": "",
                "stream": False,
                "keep_alive": _WARM_SECONDS if want_loaded else 0,
            },
            timeout=45,
        )
        result = response.raise_for_status().json()
        if not isinstance(result, dict) or result.get("done") is not True:
            raise ValueError("Unconfirmed lifecycle response")

        # Query Ollama for the outcome rather than treating the initial ACK as
        # verification. An active inference may delay unloading.
        for attempt in range(4):
            if attempt:
                await asyncio.sleep(0.35)
            running = _rows(await client.get("/api/ps"))
            current = next((row for row in running if row["name"] == model), None)
            if bool(current) == want_loaded:
                duration = _number(result.get("load_duration")) if want_loaded else None
                return _result(model, current, "verified", duration)
        return _result(model, current, "not_yet_verified", None)


def _result(model: str, current: dict | None, outcome: str, duration: int | None):
    state = current or {}
    return {
        "model": model,
        "outcome": outcome,
        "loaded": current is not None,
        "vram": _number(state.get("size_vram")),
        "context": _number(state.get("context_length")),
        "load_ms": round(duration / 1_000_000) if duration is not None else None,
    }


async def lifecycle(request: LifecycleRequest):
    if not _MODEL_NAME.fullmatch(request.model) or "cloud" in request.model.lower():
        raise HTTPException(400, "Invalid local model name.")
    if not _BUSY.acquire(blocking=False):
        raise HTTPException(409, "Another model memory request is still running.")
    try:
        return await asyncio.wait_for(_apply(request), timeout=55)
    except (TimeoutError, httpx.TimeoutException):
        raise HTTPException(
            504, "Ollama did not confirm the result in time. Refresh the inventory."
        ) from None
    except (httpx.HTTPError, KeyError, TypeError, ValueError):
        raise HTTPException(
            503, "Ollama could not confirm the result. Refresh the inventory."
        ) from None
    finally:
        _BUSY.release()
