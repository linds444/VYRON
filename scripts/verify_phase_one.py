"""Exercise VYRON on loopback using only fixed, nonpersonal test data."""

from __future__ import annotations

import argparse
import base64
import io
import json
import os
import platform
import time
import wave
from pathlib import Path

import httpx


def verify(client: httpx.Client, *, voice=False, vision=None):
    """Return only timings, architecture and outcomes, never provider replies."""
    results = {}

    def check(name, probe):
        start = time.perf_counter()
        try:
            status = "passed" if probe() else "unexpected response"
        except httpx.HTTPStatusError as exc:
            status = f"HTTP {exc.response.status_code}"
        except (
            httpx.RequestError,
            OSError,
            ValueError,
            KeyError,
            TypeError,
            AttributeError,
            wave.Error,
            EOFError,
        ) as exc:
            status = type(exc).__name__
        results[name] = {
            "status": status,
            "ms": round((time.perf_counter() - start) * 1000, 2),
        }

    def get(path):
        return client.get(path).raise_for_status().json()

    def metrics():
        data = get("/v1/center/metrics")
        return 0 <= data["cpu"] <= 100 and data["ram"] > 0

    def source():
        response = client.post(
            "/v1/center/source",
            headers={"Content-Type": "text/plain"},
            content='password = "vyron-test-only"',
        ).raise_for_status()
        return "vyron-test-only" not in response.text and any(
            item["rule"] == "S105" for item in response.json()["findings"]
        )

    def round_trip():
        tts = get("/v1/speech/tts/health")
        stt = get("/v1/speech/health")
        if not (
            tts.get("available")
            and tts.get("backend") == "kokoro"
            and stt.get("available")
            and stt.get("backend") == "faster-whisper"
        ):
            return False
        response = client.post(
            "/v1/speech/synthesize",
            json={"text": "The blue bicycle is next to the window."},
        ).raise_for_status()
        with wave.open(io.BytesIO(response.content)) as wav:
            if wav.getnframes() == 0 or not wav.readframes(1):
                return False
        transcript = (
            client.post(
                "/v1/speech/transcribe",
                files={"file": ("sample.wav", response.content, "audio/wav")},
            )
            .raise_for_status()
            .json()["text"]
            .lower()
        )
        return all(word in transcript for word in ("blue", "bicycle", "window"))

    def describe():
        fixture = (
            Path(__file__).resolve().parents[1] / "assets/openjarvis-slack-icon.jpg"
        )
        result = (
            client.post(
                "/v1/center/vision",
                json={
                    "model": vision,
                    "frame": base64.b64encode(fixture.read_bytes()).decode("ascii"),
                    "question": "Describe this icon in one sentence.",
                },
            )
            .raise_for_status()
            .json()
        )
        return isinstance(result["answer"], str) and bool(result["answer"].strip())

    check("metrics", metrics)
    check("host_snapshot", lambda: bool(get("/v1/center/inspection")["processes"]))
    check("ruff_redaction", source)
    if voice:
        check("speech_round_trip", round_trip)
    if vision:
        check("vision_response", describe)
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8000)
    parser.add_argument("--voice", action="store_true", help="Kokoro to faster-whisper")
    parser.add_argument("--vision", metavar="LOCAL_OLLAMA_MODEL")
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("Invalid port")
    headers = {"X-Vyron": "1"}
    if key := os.environ.get("VYRON_TEST_API_KEY"):
        headers["Authorization"] = f"Bearer {key}"
    with httpx.Client(
        base_url=f"http://127.0.0.1:{args.port}",
        headers=headers,
        trust_env=False,
        follow_redirects=False,
        timeout=120,
    ) as client:
        results = verify(client, voice=args.voice, vision=args.vision)
    print(
        json.dumps(
            {
                "os": platform.system(),
                "architecture": platform.machine(),
                "checks": results,
            },
            indent=2,
        )
    )
    return int(any(item["status"] != "passed" for item in results.values()))


if __name__ == "__main__":
    raise SystemExit(main())
