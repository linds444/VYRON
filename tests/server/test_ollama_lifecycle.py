from __future__ import annotations

import httpx
import pytest
from fastapi.testclient import TestClient

from openjarvis.server.command_center import standalone

_URL = "/v1/center/models/lifecycle"
_NAME = "tiny:1"


@pytest.fixture
def ollama(monkeypatch):
    state = {
        "installed": [{"name": _NAME}],
        "running": [],
        "details": {"model_info": {"general.architecture": "tiny"}},
        "calls": [],
        "apply": True,
    }
    original = httpx.AsyncClient

    def dispatch(req):
        method, path = req.method, req.url.path
        assert req.url.scheme == "http"
        assert req.url.host == "127.0.0.1"
        assert req.url.port == 11434
        assert all(key not in req.headers for key in ("authorization", "cookie"))
        import json

        body = json.loads(req.content) if req.content else None
        state["calls"].append((method, path, body))
        if path == "/api/tags":
            return httpx.Response(200, json={"models": state["installed"]})
        if path == "/api/show":
            return httpx.Response(200, json=state["details"])
        if path == "/api/ps":
            return httpx.Response(200, json={"models": state["running"]})
        assert (method, path) == ("POST", "/api/generate")
        if state["apply"]:
            state["running"] = (
                [{"name": _NAME, "size_vram": 1824, "context_length": 4096}]
                if body["keep_alive"]
                else []
            )
        return httpx.Response(200, json={"done": True, "load_duration": 42_000_000})

    def factory(*args, **kwargs):
        assert kwargs["trust_env"] is False
        assert kwargs["follow_redirects"] is False
        return original(*args, transport=httpx.MockTransport(dispatch), **kwargs)

    monkeypatch.setattr(httpx, "AsyncClient", factory)
    return state


def _client(host="localhost", client_host="127.0.0.1"):
    return TestClient(
        standalone(),
        base_url=f"http://{host}",
        client=(client_host, 4100),
        headers={"x-vyron": "1"},
    )


def _post(client, action="warm", model=_NAME):
    return client.post(_URL, json={"action": action, "model": model})


def test_warm_and_unload_confirm_current_process_state(ollama):
    client = _client()
    assert _post(client).json() == {
        "model": _NAME,
        "outcome": "verified",
        "loaded": True,
        "vram": 1824,
        "context": 4096,
        "load_ms": 42,
    }
    assert _post(client, "unload").json() == {
        "model": _NAME,
        "outcome": "verified",
        "loaded": False,
        "vram": None,
        "context": None,
        "load_ms": None,
    }
    assert [item[2] for item in ollama["calls"] if item[1] == "/api/generate"] == [
        {"model": _NAME, "stream": False, "prompt": "", "keep_alive": 90},
        {"model": _NAME, "stream": False, "prompt": "", "keep_alive": 0},
    ]


def test_warm_does_not_displace_existing_model_or_refresh_timers(ollama):
    client = _client()
    ollama["running"] = [{"name": "other:1"}]
    assert _post(client).status_code == 409
    assert _post(client, "unload").json()["outcome"] == "already"
    ollama["running"] = [{"name": _NAME}]
    assert _post(client).json()["outcome"] == "already"
    assert all(item[1] != "/api/generate" for item in ollama["calls"])


def test_unload_ack_is_not_verification(ollama):
    ollama["running"] = [{"name": _NAME}]
    ollama["apply"] = False
    result = _post(_client(), "unload").json()
    assert result["outcome"] == "not_yet_verified"
    assert result["loaded"] is True
    assert sum(item[1] == "/api/generate" for item in ollama["calls"]) == 1


def test_reject_remote_alias_unknown_and_unverified_model(ollama):
    client = _client()
    assert _post(client, model="tiny:cloud").status_code == 400
    assert _post(client, model="tiny").status_code == 404
    ollama["installed"][0]["remote_host"] = "example.test"
    assert _post(client).status_code == 422
    del ollama["installed"][0]["remote_host"]
    ollama["details"]["remote_model"] = "not-local"
    assert _post(client).status_code == 422
    ollama["details"] = {}
    assert _post(client).status_code == 422
    assert all(item[1] != "/api/generate" for item in ollama["calls"])


def test_unauthorized_request_does_not_call_ollama(ollama):
    client = _client()
    assert (
        client.post(
            _URL,
            headers={"origin": "https://remote.example"},
            json={"model": _NAME, "action": "warm"},
        ).status_code
        == 403
    )
    assert _post(_client(host="remote.example")).status_code == 403
    assert _post(_client(client_host="192.0.2.1")).status_code == 403
    del client.headers["x-vyron"]
    assert _post(client).status_code == 403
    assert (
        _client()
        .post(_URL, json={"model": _NAME, "action": "warm", "prompt": "never"})
        .status_code
        == 422
    )
    assert _post(_client(), "pull").status_code == 422
    assert ollama["calls"] == []
