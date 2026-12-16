import io
import wave

import httpx
from scripts.verify_phase_one import verify


def test_media_probes_with_fixtures():
    def respond(request):
        path = request.url.path
        if path == "/v1/speech/tts/health":
            return httpx.Response(200, json={"available": True, "backend": "kokoro"})
        if path == "/v1/speech/health":
            return httpx.Response(
                200, json={"available": True, "backend": "faster-whisper"}
            )
        if path == "/v1/speech/synthesize":
            audio = io.BytesIO()
            with wave.open(audio, "wb") as wav:
                wav.setparams((1, 2, 16000, 0, "NONE", ""))
                wav.writeframes(bytes(400))
            return httpx.Response(200, content=audio.getvalue())
        if path == "/v1/speech/transcribe":
            assert b"RIFF" in request.content
            return httpx.Response(
                200, json={"text": "The blue bicycle is next to the window."}
            )
        if path == "/v1/center/vision":
            assert b"/9j/" in request.content
            return httpx.Response(200, json={"answer": "fixture answer"})
        return httpx.Response(503)

    with httpx.Client(
        base_url="http://127.0.0.1", transport=httpx.MockTransport(respond)
    ) as client:
        result = verify(client, voice=True, vision="test")
    assert result["metrics"]["status"] == "HTTP 503"
    assert result["vision_response"]["status"] == "passed"
    assert result["speech_round_trip"]["status"] == "passed"
    assert "fixture answer" not in str(result)


def test_no_speech_sent_to_other_backends():
    def respond(request):
        assert request.method == "GET" or request.url.path == "/v1/center/source"
        return httpx.Response(200, json={"available": True, "backend": "cloud"})

    with httpx.Client(
        base_url="http://127.0.0.1", transport=httpx.MockTransport(respond)
    ) as client:
        result = verify(client, voice=True)
    assert result["speech_round_trip"]["status"] == "unexpected response"
    assert "vision_response" not in result
