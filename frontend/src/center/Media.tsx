import { sample, difference } from "./difference";
import { operation, run } from "./Operator";
import { isTauri } from "../lib/api";
import { useEffect, useRef, useState } from "react";
import { useLocation, Link } from "react-router";
import { apiFetch, getBase, fetchSpeechHealth } from "../lib/api";
import { useSpeech } from "../hooks/useSpeech";
import { useAppStore } from "../lib/store";
import { useTtsStore } from "../lib/tts";

export function localServer() {
  try {
    return ["127.0.0.1", "localhost", "[::1]"].includes(
      new URL(getBase() || location.origin).hostname,
    );
  } catch {
    return false;
  }
}
function useDevices(kind: MediaDeviceKind, active: boolean) {
  const [list, set] = useState<MediaDeviceInfo[]>([]);
  useEffect(() => {
    navigator.mediaDevices
      ?.enumerateDevices?.()
      .then((l) => set(l.filter((d) => d.kind === kind)))
      .catch(() => {});
  }, [active, kind]);
  return list;
}
export function Vision() {
  const screen = useLocation().search.includes("screen");
  const [device, choose] = useState("");
  const [active, show] = useState(false),
    [frame, snap] = useState(""),
    [answer, reply] = useState(""),
    [question, ask] = useState("Explain what you see."),
    [busy, wait] = useState(false);
  const [size, resize] = useState(1280);
  const stream = useRef<MediaStream | null>(null),
    video = useRef<HTMLVideoElement>(null),
    epoch = useRef(0),
    request = useRef<AbortController | null>(null);
  const model = useAppStore((s) => s.selectedModel);
  const [sharing, share] = useState(false);
  const { assisted, paused, pending } = operation();
  async function observeLaunch() {
    const token = epoch.current;
    try {
      const before = sample(video.current!);
      const result = await run("app.open.calculator");
      if (!result) {
        if (token === epoch.current) reply(operation.getState().status);
        return;
      }
      for (let i = 0; i < 4; i++) {
        await new Promise((resolve) => setTimeout(resolve, 350));
        if (token !== epoch.current) return;
        const change = difference(before, sample(video.current!));
        if (change > 0.015) {
          reply(
            "Calculator process verified. " +
              (change * 100).toFixed(1) +
              "% of sampled screen pixels changed. Confirm the window in the preview.",
          );
          return;
        }
      }
      reply(
        "Calculator process verified. No significant visual change detected in this capture.",
      );
    } catch {
      if (token === epoch.current)
        reply("Frame unavailable. Check screen sharing.");
    }
  }
  const cameras = useDevices("videoinput", active);
  function stop() {
    epoch.current++;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    show(false);
  }
  function clear() {
    stop();
    request.current?.abort();
    snap("");
    reply("");
    wait(false);
  }
  useEffect(() => {
    window.addEventListener("vyron-stop", clear);
    window.addEventListener("pagehide", clear);
    return () => {
      window.removeEventListener("vyron-stop", clear);
      window.removeEventListener("pagehide", clear);
      clear();
    };
  }, [screen]);
  async function start(display: boolean) {
    clear();
    const token = epoch.current;
    try {
      const media = display
        ? await navigator.mediaDevices.getDisplayMedia({
            video: { frameRate: { ideal: 5, max: 10 } },
            audio: false,
          })
        : await navigator.mediaDevices.getUserMedia({
            video: device ? { deviceId: { exact: device } } : true,
            audio: false,
          });
      if (token !== epoch.current) {
        media.getTracks().forEach((t) => t.stop());
        return;
      }
      stream.current = media;
      media.getVideoTracks()[0].onended = stop;
      video.current!.srcObject = media;
      share(display);
      show(true);
    } catch {
      reply(
        "Capture unavailable. Check device permission and webview support.",
      );
    }
  }
  function snapshot() {
    const v = video.current!;
    if (!v.videoWidth) return;
    const scale = Math.min(1, size / Math.max(v.videoWidth, v.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth * scale;
    canvas.height = v.videoHeight * scale;
    canvas.getContext("2d")!.drawImage(v, 0, 0, canvas.width, canvas.height);
    snap(canvas.toDataURL("image/jpeg", 0.82));
    stop();
  }
  async function analyze() {
    const controller = new AbortController();
    request.current = controller;
    wait(true);
    reply("");
    try {
      if (!localServer()) throw Error();
      const response = await apiFetch("/v1/center/vision", {
        method: "POST",
        redirect: "error",
        signal: controller.signal,
        headers: { "X-Vyron": "1", "Content-Type": "application/json" },
        body: JSON.stringify({ frame: frame.split(",")[1], model, question }),
      });
      const data = await response.json();
      if (!controller.signal.aborted)
        reply(response.ok ? data.answer : data.detail || "Unable to analyze");
    } catch {
      if (!controller.signal.aborted)
        reply("Use a loopback API and an installed Ollama vision model.");
    } finally {
      if (request.current === controller) wait(false);
    }
  }
  return (
    <>
      <h1>Vision</h1>
      <section>
        <h2>
          {active
            ? "● Capture active"
            : frame
              ? "Snapshot ready"
              : "Capture off"}
        </h2>
        <div className="controls">
          <select
            aria-label="Camera"
            disabled={active}
            value={device}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">Default camera</option>
            {cameras
              .filter((d) => d.deviceId)
              .map((d, i) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label || "Camera " + (i + 1)}
                </option>
              ))}
          </select>
          <select
            aria-label="Maximum snapshot resolution"
            value={size}
            onChange={(e) => resize(+e.target.value)}
          >
            {[720, 1280, 1920].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
          {!active ? (
            <>
              <button onClick={() => start(false)}>Start camera</button>
              <button onClick={() => start(true)}>
                Share screen or window
              </button>
            </>
          ) : (
            <>
              <button onClick={snapshot}>Take snapshot and stop</button>
              <button onClick={clear}>Stop capture</button>
            </>
          )}
        </div>
        {active && sharing && isTauri() && (
          <>
            <p>
              Share a display to observe Calculator opening. Requires Assisted
              mode in Live Operator and one native confirmation. No images are
              sent.
            </p>
            <button
              disabled={!assisted || paused || !!pending}
              onClick={observeLaunch}
            >
              Open Calculator and compare frames
            </button>
          </>
        )}
        <video hidden={!active} ref={video} muted autoPlay playsInline />
        {frame && (
          <>
            <img src={frame} alt="Selected snapshot" />
            <p>
              Send this one frame to local Ollama using{" "}
              {model || "a model selected via the command bar"}. The image stays
              out of history.
            </p>
            <textarea
              aria-label="Question"
              maxLength={2000}
              value={question}
              onChange={(e) => ask(e.target.value)}
            />
            <div className="controls">
              <button
                disabled={busy || !model || !question.trim()}
                onClick={analyze}
              >
                {busy ? "Analyzing…" : "Ask about snapshot"}
              </button>
              <button onClick={clear}>Discard</button>
            </div>
          </>
        )}
        <pre role="status">{answer}</pre>
      </section>
      <Link to="/chat">Return to chat ↗</Link>
    </>
  );
}
export function Voice() {
  const [mic, choose] = useState(""),
    [text, set] = useState(""),
    [elapsed, time] = useState(0);
  const [backend, recognizer] = useState("Unavailable");
  const speech = useSpeech(mic),
    devices = useDevices("audioinput", speech.isRecording);
  const [voices, list] = useState<SpeechSynthesisVoice[]>([]),
    [voice, pick] = useState(""),
    [speed, rate] = useState(1),
    [volume, level] = useState(1);
  const settings = useAppStore((s) => s.settings),
    update = useAppStore((s) => s.updateSettings);
  useEffect(() => {
    fetchSpeechHealth()
      .then((h) => recognizer(h.backend || "Unavailable"))
      .catch(() => {});
    const synth = window.speechSynthesis;
    function load() {
      list(synth?.getVoices().filter((v) => v.localService) || []);
    }
    load();
    synth?.addEventListener("voiceschanged", load);
    return () => {
      synth?.removeEventListener("voiceschanged", load);
      synth?.cancel();
    };
  }, []);
  async function toggle() {
    if (!speech.isRecording) {
      window.speechSynthesis?.cancel();
      useTtsStore.getState().stop();
      await speech.startRecording();
      return;
    }
    const t = performance.now();
    try {
      set(await speech.stopRecording());
      time(Math.round(performance.now() - t));
    } catch {
      /* hook reports error */
    }
  }
  function preview() {
    const u = new SpeechSynthesisUtterance(text || "VYRON voice preview.");
    u.voice = voices.find((v) => v.voiceURI === voice) || voices[0];
    u.rate = speed;
    u.volume = volume;
    speechSynthesis.cancel();
    speechSynthesis.speak(u);
  }
  return (
    <>
      <h1>Voice</h1>
      <section>
        <h2>Microphone · {speech.state}</h2>
        {speech.isRecording && speech.stream && <Wave stream={speech.stream} />}
        <p>
          Recognition · {backend} {elapsed > 0 && " · " + elapsed + " ms"}
        </p>
        <div className="controls">
          <select
            aria-label="Microphone"
            disabled={speech.isRecording}
            value={mic}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">Default microphone</option>
            {devices
              .filter((d) => d.deviceId)
              .map((d, i) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label || "Mic " + (i + 1)}
                </option>
              ))}
          </select>
          <button
            disabled={
              !speech.available ||
              speech.isTranscribing ||
              backend !== "faster-whisper" ||
              !localServer()
            }
            onClick={toggle}
          >
            {speech.isRecording ? "Stop and transcribe" : "Record"}
          </button>
          <label>
            <input
              type="checkbox"
              checked={settings.speechEnabled}
              onChange={(e) => update({ speechEnabled: e.target.checked })}
            />{" "}
            Show chat microphone
          </label>
        </div>
        <p>
          {speech.error ||
            "Recording here requires local faster-whisper. Wake word and background listening are unavailable."}
        </p>
        <textarea
          aria-label="Transcript"
          value={text}
          onChange={(e) => set(e.target.value)}
        />
      </section>
      <section>
        <h2>Local voice preview</h2>
        <div className="controls">
          <select
            aria-label="Voice"
            value={voice}
            onChange={(e) => pick(e.target.value)}
          >
            {!voices.length && <option>No installed voice</option>}
            {voices.map((v) => (
              <option key={v.voiceURI} value={v.voiceURI}>
                {v.name}
              </option>
            ))}
          </select>
          <label>
            Speed {speed}×{" "}
            <input
              type="range"
              min=".5"
              max="2"
              step=".1"
              value={speed}
              onChange={(e) => rate(+e.target.value)}
            />
          </label>
          <label>
            Volume{" "}
            <input
              type="range"
              min="0"
              max="1"
              step=".1"
              value={volume}
              onChange={(e) => level(+e.target.value)}
            />
          </label>
          <button
            disabled={!voices.length || speech.isRecording}
            onClick={preview}
          >
            Speak text
          </button>
          <button onClick={() => window.speechSynthesis?.cancel()}>
            Stop speaking
          </button>
        </div>
        <p>Chat uses the configured speech service.</p>
        <Link to="/settings">Configure chat speech ↗</Link>
      </section>
    </>
  );
}

function Wave({ stream }: { stream: MediaStream }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!window.AudioContext) return;
    const audio = new AudioContext(),
      analyzer = audio.createAnalyser();
    audio.createMediaStreamSource(stream).connect(analyzer);
    const samples = new Uint8Array(analyzer.fftSize);
    const ctx = canvas.current!.getContext("2d")!;
    const handle = setInterval(() => {
      analyzer.getByteTimeDomainData(samples);
      ctx.clearRect(0, 0, 640, 75);
      ctx.beginPath();
      samples.forEach((v, i) =>
        ctx.lineTo((i * 640) / samples.length, (v * 75) / 256),
      );
      ctx.strokeStyle = "#40ded6";
      ctx.stroke();
    }, 65);
    return () => {
      clearInterval(handle);
      void audio.close();
    };
  }, [stream]);
  return (
    <canvas
      ref={canvas}
      width={640}
      height={75}
      style={{ maxWidth: "100%" }}
      aria-label="Live microphone waveform"
    />
  );
}
