# Verification record

## Current development packages

[Platform run 49898231536](https://github.com/linds444/VYRON/actions/runs/49898231536) passed on macOS ARM64 and Windows x64 at [a77ddc4c](https://github.com/linds444/VYRON/commit/a77ddc4c72dd0a8f3a2d3e335366f24ed27e48c9). Both jobs passed frontend tests, the desktop web build, Rust library tests and Tauri packaging. GitHub listed both downloads as available with 14-day retention at verification. Repository access may be required.

| Platform | Package | Archive bytes |
| --- | --- | ---: |
| macOS ARM64 | [VYRON.app](https://github.com/linds444/VYRON/actions/runs/49898231536/artifacts/17047896736) | 9,317,911 |
| Windows x64 | [VYRON NSIS installer](https://github.com/linds444/VYRON/actions/runs/49898231536/artifacts/17046912244) | 6,826,562 |

## Milestones 2–6 verification

The Linux regression run passed **10,219 tests**, skipped 76 and emitted 612 warnings in 147.95 seconds. Live, cloud and hub tests were excluded. All **191 frontend tests** passed. Ruff lint and formatting passed on src and tests. The npm audit reported zero findings.

| Area | Evidence | Remaining hands-on acceptance |
| --- | --- | --- |
| Identity | 852 CLI tests passed and one skipped. Both platform builds packaged the new startup and About surfaces | Inspect installed names, icons, tray, and migration |
| Interface | Rendering tests distinguish unavailable metrics from measured zero. Responsive layout, theme and motion styles compiled | Inspect Retina and Windows scaling, contrast and keyboard focus |
| Navigation | Fourteen distinct module paths, empty queries and keyboard navigation to Memory tested | Verify native shortcut collisions and accessibility on target systems |
| Command Center | Core state mapping and dashboard capture lifecycle tested with simulated devices | Compare metrics against OS monitors and test real media permissions |
| Chat | 81 route tests passed, including direct, configured and unavailable agent choices. Local search and cancellation lifetime tested | Exercise installed models, memory, speaking and visual context with real devices |

These development packages lack production signing and notarization. Follow the [acceptance checklist](DEVELOPMENT.md#milestones-26-acceptance) on target hardware. Earlier measurements and failures are retained below for comparison.

## Local baseline and regression comparison

The initial checkout was 6643147c. Linux x86_64, three logical CPUs visible, 9.7 GiB RAM reported, Python 3.12, Node 24.22.3 and Rust 1.89. The user's Mac was not connected. This workspace could not infer the Mac's architecture.

| Check | Outcome |
| --- | --- |
| Original Vite | Served HTML from 127.0.0.1 port 5173 |
| Original server | The default home was read-only. With a writable HOME, startup reached engine selection and exited because no inference engine was available |
| Original frontend | 161 passing tests, production webview build succeeded |
| Original offline Python suite | 10,019 passed, 204 skipped, 63 failed in 145.71 s |
| Same configuration after initial changes | 10,022 passed, 204 skipped, 63 failed in 116.64 s. Sorted failing test identifiers matched exactly |
| Linux Python native bridge | Built and imported openjarvis_rust with maturin and Rust 1.89 |
| Desktop toolchain on Linux | cargo check stopped at the locked wry dependency requiring Rust 1.92. WebKitGTK 4.1 development files were also unavailable |
| Standalone policy tests | Two Rust tests passed for Observe restrictions, unsupported platforms, malformed input and fixed application dispatch |
| Local diagnostics | Confirmed Vite proxy delivery of OS data and 403 rejection without the custom header |
| New router tests | Four passed, including live Ruff S105 detection, redaction, size limits, access checks, GPU fallback and simulated multi-device readings |
| Vision | Mock Ollama transport rejected remote metadata and verified forwarding one snapshot to a local vision model |
| Frontend | 170 tests passed. Component tests cover offline rendering, no automatic capture, late capture grants, recording interruption, operator denial, blocked launches adapter response validation, and simulated screen sharing and frame differences |

Baseline failures clustered in memory backends, retrieval and storage, CLI lifecycle, browser tools, agents, packaging, channels, connectors and integration tests. Many failures reported an unavailable Python native extension. These counts are test observations, not performance comparisons. The baseline and first rerun used the same test selection and missing extension. Later reruns used a writable test home and installed extension.

## Rerun with the native extension

The full offline selection with the rebuilt bridge, writable HOME and npm cache returned **10,209 passed, 76 skipped and five failed** in 571.20 seconds. Four failures matched baseline IDs. Two GUI lifecycle cases could not terminate every owned descendant, the Granola invalid-key fixture encountered HTTP 403 and the RSS fixture could not resolve example.com. One additional complexity-scoring subprocess exceeded its ten-second limit during the concurrent run. All 46 tests in tests/learning/routing/test_complexity.py passed on a separate rerun. No timeouts or assertions were relaxed. That aggregate run failed. The later repairs and rerun are recorded below.

The simulated display test uses mocked display tracks, a mocked native result and canvas samples. It checks the user activation boundary and comparison after returning from the native action. The simulated denial test checks that malformed responses cannot be reported as returned results. Neither replaces a physical desktop test.

## Phase 1 regression repairs

The next run returned 10,211 passes, 76 skips and the four baseline failures. The launcher now distinguishes exited zombie descendants from running processes. Unreadable status still prevents clearing ownership. The Granola test mocks HTTP 401 at the transport boundary and runs the real validation logic. The RSS setup test provides a deterministic public DNS answer for example.com. No production network validation was disabled.

All 50 targeted launcher and connector tests passed. A subsequent offline run passed **10,215 tests with 76 skipped** in 228.12 seconds. The frontend passed **185 tests** and npm run build:tauri. The semver patch cleared the npm audit report. Deployment tests passed 67 cases. Both standalone Rust policy tests passed.

The local acceptance command in [Development](DEVELOPMENT.md) passed diagnostics, process inspection and Ruff redaction against a running Linux service. Its two media tests use simulated HTTP responses. Neither is evidence of a live model or physical device.

## Earlier desktop CI

[Run 49666122603](https://github.com/linds444/VYRON/actions/runs/49666122603) at 4594750c passed npm ci, frontend tests, frontend build, Rust library tests and Tauri production packaging on both macos-latest (.app) and windows-latest (NSIS). No signed release, DMG, MSI, notarization, manual Windows test or manual macOS test was performed. [Run 49706663523](https://github.com/linds444/VYRON/actions/runs/49706663523) at dee3f363 passed both platform jobs, including the Rust tests and package upload. GitHub reported the following artifacts available for 14 days.

| Target | Test build | Archive size |
| --- | --- | ---: |
| macOS ARM64 | [VYRON.app archive](https://github.com/linds444/VYRON/actions/runs/49706663523/artifacts/16958173720) | 9,293,127 bytes |
| Windows x64 | [VYRON NSIS installer archive](https://github.com/linds444/VYRON/actions/runs/49706663523/artifacts/16958213352) | 6,818,937 bytes |

GitHub sign-in and repository access may be required. The downloads are development builds. Subsequent setup copy, operator risk labels and session counters are in source and may differ from these binaries.

[Platform run 49840298271](https://github.com/linds444/VYRON/actions/runs/49840298271) at ecbd82f1 and [run 49841391983](https://github.com/linds444/VYRON/actions/runs/49841391983) at 3908926f passed both jobs. The latter includes action restrictions but predates inline chat capture, local documents and direct chat retry.

## Measurements

With the standalone Python service running on loopback, scripts/benchmark-center.py measured five sequential HTTP requests per operation during development. Fresh metrics include a 100 ms CPU sample. The source fixture is one line. Small sample sizes and concurrent build work limit interpretation.

| Operation | Median | Maximum |
| --- | ---: | ---: |
| Fresh metrics | 108.04 ms | 206.23 ms |
| Cached metrics | 1.68 ms | 2.08 ms |
| Process, connection and tool snapshot | 58.51 ms | 76.67 ms |
| Ruff source check | 6.38 ms | 11.51 ms |

Repeating the same five-request benchmark on loopback port 18149 with the updated service produced the following Linux measurements. Other work was running concurrently.

| Operation | Median | Maximum |
| --- | ---: | ---: |
| Fresh metrics | 111.31 ms | 652.36 ms |
| Cached metrics | 2.93 ms | 6.50 ms |
| Host snapshot | 73.15 ms | 138.36 ms |
| Ruff source check | 15.04 ms | 18.28 ms |

Splitting page imports reduced the main emitted JS chunk from 1,181.06 kB to 524.95 kB in successive local builds. Other chunks are loaded separately. Vite still warns about chunk size and ineffective dynamic imports.

No model weights or inference engine were available locally. The host denied access to a public test model with HTTP 403. No real inference, native action, visual capture, speech latency, end-to-end task success rate or GPU performance is claimed.

## Reproduction

Use the setup in [DEVELOPMENT.md](DEVELOPMENT.md). From the root, run the following in the prepared Python environment.

```sh
python -m pytest tests -n 2 -q --tb=line -m "not live and not cloud and not hub"
python -m pytest tests/server/test_command_center.py -q
rustc --edition 2021 --test frontend/src-tauri/src/actions.rs -o actions-test
./actions-test
cd frontend
npm test
npm run build:tauri
```

For performance checks, run the diagnostics-only service and then python scripts/benchmark-center.py from a second terminal.

## Physical acceptance still required

1. Install on an Apple Silicon Mac and Windows machine. Confirm title, icon, tray, scaling, shortcut collisions, sleep/wake, permission refusal and shutdown.
2. Start local Ollama and the full backend. Verify streamed chat, model switching, saved history, tool rendering, search, retry, export, cancellation and chat playback after restart.
3. Deny a launch and inspect the audit. Enable Assisted mode and approve Calculator. Inspect its accessible controls. Share a display in Vision and launch Calculator from that preview. Check both process status and actual screen change. Test stop while permission is pending and while unfocused.
4. Check recording indicators with a real microphone. Stop during recording, speaking and device changes. Deny camera permission, retry, snapshot and ask an installed local vision model a question. Verify that discard and navigation release media devices.
5. Compare host statistics with OS utilities. Review unavailable data without raising privileges. Hash a file twice, change it, check the difference and inspect a redacted Ruff report.
