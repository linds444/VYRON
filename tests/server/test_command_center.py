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
