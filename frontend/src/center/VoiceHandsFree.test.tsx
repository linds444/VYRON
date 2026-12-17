// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { VoiceHandsFree, voiceApiBase } from "./VoiceHandsFree";

const mic = vi.hoisted(() => ({
  startRecording: vi.fn(),
  stopRecording: vi.fn(),
  cancel: vi.fn(),
}));
vi.mock("../hooks/useSpeech", () => ({ useSpeech: () => mic }));
vi.mock("../lib/api", () => ({ getBase: () => "http://127.0.0.1:8000", authHeaders: (h: object) => h }));
vi.mock("../lib/tts", () => ({ useTtsStore: { getState: () => ({ stop: vi.fn() }) } }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.useRealTimers();
});

it("allows only local HTTP(S) services, disallowing deceptive hosts", () => {
  expect(voiceApiBase("http://127.0.0.1:8000", "https://remote.invalid")).toBe("http://127.0.0.1:8000");
  expect(voiceApiBase("http://[::1]:8000", "https://remote.invalid")).toBe("http://[::1]:8000");
  for (const url of ["", "https://localhost.evil.invalid", "http://user@localhost", "file://localhost/a"]) {
    expect(() => voiceApiBase(url, "https://remote.invalid")).toThrow();
  }
});

it("listens only after consent and discards a quiet turn without even calling transcription", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"] });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const voice = { localService: true } as SpeechSynthesisVoice;
  const cancel = vi.fn();
  vi.stubGlobal("speechSynthesis", { cancel });
  const track = Object.assign(new EventTarget(), { readyState: "live" });
  mic.startRecording.mockResolvedValue({ getAudioTracks: () => [track] });
  const close = vi.fn(async () => {});
  vi.stubGlobal("AudioContext", class {
    async resume() {}
    close = close;
    createAnalyser() { return { fftSize: 128, disconnect() {}, getByteTimeDomainData: (a: Uint8Array) => a.fill(128) }; }
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
  });
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => root.render(<VoiceHandsFree mic="" voice={voice} rate={1} volume={1} disabled={false} onActive={() => {}} />));
  expect(mic.startRecording).not.toHaveBeenCalled();
  await act(async () => host.querySelector("button")!.click());
  expect(mic.startRecording).toHaveBeenCalledOnce();
  expect(host.textContent).toContain("listening");
  await act(async () => vi.advanceTimersByTimeAsync(30_500));
  expect(mic.stopRecording).not.toHaveBeenCalled();
  expect(mic.cancel).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledOnce();
  expect(host.textContent).toContain("No speech detected");
  await act(async () => root.unmount());
});

it("submits text to on-device chat only, then interrupt resumes listening before blur stops it", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"] });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const speak = vi.fn(), cancel = vi.fn();
  vi.stubGlobal("speechSynthesis", { speak, cancel });
  vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(readonly text: string) {} });
  const track = Object.assign(new EventTarget(), { readyState: "live" });
  mic.startRecording.mockResolvedValue({ getAudioTracks: () => [track] });
  mic.stopRecording.mockResolvedValue("Local question");
  let frames = 0;
  vi.stubGlobal("AudioContext", class {
    async resume() {}
    async close() {}
    createAnalyser() { return { fftSize: 128, disconnect() {}, getByteTimeDomainData: (a: Uint8Array) => a.fill(++frames <= 4 ? 160 : 128) }; }
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
  });
  const fetch = vi.fn(async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: "Local answer" } }] }) }));
  vi.stubGlobal("fetch", fetch);
  const host = document.createElement("div");
  const root = createRoot(host);
  await act(async () => root.render(<VoiceHandsFree mic="" voice={{ localService: true } as SpeechSynthesisVoice} rate={1} volume={1} disabled={false} onActive={() => {}} />));
  await act(async () => host.querySelector("button")!.click());
  await act(async () => vi.advanceTimersByTimeAsync(1600));
  expect(host.textContent).toContain("speaking");
  expect(mic.stopRecording).toHaveBeenCalledOnce();
  expect(mic.startRecording).toHaveBeenCalledOnce();
  expect(speak).toHaveBeenCalledWith(expect.objectContaining({ text: "Local answer" }));
  expect(fetch).toHaveBeenCalledExactlyOnceWith("http://127.0.0.1:8000/v1/chat/completions", expect.objectContaining({ redirect: "error" }));
  const init = (fetch.mock.calls as unknown as [string, RequestInit][])[0][1];
  expect(JSON.parse(init.body as string)).toMatchObject({ model: "vyron-local-auto", local_task: "chat", agent_mode: "direct" });
  await act(async () => host.querySelectorAll("button")[1].click());
  expect(mic.startRecording).toHaveBeenCalledTimes(2);
  expect(host.textContent).toContain("listening");
  await act(async () => window.dispatchEvent(new Event("blur")));
  expect(mic.cancel).toHaveBeenCalledOnce();
  expect(host.textContent).toContain("Voice session stopped.");
  await act(async () => root.unmount());
});
