# Development and packaging

Use the vyron/phase-1 branch. Keep existing user configuration backed up. Python imports and the jarvis CLI retain their original names. See [UPSTREAM.md](UPSTREAM.md) for framework commands.

## Full local server

Use Python 3.12, uv, current stable Rust with Cargo, Node 24 and npm 11.19+. On macOS install Xcode command line tools. Windows needs MSVC Build Tools with the C++ workload, Windows SDK and WebView2. Use a native shell. Commands below run from the repository root.

```sh
uv sync --locked --extra dev --extra desktop --group desktop-native
uv run --no-sync maturin develop --manifest-path rust/crates/openjarvis-python/Cargo.toml
uv run --no-sync jarvis init
```

Choose local Ollama. Start Ollama, install a model that fits your hardware and check the list before launching the full server. The command below uses an example model. Model downloads require network and disk space.

```sh
ollama pull qwen3:0.6b
ollama list
uv run --no-sync jarvis serve --host 127.0.0.1 --port 8000 --engine ollama --model qwen3:0.6b
```

Use the frontend commands in [README.md](README.md). Select a model with Ctrl or Command + K. For vision, select an installed local vision-capable Ollama tag, e.g. gemma3:4b. A text-only model will not handle snapshots. Never point the development proxy at a remote service when using local diagnostics.

## Voice

The desktop extra includes faster-whisper. For local Kokoro playback install espeak-ng and add --extra voice to the uv sync command. These optional models may download weights on first use. Merge the following into ~/.openjarvis/config.toml without duplicating an existing section.

```toml
[speech]
backend = "faster-whisper"
model = "base"
device = "cpu"
compute_type = "int8"
tts_backend = "kokoro"
voice_id = "bm_george"
```

Restart the full server. Enable speech in Settings. Use Voice for microphone selection, one recording at a time and local system voice previews. Chat uses its own microphone and configured server playback. The preview controls do not change the Kokoro voice.

## Tauri 2

Stop diagnostics. From frontend run npm ci and npm run tauri -- dev. Set OPENJARVIS_ROOT to the checkout if discovery needs help. The app can manage backend startup after onboarding. Without a checkout the first-run clone targets vyron/phase-1. Set VYRON_BACKEND_REF at compile time to a matching branch or tag before distributing a release.

```sh
npm run build:tauri
npm run tauri -- build --bundles app
npm run tauri -- build --bundles dmg
```

Run the last two commands on macOS. On Windows use npm run tauri -- build --bundles nsis or substitute msi. Find outputs under frontend/src-tauri/target/release/bundle. Local test builds assume Ollama is installed. The release workflow stages platform sidecars. Test packaging is separate from publishing. Supply VYRON signing credentials, replace the upstream public update key and verify the feed before enabling VITE_VYRON_UPDATES=true. The optional first-run analytics invitation uses VITE_ANALYTICS_INVITATION=true.

Command or Control + Shift + F9 shows the main desktop window. Set VYRON_SHOW_SHORTCUT in the launching environment to change it. Control + Alt + Escape requests stop. Check registration on the target system because other apps may reserve these keys. The existing Mac overlay uses Command + Shift + Space.
