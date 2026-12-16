# VYRON architecture

## Baseline at 6643147c

The working desktop project is frontend/src-tauri (Tauri 2, Rust, tray, keyring, shortcuts, macOS overlay and managed Python/Ollama startup). The separate desktop directory holds two legacy artifacts. React 19, Router, Tailwind, Zustand and Vite in frontend provide the webview and browser application. Vite builds into the Python server or dist for desktop. npm and Cargo lock dependencies. The desktop workflow handles platform bundles and sidecars.

pyproject.toml and uv.lock define Python 3.11+ extras. The rust workspace supplies the maturin extension. jarvis serve starts FastAPI. server/routes, stream_bridge and session_store handle chat, streams and persistence. engine discovers local and optional remote providers. core registries connect agents, tools, memory and speech. Existing approval routes, security, sandbox and telemetry packages remain independent of UI routing. Reuse the store, command palette, chat renderer, authenticated API helpers, agents, scheduler, model picker, faster-whisper and Kokoro integrations.

Keep openjarvis imports, jarvis executable, data directories, deep links, keyring service and browser storage keys for compatibility. A new bundle ID may isolate webview storage. Back up and export history before migration. Do not copy secrets between profiles automatically.

## Baseline environment

Linux x86_64, three available CPUs and 9.7 GiB reported RAM. No access to the owner's Mac, macOS architecture or Windows runner. Node 24.22.3, Python 3.12 and Cargo 1.89. Original Vite returned HTML on loopback, 161 tests passed and build:tauri succeeded with chunk warnings. jarvis serve required a writable HOME and then stopped with no inference engine. Offline pytest started with two workers and showed failures before edits. See TESTING.md for results.

## Phase 1 extension points

The command center occupies the index route. Chat is at /chat. The existing store still owns selection, conversations, streaming and logs. The shared shell mounts navigation, global stop, approval bell and command palette. The original dashboard remains at /dashboard. Lazy routes isolate chat, agents, integrations, logs and charts from startup. The SVG core uses transform animation and static geometry.

The FastAPI router under /v1/center serves cached metrics, an on-demand host snapshot, isolated Ruff analysis and a single-frame local Ollama request. The diagnostics entry point mounts only this router. The main server retains its authentication middleware. No routine polls transmit screen or audio data.

The desktop extension uses typed TypeScript action IDs and a separate Rust allowlist in actions.rs. operator.rs serializes execution, prompts through the OS and owns a cancellation generation. There is no arbitrary argument field. macOS uses fixed AppleScript and System Events. Windows uses fixed PowerShell programs and UI Automation. The web app cannot dispatch through the HTTP service. Existing agents do not acquire these privileges. The session audit records action identifiers, per-request UUIDs and status, excluding native output.

Capture follows a user action. An epoch invalidates pending permission grants on stop or navigation. Snapshot creation downsizes locally and ends the stream. A separate action allows one frame to reach a local model. The Calculator observation workflow checks the native process separately from measuring changes in a small luminance sample. A change alone cannot establish which app is visible.

## Session and profile boundaries

The Tauri process starts in Observe mode. Rust checks mode and blocked action IDs before opening the approval dialog. A generation counter invalidates outstanding approvals when the mode or policy changes. The two-step Calculator request stops on denial or an unverified launch. Each step goes through admission independently. Fixed Calculator controls use macOS accessibility actions or Windows UI Automation. A returned button invocation does not verify the display value.

Desktop preferences live in desktop.json under the application configuration directory. Saved window placement is checked against available monitor bounds. The webview stores the last 50 operator events, a vision model preference and one folder hash manifest locally. Drafts stay in memory by conversation ID. A modal keeps chat mounted when requesting a snapshot. Voice endpoint detection uses a foreground amplitude threshold and a silence timer. There is no wake-word listener.

The models route reads Ollama tags and loaded models. It requests metadata only for a selected installed name. Missing telemetry is left unavailable. The vision route independently verifies local vision capability before submitting any image. Folder hashing uses Web Crypto in the webview. Project source review sends one file per request through the existing bounded Ruff endpoint.
