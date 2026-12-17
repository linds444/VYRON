import { useState, useCallback, useRef, useEffect } from 'react';
import { transcribeAudio, fetchSpeechHealth } from '../lib/api';

export type SpeechState = 'idle' | 'recording' | 'transcribing';

type Transcriber = (audio: Blob, signal: AbortSignal) => Promise<{ text: string }>;
const defaultTranscribe: Transcriber = (audio, signal) =>
  transcribeAudio(audio, undefined, { signal });

export function useSpeech(device = "", transcribe: Transcriber = defaultTranscribe, checkHealth = true) {
  const [state, setState] = useState<SpeechState>('idle');
  const [error, setError] = useState<string | null>(null);
  const [available, setAvailable] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  const settle = useRef<((text:string)=>void)|null>(null);
  const epoch = useRef(0);
  const inFlight = useRef<AbortController | null>(null);
  const release = useCallback(() => {
    epoch.current++;
    inFlight.current?.abort();
    inFlight.current = null;
    settle.current?.("");
    settle.current=null;
    const recorder = mediaRecorderRef.current;
    if (recorder) {
      recorder.ondataavailable = recorder.onstop = null;
      if (recorder.state !== 'inactive') recorder.stop();
    }
    mediaRecorderRef.current = null;
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    chunksRef.current = [];
    setState('idle');
  }, []);
  useEffect(() => {
    window.addEventListener('vyron-stop', release);
    window.addEventListener('pagehide', release);
    const hidden = () => { if (document.hidden) release(); };
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('vyron-stop', release);
      window.removeEventListener('pagehide', release);
      document.removeEventListener('visibilitychange', hidden);
      release();
    };
  }, [release]);

  // Check if speech backend is available on mount
  useEffect(() => {
    if (!checkHealth) return;
    fetchSpeechHealth()
      .then((health) => setAvailable(health.available))
      .catch(() => setAvailable(false));
  }, [checkHealth]);

  const startRecording = useCallback(async (): Promise<MediaStream | null> => {
    setError(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Microphone not supported in this browser');
      return null;
    }

    release();
    const token = epoch.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: {
        echoCancellation:true, ...(device ? {deviceId:{exact:device}} : {})
      } });
      if (token !== epoch.current) {
        stream.getTracks().forEach(t => t.stop());
        return null;
      }
      streamRef.current = stream;

      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onerror = () => {
        if (token !== epoch.current) return;
        release();
        setError("Microphone recording interrupted");
      };
      recorder.start();
      mediaRecorderRef.current = recorder;
      setState('recording');
      return stream;
    } catch (err) {
      if(token!==epoch.current)return null;
      release();
      setError('Microphone or recording unavailable');
      return null;
    }
  }, [device,release]);

  const stopRecording = useCallback(async (): Promise<string> => {
    return new Promise((resolve, reject) => {
      const recorder = mediaRecorderRef.current;
      if (!recorder || recorder.state !== 'recording') {
        reject(new Error('Not recording'));
        return;
      }

      const token = epoch.current;
      settle.current=resolve;
      const controller = new AbortController();
      inFlight.current = controller;
      recorder.onstop = async () => {
        if (token !== epoch.current) return;
        mediaRecorderRef.current = null;
        setState('transcribing');

        // Stop all audio tracks
        streamRef.current?.getTracks().forEach((track) => track.stop());
        streamRef.current = null;

        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        chunksRef.current = [];

        try {
          const result = await transcribe(blob, controller.signal);
          if(token!==epoch.current)return;
          inFlight.current=null;
          settle.current=null;
          setState('idle');
          resolve(epoch.current === token ? result.text : "");
        } catch (err) {
          if(token!==epoch.current)return;
          inFlight.current=null;
          settle.current=null;
          setState('idle');
          const msg = err instanceof Error ? err.message : 'Transcription failed';
          setError(msg);
          reject(err);
        }
      };

      recorder.stop();
    });
  }, [transcribe]);

  return {
    cancel:release,
    stream:streamRef.current,
    state,
    error,
    available,
    startRecording,
    stopRecording,
    isRecording: state === 'recording',
    isTranscribing: state === 'transcribing',
  };
}
