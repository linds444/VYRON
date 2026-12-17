import { useEffect, useRef, useState } from "react";
import { useSpeech } from "../hooks/useSpeech";
import { authHeaders, getBase } from "../lib/api";
import { useTtsStore } from "../lib/tts";
import { voiceGate } from "./voiceGate";

type Phase = "off" | "starting" | "armed" | "listening" | "thinking" | "speaking";
type Message = { role: "user" | "assistant"; content: string };
const REQUEST_MS = 45_000;
const START_MS = 15_000;
const SPEAK_MS = 25_000;
const MAX_SESSION_MS = 10 * 60_000;
const MAX_TURNS = 12;
const MAX_WAKE_CHECKS = 40;
const DEFAULT_WAKE_WORDS = "Hey VYRON";

// Deliberately match whole leading words only. Do not interpret mentions in
// the middle of a conversation or prefixes of longer words as consent.
export function wakeCommand(transcript: string, phrase: string): string | null {
  const words = phrase.trim().split(/\s+/u);
  if (!/^[a-z0-9]+(?:\s+[a-z0-9]+){0,4}$/iu.test(phrase.trim())) return null;
  const prefix = new RegExp(
    "^\\s*" + words.join("[\\s,]+") + "(?=$|[\\s,.!?;:])",
    "iu",
  );
  const match = prefix.exec(transcript);
  return match ? transcript.slice(match[0].length).replace(/^[\s,.!?;:]+/u, "") : null;
}

export function voiceApiBase(configured: string, page: string) {
  const url = new URL(configured || "/", page);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
    url.username || url.password || url.hash || url.search
  ) throw Error("Hands-free voice needs a loopback VYRON service.");
  return url.href.replace(/\/+$/, "");
}

async function request(base: string, path: string, init: RequestInit, stopped: AbortSignal) {
  const response = await fetch(base + path, {
    ...init,
    signal: stopped,
    headers: authHeaders((init.headers || {}) as Record<string, string>),
    redirect: "error",
    credentials: "omit",
    cache: "no-store",
  });
  if (!response.ok) throw Error("Local speech or approved on-device chat is unavailable.");
  return response.json();
}

function waitForUtterance(audio: AudioContext, stream: MediaStream, signal: AbortSignal) {
  const analyzer = audio.createAnalyser();
  const source = audio.createMediaStreamSource(stream);
  source.connect(analyzer);
  const samples = new Uint8Array(analyzer.fftSize);
  const gate = voiceGate(performance.now());
  const tracks = stream.getAudioTracks();
  return new Promise<boolean>((resolve, reject) => {
    function cleanup() {
      clearInterval(timer);
      source.disconnect();
      analyzer.disconnect();
      signal.removeEventListener("abort", stopped);
      tracks.forEach((track) => track.removeEventListener("ended", stopped));
    }
    function stopped() {
      cleanup();
      reject(Error("Microphone disconnected or session ended."));
    }
    const timer = setInterval(() => {
      if (!tracks.some((track) => track.readyState === "live")) return stopped();
      analyzer.getByteTimeDomainData(samples);
      const result = gate(samples, performance.now());
      if (result !== "listen") {
        cleanup();
        resolve(result === "submit");
      }
    }, 65);
    signal.addEventListener("abort", stopped, { once: true });
    tracks.forEach((track) => track.addEventListener("ended", stopped, { once: true }));
    if (signal.aborted) stopped();
  });
}

type Runtime = {
  stop: AbortController;
  audio: AudioContext;
  timer: ReturnType<typeof setTimeout>;
  skip?: () => void;
  unfocused: boolean;
  expiresAt: number;
  removePermissionWatch?: () => void;
};

export function VoiceHandsFree({
  mic, voice, rate, volume, disabled, onActive,
}: {
  mic: string;
  voice?: SpeechSynthesisVoice;
  rate: number;
  volume: number;
  disabled: boolean;
  onActive: (active: boolean) => void;
}) {
  const [phase, setPhase] = useState<Phase>("off");
  const [status, setStatus] = useState("");
  const [wakeEnabled, setWakeEnabled] = useState(false);
  const [wakeWords, setWakeWords] = useState(DEFAULT_WAKE_WORDS);
  const [unfocused, setUnfocused] = useState(false);
  const validWakeWords = wakeWords.length <= 32 && wakeCommand(wakeWords, wakeWords) === "";
  const run = useRef<Runtime | null>(null);
  const endpoint = useRef("");
  const { startRecording, stopRecording, cancel } = useSpeech(mic, transcribe, false);

  async function transcribe(blob: Blob, signal: AbortSignal) {
    if (!endpoint.current || !blob.size || blob.size > 8 * 1024 * 1024) {
      throw Error("No usable utterance was recorded.");
    }
    const type = blob.type.split(";")[0];
    const filename = type === "audio/mp4" ? "utterance.mp4" :
      type === "audio/ogg" ? "utterance.ogg" : "utterance.webm";
    const body = new FormData();
    body.append("file", blob, filename);
    return request(endpoint.current, "/v1/speech/transcribe?local_only=true", { method: "POST", body }, signal);
  }

  useEffect(() => {
    const stopped = () => stop("Voice session stopped.");
    const visibility = () => { if (document.hidden) stopped(); };
    const blur = () => { if (!run.current?.unfocused) stopped(); };
    const interrupt = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || !run.current?.skip) return;
      event.preventDefault();
      run.current.skip();
    };
    window.addEventListener("blur", blur);
    window.addEventListener("keydown", interrupt);
    window.addEventListener("pagehide", stopped);
    window.addEventListener("vyron-stop", stopped);
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.removeEventListener("blur", blur);
      window.removeEventListener("keydown", interrupt);
      window.removeEventListener("pagehide", stopped);
      window.removeEventListener("vyron-stop", stopped);
      document.removeEventListener("visibilitychange", visibility);
      stop("");
    };
    // Run and cancel use stable refs; lifecycle is independent of panel state.
  }, [cancel]);

  function stop(message: string) {
    const current = run.current;
    if (!current) return;
    run.current = null;
    endpoint.current = "";
    clearTimeout(current.timer);
    current.stop.abort();
    current.removePermissionWatch?.();
    current.skip?.();
    cancel();
    window.speechSynthesis?.cancel();
    void current.audio.close().catch(() => {});
    setPhase("off");
    setUnfocused(false);
    setStatus(message);
    onActive(false);
  }

  function stillCurrent(current: Runtime): boolean {
    if (run.current !== current) return false;
    if (Date.now() >= current.expiresAt) {
      stop("Session limit reached.");
      return false;
    }
    if (document.hidden) {
      stop("Voice session stopped.");
      return false;
    }
    return true;
  }

  async function begin() {
    if (
      run.current || disabled || document.hidden || !voice?.localService ||
      !window.AudioContext || !window.speechSynthesis ||
      (wakeEnabled && !validWakeWords)
    ) return;
    const phrase = wakeEnabled ? wakeWords.trim() : "";
    let armed = !!phrase;
    let wakeChecks = 0;
    let turns = 0;
    try {
      endpoint.current = voiceApiBase(getBase(), location.href);
    } catch (error) {
      setStatus((error as Error).message);
      return;
    }
    let audio: AudioContext;
    try {
      audio = new AudioContext();
    } catch {
      setStatus("Sound processing could not start.");
      return;
    }
    const current: Runtime = {
      stop: new AbortController(), audio, unfocused: unfocused && wakeEnabled,
      expiresAt: Date.now() + MAX_SESSION_MS,
      timer: setTimeout(() => stop("Session limit reached."), MAX_SESSION_MS),
    };
    run.current = current;
    // Some webviews do not expose microphone status via Permissions API. In
    // those, recording track end/failed reacquisition still fails closed.
    void navigator.permissions?.query?.({ name: "microphone" as PermissionName })
      .then((permission) => {
        if (run.current !== current) return;
        const revoke = () => {
          if (run.current === current && permission.state === "denied") {
            stop("Microphone permission revoked.");
          }
        };
        permission.addEventListener("change", revoke);
        current.removePermissionWatch = () => permission.removeEventListener("change", revoke);
        revoke();
      })
      .catch(() => {});
    setStatus("");
    onActive(true);
    setPhase("starting");
    const startTimer = setTimeout(() => {
      if (run.current === current) stop("Sound processing could not start.");
    }, START_MS);
    const messages: Message[] = [];
    useTtsStore.getState().stop();
    window.speechSynthesis.cancel();
    try {
      await audio.resume();
      clearTimeout(startTimer);
      if (!stillCurrent(current)) return;
      const base = endpoint.current;
      while (turns < MAX_TURNS && stillCurrent(current)) {
        if (armed && wakeChecks >= MAX_WAKE_CHECKS) {
          stop("Wake phrase check limit reached.");
          return;
        }
        const recordingTimer = setTimeout(() => {
          if (run.current === current) stop("Microphone did not start in time.");
        }, START_MS);
        const stream = await startRecording().finally(() => clearTimeout(recordingTimer));
        if (!stillCurrent(current)) return;
        if (!stream) throw Error("Microphone unavailable.");
        setPhase(armed ? "armed" : "listening");
        if (!(await waitForUtterance(audio, stream, current.stop.signal))) {
          if (!stillCurrent(current)) return;
          if (phrase) {
            cancel();
            armed = true;
            continue;
          }
          stop("No speech detected within 30 seconds.");
          return;
        }
        if (!stillCurrent(current)) return;
        setPhase("thinking");
        const requestTimer = setTimeout(() => {
          if (run.current === current) stop("Local voice response timed out.");
        }, REQUEST_MS);
        let answer: string;
        try {
          let text = (await stopRecording()).trim().slice(0, 2000);
          if (!stillCurrent(current)) return;
          if (armed) {
            ++wakeChecks;
            const command = wakeCommand(text, phrase);
            if (command === null) continue;
            armed = false;
            if (!command) continue;
            text = command;
          }
          if (!text) {
            if (phrase) { armed = true; continue; }
            throw Error("No words recognized. Try starting another session.");
          }
          ++turns;
          messages.push({ role: "user", content: text });
          const result = await request(base, "/v1/chat/completions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              model: "vyron-local-auto",
              local_task: "chat",
              agent_mode: "direct",
              max_tokens: 128,
              stream: false,
              messages: [{ role: "system", content: "Give a short spoken reply. You cannot take actions." }, ...messages.slice(-7)],
            }),
          }, current.stop.signal);
          answer = result.choices?.[0]?.message?.content;
          if (typeof answer !== "string" || !answer.trim()) throw Error("No local reply was generated.");
          answer = answer.slice(0, 600);
          messages.push({ role: "assistant", content: answer });
        } finally {
          clearTimeout(requestTimer);
        }
        if (!stillCurrent(current)) return;
        setPhase("speaking");
        await new Promise<void>((resolve, reject) => {
          const output = new SpeechSynthesisUtterance(answer);
          output.voice = voice;
          output.rate = rate;
          output.volume = volume;
          function done(error?: string) {
            clearTimeout(timer);
            output.onend = output.onerror = null;
            current.skip = undefined;
            if (error) reject(Error(error)); else resolve();
          }
          const timer = setTimeout(() => done("Local voice playback timed out."), SPEAK_MS);
          current.skip = () => {
            done();
            window.speechSynthesis.cancel();
          };
          output.onend = () => done();
          output.onerror = () => done("Local voice playback failed.");
          try {
            window.speechSynthesis.speak(output);
          } catch {
            done("Local voice playback failed.");
          }
        });
        armed = !!phrase;
      }
      if (run.current === current) stop("Conversation turn limit reached.");
    } catch (error) {
      if (run.current === current) stop(error instanceof Error ? error.message : "Hands-free voice stopped.");
    } finally {
      clearTimeout(startTimer);
    }
  }

  return (
    <section aria-label="Hands-free conversation">
      <h2>Local hands-free conversation</h2>
      <p>Each turn ends after silence. The microphone is off while VYRON replies. Audio goes only to local faster-whisper. Replies require an approved on-device model and installed local voice.</p>
      {phase === "off" ? (
        <>
          <fieldset disabled={disabled}>
            <legend>Microphone session options</legend>
            <label>
              <input type="checkbox" checked={wakeEnabled} onChange={(e) => {
                setWakeEnabled(e.target.checked);
                if (!e.target.checked) setUnfocused(false);
              }} />{" "}
              Require a wake phrase before sending a question to chat
            </label>
            {wakeEnabled && <>
              <label>
                Wake phrase{" "}
                <input value={wakeWords} maxLength={32} onChange={(e) => setWakeWords(e.target.value)} />
              </label>
              {!validWakeWords && <p>Use one to five short letter or number words.</p>}
              <label>
                <input type="checkbox" checked={unfocused} onChange={(e) => setUnfocused(e.target.checked)} />{" "}
                Listen and reply aloud when this Voice window is visible but not focused, for this session only
              </label>
              <p>Local transcription checks spoken phrases even before wake. Unmatched speech is discarded, not sent to chat. Say the phrase alone, then your question, or start your question with the phrase.</p>
            </>}
          </fieldset>
          <button disabled={disabled || !voice?.localService || !window.AudioContext ||
            !window.speechSynthesis || (wakeEnabled && !validWakeWords)} onClick={begin}>
            {unfocused && wakeEnabled ? "Allow microphone while visible and unfocused" : "Allow foreground microphone and start"}
          </button>
        </>
      ) : (
        <div className="controls">
          <button onClick={() => stop("Voice session stopped.")}>End hands-free session</button>
          <button disabled={phase !== "speaking"} onClick={() => run.current?.skip?.()}>Interrupt and listen (Esc)</button>
        </div>
      )}
      <p role="status">{phase === "off" ? status :
        (phase === "armed" ? `armed — say “${wakeWords.trim()}”` : phase) +
        (run.current?.unfocused ? " · unfocused listening allowed" : "")}</p>
      <p>Sessions stop when you leave Voice, when this page is hidden or closed, on emergency stop, or after 10 minutes. Switching apps stops a foreground session.</p>
    </section>
  );
}
