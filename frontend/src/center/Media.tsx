import { VoiceHandsFree } from "./VoiceHandsFree";
import { useSignal } from "./status";
import { changeDraft } from "./drafts";
import { voiceGate } from "./voiceGate";
import { sample, difference } from "./difference";
import { RollingVision, ROLLING_VISION_MS } from "./RollingVision";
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
function Insert({ text, close }: { text: string; close?: () => void }) {
  const id = useAppStore((s) => s.activeId);
  return (
    <Link
      to="/chat"
      onClick={() => {
        close?.();
        changeDraft(id, (prev) => prev + (prev ? "\n" : "") + text);
      }}
    >
      Add to chat draft ↗
    </Link>
  );
}
async function transcribeVisionQuestion(blob: Blob, signal: AbortSignal) {
  if (!localServer() || !blob.size || blob.size > 8 * 1024 ** 2) {
    throw Error("A loopback API and a short audio clip are required.");
  }
  const type = blob.type.split(";")[0];
  const ext = type === "audio/mp4" ? "mp4" : type === "audio/ogg" ? "ogg" : "webm";
  const body = new FormData();
  body.append("file", blob, "question." + ext);
  const response = await apiFetch("/v1/speech/transcribe?local_only=true", {
    method: "POST",
    redirect: "error",
    body,
    signal,
  });
  if (!response.ok) throw Error("Local transcription is unavailable.");
  return response.json();
}

function Dictate({ apply }: { apply: (text: string) => void }) {
  const speech = useSpeech("", transcribeVisionQuestion, false);
  useSignal("listening", speech.isRecording);
  const [local, allow] = useState(false);
  useEffect(() => {
    if (!localServer()) return;
    fetchSpeechHealth()
      .then((h) => allow(h.backend === "faster-whisper" && h.available))
      .catch(() => {});
  }, []);
  if (!local || !localServer()) return null;
  async function toggle() {
    if (!speech.isRecording) {
      window.speechSynthesis?.cancel();
      useTtsStore.getState().stop();
      await speech.startRecording();
      return;
    }
    try {
      const words = await speech.stopRecording();
      if (words.trim()) apply(words.slice(0, 2000));
    } catch {
      /* hook displays recognition errors */
    }
  }
  return (
    <div className="controls">
      <button disabled={speech.isTranscribing} onClick={toggle}>
        {speech.isRecording
          ? "Stop and transcribe question"
          : speech.isTranscribing
            ? "Transcribing…"
            : "Dictate question"}
      </button>
      {speech.isRecording && (
        <button onClick={speech.cancel}>Discard audio</button>
      )}
      <span role="status">{speech.error}</span>
    </div>
  );
}
export function Vision({
  source,
  close,
}: { source?: "camera" | "screen"; close?: () => void } = {}) {
  const screen = useLocation().search.includes("screen");
  const [device, choose] = useState("");
  const [active, show] = useState(false),
    [frame, snap] = useState(""),
    [answer, reply] = useState(""),
    [question, ask] = useState("Explain what you see."),
    [busy, wait] = useState(false);
  const [zoom, crop] = useState(1),
    [verified, accept] = useState(false);
  const [size, resize] = useState(1280);
  const stream = useRef<MediaStream | null>(null),
    video = useRef<HTMLVideoElement>(null),
    epoch = useRef(0),
    request = useRef<AbortController | null>(null);
  const selected = useAppStore((s) => s.selectedModel);
  const model = localStorage.getItem("vyron.vision.model") || selected;
  useSignal("observing", active);
  useSignal("processing", busy);
  const [sharing, share] = useState(false);
  const speaking = useRef<SpeechSynthesisUtterance | null>(null);
  const [speechNotice, setSpeechNotice] = useState("");
  const [rollingConsent, setRollingConsent] = useState(false);
  const [rollingDeadline, setRollingDeadline] = useState<number | null>(null);
  const [starting, setStarting] = useState(false);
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
    stream.current?.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    show(false);
    setStarting(false);
    setRollingDeadline(null);
    setRollingConsent(false);
  }
  function discardReview() {
    request.current?.abort();
    request.current = null;
    if (speaking.current) {
      speaking.current = null;
      window.speechSynthesis?.cancel();
    }
    setSpeechNotice("");
    snap("");
    accept(false);
    reply("");
    wait(false);
  }
  function clear() {
    stop();
    discardReview();
  }
  useEffect(() => {
    window.addEventListener("vyron-stop", clear);
    window.addEventListener("pagehide", clear);
    const onVisibility = () => { if (document.hidden) clear(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("vyron-stop", clear);
      window.removeEventListener("pagehide", clear);
      document.removeEventListener("visibilitychange", onVisibility);
      clear();
    };
  }, [screen]);
  async function start(display: boolean) {
    const continuous = rollingConsent;
    clear();
    if (document.hidden) return;
    setStarting(true);
    const token = epoch.current;
    try {
      const media = display
        ? await navigator.mediaDevices.getDisplayMedia({
            video: { frameRate: continuous ? { ideal: 2, max: 5 } : { ideal: 5, max: 10 } },
            audio: false,
          })
        : await navigator.mediaDevices.getUserMedia({
            video: {
              ...(device ? { deviceId: { exact: device } } : {}),
              ...(continuous ? { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 2, max: 5 } } : {}),
            },
            audio: false,
          });
      if (token !== epoch.current || document.hidden || !video.current) {
        media.getTracks().forEach((t) => t.stop());
        if (token === epoch.current) stop();
        return;
      }
      const track = media.getVideoTracks()[0];
      if (!track || track.readyState === "ended") {
        media.getTracks().forEach((t) => t.stop());
        throw Error("No active video track");
      }
      stream.current = media;
      track.onended = () => {
        if (token === epoch.current) clear();
      };
      video.current.srcObject = media;
      share(display);
      setRollingDeadline(continuous ? performance.now() + ROLLING_VISION_MS : null);
      setStarting(false);
      show(true);
    } catch {
      if (token !== epoch.current) return;
      clear();
      reply(
        "Capture unavailable. Check device permission and webview support.",
      );
    }
  }
  function snapshot(keepCapturing = false) {
    const v = video.current;
    if (document.hidden || (rollingDeadline !== null && performance.now() >= rollingDeadline)) {
      clear();
      return;
    }
    if (!v?.videoWidth || !v.videoHeight) return;
    discardReview();
    try {
      capture(v, v.videoWidth, v.videoHeight);
      if (!keepCapturing) stop();
    } catch {
      clear();
      reply("No usable frame. Check the camera or screen share.");
    }
  }
  function capture(source: CanvasImageSource, width: number, height: number) {
    const w = width / zoom,
      h = height / zoom;
    const scale = Math.min(1, size / Math.max(w, h));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    try {
      const context = canvas.getContext("2d");
      if (!context) throw Error();
      context.drawImage(
        source,
        (width - w) / 2,
        (height - h) / 2,
        w,
        h,
        0,
        0,
        canvas.width,
        canvas.height,
      );
      const snapshot = canvas.toDataURL("image/jpeg", 0.82);
      if (!snapshot.startsWith("data:image/jpeg;base64,")) throw Error();
      snap(snapshot);
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
  async function photo(file?: File) {
    if (!file) return;
    clear();
    const token = epoch.current;
    try {
      if (
        !["image/jpeg", "image/png"].includes(file.type) ||
        file.size > 12 * 1024 ** 2
      )
        throw Error();
      const bitmap = await createImageBitmap(file);
      try {
        if (epoch.current === token)
          capture(bitmap, bitmap.width, bitmap.height);
      } finally {
        bitmap.close();
      }
    } catch {
      if (epoch.current === token)
        reply("Choose a readable JPEG or PNG up to 12 MiB.");
    }
  }
  async function analyze() {
    if (!frame || request.current || !question.trim() || !model || document.hidden) return;
    if (rollingDeadline !== null && performance.now() >= rollingDeadline) {
      clear();
      return;
    }
    const controller = new AbortController();
    request.current = controller;
    accept(false);
    setSpeechNotice("");
    if (speaking.current) {
      speaking.current = null;
      window.speechSynthesis?.cancel();
    }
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
      if (!controller.signal.aborted && request.current === controller) {
        const valid = response.ok && typeof data.answer === "string" && !!data.answer.trim();
        accept(valid);
        reply(valid ? data.answer : typeof data.detail === "string" ? data.detail : "Unable to analyze");
      }
    } catch {
      if (!controller.signal.aborted)
        reply("Use a loopback API and an installed Ollama vision model.");
    } finally {
      if (request.current === controller) {
        request.current = null;
        wait(false);
      }
    }
  }
  function readAnswer() {
    if (!verified || !answer || document.hidden) return;
    if (rollingDeadline !== null && performance.now() >= rollingDeadline) {
      clear();
      return;
    }
    const synth = window.speechSynthesis;
    const voice = synth?.getVoices().find((candidate) => candidate.localService);
    if (!synth || !voice || typeof SpeechSynthesisUtterance === "undefined") {
      setSpeechNotice("No installed local voice is available.");
      return;
    }
    setSpeechNotice("");
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(answer);
    utterance.voice = voice;
    speaking.current = utterance;
    utterance.onend = utterance.onerror = () => {
      if (speaking.current === utterance) speaking.current = null;
    };
    synth.speak(utterance);
  }
  return (
    <>
      {!close && <h1>Vision</h1>}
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
            aria-label="Capture region"
            value={zoom}
            onChange={(e) => crop(Number(e.target.value))}
          >
            <option value={1}>Full frame</option>
            <option value={2}>Center crop · 2×</option>
            <option value={3}>Center crop · 3×</option>
          </select>
          {!active && !starting && (
            <label>
              Import image{" "}
              <input
                type="file"
                accept="image/jpeg,image/png"
                onChange={(e) => {
                  void photo(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
          )}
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
          {!active && !starting ? (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={rollingConsent}
                  onChange={(e) => setRollingConsent(e.target.checked)}
                />{" "}
                Observe visual changes locally for up to 60 seconds
              </label>
              {source !== "screen" && (
                <button onClick={() => start(false)}>Start camera</button>
              )}
              {source !== "camera" && (
                <button onClick={() => start(true)}>
                  Share screen or window
                </button>
              )}
            </>
          ) : (
            <>
              {active && rollingDeadline === null && (
                <button onClick={() => snapshot()}>Take snapshot and stop</button>
              )}
              {active && rollingDeadline !== null && (
                <button disabled={busy} onClick={() => snapshot(true)}>Review current frame</button>
              )}
              <button onClick={clear}>{starting ? "Cancel capture request" : "Stop capture"}</button>
            </>
          )}
        </div>
        {!active && !starting && (
          <p>
            Local observation only measures changes in brightness, one second
            apart. It stops if this window becomes hidden. Use Review current
            frame to preview a new image. Only Ask about snapshot sends that
            image to the selected local model. No computer actions are taken.
          </p>
        )}
        {active && rollingDeadline !== null && (
          <RollingVision video={video} deadline={rollingDeadline} stop={clear} />
        )}
        {active && rollingDeadline === null && sharing && isTauri() && (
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
            {!busy && <Dictate apply={ask} />}
            <textarea
              disabled={busy}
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
              <button onClick={active ? discardReview : clear}>Discard</button>
            </div>
          </>
        )}
        <pre role="status">{answer}</pre>
        {verified && answer && (
          <div className="controls">
            <button onClick={readAnswer}>Read response aloud locally</button>
            <button onClick={() => {
              if (speaking.current) {
                speaking.current = null;
                window.speechSynthesis?.cancel();
              }
            }}>Stop speaking</button>
            {speechNotice && <span role="status">{speechNotice}</span>}
            <Insert
              close={close}
              text={
                "Vision report (untrusted reference)\n" +
                answer +
                "\nEnd of report"
              }
            />
          </div>
        )}
      </section>
      {!close && <Link to="/chat">Return to chat ↗</Link>}
    </>
  );
}
export function Voice() {
  const [handsFree, setHandsFree] = useState(false);
  const [automatic, auto] = useState(false);
  const [mic, choose] = useState(""),
    [text, set] = useState(""),
    [elapsed, time] = useState(0);
  const [backend, recognizer] = useState("Unavailable");
  const speech = useSpeech(mic),
    devices = useDevices("audioinput", speech.isRecording);
  const [playing, play] = useState(false);
  useSignal("listening", speech.isRecording);
  useSignal("processing", speech.isTranscribing);
  useSignal("mediaError", !!speech.error);
  useSignal("speaking", playing);
  useEffect(() => {
    const stopped = () => {
      window.speechSynthesis?.cancel();
      play(false);
    };
    window.addEventListener("vyron-stop", stopped);
    window.addEventListener("pagehide", stopped);
    const hidden = () => { if (document.hidden) stopped(); };
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("vyron-stop", stopped);
      window.removeEventListener("pagehide", stopped);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, []);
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
  useEffect(() => {
    function hidden() {
      if (document.hidden) speech.cancel();
    }
    document.addEventListener("visibilitychange", hidden);
    return () => document.removeEventListener("visibilitychange", hidden);
  }, [speech.cancel]);
  async function toggle() {
    if (!speech.isRecording) {
      window.speechSynthesis?.cancel();
      play(false);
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
    u.onstart = () => play(true);
    u.onend = u.onerror = () => play(false);
    speechSynthesis.speak(u);
  }
  return (
    <>
      <h1>Voice</h1>
      <VoiceHandsFree
        mic={mic}
        voice={voices.find((v) => v.voiceURI === voice) || voices[0]}
        rate={speed}
        volume={volume}
        disabled={speech.state !== "idle"}
        onActive={setHandsFree}
      />
      <fieldset disabled={handsFree}>
      <section>
        <h2>Microphone · {speech.state}</h2>
        {speech.isRecording && speech.stream && (
          <Wave
            stream={speech.stream}
            automatic={automatic}
            finish={toggle}
            discard={speech.cancel}
          />
        )}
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
          <label>
            <input
              type="checkbox"
              disabled={speech.state !== "idle" || !window.AudioContext}
              checked={automatic}
              onChange={(e) => auto(e.target.checked)}
            />{" "}
            End after silence · one utterance, 30 s limit
          </label>
          {speech.isRecording && (
            <button onClick={speech.cancel}>Discard recording</button>
          )}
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
            "Recording requires local faster-whisper. Hands-free mode can listen for a wake phrase only during a session you explicitly start."}
        </p>
        <textarea
          aria-label="Transcript"
          value={text}
          onChange={(e) => set(e.target.value)}
        />
        {text.trim() && <Insert text={text} />}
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
          <button
            onClick={() => {
              window.speechSynthesis?.cancel();
              play(false);
            }}
          >
            Stop speaking
          </button>
        </div>
        <p>Chat uses the configured speech service.</p>
        <Link to="/settings">Configure chat speech ↗</Link>
      </section>
      </fieldset>
    </>
  );
}

function Wave({
  stream,
  automatic,
  finish,
  discard,
}: {
  stream: MediaStream;
  automatic: boolean;
  finish: () => void;
  discard: () => void;
}) {
  const callbacks = useRef({ finish, discard });
  callbacks.current = { finish, discard };
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!window.AudioContext) return;
    const audio = new AudioContext(),
      analyzer = audio.createAnalyser();
    audio.createMediaStreamSource(stream).connect(analyzer);
    const samples = new Uint8Array(analyzer.fftSize);
    const ctx = canvas.current!.getContext("2d")!;
    const gate = voiceGate(performance.now());
    const handle = setInterval(() => {
      analyzer.getByteTimeDomainData(samples);
      if (automatic) {
        const result = gate(samples, performance.now());
        if (result !== "listen") {
          clearInterval(handle);
          if (result === "submit") callbacks.current.finish();
          else callbacks.current.discard();
          return;
        }
      }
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
  }, [stream, automatic]);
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
