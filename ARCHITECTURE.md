# VYRON architecture

## Baseline at 6643147c

The working desktop project is frontend/src-tauri (Tauri 2, Rust, tray, keyring, shortcuts, macOS overlay and managed Python/Ollama startup). The separate desktop directory holds two legacy artifacts. React 19, Router, Tailwind, Zustand and Vite in frontend provide the webview and browser application. Vite builds into the Python server or dist for desktop. npm and Cargo lock dependencies. The desktop workflow handles platform bundles and sidecars.

pyproject.toml and uv.lock define Python 3.11+ extras. The rust workspace supplies the maturin extension. jarvis serve starts FastAPI. server/routes, stream_bridge and session_store handle chat, streams and persistence. engine discovers local and optional remote providers. core registries connect agents, tools, memory and speech. Existing approval routes, security, sandbox and telemetry packages remain independent of UI routing. Reuse the store, command palette, chat renderer, authenticated API helpers, agents, scheduler, model picker, faster-whisper and Kokoro integrations.

Keep openjarvis imports, jarvis executable, data directories, deep links, keyring service and browser storage keys for compatibility. A new bundle ID may isolate webview storage. Back up and export history before migration. Do not copy secrets between profiles automatically.

## Baseline environment

Linux x86_64, three available CPUs and 9.7 GiB reported RAM. No access to the owner's Mac, macOS architecture or Windows runner. Node 24.22.3, Python 3.12 and Cargo 1.89. Original Vite returned HTML on loopback, 161 tests passed and build:tauri succeeded with chunk warnings. jarvis serve required a writable HOME and then stopped with no inference engine. Offline pytest started with two workers and showed failures before edits. See TESTING.md for results.
