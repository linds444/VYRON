from fastapi import FastAPI
from fastapi.testclient import TestClient

from openjarvis.server.command_center import router


def test_metrics():
    app = FastAPI()
    app.include_router(router)
    client = TestClient(app, base_url="http://localhost", client=("127.0.0.1", 5500))
    url = "/v1/center/metrics"
    assert client.get(url).status_code == 403
    headers = {"x-vyron": "1"}
    assert (
        client.get(
            url, headers={**headers, "origin": "https://other.example"}
        ).status_code
        == 403
    )
    result = client.get(url, headers=headers)
    assert result.status_code == 200
    assert 0 <= result.json()["cpu"] <= 100
    assert result.json()["ram"] > 0
    assert result.headers["cache-control"] == "no-store"


def test_vision_rejects_remote_models_and_forwards_one_frame(monkeypatch):
    import httpx

    app = FastAPI()
    app.include_router(router)
    client = TestClient(app, base_url="http://localhost", client=("127.0.0.1", 5000))
    calls = []
    meta = {"capabilities": ["vision"], "remote_host": "remote"}

    async def post(self, path, json):
        calls.append((path, json))
        result = meta if path == "/api/show" else {"message": {"content": "reply"}}
        return httpx.Response(200, json=result, request=httpx.Request("POST", path))

    monkeypatch.setattr(httpx.AsyncClient, "post", post)

    def send():
        return client.post(
            "/v1/center/vision",
            headers={"x-vyron": "1"},
            json={"model": "local", "frame": "/9j/", "question": "Read this"},
        )

    assert send().status_code == 422
    assert len(calls) == 1
    del meta["remote_host"]
    assert send().json() == {"answer": "reply"}
    assert calls[-1][1]["messages"][-1]["images"] == ["/9j/"]


def test_inspection_and_source():
    import pytest

    from openjarvis.server.command_center import scanner

    app = FastAPI()
    app.include_router(router)
    client = TestClient(
        app,
        base_url="http://localhost",
        client=("127.0.0.1", 5000),
        headers={"x-vyron": "1", "content-type": "text/plain"},
    )
    result = client.get("/v1/center/inspection").json()
    assert result["processes"]
    assert "cmdline" not in result["processes"][0]
    if not scanner().is_file():
        pytest.skip("Optional Ruff unavailable")
    path = "/v1/center/source"
    response = client.post(path, content='password = "test-fixture-only"')
    assert response.json()["findings"][0]["rule"] == "S105"
    assert "test-fixture-only" not in response.text
    assert client.post(path, content="x" * 262145).status_code == 413


def test_gpu_missing_and_multiple_devices(monkeypatch):
    from types import SimpleNamespace

    from openjarvis.telemetry.gpu_monitor import GpuMonitor

    monitor = GpuMonitor()
    try:
        monkeypatch.setattr(monitor, "_poll_once", lambda: [])
        assert monitor.current_utilization() is None
        samples = [SimpleNamespace(utilization_pct=n) for n in (0, 40)]
        monkeypatch.setattr(monitor, "_poll_once", lambda: samples)
        assert monitor.current_utilization() == 20
    finally:
        monitor.close()


def test_local_inventory(monkeypatch):
    import httpx

    app = FastAPI()
    app.include_router(router)
    client = TestClient(app, base_url="http://localhost", client=("127.0.0.1", 4431))
    url = "/v1/center/models"
    assert client.get(url).status_code == 403
    client.headers.update({"x-vyron": "1"})
    calls = []

    async def get(self, path):
        assert self.base_url.host == "127.0.0.1"
        item = {"name": "tiny:1", "size": 100}
        if path == "/api/ps":
            item.update(size_vram=42, context_length=256)
        return httpx.Response(
            200,
            json={"models": [item, {"name": "big:cloud"}]},
            request=httpx.Request("GET", path),
        )

    async def post(self, path, json):
        calls.append(json)
        return httpx.Response(
            200,
            json={
                "capabilities": ["vision"],
                "model_info": {
                    "general.architecture": "toy",
                    "toy.context_length": 512,
                },
            },
            request=httpx.Request("POST", path),
        )

    monkeypatch.setattr(httpx.AsyncClient, "get", get)
    monkeypatch.setattr(httpx.AsyncClient, "post", post)
    assert client.get(url + "?model=big:cloud").status_code == 400
    assert client.get(url + "?model=unknown").status_code == 404
    assert not calls
    result = client.get(url + "?model=tiny:1").json()
    assert len(result["models"]) == 1
    assert result["models"][0]["vram"] == 42
    assert result["models"][0]["context"] == 256
    assert result["detail"]["maximum"] == 512
    assert calls == [{"model": "tiny:1"}]


def test_vision_bounded_json_and_nonlocal_rejection(monkeypatch):
    import httpx

    async def fail_if_contacted(*args, **kwargs):
        raise AssertionError("Malformed or off-origin request reached Ollama")

    monkeypatch.setattr(httpx.AsyncClient, "post", fail_if_contacted)
    app = FastAPI()
    app.include_router(router)
    client = TestClient(
        app,
        base_url="http://localhost",
        client=("127.0.0.1", 5000),
        headers={"x-vyron": "1", "content-type": "application/json"},
    )
    path = "/v1/center/vision"
    assert client.post(path, content="{bad").status_code == 400
    assert client.post(path, content="[]").status_code == 400
    assert (
        client.post(
            path, content=iter([b"x" * 2_000_000, b"x" * 2_000_001])
        ).status_code
        == 413
    )
    assert (
        client.post(
            path, headers={"origin": "https://remote.example"}, json={}
        ).status_code
        == 403
    )
    assert (
        client.post(
            path, headers={"content-type": "text/plain"}, content="{}"
        ).status_code
        == 415
    )
    for model, img, question in [
        ("fake-cloud:latest", "/9j/", "Read this"),
        ("local:latest", "not-jpeg", "Read this"),
        ("local:latest", "/9j/", " \n\t "),
    ]:
        assert (
            client.post(
                path, json={"model": model, "frame": img, "question": question}
            ).status_code
            == 400
        )
