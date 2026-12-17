# VYRON local task routing (opt-in)

The existing model selection is unchanged for explicit model IDs. To use the
private, stateless task selector, configure the server process environment
with `VYRON_LOCAL_MODEL_ROUTES`. Its JSON object maps `chat`, `coding`, or
`reasoning` to an ordered list of installed, server-configured model IDs.
For example, with Apple Foundation Models already enabled on the server:

```text
VYRON_LOCAL_MODEL_ROUTES={"chat":["afm-3"],"reasoning":["afm-3"]}
```

Post non-streaming text to `/v1/chat/completions` with these fields:

```json
{
  "model": "vyron-local-auto",
  "local_task": "reasoning",
  "messages": [{"role": "user", "content": "Compare these two options."}]
}
```

The first approved, available model for that task is selected. The response's
`model` field identifies the selected model. The request is pinned to the
in-process backend, bypassing general model fallback, persistent chat memory,
server agents, and request telemetry; configured inference guardrails are
retained. An unavailable route returns 503. A failed inference does not retry
with another model. Ollama (including localhost), HTTP-compatible backends,
remote services, tool calls, streaming, and image inputs are not supported by
this specific route.

Only the configured in-process Gemma CPU and Apple Foundation Models engines
are eligible. Multiple task labels can map to one model; this does not imply
the model has specialist performance. This path does not download models,
switch GPU runtimes, enforce a device memory budget, or benchmark inference.
An integration test uses stubbed inference and does not establish on-device
inference performance.
