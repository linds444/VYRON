import { useEffect, useState } from "react";
import { create } from "zustand";

export const signals = create(() => ({
  approvals: undefined as number | undefined,
  listening: false,
  observing: false,
  speaking: false,
  processing: false,
  mediaError: false,
}));
type Signal =
  "listening" | "observing" | "speaking" | "processing" | "mediaError";
export function useSignal(key: Signal, value: boolean) {
  useEffect(() => {
    if (!value) return;
    signals.setState({ [key]: true });
    return () => signals.setState({ [key]: false });
  }, [key, value]);
}
export function coreState(s: {
  connected?: boolean;
  model: string;
  paused: boolean;
  approval: boolean;
  running: boolean;
  thinking: boolean;
  listening: boolean;
  observing: boolean;
  speaking: boolean;
  warning: boolean;
  error: boolean;
}) {
  if (s.paused) return "Paused";
  if (s.approval) return "Awaiting approval";
  if (s.listening) return "Listening";
  if (s.speaking) return "Speaking";
  if (s.observing) return "Observing";
  if (s.running) return "Executing";
  if (s.thinking) return "Thinking";
  if (s.error) return "Error";
  if (s.connected === undefined) return "Connecting";
  if (!s.connected) return "Offline";
  if (s.warning) return "Warning";
  return s.model ? "Idle" : "No model";
}

export function useDeviceCounts() {
  const [counts, set] = useState<Record<MediaDeviceKind, number>>();
  useEffect(() => {
    const media = navigator.mediaDevices;
    if (!media?.enumerateDevices) return;
    let generation = 0;
    async function refresh() {
      const current = ++generation;
      try {
        const list = await media.enumerateDevices();
        const totals = { audioinput: 0, audiooutput: 0, videoinput: 0 };
        for (const entry of list)
          if (entry.kind in totals) totals[entry.kind]++;
        if (current === generation) set(totals);
      } catch {
        if (current === generation) set(undefined);
      }
    }
    refresh();
    media.addEventListener?.("devicechange", refresh);
    return () => {
      generation++;
      media.removeEventListener?.("devicechange", refresh);
    };
  }, []);
  return counts;
}
