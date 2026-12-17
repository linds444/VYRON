"""Explicit opt-in task routing with no remote backend or prompt persistence."""

from __future__ import annotations

import json
import os
import sys
from collections.abc import Iterator

from openjarvis.engine._base import InferenceEngine
from openjarvis.engine.gemma_cpp import GemmaCppEngine
from openjarvis.engine.multi import MultiEngine
from openjarvis.security.guardrails import GuardrailsEngine
from openjarvis.server.models import LocalTask

_TASKS = {"chat", "coding", "reasoning"}
ROUTES_VARIABLE = "VYRON_LOCAL_MODEL_ROUTES"


def _configured_routes() -> dict[str, list[str]]:
    try:
        value = json.loads(os.environ.get(ROUTES_VARIABLE, "{}"))
    except (ValueError, RecursionError):
        return {}
    if not isinstance(value, dict) or any(
        task not in _TASKS
        or not isinstance(models, list)
        or len(models) > 16
        or any(not isinstance(model, str) or not model.strip() for model in models)
        for task, models in value.items()
    ):
        return {}
    return value


def _local_engines(
    engine: InferenceEngine, seen: set[int]
) -> Iterator[InferenceEngine]:
    from openjarvis.telemetry.instrumented_engine import InstrumentedEngine

    if id(engine) in seen:
        return
    seen = seen | {id(engine)}
    if type(engine) is InstrumentedEngine:
        # Do not emit request telemetry for this private route.
        yield from _local_engines(engine._inner, seen)
    elif type(engine) is MultiEngine:
        for _, member in engine._engines:
            yield from _local_engines(member, seen)
    elif type(engine) is GuardrailsEngine:
        for local in _local_engines(engine._engine, seen):
            # Preserve protections but omit event publication in this route.
            yield GuardrailsEngine(
                local,
                scanners=engine._scanners,
                mode=engine._mode,
                scan_input=engine._scan_input,
                scan_output=engine._scan_output,
            )
    else:
        afm = sys.modules.get("openjarvis.engine.apple_fm")
        if type(engine) is GemmaCppEngine or type(engine) is getattr(
            afm, "AppleFMEngine", None
        ):
            yield engine


def select_local_model(
    engine: InferenceEngine, task: LocalTask
) -> tuple[str, InferenceEngine] | None:
    """Pick an approved model and pin inference to its concrete local backend."""
    approved = _configured_routes().get(task, [])
    if not approved:
        return None
    available: dict[str, InferenceEngine] = {}
    for local in _local_engines(engine, set()):
        try:
            models = set(local.list_models()).intersection(approved)
            if models and local.health():
                for model in models:
                    available.setdefault(model, local)
        except Exception:
            # An unavailable backend isn't a reason to try a remote one.
            continue
    for model in approved:
        if model in available:
            return model, available[model]
    return None
