// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { useSpeech } from './useSpeech';

vi.mock('../lib/api', () => ({
  fetchSpeechHealth: async () => ({available: true}),
  transcribeAudio: vi.fn(),
}));
import { transcribeAudio } from '../lib/api';

afterEach(() => vi.unstubAllGlobals());

it('discards an outstanding permission grant after Stop', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  let grant!: (stream: MediaStream) => void;
  const stop = vi.fn();
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: () => new Promise(r => { grant = r; }) } });
  const root = createRoot(document.createElement('div'));
  let hook!: ReturnType<typeof useSpeech>;
  function Harness() { hook = useSpeech(); return null; }
  await act(async () => root.render(<Harness />));
  let start!: ReturnType<typeof hook.startRecording>;
  await act(async () => { start = hook.startRecording(); });
  await act(async () => {
    window.dispatchEvent(new Event('vyron-stop'));
    grant({getTracks: () => [{stop}]} as unknown as MediaStream);
    await start;
  });
  expect(stop).toHaveBeenCalledOnce();
  expect(hook.state).toBe('idle');
  expect(transcribeAudio).not.toHaveBeenCalled();
  await act(async () => root.unmount());
});

it('aborts pending web transcription and ignores its late result on Stop', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  class Recorder {
    state = 'inactive';
    mimeType = 'audio/webm';
    onstop: (() => void) | null = null;
    start() { this.state = 'recording'; }
    stop() { this.state = 'inactive'; this.onstop?.(); }
  }
  const stop = vi.fn();
  vi.stubGlobal('MediaRecorder', Recorder);
  vi.stubGlobal('navigator', { mediaDevices: {
    getUserMedia: async () => ({getTracks: () => [{stop}]}),
  } });
  const transcribe = vi.mocked(transcribeAudio);
  transcribe.mockImplementationOnce(() => new Promise(() => {}));
  const root = createRoot(document.createElement('div'));
  let hook!: ReturnType<typeof useSpeech>;
  function Harness() { hook = useSpeech(); return null; }
  await act(async () => root.render(<Harness />));
  await act(async () => { await hook.startRecording(); });
  let pending!: Promise<string>;
  await act(async () => { pending = hook.stopRecording(); });
  const signal = transcribe.mock.lastCall?.[2]?.signal;
  expect(signal?.aborted).toBe(false);
  await act(async () => { window.dispatchEvent(new Event('vyron-stop')); });
  await expect(pending).resolves.toBe('');
  expect(signal?.aborted).toBe(true);
  expect(stop).toHaveBeenCalledOnce();
  expect(hook.state).toBe('idle');
  await act(async () => root.unmount());
});
