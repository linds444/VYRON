# VYRON local model memory checks

**Command Center → AI Core → Local Ollama models** reports installed and
currently loaded models. Refresh is read-only. Warm explicitly requests a
90-second idle keep-alive for one installed local model, with no prompt or
generation. It does not download a model, refresh an already-loaded model's
timer, or intentionally replace another model already loaded. Unload requests
that Ollama release a verified local model from memory, with explicit
confirmation. It does not delete the model. Ollama is shared by other apps;
a concurrent request or an external client changing the model can make state
lag or change after verification.

VYRON checks Ollama's running model inventory after changes. An unconfirmed
change requires an explicit refresh before another attempt. The displayed
load time is an optional value reported by Ollama, not an inference benchmark.
No machine-specific measurements are claimed.

## Physical acceptance

1. Run VYRON and Ollama on loopback, with a small, compatible model already
   installed and no other Ollama workload active. Confirm the model appears
   after **Refresh local inventory**. Check the same state with `ollama ps`.
2. Warm the model. Record reported load time, context and loaded VRAM if
   available, and independently check `ollama ps`. Confirm load state
   disappears after the idle TTL in the absence of other requests.
3. Warm again, then choose **Unload**, cancel, and verify it remains loaded.
   Repeat using **Confirm unload**. Verify it is no longer in `ollama ps`
   while still appearing in `ollama list`.
4. With another model already resident, warm should not evict it. With
   Ollama down, the tab should show a local service error without a cloud
   request. Repeat on the physical Mac and Windows test machines.

The transport and keep-alive semantics follow the
[Ollama FAQ](https://docs.ollama.com/faq#how-do-i-keep-a-model-loaded-in-memory-or-make-it-unload-immediately).
