# VYRON

Local-first desktop assistant built on [Stanford OpenJarvis](https://github.com/open-jarvis/OpenJarvis). The original [project guide and attribution](UPSTREAM.md) and [Apache 2.0 license](LICENSE) are preserved.

See [Development](DEVELOPMENT.md) for installation, [Architecture](ARCHITECTURE.md) for compatibility, [Security](SECURITY.md) for permissions and [Testing](TESTING.md) for platform status. This branch is in development. Check the [feature matrix](ROADMAP.md) before relying on a capability.

## Quick start without a model

Install Python 3.12, uv, Node 24 and npm 11.19 or newer. From the repository root run the loopback diagnostics service in one terminal.

```sh
uv run --extra server --extra dev python -m openjarvis.server.command_center
```

In another terminal start the web app.

```sh
cd frontend
npm ci
npm run dev -- --host 127.0.0.1
```

Visit http://127.0.0.1:5173 for live metrics and on-demand security inspection. This mode has no chat engine. Stop diagnostics before starting the full server or desktop app. For the full build see [DEVELOPMENT.md](DEVELOPMENT.md). No paid account or Docker is required.

## Try the Phase 1 preview

* In **Settings**, check desktop shortcut availability and import an exported history file. Duplicate conversation IDs keep their existing contents.
* In **AI Core**, refresh the local Ollama inventory. Inspect a model to see its reported limits and select a vision-capable model independently from chat.
* In **Chat**, choose Camera or Screen and explicitly start capture. Stop on a snapshot, ask a question, and review the answer before inserting it in the draft. The image stays out of the chat transcript.
* In **Live Operator**, start in Observe mode. To test a controlled desktop change, switch to Assisted and use the two-step Calculator inspection. Approve each step separately. Stop revokes Assisted mode. A block on one action lasts until desktop restart.
* In **Cybersecurity**, select a small test folder and save a baseline. Change one file and choose the same folder again. Review the comparison before replacing the baseline. Python source review is a separate opt-in action.

The desktop builds are development packages. See [desktop downloads and testing results](TESTING.md#current-development-packages) for the exact code revisions and the checks that still require a Mac or Windows PC.
