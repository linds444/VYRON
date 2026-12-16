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

Command or Control + Shift + F9 shows the main desktop window. Use Settings to choose F8 through F11 with those modifiers. A saved choice takes precedence over VYRON_SHOW_SHORTCUT. Control + Alt + Escape requests stop. Check registration on the target system because other apps may reserve these keys. The existing Mac overlay uses Command + Shift + Space.

## Acceptance checks for the new controls

* In Settings, import the same trusted history export twice. Check the second import adds zero chats and the selected conversation stays active. Check a shortcut conflict leaves the previous binding active.
* Open Voice with local faster-whisper. Enable End after silence and record a phrase. Three consecutive loud samples arm detection. A second of quiet ends the recording. The limit is 30 seconds and silence alone is discarded. This is a foreground heuristic. Test the microphone in the actual room.
* In Chat, open the camera dialog. A captured frame can be cropped before submission. Use Dictate question when local recognition is available. Inspect the transcript before submitting the image. Check that closing the dialog and emergency stop release the stream.
* In Live Operator, deny the first approval of the Calculator plan. Confirm no second dialog opens. Block a single action and verify it stays blocked after navigating away and back. Check that Stop returns the app to Observe.

## Local acceptance command

From the checkout root, with the diagnostics service or full server running, execute the following using the project Python environment.

```sh
python scripts/verify_phase_one.py
```

The command checks CPU and memory reporting, the process snapshot and a Ruff finding with source redaction. It contacts only 127.0.0.1 on port 8000 by default. Use --port for another local port. For an authenticated local server, supply VYRON_TEST_API_KEY through the environment. Output contains platform, check names, success or failure and elapsed milliseconds. A failed check gives a nonzero exit status.

With the full server, explicitly enable optional checks after installing the required local models. Replace the example tag with a locally installed vision model.

```sh
python scripts/verify_phase_one.py --voice --vision gemma3:4b
```

The voice check requires Kokoro and faster-whisper. It synthesizes a fixed phrase in memory and checks for three words in the transcript. The vision check submits the repository's existing Slack icon JPEG and checks for a nonempty response. Neither evaluates answer quality, microphone input, camera permission or speaker playback. Server health checks can initiate model loading. Run only with a trusted local configuration.

## Milestones 2–6 acceptance

1. Confirm the splash, About panel, menu, launcher and command-line headings show VYRON. Retain the legacy jarvis command and OpenJarvis storage for compatibility.
2. Resize Chat and the Command Center, switch appearance, enable reduced motion and use keyboard-only navigation. Check the system panel overlays narrow chats and closes cleanly.
3. Press Command K or Ctrl K. Search for Memory and press Enter. Repeat with a missing query, then open a model. Collapse the desktop sidebar and confirm the preference survives a reload.
4. Compare engine health with the server's /health endpoint. Model listing only indicates the selected ID is present in the provider inventory. Verify missing GPU data shows Unavailable. Open dashboard camera controls without starting a stream. Start capture explicitly, check Observing, then close controls and verify the device indicator turns off.
5. Search for text inside a conversation. Test Automatic, Model only and the configured streaming agent when available. The selector applies across chats for this session. Deep Research follows its own workflow. Start a long response, navigate away and use Generating to return to the originating chat. Stop it, retry a plain prompt and inspect the timeline on a tool-bearing turn.
