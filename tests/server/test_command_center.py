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
