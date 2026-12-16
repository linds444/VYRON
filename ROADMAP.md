# Phase 1 feature matrix

Development preview. A successful package build establishes compilation and bundling only. See [Testing](TESTING.md) for verification boundaries.

| Milestone | Implemented | Remaining |
| --- | --- | --- |
| 1. Baseline | Repository map, baseline tests, local launch attempts and branch | Inventory the user's Mac and benchmark on target hardware |
| 2. Identity | VYRON boot screen, About links, CLI, com.vyron.desktop, icon sets, tray, PWA, onboarding, assistant identity, installers and history import | Physical install and migration checks. Production signing keys remain separate release work |
| 3. Interface | Responsive light and dark surfaces, reusable panels, indicators, controls, state notices, charts, tooltips and dialogs, focus and reduced motion | Visual acceptance on Retina, Windows DPI scaling and assistive technology |
| 4. Navigation | Fourteen destinations, keyboard module and model search, persistent desktop collapse, narrow layout, shortcut editor and conflict reporting | Confirm reserved shortcuts and recovery on each target OS |
| 5. Dashboard | Engine health, API, selected model and listing status, real resource metrics, CPU trend, eleven core states, chats, activity, operations, approvals, schedules, folder differences, visible media devices and inline controls | Verify target OS media permissions, battery impact and GPU availability. Device counts are limited to what the webview exposes |
| 6. Chat | Streaming, Markdown, code, history and full-text search, model or configured server agent, memory, tool timeline, cancellation across routes, export, copy, retry, drafts, text import, inline voice and camera or screen controls and operator handoff | Validate live model and physical media use. Visual answers enter drafts after review. Raw frames are excluded from chat history |
| 7. Live Operator | Fixed app launches, application and window listing, Calculator inspection, focus, layout and digit 7, two-step inspection, session pause and stop, before/after screen sampling | Verify OS behavior and permissions, verified visual targeting, human override, floating native status and bounded plans |
| 8. Actions | Closed set of desktop actions, fixed parameters, risk and permission labels, selected-folder text search, previews, manual paste and copy, validation, confirmation, timing, local event history, request IDs and per-action session blocks | Unified schema registry, native file creation, OS file opening and scoped clipboard automation |
| 9. Voice | Existing transcription and spoken chat, record/stop, waveform, mic choice, local preview, volume/speed, transcription latency, foreground silence detection | Continuous hands-free mode, trained VAD, streaming, output routing, verified wake-word model and hardware latency |
| 10. Vision | Explicit camera/display selection, preview, downscaled snapshots, center crops, image import, dictated questions, optional single-frame local Ollama questions | Hardware testing, adaptive regions, native capture fallback, continuous voice plus vision and document workflows |
| 11. Security | Passive process and socket snapshots, native firewall/encryption check, SHA-256, persistent folder hash baseline, last comparison count, tool detection, bounded Python project Ruff checks and JSON export | Background monitoring, broader project scans, dependency/CVE correlation, signatures, opt-in threat feeds and agent-wide risk review |
| 12. AI Core | Provider catalogue, selection and loading, recommendations, RAM heuristic, Ollama VRAM and context inventory, dedicated vision selection and existing performance views | Routing across additional specialists and physical accelerator validation |
| 13. Safety | Native allowlist with per-operation confirmation, local checks, session blocks, emergency stop, OS keyring, no automatic visual dispatch | Unified enforcement for inherited tools, agent-wide redacted audits, undo, interruption recovery, configurable grants and elevated modes |
| 14. Performance | Lazy routes, bounded polling, cached OS metrics, reduced motion, tray, saved window bounds and macOS overlay | Idle measurements on target hardware, cross-monitor validation |
| 15. Packaging | Tauri macOS app and Windows NSIS CI, existing release matrix, Linux tests | Signing, notarization, end-to-end installation and physical device checks |

## Next priorities

1. Test fresh installation, migration and the Calculator approval, cancellation and observation sequence on each OS. Verify the visible target before allowing semantic clicks.
2. Run offline model, vision and speech acceptance on real hardware. Record model versions, latency, memory and thermal behavior. Keep unsupported features gated.
3. Extend the permission registry across existing agents and add recoverable workflows before authorizing additional input, file mutation or delegated execution.
4. Extend manual folder comparisons to opt-in monitoring and reports. Keep assessment evidence local.
