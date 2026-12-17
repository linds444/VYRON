# VYRON milestones 7–15: integration candidate

This branch builds on VYRON main e9ab0e25 and is not a signed release. Treat OS behavior as unverified until the physical steps in [RELEASE_ACCEPTANCE.md](RELEASE_ACCEPTANCE.md) pass.

| Milestone | In this branch | Not established |
|---|---|---|
| 7. Live Operator | Fixed Clock action under native approvals, explicit two-step Calculator review, at most one user-requested retry of read-only inspection, and cancellation race guard. | General-purpose visual targets; verified arbitrary click/type/scroll; native floating live overlay; behavior of Clock on target OS (Windows may refuse if the window cannot be attributed to its package). |
| 8. Actions | Plans expose permissions and request each effectful operation separately. | Unified action schemas, native scoped clipboard or file mutations outside existing approved paths. |
| 9. Voice | Emergency stop or a hidden tab stops recording/preview and aborts or discards pending transcription. | Always-listening wake word, streaming speech/transcription, routing, microphone/speaker/latency tests. An already dispatched native transcription may continue with its result ignored. |
| 10. Vision | Existing explicit-consent capture and cancellation retained. | Continuous multimodal sessions, native capture parity, adaptive regions, document understanding and real vision-model validation. |
| 11. Security | One explicitly selected file can be watched while the panel is open in a picker-capable environment. Persistent local alerts, bounded to 25, keep only type and time. | Native background service, application signature validation, dependency feed/intelligence and agent-wide permission inventory. |
| 12. AI Core | Opt-in stateless local-only task routing for chat/coding/reasoning with fail-closed configured models; no tools, remote fallback, chat memory, or request telemetry on that route. | Vision routing, automatic memory pressure eviction, Metal and real inference benchmarks. |
| 13. Safety | Native approval unchanged, deny/stop prevents continuation, and local-only routing preserves configured scanners. | Global inherited-tool allowlists and permission audits, arbitrary workflow recovery, undo for previously issued native effects. |
| 14. Interface/performance | Explicit step/result controls and existing floating in-app pending status; offline responsiveness unaffected in existing tests. | Accessibility device audit, multi-monitor support validation, CPU/battery/thermal targets. |
| 15. Release | Separate physical and signing checklist. No signing credentials, tags, or release actions. | Signed/notarized installers and clean install/upgrade acceptance on Windows/macOS. |

Checks completed on Linux x86_64: 197 frontend tests; frontend production build; 105 targeted server tests; two standalone Rust action-policy tests. The Rust policy tests compile the action table, not the full Tauri desktop app and not the macOS/Windows scripts. The Linux host lacked GTK/WebKit development libraries for native Tauri. The release worker's baseline loopback verifier checked metrics, host snapshot and Ruff source redaction; it did not exercise hardware, capture or inference.

Next physical acceptance: start on one target OS using a disposable profile, run Observe-denial/approval/stop and verify the actual Clock identity, then do a separate synthetic history import twice, restart, and verify search. Do not bypass OS signing, permissions or warning dialogs.
