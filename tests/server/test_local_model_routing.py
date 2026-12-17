"""Private task routing must be explicit, pinned and fail closed."""

from unittest.mock import Mock

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from openjarvis.engine.gemma_cpp import GemmaCppEngine
from openjarvis.engine.multi import MultiEngine
from openjarvis.server.local_model_routing import ROUTES_VARIABLE
from openjarvis.server.routes import router


@pytest.fixture
def app_parts(monkeypatch):
    monkeypatch.delenv(ROUTES_VARIABLE, raising=False)
    monkeypatch.setattr(GemmaCppEngine, "list_models", lambda self: [self._model_type])
    monkeypatch.setattr(GemmaCppEngine, "health", lambda self: True)
    fallback = Mock()
    fallback.list_models.return_value = ["coder", "reasoner", "gpt-remote"]
    app = FastAPI()
    app.include_router(router)
    app.state.engine = MultiEngine(
        [
            ("local_coding", GemmaCppEngine(model_type="coder")),
            ("local_reasoning", GemmaCppEngine(model_type="reasoner")),
            ("cloud", fallback),
        ]
    )
    fallback.reset_mock()
    app.state.agent = Mock()
    app.state.memory_service = Mock()
    generate = Mock(return_value={"content": "completed"})
    monkeypatch.setattr(GemmaCppEngine, "generate", generate)
    with TestClient(app) as client:
        yield client, generate, fallback, app.state


def _call(client, **updates):
    body = {
        "model": "vyron-local-auto",
        "local_task": "coding",
        "messages": [{"role": "user", "content": "review this local file"}],
    }
    return client.post("/v1/chat/completions", json={**body, **updates})


def test_approved_models_pin_to_local_backend(app_parts, monkeypatch):
    client, generate, fallback, state = app_parts
    monkeypatch.setenv(
        ROUTES_VARIABLE,
        '{"coding":["gpt-remote","coder","reasoner"],"reasoning":["reasoner"]}',
    )
    response = _call(client)
    assert response.status_code == 200
    assert response.json()["model"] == "coder"
    assert response.json()["choices"][0]["message"]["content"] == "completed"
    assert _call(client, local_task="reasoning").json()["model"] == "reasoner"
    assert [call.kwargs["model"] for call in generate.call_args_list] == [
        "coder",
        "reasoner",
    ]
    assert not fallback.mock_calls
    assert not state.agent.mock_calls
    assert not state.memory_service.mock_calls


@pytest.mark.parametrize("policy", [None, "bad JSON", '{"coding":["gpt-remote"]}'])
def test_disabled_invalid_and_remote_only_policies_fail_closed(
    app_parts, monkeypatch, policy
):
    client, generate, fallback, _ = app_parts
    if policy is not None:
        monkeypatch.setenv(ROUTES_VARIABLE, policy)
    assert _call(client).status_code == 503
    generate.assert_not_called()
    assert not fallback.mock_calls


@pytest.mark.parametrize(
    "updates",
    [
        {"model": "coder"},
        {"local_task": None},
        {"local_task": "vision"},
        {"stream": True},
        {"agent_mode": "configured"},
        {"tools": [{"type": "function"}]},
        {"messages": [{"role": "tool", "content": "not allowed"}]},
    ],
)
def test_refuses_tool_access_or_unsupported_inputs(app_parts, monkeypatch, updates):
    client, generate, fallback, _ = app_parts
    monkeypatch.setenv(ROUTES_VARIABLE, '{"coding":["coder"]}')
    assert _call(client, **updates).status_code == 422
    generate.assert_not_called()
    assert not fallback.mock_calls


def test_no_fallback_on_inference_error(app_parts, monkeypatch):
    client, generate, fallback, _ = app_parts
    monkeypatch.setenv(ROUTES_VARIABLE, '{"coding":["coder","reasoner"]}')
    generate.side_effect = RuntimeError("private model path")
    response = _call(client)
    assert response.status_code == 503
    assert "private model path" not in response.text
    generate.assert_called_once()
    assert not fallback.mock_calls


def test_preserves_configured_inference_guardrails(app_parts, monkeypatch):
    from openjarvis.security.guardrails import GuardrailsEngine, SecurityBlockError

    client, generate, fallback, state = app_parts
    state.engine = GuardrailsEngine(state.engine)
    monkeypatch.setattr(
        GuardrailsEngine,
        "_prepare_messages",
        Mock(side_effect=SecurityBlockError("private detail")),
    )
    monkeypatch.setenv(ROUTES_VARIABLE, '{"coding":["coder"]}')
    response = _call(client)
    assert response.status_code == 403
    assert "private detail" not in response.text
    generate.assert_not_called()
    assert not fallback.mock_calls
