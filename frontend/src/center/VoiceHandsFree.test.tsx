// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { VoiceHandsFree, voiceApiBase, wakeCommand } from "./VoiceHandsFree";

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
  await act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true })));
  expect(mic.startRecording).toHaveBeenCalledTimes(2);
  expect(host.textContent).toContain("listening");
  await act(async () => window.dispatchEvent(new Event("blur")));
  expect(mic.cancel).toHaveBeenCalledOnce();
  expect(host.textContent).toContain("Voice session stopped.");
  await act(async () => root.unmount());
});


it("matches a configurable whole leading phrase, not arbitrary mentions", () => {
  expect(wakeCommand("Hey VYRON, read this", "Hey VYRON")).toBe("read this");
  expect(wakeCommand("hey, vyron!", "Hey VYRON")).toBe("");
  expect(wakeCommand("Okay Computer: time", "Okay Computer")).toBe("time");
  expect(wakeCommand("I said Hey VYRON", "Hey VYRON")).toBeNull();
  expect(wakeCommand("Hey VYRONIC", "Hey VYRON")).toBeNull();
  expect(wakeCommand("Any words", ".*")).toBeNull();
});

it("only sends wake-approved content to on-device chat; unfocused opt-in still stops when hidden", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance"] });
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const speak = vi.fn(), cancel = vi.fn();
  vi.stubGlobal("speechSynthesis", { speak, cancel });
  vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(readonly text: string) {} });
  const track = Object.assign(new EventTarget(), { readyState: "live" });
  mic.startRecording.mockResolvedValue({ getAudioTracks: () => [track] });
  mic.stopRecording.mockResolvedValueOnce("Not a wake phrase")
    .mockResolvedValueOnce("Hey VYRON, local question");
  vi.stubGlobal("AudioContext", class {
    async resume() {}
    async close() {}
    createAnalyser() {
      let count = 0;
      return { fftSize: 128, disconnect() {}, getByteTimeDomainData: (a: Uint8Array) => a.fill(++count <= 4 ? 160 : 128) };
    }
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
  });
  const fetch = vi.fn(async (_url: string, _init: RequestInit) =>
    ({ ok: true, json: async () => ({ choices: [{ message: { content: "response" } }] }) }));
  vi.stubGlobal("fetch", fetch);
  const host = document.createElement("div");
  const root = createRoot(host);
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  try {
    await act(async () => root.render(<VoiceHandsFree mic="" voice={{ localService: true } as SpeechSynthesisVoice} rate={1} volume={1} disabled={false} onActive={() => {}} />));
    await act(async () => host.querySelector<HTMLInputElement>("input[type=checkbox]")!.click());
    await act(async () => host.querySelectorAll<HTMLInputElement>("input[type=checkbox]")[1].click());
    expect(mic.startRecording).not.toHaveBeenCalled();
    await act(async () => host.querySelector("button")!.click());
    expect(host.textContent).toContain("unfocused listening allowed");
    await act(async () => window.dispatchEvent(new Event("blur")));
    expect(host.textContent).toContain("armed");
    await act(async () => vi.advanceTimersByTimeAsync(1500));
    expect(mic.stopRecording).toHaveBeenCalledOnce();
    expect(fetch).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTimeAsync(1200));
    expect(fetch).toHaveBeenCalledOnce();
    const request = JSON.parse(fetch.mock.calls[0][1].body as string);
    expect(request.messages.at(-1)).toEqual({ role: "user", content: "local question" });
    expect(JSON.stringify(request)).not.toContain("Not a wake phrase");
    expect(speak).toHaveBeenCalledOnce();
    await act(async () => {
      hidden.mockReturnValue(true);
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(mic.cancel).toHaveBeenCalledOnce();
    expect(host.textContent).toContain("Voice session stopped.");
    expect(host.querySelectorAll<HTMLInputElement>("input[type=checkbox]")[1].checked).toBe(false);
  } finally {
    hidden.mockRestore();
    await act(async () => root.unmount());
  }
});

it("stops an authorized recording immediately when microphone access is revoked", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("speechSynthesis", { cancel: vi.fn() });
  const track = Object.assign(new EventTarget(), { readyState: "live" });
  mic.startRecording.mockResolvedValue({ getAudioTracks: () => [track] });
  const close = vi.fn(async () => {});
  vi.stubGlobal("AudioContext", class {
    async resume() {}
    close = close;
    createAnalyser() { return { fftSize: 128, disconnect() {}, getByteTimeDomainData: (a: Uint8Array) => a.fill(128) }; }
    createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
  });
  const original = Object.getOwnPropertyDescriptor(navigator, "permissions");
  const permission = Object.assign(new EventTarget(), { state: "granted" });
  Object.defineProperty(navigator, "permissions", {
    configurable: true, value: { query: vi.fn(async () => permission) },
  });
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    await act(async () => root.render(<VoiceHandsFree mic="" voice={{ localService: true } as SpeechSynthesisVoice} rate={1} volume={1} disabled={false} onActive={() => {}} />));
    await act(async () => host.querySelector("button")!.click());
    expect(host.textContent).toContain("listening");
    await act(async () => {
      permission.state = "denied";
      permission.dispatchEvent(new Event("change"));
    });
    expect(host.textContent).toContain("Microphone permission revoked.");
    expect(mic.cancel).toHaveBeenCalledOnce();
    expect(mic.stopRecording).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledOnce();
  } finally {
    if (original) Object.defineProperty(navigator, "permissions", original);
    else Reflect.deleteProperty(navigator, "permissions");
    await act(async () => root.unmount());
  }
});
