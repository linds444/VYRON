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
